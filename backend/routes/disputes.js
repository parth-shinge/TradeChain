const express = require('express');
const router = express.Router();
const db = require('../services/db');
const auth = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const { resolveDisputeOnChain, rejectDisputeOnChain } = require('../services/blockchain');
const { relayDisputeOnChain } = require('../services/disputeRelayer');

/**
 * Relay a dispute resolution or rejection to DisputeManager on-chain (DB-first, chain-async).
 * Skips the chain call and marks blockchain_status FAILED if blockchain_dispute_id is null.
 */
function handleDisputeDecisionOnChain(dispute, chainFn, actionLabel, resolutionNotes) {
  if (dispute.blockchain_dispute_id == null) {
    db.query(
      'UPDATE disputes SET blockchain_status = $1, blockchain_error = $2 WHERE id = $3',
      ['FAILED', 'Missing on-chain dispute ID (blockchain_dispute_id is null)', dispute.id]
    ).catch((err) => console.error(`[Chain] ${actionLabel} dispute ${dispute.id} DB error:`, err.message));
    console.warn(`[Chain] ${actionLabel} dispute ${dispute.id} skipped: blockchain_dispute_id is null`);
    return;
  }

  chainFn(dispute.blockchain_dispute_id, resolutionNotes || '')
    .then(async (result) => {
      if (result.success) {
        await db.query(
          'UPDATE disputes SET blockchain_tx_hash = $1, blockchain_status = $2, blockchain_error = NULL WHERE id = $3',
          [result.txHash, 'CONFIRMED', dispute.id]
        );
        console.log(`[Chain] ${actionLabel} dispute ${dispute.id} (onChainId: ${dispute.blockchain_dispute_id}): ${result.txHash}`);
      } else {
        await db.query(
          'UPDATE disputes SET blockchain_status = $1, blockchain_error = $2 WHERE id = $3',
          ['FAILED', result.error, dispute.id]
        );
        console.warn(`[Chain] ${actionLabel} dispute ${dispute.id} failed: ${result.error}`);
      }
    })
    .catch(async (err) => {
      await db.query(
        'UPDATE disputes SET blockchain_status = $1, blockchain_error = $2 WHERE id = $3',
        ['FAILED', err.message, dispute.id]
      ).catch(() => {});
      console.error(`[Chain] ${actionLabel} dispute ${dispute.id} error:`, err.message);
    });
}

router.use(auth);

// GET /order/:orderCode — must be before /:id routes
router.get('/order/:orderCode', async (req, res) => {
  try {
    const { orderCode } = req.params;
    const orderRes = await db.query(
      'SELECT id, from_sap_code, to_sap_code FROM orders WHERE order_code = $1',
      [orderCode]
    );
    if (orderRes.rows.length === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const order = orderRes.rows[0];
    if (req.user.role !== 'ADMIN' && req.user.sap_code !== order.from_sap_code && req.user.sap_code !== order.to_sap_code) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const { rows } = await db.query(
      'SELECT * FROM disputes WHERE order_id = $1 ORDER BY created_at DESC',
      [order.id]
    );
    res.json(rows);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to get order disputes' });
  }
});

// GET /
router.get('/', async (req, res) => {
  try {
    const { role, sap_code } = req.user;

    if (role === 'ADMIN') {
      const { rows } = await db.query('SELECT * FROM disputes ORDER BY created_at DESC');
      return res.json(rows);
    } else {
      const query = `
        SELECT d.* FROM disputes d
        LEFT JOIN orders o ON d.order_id = o.id
        WHERE d.raised_by_sap_code = $1 OR o.from_sap_code = $1 OR o.to_sap_code = $1
        ORDER BY d.created_at DESC
      `;
      const { rows } = await db.query(query, [sap_code]);
      return res.json(rows);
    }
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to list disputes' });
  }
});

// POST /
router.post('/', requireRole(['CFA', 'DISTRIBUTOR', 'STOCKIST', 'PHARMACY']), async (req, res) => {
  try {
    const { orderCode, reason, description, evidenceIpfsHash } = req.body;
    const { sap_code } = req.user;

    const orderRes = await db.query('SELECT id, from_sap_code, to_sap_code FROM orders WHERE order_code = $1', [orderCode]);
    if (orderRes.rows.length === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const order = orderRes.rows[0];
    if (sap_code !== order.from_sap_code && sap_code !== order.to_sap_code) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const orderId = order.id;

    const insertRes = await db.query(
      `INSERT INTO disputes (order_id, raised_by_sap_code, reason, description, evidence_ipfs_hash, status)
       VALUES ($1, $2, $3, $4, $5, 'OPEN') RETURNING *`,
      [orderId, sap_code, reason, description, evidenceIpfsHash]
    );

    res.status(201).json(insertRes.rows[0]);

    // Fire-and-forget blockchain call
    relayDisputeOnChain(insertRes.rows[0], orderCode);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to create dispute' });
  }
});

// PATCH /:id/resolve
router.patch('/:id/resolve', requireRole(['ADMIN']), async (req, res) => {
  try {
    const { id } = req.params;
    const { resolutionNotes } = req.body;

    const { rows } = await db.query(
      'UPDATE disputes SET status = $1, resolution_notes = $2, resolved_at = NOW() WHERE id = $3 RETURNING *',
      ['RESOLVED', resolutionNotes, id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Dispute not found' });
    }

    res.json(rows[0]);

    // Fire-and-forget blockchain call
    handleDisputeDecisionOnChain(rows[0], resolveDisputeOnChain, 'Resolve', resolutionNotes);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to resolve dispute' });
  }
});

// PATCH /:id/reject
router.patch('/:id/reject', requireRole(['ADMIN']), async (req, res) => {
  try {
    const { id } = req.params;
    const { resolutionNotes } = req.body;

    const { rows } = await db.query(
      'UPDATE disputes SET status = $1, resolution_notes = $2, resolved_at = NOW() WHERE id = $3 RETURNING *',
      ['REJECTED', resolutionNotes, id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Dispute not found' });
    }

    res.json(rows[0]);

    // Fire-and-forget blockchain call
    handleDisputeDecisionOnChain(rows[0], rejectDisputeOnChain, 'Reject', resolutionNotes);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to reject dispute' });
  }
});

module.exports = router;
