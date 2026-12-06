const db = require('./db');
const { raiseDisputeOnChain } = require('./blockchain');

/**
 * Relay an already-persisted dispute to DisputeManager on-chain (DB-first, chain-async).
 * Looks up the raiser's wallet address, submits raiseDisputeOnChain, and updates the dispute row.
 * @param {object} dispute - Inserted dispute row from PostgreSQL
 * @param {string} orderCode - Order code associated with the dispute
 */
async function relayDisputeOnChain(dispute, orderCode) {
  try {
    const userRes = await db.query(
      'SELECT wallet_address FROM users WHERE sap_code = $1',
      [dispute.raised_by_sap_code]
    );
    const raiserAddress = userRes.rows[0]?.wallet_address;
    if (!raiserAddress) {
      await db.query(
        'UPDATE disputes SET blockchain_status = $1, blockchain_error = $2 WHERE id = $3',
        ['FAILED', 'Raiser wallet not found', dispute.id]
      );
      return;
    }

    const result = await raiseDisputeOnChain(
      orderCode,
      dispute.reason,
      dispute.evidence_ipfs_hash || '',
      raiserAddress
    );

    if (result.success) {
      await db.query(
        'UPDATE disputes SET blockchain_tx_hash = $1, blockchain_status = $2, blockchain_dispute_id = $3 WHERE id = $4',
        [result.txHash, 'CONFIRMED', result.onChainDisputeId, dispute.id]
      );
      console.log(`[Chain] Dispute ${dispute.id} confirmed: ${result.txHash} (onChainId: ${result.onChainDisputeId})`);
    } else {
      await db.query(
        'UPDATE disputes SET blockchain_status = $1, blockchain_error = $2 WHERE id = $3',
        ['FAILED', result.error, dispute.id]
      );
      console.warn(`[Chain] Dispute ${dispute.id} failed: ${result.error}`);
    }
  } catch (err) {
    await db.query(
      'UPDATE disputes SET blockchain_status = $1, blockchain_error = $2 WHERE id = $3',
      ['FAILED', err.message, dispute.id]
    ).catch(() => {});
    console.error(`[Chain] Dispute ${dispute.id} error:`, err.message);
  }
}

module.exports = { relayDisputeOnChain };
