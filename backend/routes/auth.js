const express = require('express');
const router = express.Router();
const db = require('../services/db');
const auth = require('../middleware/auth');
const { ethers } = require('ethers');
const jwt = require('jsonwebtoken');

const AUTH_MESSAGE_PREFIX = 'Sign this message to authenticate with TradeChain. Timestamp: ';
const MAX_MESSAGE_AGE_MS = 5 * 60 * 1000;
const MAX_FUTURE_SKEW_MS = 60 * 1000;

// POST /verify
router.post('/verify', async (req, res) => {
    try {
        const { walletAddress, signature, message } = req.body;
        
        if (!walletAddress || !signature || !message) {
            return res.status(400).json({ error: 'Missing authentication fields' });
        }

        if (typeof message !== 'string' || !message.startsWith(AUTH_MESSAGE_PREFIX)) {
            return res.status(401).json({ error: 'Invalid authentication message format' });
        }

        const timestampStr = message.slice(AUTH_MESSAGE_PREFIX.length).trim();
        const timestampMs = Date.parse(timestampStr);
        if (!timestampStr || Number.isNaN(timestampMs)) {
            return res.status(401).json({ error: 'Invalid authentication message timestamp' });
        }

        const nowMs = Date.now();
        if (nowMs - timestampMs > MAX_MESSAGE_AGE_MS || timestampMs - nowMs > MAX_FUTURE_SKEW_MS) {
            return res.status(401).json({ error: 'Authentication message timestamp expired or out of range' });
        }

        try {
            // Recover the public address from the signature and the message string
            const recoveredAddress = ethers.verifyMessage(message, signature);
            
            // Compare the recovered address to the claimed address (case-insensitive)
            if (recoveredAddress.toLowerCase() !== walletAddress.toLowerCase()) {
                return res.status(401).json({ error: 'Signature verification failed: Address mismatch' });
            }
        } catch (err) {
            console.error('Signature recovery error:', err.message);
            return res.status(401).json({ error: 'Invalid signature format' });
        }
        
        const result = await db.query(
            'SELECT * FROM users WHERE LOWER(wallet_address) = LOWER($1)',
            [walletAddress]
        );
        
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'User not found' });
        }

        const user = result.rows[0];
        const token = jwt.sign(
            { sub: user.id, role: user.role, sap_code: user.sap_code },
            process.env.JWT_SECRET,
            { expiresIn: '8h' }
        );
        
        res.json({ user, token });
    } catch (error) {
        console.error('Error verifying user:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// POST /register
router.post('/register', async (req, res) => {
    try {
        const { walletAddress, sapCode, sapName, role, drugLicenseNo, mobileNo, city, region } = req.body;

        if (!walletAddress || !ethers.isAddress(walletAddress)) {
            return res.status(400).json({ error: 'Invalid wallet address' });
        }
        if (!sapCode || !String(sapCode).trim() || !sapName || !String(sapName).trim()) {
            return res.status(400).json({ error: 'sapCode and sapName are required' });
        }
        if (role === 'ADMIN') {
            return res.status(403).json({ error: 'Cannot register as ADMIN' });
        }
        
        const query = `
            INSERT INTO users (wallet_address, sap_code, sap_name, role, drug_license_no, mobile_no, city, region, approved)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, false)
            RETURNING *
        `;
        const values = [walletAddress, String(sapCode).trim(), String(sapName).trim(), role, drugLicenseNo, mobileNo, city, region];
        
        const result = await db.query(query, values);
        res.status(201).json(result.rows[0]);
    } catch (error) {
        console.error('Error registering user:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

// GET /me
router.get('/me', auth, (req, res) => {
    res.json(req.user);
});

module.exports = router;
