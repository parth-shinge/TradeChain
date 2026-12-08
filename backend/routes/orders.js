const express = require('express');
const router = express.Router();
const db = require('../services/db');
const auth = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const qrService = require('../services/qr');
const { validateTemperature } = require('../services/temperature');
const { createOrderOnChain, confirmDeliveryOnChain } = require('../services/blockchain');
const { relayDisputeOnChain } = require('../services/disputeRelayer');

/**
 * Look up the strictest (minimum) maximum allowed temperature (in Celsius) across cold-chain items in an order.
 * Returns null if no cold-chain items exist.
 */
async function getOrderMaxTemp(client, orderId) {
  const coldCheckRes = await client.query(
    `SELECT MIN(p.max_temp_celsius) as max_temp
     FROM order_items oi
     JOIN products p ON oi.material_sap_code = p.material_sap_code
     WHERE oi.order_id = $1 AND p.requires_cold_chain = true`,
    [orderId]
  );
  const raw = coldCheckRes.rows[0]?.max_temp;
  return raw != null ? Number(raw) : null;
}

/**
 * Insert an auto-generated dispute for an order if one does not already exist for that order and reason.
 * Returns the inserted dispute row, or null if a duplicate already existed.
 */
async function insertAutoDisputeIfNotExists(client, order, reason, description) {
  const existing = await client.query(
    'SELECT id FROM disputes WHERE order_id = $1 AND reason = $2 LIMIT 1',
    [order.id, reason]
  );
  if (existing.rows.length > 0) {
    return null;
  }

  const insertRes = await client.query(
    `INSERT INTO disputes (order_id, raised_by_sap_code, reason, description, status)
     VALUES ($1, $2, $3, $4, 'OPEN') RETURNING *`,
    [order.id, order.to_sap_code, reason, description]
  );
  return insertRes.rows[0];
}

// GET /:orderCode/qr — no auth needed (public QR endpoint)
router.get('/:orderCode/qr', async (req, res) => {
  try {
    const { orderCode } = req.params;
    const orderRes = await db.query('SELECT order_code FROM orders WHERE order_code = $1', [orderCode]);
    if (orderRes.rows.length === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }
    const qrBuffer = await qrService.generateQR({ order_code: orderRes.rows[0].order_code });
    res.setHeader('Content-Type', 'image/png');
    res.send(qrBuffer);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to generate QR' });
  }
});

// All remaining routes require auth
router.use(auth);

