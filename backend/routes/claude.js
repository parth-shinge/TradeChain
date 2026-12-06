const express = require('express');
const router = express.Router();
const db = require('../services/db');
const auth = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const claudeService = require('../services/claude');

router.use(auth);
router.use(requireRole(['ADMIN']));

// Log Claude AI calls to claude_logs table
// Schema: feature (TEXT NOT NULL), prompt_text (TEXT), response_text (TEXT), tokens_used (INT)
const logCall = async (feature, promptText, responseText, tokensUsed = 0) => {
  try {
    await db.query(
      `INSERT INTO claude_logs (feature, prompt_text, response_text, tokens_used)
       VALUES ($1, $2, $3, $4)`,
      [feature, JSON.stringify(promptText), JSON.stringify(responseText), tokensUsed]
    );
  } catch (e) {
    console.error('Failed to log claude call:', e.message);
  }
};

/**
 * Build a compact, PII-free summary of supply chain anomalies from PostgreSQL.
 */
async function buildAnomalySummary() {
  const [
    disputesByReason,
    disputesByParty,
    ordersByStatus,
    coldChainByRoute,
    mismatchesByRoute,
    recentFlaggedOrders,
  ] = await Promise.all([
    db.query(
      `SELECT reason, COUNT(*)::int AS count
       FROM disputes
       GROUP BY reason
       ORDER BY count DESC`
    ),
    db.query(
      `SELECT raised_by_sap_code AS sap_code, COUNT(*)::int AS count
       FROM disputes
       GROUP BY raised_by_sap_code
       ORDER BY count DESC`
    ),
    db.query(
      `SELECT status, COUNT(*)::int AS count
       FROM orders
       GROUP BY status
       ORDER BY count DESC`
    ),
    db.query(
      `SELECT o.from_sap_code, o.to_sap_code, COUNT(DISTINCT o.id)::int AS breach_count
       FROM orders o
       JOIN order_items oi ON o.id = oi.order_id
       JOIN products p ON oi.material_sap_code = p.material_sap_code
       WHERE p.requires_cold_chain = true
         AND p.max_temp_celsius IS NOT NULL
         AND (
           (o.temperature_at_receipt IS NOT NULL AND o.temperature_at_receipt > p.max_temp_celsius)
           OR (o.temperature_at_dispatch IS NOT NULL AND o.temperature_at_dispatch > p.max_temp_celsius)
         )
       GROUP BY o.from_sap_code, o.to_sap_code
       ORDER BY breach_count DESC`
    ),
    db.query(
      `SELECT o.from_sap_code, o.to_sap_code,
              COUNT(DISTINCT o.id)::int AS mismatch_orders,
              COALESCE(SUM(ABS(COALESCE(NULLIF(oi.quantity_mismatch, 0), oi.quantity_dispatched - oi.quantity_received, 0))), 0)::int AS total_mismatch_units
       FROM orders o
       JOIN order_items oi ON o.id = oi.order_id
       WHERE (oi.quantity_mismatch IS NOT NULL AND oi.quantity_mismatch <> 0)
          OR (oi.quantity_received IS NOT NULL AND oi.quantity_received <> oi.quantity_dispatched)
       GROUP BY o.from_sap_code, o.to_sap_code
       ORDER BY mismatch_orders DESC`
    ),
    db.query(
      `SELECT
         o.order_code,
         o.from_sap_code,
         o.to_sap_code,
         o.status,
         o.temperature_at_dispatch,
         o.temperature_at_receipt,
         COALESCE(SUM(oi.quantity_dispatched), 0)::int AS quantity_dispatched,
         COALESCE(SUM(oi.quantity_received), 0)::int AS quantity_received,
         COALESCE(SUM(oi.quantity_mismatch), 0)::int AS quantity_mismatch
       FROM orders o
       LEFT JOIN order_items oi ON o.id = oi.order_id
       LEFT JOIN products p ON oi.material_sap_code = p.material_sap_code
       WHERE o.status = 'DISPUTED'
          OR EXISTS (SELECT 1 FROM disputes d WHERE d.order_id = o.id)
          OR (oi.quantity_mismatch IS NOT NULL AND oi.quantity_mismatch <> 0)
          OR (oi.quantity_received IS NOT NULL AND oi.quantity_received <> oi.quantity_dispatched)
          OR (p.requires_cold_chain = true AND p.max_temp_celsius IS NOT NULL AND (
                (o.temperature_at_receipt IS NOT NULL AND o.temperature_at_receipt > p.max_temp_celsius)
                OR (o.temperature_at_dispatch IS NOT NULL AND o.temperature_at_dispatch > p.max_temp_celsius)
             ))
       GROUP BY o.id, o.order_code, o.from_sap_code, o.to_sap_code, o.status,
                o.temperature_at_dispatch, o.temperature_at_receipt, o.created_at
       ORDER BY o.created_at DESC
       LIMIT 20`
    ),
  ]);

  return {
    disputes_by_reason: disputesByReason.rows,
    disputes_by_raising_party: disputesByParty.rows,
    orders_by_status: ordersByStatus.rows,
    cold_chain_breaches_by_route: coldChainByRoute.rows,
    quantity_mismatches_by_route: mismatchesByRoute.rows,
    recent_flagged_orders: recentFlaggedOrders.rows,
  };
}

// POST /anomaly
router.post('/anomaly', async (req, res) => {
  if (!process.env.ANTHROPIC_API_KEY || !process.env.ANTHROPIC_API_KEY.trim()) {
    return res.status(503).json({ error: 'AI not configured' });
  }

  try {
    const summary = await buildAnomalySummary();
    const result = await claudeService.anomalyDetection(summary);
    await logCall('anomaly', summary, { alerts: result.alerts }, result.tokensUsed);
    res.json({
      alerts: result.alerts,
      tokens_used: result.tokensUsed,
      model: result.model,
      generatedAt: new Date().toISOString(),
    });
  } catch (err) {
    if (err.statusCode === 503) {
      return res.status(503).json({ error: 'AI not configured' });
    }
    if (err.statusCode === 502) {
      console.error('Claude anomaly unavailable:', err.cause?.message || err.message);
      return res.status(502).json({ error: 'AI analysis unavailable' });
    }
    console.error('Claude anomaly error:', err.message);
    res.status(500).json({ error: 'Anomaly detection failed' });
  }
});

// POST /route-summary
router.post('/route-summary', async (req, res) => {
  try {
    const result = await claudeService.routeSummary(req.body);
    await logCall('route-summary', req.body, result);
    res.json(result);
  } catch (err) {
    console.error('Claude route-summary error:', err);
    res.status(500).json({ error: 'Route summary failed' });
  }
});

// POST /expiry-risk
router.post('/expiry-risk', async (req, res) => {
  try {
    const result = await claudeService.expiryRisk(req.body);
    await logCall('expiry-risk', req.body, result);
    res.json(result);
  } catch (err) {
    console.error('Claude expiry-risk error:', err);
    res.status(500).json({ error: 'Expiry risk analysis failed' });
  }
});

// POST /demand-forecast
router.post('/demand-forecast', async (req, res) => {
  try {
    const result = await claudeService.demandForecast(req.body);
    await logCall('demand-forecast', req.body, result);
    res.json(result);
  } catch (err) {
    console.error('Claude demand-forecast error:', err);
    res.status(500).json({ error: 'Demand forecast failed' });
  }
});

module.exports = router;
