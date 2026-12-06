import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Html5QrcodeScanner } from 'html5-qrcode';
import {
  CheckCircleIcon,
  ClockIcon,
  ExclamationTriangleIcon,
  QrCodeIcon,
  MagnifyingGlassIcon,
  ArrowTopRightOnSquareIcon,
} from '@heroicons/react/24/outline';
import PublicHeader, { publicApi, formatDateTime } from './PublicHeader';
import StatusBadge from '../../components/StatusBadge';
import ExpiryBadge from '../../components/ExpiryBadge';

function extractOrderCode(rawText) {
  const trimmed = (rawText || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && parsed.order_code) return String(parsed.order_code).trim();
  } catch {
    // Not JSON; check if it's a /verify/:orderCode URL or a bare order code
  }
  const match = trimmed.match(/\/verify\/([^/?#]+)/i);
  if (match && match[1]) return decodeURIComponent(match[1]).trim();
  return trimmed;
}

export default function Verify() {
  const { orderCode: paramOrderCode } = useParams();
  const navigate = useNavigate();

  const [inputCode, setInputCode] = useState(paramOrderCode || '');
  const [scanning, setScanning] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null); // { state: 'confirmed' | 'pending' | 'not_found' | 'error', data? }
  const scannerRef = useRef(null);

  const verifyOrder = useCallback(async (codeToVerify) => {
    const code = (codeToVerify || '').trim();
    if (!code) return;

    setLoading(true);
    setResult(null);
    try {
      const res = await publicApi.get(`/public/verify/${encodeURIComponent(code)}`);
      const data = res.data;
      if (!data || !data.verified) {
        setResult({ state: 'not_found' });
      } else if (data.blockchain?.status === 'CONFIRMED') {
        setResult({ state: 'confirmed', data });
      } else {
        setResult({ state: 'pending', data });
      }
    } catch (err) {
      if (err.response && err.response.status === 404) {
        setResult({ state: 'not_found' });
      } else {
        setResult({ state: 'error' });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (paramOrderCode) {
      setInputCode(paramOrderCode);
      verifyOrder(paramOrderCode);
    }
  }, [paramOrderCode, verifyOrder]);

  useEffect(() => {
    if (!scanning) return undefined;

    const scanner = new Html5QrcodeScanner(
      'public-qr-reader',
      { fps: 10, qrbox: { width: 240, height: 240 } },
      false
    );
    scannerRef.current = scanner;

    scanner.render(
      (decodedText) => {
        const extracted = extractOrderCode(decodedText);
        scanner.clear().catch(() => {});
        scannerRef.current = null;
        setScanning(false);
        if (extracted) {
          setInputCode(extracted);
          navigate(`/verify/${encodeURIComponent(extracted)}`);
        }
      },
      () => {}
    );

    return () => {
      if (scannerRef.current) {
        scannerRef.current.clear().catch(() => {});
        scannerRef.current = null;
      }
    };
  }, [scanning, navigate]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = inputCode.trim();
    if (!trimmed) return;
    if (trimmed === paramOrderCode) {
      verifyOrder(trimmed);
    } else {
      navigate(`/verify/${encodeURIComponent(trimmed)}`);
    }
  };

  const data = result?.data;
  const temp = data?.temperature_history;
  const chain = data?.chain_of_custody;
  const order = data?.order;
  const blockchain = data?.blockchain;

  const timelineSteps = order
    ? [
        {
          label: 'Order Recorded',
          timestamp: order.created_at,
          done: Boolean(order.created_at),
        },
        {
          label: 'Dispatched',
          timestamp: order.dispatch_timestamp,
          done: Boolean(order.dispatch_timestamp) || ['DISPATCHED', 'DELIVERED', 'DISPUTED'].includes(order.status),
        },
        {
          label: order.status === 'DISPUTED' ? 'Delivered (Disputed)' : 'Delivered',
          timestamp: order.delivery_timestamp,
          done: Boolean(order.delivery_timestamp) || ['DELIVERED', 'DISPUTED'].includes(order.status),
          isDisputed: order.status === 'DISPUTED',
        },
      ]
    : [];

  return (
    <PublicHeader>
      <div className="space-y-6">
        <section className="bg-white rounded-xl shadow-sm border border-gray-200 p-5 sm:p-6">
          <h1 className="text-2xl font-bold text-navy">Verify Medicine Order</h1>
          <p className="text-sm text-gray-600 mt-1">
            Enter an order code or scan the TradeChain QR code on the package to check authenticity,
            cold-chain compliance, and blockchain proof.
          </p>

          <form onSubmit={handleSubmit} className="mt-4 flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <MagnifyingGlassIcon className="h-5 w-5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={inputCode}
                onChange={(e) => setInputCode(e.target.value)}
                placeholder="Enter order code (e.g. TC-123456)"
                className="w-full pl-10 pr-3 py-2.5 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={loading || !inputCode.trim()}
                className="flex-1 sm:flex-none px-5 py-2.5 bg-teal text-white font-semibold rounded-lg hover:bg-opacity-90 disabled:opacity-50"
              >
                {loading ? 'Checking...' : 'Verify'}
              </button>
              <button
                type="button"
                onClick={() => setScanning((prev) => !prev)}
                className="flex items-center justify-center gap-1.5 px-4 py-2.5 border border-navy text-navy font-semibold rounded-lg hover:bg-gray-50"
              >
                <QrCodeIcon className="h-5 w-5" />
                <span>{scanning ? 'Close' : 'Scan QR'}</span>
              </button>
            </div>
          </form>

          {scanning && (
            <div className="mt-5 p-4 bg-light rounded-lg border border-gray-200">
              <div id="public-qr-reader" className="w-full max-w-sm mx-auto overflow-hidden rounded" />
            </div>
          )}
        </section>

        {result?.state === 'confirmed' && (
          <div className="rounded-xl border-2 border-mint bg-emerald-50 p-4 sm:p-5 flex items-start gap-3">
            <CheckCircleIcon className="h-7 w-7 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-lg font-bold text-emerald-900">
                Verified: recorded on blockchain
              </h2>
              <p className="text-sm text-emerald-800 mt-0.5">
                This order is authentic and its record is confirmed on the Sepolia blockchain.
              </p>
            </div>
          </div>
        )}

        {result?.state === 'pending' && (
          <div className="rounded-xl border-2 border-warning bg-amber-50 p-4 sm:p-5 flex items-start gap-3">
            <ClockIcon className="h-7 w-7 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-lg font-bold text-amber-900">
                Recorded, awaiting blockchain confirmation
              </h2>
              <p className="text-sm text-amber-800 mt-0.5">
                This order is recorded in TradeChain, and its blockchain confirmation is currently{' '}
                <span className="font-semibold">{blockchain?.status || 'PENDING'}</span>.
              </p>
            </div>
          </div>
        )}

        {result?.state === 'not_found' && (
          <div className="rounded-xl border-2 border-danger bg-red-50 p-4 sm:p-5 flex items-start gap-3">
            <ExclamationTriangleIcon className="h-7 w-7 text-danger shrink-0 mt-0.5" />
            <div>
              <h2 className="text-lg font-bold text-red-900">
                Not found: could not verify this order, treat as suspect
              </h2>
              <p className="text-sm text-red-800 mt-0.5">
                No matching verified record was found. Do not dispense or accept this package without
                further investigation.
              </p>
            </div>
          </div>
        )}

        {result?.state === 'error' && (
          <div className="rounded-xl border border-gray-300 bg-white p-4 text-sm text-gray-700">
            Unable to complete verification right now. Please try again.
          </div>
        )}

        {data && (
          <div className="space-y-6">
            {/* Order Summary & Parties */}
            <section className="bg-white rounded-xl shadow-sm border border-gray-200 p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-4">
                <div>
                  <p className="text-xs uppercase tracking-wider text-gray-500">Order Code</p>
                  <p className="text-xl font-bold text-navy">{order.order_code}</p>
                  {order.bill_number && (
                    <p className="text-xs text-gray-500 mt-0.5">Bill Ref: {order.bill_number}</p>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs px-2.5 py-1 rounded-full bg-gray-100 text-gray-700 font-medium">
                    Disputes: {data.dispute_count ?? 0}
                  </span>
                  <StatusBadge status={order.status} />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-lg bg-light border border-gray-200">
                  <p className="text-xs uppercase tracking-wider text-gray-500">From Party</p>
                  <p className="text-base font-bold text-navy mt-1">
                    {chain?.from_name || 'Unknown'}
                  </p>
                  {chain?.from_role && (
                    <span className="inline-block mt-1 text-xs font-semibold px-2 py-0.5 rounded bg-navy text-white">
                      {chain.from_role}
                    </span>
                  )}
                </div>
                <div className="p-4 rounded-lg bg-light border border-gray-200">
                  <p className="text-xs uppercase tracking-wider text-gray-500">To Party</p>
                  <p className="text-base font-bold text-navy mt-1">
                    {chain?.to_name || 'Unknown'}
                  </p>
                  {chain?.to_role && (
                    <span className="inline-block mt-1 text-xs font-semibold px-2 py-0.5 rounded bg-teal text-white">
                      {chain.to_role}
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-gray-500">Dispatch Timestamp</p>
                  <p className="font-semibold text-navy">{formatDateTime(order.dispatch_timestamp)}</p>
                </div>
                <div>
                  <p className="text-gray-500">Delivery Timestamp</p>
                  <p className="font-semibold text-navy">{formatDateTime(order.delivery_timestamp)}</p>
                </div>
              </div>
            </section>

            {/* Journey Timeline */}
            <section className="bg-white rounded-xl shadow-sm border border-gray-200 p-5 sm:p-6">
              <h3 className="text-lg font-bold text-navy mb-4">Journey Timeline</h3>
              <ol className="relative border-l-2 border-gray-200 ml-3 space-y-5">
                {timelineSteps.map((step) => (
                  <li key={step.label} className="ml-6">
                    <span
                      className={`absolute -left-2.5 flex h-5 w-5 items-center justify-center rounded-full ring-4 ring-white ${
                        step.isDisputed
                          ? 'bg-danger'
                          : step.done
                          ? 'bg-mint'
                          : 'bg-gray-300'
                      }`}
                    />
                    <p className="font-semibold text-navy">{step.label}</p>
                    <p className="text-xs text-gray-500 mt-0.5">{formatDateTime(step.timestamp)}</p>
                  </li>
                ))}
              </ol>
            </section>

            {/* Cold-Chain Result */}
            <section className="bg-white rounded-xl shadow-sm border border-gray-200 p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h3 className="text-lg font-bold text-navy">Cold-Chain Compliance</h3>
                {temp?.requires_cold_chain ? (
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-bold ${
                      temp.breached
                        ? 'bg-red-100 text-danger border border-danger'
                        : 'bg-emerald-100 text-emerald-800 border border-mint'
                    }`}
                  >
                    {temp.breached ? 'BREACHED' : 'WITHIN LIMIT'}
                  </span>
                ) : (
                  <span className="px-3 py-1 rounded-full text-xs font-medium bg-gray-100 text-gray-600">
                    Standard Storage
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                <div className="p-3.5 rounded-lg bg-light border border-gray-200">
                  <p className="text-gray-500">Max Allowed Temp</p>
                  <p className="text-lg font-bold text-cold-blue mt-0.5">
                    {temp?.max_temp_celsius !== null && temp?.max_temp_celsius !== undefined
                      ? `${temp.max_temp_celsius}°C`
                      : 'N/A'}
                  </p>
                </div>
                <div className="p-3.5 rounded-lg bg-light border border-gray-200">
                  <p className="text-gray-500">Dispatch Temp</p>
                  <p className="text-lg font-bold text-navy mt-0.5">
                    {temp?.dispatch !== null && temp?.dispatch !== undefined
                      ? `${temp.dispatch}°C`
                      : 'Not recorded'}
                  </p>
                </div>
                <div className="p-3.5 rounded-lg bg-light border border-gray-200">
                  <p className="text-gray-500">Receipt Temp</p>
                  <p className="text-lg font-bold text-navy mt-0.5">
                    {temp?.receipt !== null && temp?.receipt !== undefined
                      ? `${temp.receipt}°C`
                      : 'Not recorded'}
                  </p>
                </div>
              </div>
            </section>

            {/* Order Items */}
            {data.items && data.items.length > 0 && (
              <section className="bg-white rounded-xl shadow-sm border border-gray-200 p-5 sm:p-6">
                <h3 className="text-lg font-bold text-navy mb-4">Medicines in Order</h3>
                <div className="space-y-3">
                  {data.items.map((item, idx) => (
                    <div
                      key={`${item.material_sap_code}-${item.batch_number || idx}`}
                      className="p-4 rounded-lg border border-gray-200 bg-light flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                    >
                      <div>
                        <p className="font-bold text-navy">{item.drug_name}</p>
                        <div className="flex flex-wrap items-center gap-3 text-xs text-gray-600 mt-1">
                          {item.batch_number && (
                            <Link
                              to={`/track/${encodeURIComponent(item.batch_number)}`}
                              className="text-teal font-semibold hover:underline"
                            >
                              Batch: {item.batch_number}
                            </Link>
                          )}
                          <span>Dispatched: {item.quantity_dispatched}</span>
                          {item.quantity_received !== null && item.quantity_received !== undefined && (
                            <span>Received: {item.quantity_received}</span>
                          )}
                        </div>
                      </div>
                      {item.expiry_date && (
                        <div className="shrink-0">
                          <ExpiryBadge date={item.expiry_date} />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Blockchain Proof */}
            <section className="bg-white rounded-xl shadow-sm border border-gray-200 p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h3 className="text-lg font-bold text-navy">Blockchain Proof</h3>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                    blockchain?.status === 'CONFIRMED'
                      ? 'bg-emerald-100 text-emerald-800'
                      : blockchain?.status === 'FAILED'
                      ? 'bg-red-100 text-danger'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {blockchain?.status || 'PENDING'}
                </span>
              </div>

              {blockchain?.tx_hash ? (
                <div className="p-3.5 rounded-lg bg-light border border-gray-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <span className="font-mono text-xs sm:text-sm text-navy break-all">
                    {blockchain.tx_hash}
                  </span>
                  <a
                    href={`https://sepolia.etherscan.io/tx/${blockchain.tx_hash}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-sm font-semibold text-teal hover:underline shrink-0"
                  >
                    <span>View on Sepolia Etherscan</span>
                    <ArrowTopRightOnSquareIcon className="h-4 w-4" />
                  </a>
                </div>
              ) : (
                <p className="text-sm text-gray-500">
                  Transaction hash not yet available.
                </p>
              )}
            </section>
          </div>
        )}
      </div>
    </PublicHeader>
  );
}
