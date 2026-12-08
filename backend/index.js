require('dotenv').config();

const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret || jwtSecret.length < 32) {
    console.error('FATAL: JWT_SECRET environment variable is missing or shorter than 32 characters.');
    process.exit(1);
}

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const app = express();

const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

app.use(helmet());
app.use(cors({
    origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
            return callback(null, true);
        }
        return callback(new Error('Not allowed by CORS'));
    },
}));
app.use(express.json({ limit: '10mb' }));

const createRateLimiter = (limit) => rateLimit({
    windowMs: 60 * 1000,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests, please try again later.' },
});

app.use('/api/auth', createRateLimiter(30));
app.use('/api/public', createRateLimiter(120));
app.use('/api/claude', createRateLimiter(10));

const routeModules = ['auth', 'users', 'products', 'batches', 'orders', 'disputes', 'schemes', 'mock-sap', 'analytics', 'claude', 'public'];

routeModules.forEach(route => {
    try {
        app.use(`/api/${route}`, require(`./routes/${route}`));
    } catch (e) {
        console.warn(`Route /api/${route} could not be loaded: ${e.message}`);
    }
});

app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        timestamp: new Date().toISOString(),
        uptime: process.uptime()
    });
});

app.use((err, req, res, next) => {
    console.error(err.stack);
    if (process.env.NODE_ENV === 'development') {
        return res.status(500).json({ error: 'Internal server error', message: err.message });
    }
    res.status(500).json({ error: 'Internal server error' });
});

process.on('uncaughtException', (err) => {
    console.error('Uncaught Exception:', err);
});

process.on('unhandledRejection', (reason, promise) => {
    console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
    console.log(`TradeChain backend server running on port ${PORT}`);
});
