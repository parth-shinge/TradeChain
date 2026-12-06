import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  MagnifyingGlassIcon,
  ExclamationTriangleIcon,
  ArrowTopRightOnSquareIcon,
} from '@heroicons/react/24/outline';
import PublicHeader, { publicApi, formatDateTime } from './PublicHeader';
import ExpiryBadge from '../../components/ExpiryBadge';
import StatusBadge from '../../components/StatusBadge';

export default function TrackBatch() {
  const { batchNumber: paramBatchNumber } = useParams();
  const navigate = useNavigate();

  const [inputBatch, setInputBatch] = useState(paramBatchNumber || '');
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);

  const fetchBatch = useCallback(async (batchNum) => {
    const trimmed = (batchNum || '').trim();
    if (!trimmed) return;
    setLoading(true);
    setError(false);
    try {
      const res = await publicApi.get(`/public/batch/${encodeURIComponent(trimmed)}`);
      setData(res.data);
    } catch {
      setError(true);
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (paramBatchNumber) {
      setInputBatch(paramBatchNumber);
      fetchBatch(paramBatchNumber);
    }
  }, [paramBatchNumber, fetchBatch]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = inputBatch.trim();
    if (!trimmed) return;
    if (trimmed === paramBatchNumber) {
      fetchBatch(trimmed);
    } else {
      navigate(`/track/${encodeURIComponent(trimmed)}`);
    }
  };

  const batch = data?.batch;
  const journey = data?.journey || [];

  return (
    <PublicHeader>
      <div className="space-y-6">
        <section className="bg-white rounded-xl shadow-sm border border-gray-200 p-5 sm:p-6">
          <h1 className="text-2xl font-bold text-navy">Public Batch Tracking</h1>
          <p className="text-sm text-gray-600 mt-1">
            Inspect manufacturing details, expiry, cold-chain requirements, and supply chain journey
            for a medicine batch.
          </p>

          <form onSubmit={handleSubmit} className="mt-4 flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <MagnifyingGlassIcon className="h-5 w-5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={inputBatch}
                onChange={(e) => setInputBatch(e.target.value)}
                placeholder="Enter batch number"
                className="w-full pl-10 pr-3 py-2.5 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal"
              />
            </div>
            <button
              type="submit"
              disabled={loading || !inputBatch.trim()}
              className="px-5 py-2.5 bg-teal text-white font-semibold rounded-lg hover:bg-opacity-90 disabled:opacity-50"
            >
              {loading ? 'Tracking...' : 'Track Batch'}
            </button>
          </form>
        </section>

        {error && (
          <div className="rounded-xl border border-gray-300 bg-white p-4 text-sm text-gray-700">
            Unable to look up batch right now. Please try again.
          </div>
        )}

        {!loading && !error && data && !batch && (
          <div className="rounded-xl border-2 border-danger bg-red-50 p-4 sm:p-5 flex items-start gap-3">
            <ExclamationTriangleIcon className="h-7 w-7 text-danger shrink-0 mt-0.5" />
            <div>
              <h2 className="text-lg font-bold text-red-900">Batch not found</h2>
              <p className="text-sm text-red-800 mt-0.5">
                No batch record matched your query. Verify the batch number printed on the packaging.
              </p>
            </div>
          </div>
        )}

        {batch && (
          <>
            <section className="bg-white rounded-xl shadow-sm border border-gray-200 p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 pb-4">
                <div>
                  <p className="text-xs uppercase tracking-wider text-gray-500">Batch Number</p>
                  <h2 className="text-xl font-bold text-navy">{batch.batch_number}</h2>
                  <p className="text-base font-semibold text-teal mt-0.5">{batch.drug_name}</p>
                </div>
                <ExpiryBadge date={batch.expiry_date} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                <div>
                  <p className="text-gray-500">Category</p>
                  <p className="font-semibold text-navy">{batch.category}</p>
                </div>
                <div>
                  <p className="text-gray-500">Manufacture Date</p>
                  <p className="font-semibold text-navy">
                    {batch.manufacture_date
                      ? new Date(batch.manufacture_date).toLocaleDateString()
                      : 'N/A'}
                  </p>
                </div>
                <div>
                  <p className="text-gray-500">Cold Chain</p>
                  <p
                    className={`font-bold ${
                      batch.requires_cold_chain ? 'text-cold-blue' : 'text-gray-700'
                    }`}
                  >
                    {batch.requires_cold_chain
                      ? `Required (Max ${batch.max_temp_celsius ?? 'N/A'}°C)`
                      : 'Not Required'}
                  </p>
                </div>
              </div>

              {batch.blockchain_tx_hash && (
                <div className="pt-2 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-gray-600 break-all">
                    Batch Tx: {batch.blockchain_tx_hash}
                  </span>
                  <a
                    href={`https://sepolia.etherscan.io/tx/${batch.blockchain_tx_hash}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-teal hover:underline"
                  >
                    <span>Sepolia Etherscan</span>
                    <ArrowTopRightOnSquareIcon className="h-4 w-4" />
                  </a>
                </div>
              )}
            </section>

            <section className="bg-white rounded-xl shadow-sm border border-gray-200 p-5 sm:p-6">
              <h3 className="text-lg font-bold text-navy mb-4">Supply Chain Journey</h3>
              {journey.length === 0 ? (
                <p className="text-sm text-gray-500">No shipments recorded for this batch yet.</p>
              ) : (
                <div className="space-y-4">
                  {journey.map((leg, idx) => (
                    <div
                      key={`${leg.order_code}-${idx}`}
                      className="p-4 rounded-lg border border-gray-200 bg-light space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Link
                          to={`/verify/${encodeURIComponent(leg.order_code)}`}
                          className="font-bold text-teal hover:underline"
                        >
                          {leg.order_code}
                        </Link>
                        <StatusBadge status={leg.status} />
                      </div>

                      <div className="text-sm text-navy">
                        <span className="font-semibold">{leg.from_name || 'Unknown'}</span>
                        {leg.from_role && (
                          <span className="text-xs text-gray-500 ml-1">({leg.from_role})</span>
                        )}
                        <span className="mx-2 text-gray-400">→</span>
                        <span className="font-semibold">{leg.to_name || 'Unknown'}</span>
                        {leg.to_role && (
                          <span className="text-xs text-gray-500 ml-1">({leg.to_role})</span>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-gray-600">
                        <span>Qty Dispatched: {leg.quantity_dispatched}</span>
                        {leg.quantity_received !== null && leg.quantity_received !== undefined && (
                          <span>Qty Received: {leg.quantity_received}</span>
                        )}
                        <span>Created: {formatDateTime(leg.created_at)}</span>
                        {leg.delivery_timestamp && (
                          <span>Delivered: {formatDateTime(leg.delivery_timestamp)}</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </PublicHeader>
  );
}
