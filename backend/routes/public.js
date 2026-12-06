const express = require('express');
const router = express.Router();
const db = require('../services/db');

// GET /verify/:orderCode — NO auth required (public endpoint)
router.get('/verify/:orderCode', async (req, res) => {
  try {
    const orderCode = (req.params.orderCode || '').trim();
    if (!orderCode) {
      return res.status(404).json({ verified: false, message: 'Order could not be verified.' });
    }

    const orderRes = await db.query(`
      SELECT o.id,
             o.order_code,
             o.bill_number,
             o.status,
             o.sale_date,
             o.dispatch_timestamp,
             o.delivery_timestamp,
             o.created_at,
             o.temperature_at_dispatch,
             o.temperature_at_receipt,
             o.blockchain_status,
             o.blockchain_tx_hash,
             ufrom.sap_name AS from_name,
             ufrom.role AS from_role,
             uto.sap_name AS to_name,
             uto.role AS to_role
      FROM orders o
      LEFT JOIN users ufrom ON o.from_sap_code = ufrom.sap_code
      LEFT JOIN users uto ON o.to_sap_code = uto.sap_code
      WHERE o.order_code = $1
    `, [orderCode]);

    if (orderRes.rows.length === 0) {
      return res.status(404).json({ verified: false, message: 'Order could not be verified.' });
    }

    const order = orderRes.rows[0];

    const itemsRes = await db.query(`
      SELECT oi.material_sap_code,
             oi.drug_name,
             oi.batch_number,
             oi.quantity_dispatched,
             oi.quantity_received,
             oi.quantity_mismatch,
             oi.expiry_date,
             p.requires_cold_chain,
             p.max_temp_celsius
      FROM order_items oi
      LEFT JOIN products p ON oi.material_sap_code = p.material_sap_code
      WHERE oi.order_id = $1
    `, [order.id]);

    const disputeCountRes = await db.query(
      'SELECT COUNT(*)::int AS dispute_count FROM disputes WHERE order_id = $1',
      [order.id]
    );

    const coldChainLimits = itemsRes.rows
      .filter((it) => it.requires_cold_chain && it.max_temp_celsius !== null && !Number.isNaN(Number(it.max_temp_celsius)))
      .map((it) => Number(it.max_temp_celsius));

    const requiresColdChain = itemsRes.rows.some((it) => Boolean(it.requires_cold_chain));
    const strictestMaxTemp = coldChainLimits.length > 0 ? Math.min(...coldChainLimits) : null;
    const dispatchTemp = order.temperature_at_dispatch !== null ? Number(order.temperature_at_dispatch) : null;
    const receiptTemp = order.temperature_at_receipt !== null ? Number(order.temperature_at_receipt) : null;

    const breached = strictestMaxTemp !== null && (
      (dispatchTemp !== null && dispatchTemp > strictestMaxTemp) ||
      (receiptTemp !== null && receiptTemp > strictestMaxTemp)
    );

    res.json({
      verified: true,
      order: {
        order_code: order.order_code,
        bill_number: order.bill_number,
        status: order.status,
        sale_date: order.sale_date,
        dispatch_timestamp: order.dispatch_timestamp,
        delivery_timestamp: order.delivery_timestamp,
        created_at: order.created_at,
      },
      items: itemsRes.rows,
      chain_of_custody: {
        from_name: order.from_name,
        from_role: order.from_role,
        to_name: order.to_name,
        to_role: order.to_role,
      },
      temperature_history: {
        requires_cold_chain: requiresColdChain,
        max_temp_celsius: strictestMaxTemp,
        dispatch: dispatchTemp,
        receipt: receiptTemp,
        breached,
      },
      dispute_count: disputeCountRes.rows[0].dispute_count,
      blockchain: {
        status: order.blockchain_status || 'PENDING',
        tx_hash: order.blockchain_tx_hash || null,
      },
    });
  } catch (err) {
    console.error('Public verify error:', err);
    res.status(500).json({ error: 'Verification failed' });
  }
});

// GET /batch/:batchNumber — NO auth required (public endpoint)
router.get('/batch/:batchNumber', async (req, res) => {
  try {
    const { batchNumber } = req.params;

    // Get batch + product info (no internal UUIDs)
    const batchRes = await db.query(`
      SELECT b.batch_number,
             b.manufacture_date,
             b.expiry_date,
             b.quantity_manufactured,
             b.lab_report_ipfs_hash,
             b.blockchain_tx_hash,
             b.created_at,
             p.drug_name,
             p.material_sap_code,
             p.category,
             p.requires_cold_chain,
             p.max_temp_celsius
      FROM batches b
      JOIN products p ON b.product_id = p.id
      WHERE b.batch_number = $1
    `, [batchNumber]);

    // Get all orders containing this batch
    const journeyRes = await db.query(`
      SELECT
        o.order_code,
        o.status,
        o.from_sap_code,
        o.to_sap_code,
        ufrom.sap_name AS from_name,
        ufrom.role AS from_role,
        uto.sap_name AS to_name,
        uto.role AS to_role,
        o.created_at,
        o.dispatch_timestamp,
        o.delivery_timestamp,
        o.temperature_at_dispatch,
        o.temperature_at_receipt,
        o.blockchain_status,
        o.blockchain_tx_hash,
        oi.quantity_dispatched,
        oi.quantity_received
      FROM order_items oi
      JOIN orders o ON oi.order_id = o.id
      LEFT JOIN users ufrom ON o.from_sap_code = ufrom.sap_code
      LEFT JOIN users uto ON o.to_sap_code = uto.sap_code
      WHERE oi.batch_number = $1
      ORDER BY o.created_at ASC
    `, [batchNumber]);

    res.json({
      batch: batchRes.rows.length > 0 ? batchRes.rows[0] : null,
      journey: journeyRes.rows,
    });
  } catch (err) {
    console.error('Public batch error:', err);
    res.status(500).json({ error: 'Batch lookup failed' });
  }
});

module.exports = router;
