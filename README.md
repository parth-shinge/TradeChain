# TradeChain

**Blockchain-verified pharmaceutical supply chain tracking from C&F agent to pharmacy with automated cold-chain enforcement.**

![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?logo=node.js&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Solidity](https://img.shields.io/badge/Solidity-0.8.20-363636?logo=solidity&logoColor=white)
![Ethereum Sepolia](https://img.shields.io/badge/Ethereum-Sepolia-3C3C3D?logo=ethereum&logoColor=white)

---

## Problem & Solution

Pharmaceutical manufacturers have ERP visibility only up to their Carrying & Forwarding (C&F) agents, leaving an order-level last-mile blind spot across distributors, stockists, and retail pharmacies. This gap makes it difficult to verify custody, detect quantity short-supplies, or prove cold-chain compliance during transit.

**TradeChain** bridges this gap by combining an Express + PostgreSQL operational backend with four Solidity smart contracts on Ethereum Sepolia. Every order dispatch generates a QR code, and QR-based delivery confirmation automatically logs temperatures and received quantities—triggering tamper-proof on-chain disputes on cold-chain breaks or quantity mismatches while remaining compatible with existing SAP material and party codes.

---

## Key Features

- **5 Role-Based Dashboards:** Dedicated views for `ADMIN`, `CFA`, `DISTRIBUTOR`, `STOCKIST`, and `PHARMACY` users.
- **MetaMask Wallet Authentication:** Passwordless login via `ethers.verifyMessage` signature verification (signed message with a 5-minute timestamp window) and 8-hour JWT sessions.
- **Order Dispatch with QR Codes:** Authorized tiers (`ADMIN`, `CFA`, `DISTRIBUTOR`, `STOCKIST`) dispatch orders and generate downloadable PNG QR codes (`GET /api/orders/:orderCode/qr`).
- **QR Delivery Confirmation:** Recipients scan or enter an order code to record receipt temperature and received item quantities.
- **Automated Dispute Creation:** Delivery confirmation automatically raises `COLD_CHAIN_BREAK` (when receipt temperature exceeds a cold-chain product's `max_temp_celsius`) and `QUANTITY_MISMATCH` disputes.
- **On-Chain Disputes & Promotional Schemes:** Disputes (`DisputeManager`) and promotional schemes (`SchemeRegistry`) are anchored on Ethereum Sepolia alongside orders (`OrderTracking`) and approved participants (`UserRegistry`).
- **DB-First, Chain-Async Tracking:** Writes persist immediately to PostgreSQL and sync asynchronously to Sepolia with `PENDING`, `CONFIRMED`, or `FAILED` `blockchain_status` tracking.
- **Public Verification & Batch Tracking:** Unauthenticated `/verify` (and `/verify/:orderCode`) and `/track/:batchNumber` pages allow anyone to verify an order or trace a batch.
- **AI Anomaly Alerts (Google Gemini):** Admin dashboard anomaly detection (`POST /api/claude/anomaly`) summarizes PostgreSQL operational metrics and queries Google Gemini for structured anomaly alerts.
- **Mock SAP CSV Import:** Admin CSV upload (`/admin/sap-import`) and demo order generator (`/api/mock-sap`) for testing SAP-formatted billing data.

---

## Architecture

```mermaid
flowchart LR
    subgraph Clients
        Web["React + Vite Frontend<br/>(5 Role Dashboards & Public Pages)"]
        MM["MetaMask Wallet<br/>(Message Signing)"]
    end

    subgraph Backend["Express API (Node.js)"]
        API["REST Routes & JWT Auth"]
        Relayer["Blockchain Service &<br/>Dispute Relayer (ethers.js)"]
        SAP["Mock SAP CSV Parser"]
    end

    DB[("PostgreSQL 14+")]
    AI["Google Gemini API<br/>(Anomaly Alerts)"]
    RPC["Alchemy Sepolia RPC"]

    subgraph Sepolia["Ethereum Sepolia Smart Contracts"]
        UR["UserRegistry"]
        OT["OrderTracking"]
        DM["DisputeManager"]
        SR["SchemeRegistry"]
    end

    Web <-->|HTTPS / JSON| API
    MM -->|Sign Auth Message| Web
    API <--> DB
    API --> SAP
    API <-->|POST /api/claude/anomaly| AI
    API --> Relayer
    Relayer -->|JSON-RPC| RPC
    RPC --> UR
    RPC --> OT
    RPC --> DM
    RPC --> SR
```

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend** | React 19, Vite 8, Tailwind CSS v4, React Router v7, Axios, Recharts, `html5-qrcode`, `ethers` v6 |
| **Backend** | Node.js 20+, Express 4, `jsonwebtoken`, `ethers` v6, `multer`, `csv-parser`, `qrcode`, `helmet`, `cors` |
| **Database** | PostgreSQL 14+ (`pg`) |
| **Blockchain** | Solidity `^0.8.20`, Hardhat, OpenZeppelin Contracts (`AccessControl`), Ethereum Sepolia via Alchemy |
| **AI** | `@google/genai` (Google Gemini API) |

---

## Smart Contracts (Ethereum Sepolia)

| Contract | Purpose | Sepolia Address |
| :--- | :--- | :--- |
| `UserRegistry` | Manages role-based participant registration (`ADMIN`, `CFA`, `DISTRIBUTOR`, `STOCKIST`, `PHARMACY`), SAP code mapping, and revocation | [`0xa855b47A7d2df7769180e03CA9342dD392a6493f`](https://sepolia.etherscan.io/address/0xa855b47A7d2df7769180e03CA9342dD392a6493f) |
| `OrderTracking` | Records order creation, delivery confirmation, temperature at dispatch/receipt, and automatic cold-chain break events | [`0x3234187536170fBee166300521eb1C6c7F23043B`](https://sepolia.etherscan.io/address/0x3234187536170fBee166300521eb1C6c7F23043B) |
| `DisputeManager` | Stores tamper-proof order disputes, evidence hashes, and admin resolution/rejection decisions (supports admin relayer) | [`0xB3Ca966cf148D84a8E2c4403BbbC90C6d3de9ca8`](https://sepolia.etherscan.io/address/0xB3Ca966cf148D84a8E2c4403BbbC90C6d3de9ca8) |
| `SchemeRegistry` | Registers and verifies promotional schemes by product SAP code, validity window, and terms hash | [`0xB85d23a1CE2c6416417ae8c9c59E686405621AbB`](https://sepolia.etherscan.io/address/0xB85d23a1CE2c6416417ae8c9c59E686405621AbB) |

---

## Project Structure

```text
TradeChain/
├── contracts/   # Solidity smart contracts (UserRegistry, OrderTracking, DisputeManager, SchemeRegistry)
├── scripts/     # Hardhat deployment and admin seeding scripts
├── test/        # Hardhat smart contract unit tests
├── backend/     # Express REST API, PostgreSQL schema/seed scripts, and blockchain/Gemini services
└── frontend/    # React + Vite SPA with role dashboards, QR scanner, and public verification pages
```

*(Hardhat compilation also generates `artifacts/` and `cache/` directories.)*

---

## Getting Started

### Prerequisites

- **Node.js 20+** and **npm**
- **PostgreSQL 14+**
- **MetaMask** browser extension
- **Alchemy Sepolia RPC URL**
- **Sepolia test ETH** in the deployer/relayer wallet
- **Gemini API key** from Google AI Studio

### 1. Install Dependencies

```bash
# Root (Hardhat & contract dependencies)
npm install

# Backend API
cd backend && npm install

# Frontend SPA
cd ../frontend && npm install
```

### 2. Configure Environment Variables

Copy `backend/.env.example` to `backend/.env` and fill in the values:

| Variable | Meaning |
| :--- | :--- |
| `DATABASE_URL` | PostgreSQL connection string (e.g., `postgresql://postgres:password@localhost:5432/tradechain`) |
| `PORT` | Express server port (defaults to `3001`) |
| `JWT_SECRET` | Secret key for signing JWTs (**must be at least 32 random characters**) |
| `RPC_URL` | Alchemy Sepolia JSON-RPC endpoint URL |
| `DEPLOYER_PRIVATE_KEY` | Private key of the Sepolia deployer/admin relayer wallet |
| `USER_REGISTRY_ADDRESS` | Deployed `UserRegistry` contract address |
| `ORDER_TRACKING_ADDRESS` | Deployed `OrderTracking` contract address |
| `DISPUTE_MANAGER_ADDRESS` | Deployed `DisputeManager` contract address |
| `SCHEME_REGISTRY_ADDRESS` | Deployed `SchemeRegistry` contract address |
| `GEMINI_API_KEY` | Google AI Studio API key for anomaly detection |
| `GEMINI_MODEL` | *(Optional)* Gemini model name; defaults to `gemini-3.5-flash-lite` |
| `PINATA_API_KEY` | *(Reserved, not used yet)* Placeholder for future IPFS uploads |
| `PINATA_SECRET` | *(Reserved, not used yet)* Placeholder for future IPFS uploads |

### 3. Database Setup

Create the `tradechain` database in PostgreSQL, apply the schema, and seed demo data:

```bash
psql -U postgres -d tradechain -f backend/scripts/create-tables.sql
node backend/scripts/seed-data.js
```

### 4. Smart Contract Deployment & User Registration

To deploy all four contracts to Sepolia (reads `RPC_URL` and `DEPLOYER_PRIVATE_KEY` from `backend/.env`):

```bash
npx hardhat run scripts/deploy.js --network sepolia
```

Copy the printed contract addresses into `backend/.env`.

> **Note on `scripts/seed-admin.js`:** `scripts/seed-admin.js` is a standalone script that deploys a fresh `UserRegistry` instance and registers the deployer as `SAP-100001` (`Serum Institute HQ`, `ADMIN_ROLE`). For the live application, participants register through the UI (`POST /api/auth/register`) and an admin approves them in the Admin Users panel (`PATCH /api/users/:id/approve`), which updates PostgreSQL and calls `UserRegistry.registerUser` on-chain.

### 5. Run the Application

```bash
# Terminal 1 — Backend API (http://localhost:3001)
cd backend
npm run dev

# Terminal 2 — Frontend SPA (http://localhost:5173)
cd frontend
npm run dev
```

---

## Demo Roles

The seed script (`backend/scripts/seed-data.js`) populates 26 sample users across all five tiers, including:

| Role | SAP Code | Example Name |
| :--- | :--- | :--- |
| `ADMIN` | `SAP-100001` | TradeChain Admin HQ |
| `CFA` | `SAP-200001` | Pune CFA |
| `DISTRIBUTOR` | `SAP-310001` | Pune Region Distributor |
| `STOCKIST` | `SAP-410001` | Pune City Stockist |
| `PHARMACY` | `SAP-520001` | HealthFirst Pharmacy, Baner |

> **Important:** Make sure MetaMask has the matching account selected **before** clicking **Connect MetaMask Wallet** on the login page.

---

## API Overview

| Route Group | Access / Allowed Roles |
| :--- | :--- |
| `/api/health` | Public |
| `/api/public` | Public (`GET /verify/:orderCode`, `GET /batch/:batchNumber`) |
| `/api/auth` | Public (`POST /verify`, `POST /register`); Authenticated any role (`GET /me`) |
| `/api/users` | `ADMIN`, `CFA`, `DISTRIBUTOR`, `STOCKIST` (`GET /recipients`); `ADMIN` only (`GET /`, `GET /pending`, `PATCH /:id/approve`, `PATCH /:id/reject`) |
| `/api/products` | Authenticated any role (`GET /`, `GET /:sapCode`); `ADMIN` only (`POST /`, `PUT /:sapCode`) |
| `/api/batches` | Authenticated any role (`GET /expiring`, `GET /:batchNumber`); `ADMIN` only (`POST /`) |
| `/api/orders` | Public (`GET /:orderCode/qr`); Authenticated any role (`GET /`, `GET /:orderCode`, `POST /:orderCode/confirm`); `ADMIN`, `CFA`, `DISTRIBUTOR`, `STOCKIST` (`POST /`) |
| `/api/disputes` | Authenticated any role (`GET /`, `GET /order/:orderCode`); `CFA`, `DISTRIBUTOR`, `STOCKIST`, `PHARMACY` (`POST /`); `ADMIN` only (`PATCH /:id/resolve`, `PATCH /:id/reject`) |
| `/api/schemes` | Authenticated any role (`GET /`, `GET /:id/verify`); `ADMIN` only (`POST /`) |
| `/api/mock-sap` | `ADMIN` only (`POST /import`, `POST /generate`) |
| `/api/analytics` | `ADMIN` only (`GET /overview`, `GET /fulfilment`, `GET /cold-chain`, `GET /movement`) |
| `/api/claude` | `ADMIN` only (`POST /anomaly`, `POST /route-summary`, `POST /expiry-risk`, `POST /demand-forecast`) |

---

## Security Notes

- **JWT Expiry & Startup Check:** Sessions use JWTs with an `8h` expiration (`backend/routes/auth.js`). `backend/index.js` refuses to start if `JWT_SECRET` is missing or shorter than 32 characters.
- **Signature Verification with Timestamp:** Login requires signing `'Sign this message to authenticate with TradeChain. Timestamp: <ISO>'`. The backend verifies the signer via `ethers.verifyMessage` and rejects messages older than 5 minutes or more than 60 seconds in the future.
- **Environment Secrets:** `.env` is excluded via `.gitignore` and must never be committed.
- **Relayer Pattern in `DisputeManager`:** `DisputeManager.raiseDispute` accepts a `_raiser` address and uses `onlyAdminOrSelf(_raiser)`. `backend/services/disputeRelayer.js` submits dispute transactions from the backend's `DEPLOYER_PRIVATE_KEY` (admin signer) so participants without Sepolia ETH can still record disputes on-chain under their own registered wallet address.

---

## Smart Contract Tests

Running `npx hardhat test` on the current repository reports **125 passing** tests across `DisputeManager`, `OrderTracking`, `SchemeRegistry`, and `UserRegistry`.

---

## Current Limitations & Future Scope

- **Mock SAP Integration:** SAP data ingestion is a mock CSV import (`/api/mock-sap/import`) and demo order generator (`/api/mock-sap/generate`) rather than a live SAP ERP connector.
- **Placeholder Evidence IPFS Hashes:** Dispute photo uploads generate a placeholder `mock-ipfs-Qm...` string in the frontend; Pinata IPFS pinning is not yet wired up.
- **Testnet Deployment:** Smart contracts are deployed on the Ethereum Sepolia testnet, not mainnet.
- **Partial AI Implementation:** Only `POST /api/claude/anomaly` calls the Google Gemini API; `/route-summary`, `/expiry-risk`, and `/demand-forecast` return static placeholder data.
- **Seeded Demo Data:** Initial users, products, batches, orders, disputes, and schemes rely on `backend/scripts/seed-data.js`.
- **Auth Replay Window:** Login messages are replayable within the 5-minute timestamp window (no server-side nonce tracking).
- **Transitive Dependency Advisories:** `npm audit` still reports vulnerabilities in transitive dependencies.
- **In-Memory Rate Limiting:** API rate limits (`express-rate-limit`) are stored in-memory per process rather than in a shared store.

---

## Team

- **Students:** Parth Shinge, Radha Kulkarni, Om Mude, Tanuja Patange
- **Guide:** Dr. Priyanka More
- **Institution:** Vishwakarma Institute of Technology, Pune — CSE (Data Science), Group B7