// POST / — create order
router.post('/', requireRole(['ADMIN', 'CFA', 'DISTRIBUTOR', 'STOCKIST']), async (req, res) => {
  const client = await db.getClient();
  try {
    await client.query('BEGIN');
    const { orderCode, billNumber, fromSapCode, toSapCode, orderLevel, saleDate, totalAmount, temperatureAtDispatch, items } = req.body;

    const nextTierByRole = {
      ADMIN: 'CFA',
      CFA: 'DISTRIBUTOR',
      DISTRIBUTOR: 'STOCKIST',
      STOCKIST: 'PHARMACY',
    };
    const targetRole = nextTierByRole[req.user.role];
    if (!targetRole) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Role cannot dispatch orders' });
    }

    const effectiveFromSapCode = req.user.role === 'ADMIN' ? fromSapCode : req.user.sap_code;
    if (!effectiveFromSapCode || !toSapCode) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'fromSapCode and toSapCode are required' });
    }

    const recipientRes = await client.query(
      'SELECT sap_code FROM users WHERE sap_code = $1 AND role = $2 AND approved = true',
      [toSapCode, targetRole]
    );
    if (recipientRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: `Invalid recipient: must be an approved ${targetRole}` });
    }

    const qrPayload = qrService.buildQRPayload({ order_code: orderCode });

    const orderRes = await client.query(
      `INSERT INTO orders (order_code, bill_number, from_sap_code, to_sap_code, order_level, sale_date, total_amount, temperature_at_dispatch, dispatch_timestamp, qr_code_payload, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), $9, 'DISPATCHED') RETURNING *`,
      [orderCode, billNumber, effectiveFromSapCode, toSapCode, orderLevel, saleDate, totalAmount, temperatureAtDispatch, JSON.stringify(qrPayload)]
    );

    const order = orderRes.rows[0];

    for (const item of (items || [])) {
      await client.query(
        `INSERT INTO order_items (order_id, material_sap_code, drug_name, batch_number, quantity_dispatched, expiry_date, amount)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [order.id, item.materialSapCode, item.drugName, item.batchNumber, item.quantityDispatched, item.expiryDate, item.amount]
      );
    }

    const maxTemp = await getOrderMaxTemp(client, order.id);
    const maxTempThreshold = maxTemp != null ? maxTemp : 0;

    await client.query('COMMIT');
    res.status(201).json(order);

    // Fire-and-forget blockchain call
    const itemsHash = require('ethers').keccak256(require('ethers').toUtf8Bytes(JSON.stringify(items || [])));
    createOrderOnChain(
      orderCode, effectiveFromSapCode, toSapCode, itemsHash,
      totalAmount || 0, temperatureAtDispatch || 0, maxTempThreshold
    ).then(async (result) => {
      if (result.success) {
        await db.query('UPDATE orders SET blockchain_tx_hash = $1, blockchain_status = $2 WHERE id = $3', [result.txHash, 'CONFIRMED', order.id]);
        console.log(`[Chain] Order ${orderCode} confirmed: ${result.txHash}`);
      } else {
        await db.query('UPDATE orders SET blockchain_status = $1, blockchain_error = $2 WHERE id = $3', ['FAILED', result.error, order.id]);
        console.warn(`[Chain] Order ${orderCode} failed: ${result.error}`);
      }
    }).catch(async (err) => {
      await db.query('UPDATE orders SET blockchain_status = $1, blockchain_error = $2 WHERE id = $3', ['FAILED', err.message, order.id]).catch(() => {});
      console.error(`[Chain] Order ${orderCode} error:`, err.message);
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error(error);
    res.status(500).json({ error: 'Failed to create order' });
  } finally {
    client.release();
  }
});

// POST /:orderCode/confirm
router.post('/:orderCode/confirm', async (req, res) => {
  const client = await db.getClient();
  try {
    await client.query('BEGIN');
    const { orderCode } = req.params;
    const { items, temperatureAtReceipt } = req.body;

    const orderRes = await client.query('SELECT * FROM orders WHERE order_code = $1', [orderCode]);
    if (orderRes.rows.length === 0) {
      await client.query('ROLLBACK');
      client.release();
      return res.status(404).json({ error: 'Order not found' });
    }

    const order = orderRes.rows[0];

    if (req.user.role !== 'ADMIN' && req.user.sap_code !== order.to_sap_code) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Access denied' });
    }

    if (order.status !== 'DISPATCHED') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Order already confirmed' });
    }

    // Look up max temp from products for cold chain check
    const maxTemp = await getOrderMaxTemp(client, order.id);
    const tempCheck = validateTemperature(temperatureAtReceipt, maxTemp);

    const mismatchedItems = [];
    for (const item of (items || [])) {
      const matchRes = await client.query(
        'SELECT * FROM order_items WHERE order_id = $1 AND material_sap_code = $2',
        [order.id, item.materialSapCode]
      );
      if (matchRes.rows.length > 0) {
        const orderItem = matchRes.rows[0];
        const qtyReceived = item.quantityReceived || 0;
        const mismatch = orderItem.quantity_dispatched - qtyReceived;
        await client.query(
          'UPDATE order_items SET quantity_received = $1, quantity_mismatch = $2 WHERE id = $3',
          [item.quantityReceived, mismatch, orderItem.id]
        );
        if (mismatch !== 0) {
          mismatchedItems.push({
            materialSapCode: orderItem.material_sap_code,
            drugName: orderItem.drug_name,
            dispatched: orderItem.quantity_dispatched,
            received: qtyReceived,
          });
        }
      }
    }

    const hasQuantityMismatch = mismatchedItems.length > 0;
    const newStatus = (tempCheck.violation || hasQuantityMismatch) ? 'DISPUTED' : 'DELIVERED';

    await client.query(
      'UPDATE orders SET status = $1, temperature_at_receipt = $2, delivery_timestamp = NOW() WHERE id = $3',
      [newStatus, temperatureAtReceipt, order.id]
    );

    const autoDisputes = [];
    if (tempCheck.violation) {
      const coldDispute = await insertAutoDisputeIfNotExists(
        client,
        order,
        'COLD_CHAIN_BREAK',
        `Auto-raised: ${tempCheck.message}`
      );
      if (coldDispute) autoDisputes.push(coldDispute);
    }

    if (hasQuantityMismatch) {
      const details = mismatchedItems
        .map((m) => `${m.drugName} (${m.materialSapCode}): dispatched ${m.dispatched}, received ${m.received}`)
        .join('; ');
      const qtyDispute = await insertAutoDisputeIfNotExists(
        client,
        order,
        'QUANTITY_MISMATCH',
        `Auto-raised: Quantity mismatch on ${details}`
      );
      if (qtyDispute) autoDisputes.push(qtyDispute);
    }

    await client.query('COMMIT');
    res.json({ message: 'Order confirmed', status: newStatus, temperatureCheck: tempCheck });

    // Fire-and-forget blockchain calls (sequential to avoid nonce collisions on the relayer)
    const receivedItemsHash = require('ethers').keccak256(require('ethers').toUtf8Bytes(JSON.stringify(items || [])));
    (async () => {
      try {
        const result = await confirmDeliveryOnChain(orderCode, receivedItemsHash, temperatureAtReceipt || 0);
        if (result.success) {
          await db.query('UPDATE orders SET blockchain_tx_hash = $1, blockchain_status = $2 WHERE id = $3', [result.txHash, 'CONFIRMED', order.id]);
          console.log(`[Chain] Confirm ${orderCode}: ${result.txHash}`);
        } else {
          await db.query('UPDATE orders SET blockchain_status = $1, blockchain_error = $2 WHERE id = $3', ['FAILED', result.error, order.id]);
          console.warn(`[Chain] Confirm ${orderCode} failed: ${result.error}`);
        }
      } catch (err) {
        await db.query('UPDATE orders SET blockchain_status = $1, blockchain_error = $2 WHERE id = $3', ['FAILED', err.message, order.id]).catch(() => {});
        console.error(`[Chain] Confirm ${orderCode} error:`, err.message);
      }

      for (const dispute of autoDisputes) {
        await relayDisputeOnChain(dispute, orderCode);
      }
    })();
  } catch (error) {
    await client.query('ROLLBACK');
    console.error(error);
    res.status(500).json({ error: 'Failed to confirm order' });
  } finally {
    client.release();
  }
});

// GET /
router.get('/', async (req, res) => {
  try {
    const { status, page = 1, limit = 20 } = req.query;
    const offset = (page - 1) * limit;
    const { role, sap_code } = req.user;

    let query = 'SELECT * FROM orders';
    const params = [];
    let paramIndex = 1;
    const conditions = [];

    if (role !== 'ADMIN') {
      conditions.push(`(from_sap_code = $${paramIndex} OR to_sap_code = $${paramIndex})`);
      params.push(sap_code);
      paramIndex++;
    }

    if (status) {
      conditions.push(`status = $${paramIndex}`);
      params.push(status);
      paramIndex++;
    }

    if (conditions.length > 0) {
      query += ' WHERE ' + conditions.join(' AND ');
    }

    query += ` ORDER BY created_at DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    params.push(parseInt(limit), parseInt(offset));

    const { rows } = await db.query(query, params);
    res.json(rows);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to list orders' });
  }
});

// GET /:orderCode
router.get('/:orderCode', async (req, res) => {
  try {
    const { orderCode } = req.params;

    const orderQuery = `
      SELECT o.*, u1.sap_name as from_user_name, u2.sap_name as to_user_name
      FROM orders o
      LEFT JOIN users u1 ON o.from_sap_code = u1.sap_code
      LEFT JOIN users u2 ON o.to_sap_code = u2.sap_code
      WHERE o.order_code = $1
    `;
    const { rows: orderRows } = await db.query(orderQuery, [orderCode]);

    if (orderRows.length === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const order = orderRows[0];
    if (req.user.role !== 'ADMIN' && req.user.sap_code !== order.from_sap_code && req.user.sap_code !== order.to_sap_code) {
      return res.status(403).json({ error: 'Access denied' });
    }
    const { rows: itemRows } = await db.query(
      `SELECT oi.*, p.max_temp_celsius, p.requires_cold_chain
       FROM order_items oi
       LEFT JOIN products p ON oi.material_sap_code = p.material_sap_code
       WHERE oi.order_id = $1`,
      [order.id]
    );
    order.items = itemRows;

    res.json(order);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to get order details' });
  }
});

module.exports = router;
