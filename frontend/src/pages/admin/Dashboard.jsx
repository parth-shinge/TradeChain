import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApi } from '../../hooks/useApi';
import StatsCard from '../../components/StatsCard';
import StatusBadge from '../../components/StatusBadge';
import DataTable from '../../components/DataTable';
import ColdChainAlert from '../../components/ColdChainAlert';
import { BuildingOfficeIcon, TruckIcon, MapPinIcon, ShieldExclamationIcon, ExclamationTriangleIcon, SparklesIcon } from '@heroicons/react/24/outline';
import { formatCurrency } from '../../utils/formatCurrency';

const SEVERITY_BADGE_CLASSES = {
  HIGH: 'bg-red-100 text-red-800 border-red-200',
  MEDIUM: 'bg-amber-100 text-amber-800 border-amber-200',
  LOW: 'bg-blue-100 text-blue-800 border-blue-200',
};

export default function Dashboard() {
  const api = useApi();
  const [stats, setStats] = useState(null);
  const [orders, setOrders] = useState([]);
  const [coldChainViolations, setColdChainViolations] = useState([]);
  const [aiAlerts, setAiAlerts] = useState(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');

  useEffect(() => {
    api.get('/analytics/overview').then(res => setStats(res.data)).catch(console.error);
    api.get('/orders?limit=10').then(res => setOrders(res.data)).catch(console.error);
    // Ideally an endpoint for specific violations exists, using placeholder data or fetch
    api.get('/orders?status=DISPUTED').then(res => setColdChainViolations(res.data.filter(o => o.temperature_at_receipt > 8))).catch(console.error);
  }, []);

  const handleRunAiAnalysis = async () => {
    setAiLoading(true);
    setAiError('');
    try {
      const res = await api.post('/claude/anomaly', {});
      setAiAlerts(Array.isArray(res.data?.alerts) ? res.data.alerts : []);
    } catch (err) {
      setAiError(err.response?.data?.error || 'Failed to run AI analysis');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-navy">Admin Dashboard</h1>
      
      {/* Stats Row */}
      <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
        <StatsCard icon={BuildingOfficeIcon} label="Total Pharmacies" value="25" />
        <StatsCard icon={TruckIcon} label="Total Orders" value={stats?.total_orders || 0} />
        <StatsCard icon={MapPinIcon} label="In-Transit" value={orders.filter(o => o.status === 'DISPATCHED').length} />
        <StatsCard icon={ShieldExclamationIcon} label="Open Disputes" value={stats?.total_disputed || 0} />
        <StatsCard icon={ExclamationTriangleIcon} label="Cold Chain Alerts" value={stats?.cold_chain_violations_count || 0} trend="Up" trendUp={false} />
      </div>

      {/* Order Pipeline */}
      <div className="bg-white p-6 rounded-lg shadow">
        <h2 className="text-lg font-semibold mb-4 text-navy">Order Pipeline</h2>
        <div className="flex items-center justify-between text-center px-8">
          <div className="flex flex-col"><div className="w-12 h-12 bg-navy text-white rounded-full flex items-center justify-center font-bold mx-auto mb-2">HQ</div><span className="text-sm">Factory</span></div>
          <div className="h-1 flex-1 bg-gray-200 mx-4"></div>
          <div className="flex flex-col"><div className="w-12 h-12 bg-teal text-white rounded-full flex items-center justify-center font-bold mx-auto mb-2">2</div><span className="text-sm">CFA</span></div>
          <div className="h-1 flex-1 bg-gray-200 mx-4"></div>
          <div className="flex flex-col"><div className="w-12 h-12 bg-teal text-white rounded-full flex items-center justify-center font-bold mx-auto mb-2">3</div><span className="text-sm">Distributor</span></div>
          <div className="h-1 flex-1 bg-gray-200 mx-4"></div>
          <div className="flex flex-col"><div className="w-12 h-12 bg-teal text-white rounded-full flex items-center justify-center font-bold mx-auto mb-2">5</div><span className="text-sm">Stockist</span></div>
          <div className="h-1 flex-1 bg-gray-200 mx-4"></div>
          <div className="flex flex-col"><div className="w-12 h-12 bg-teal text-white rounded-full flex items-center justify-center font-bold mx-auto mb-2">15</div><span className="text-sm">Pharmacy</span></div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          {coldChainViolations.map((v, i) => (
            <ColdChainAlert key={i} drugName="Vaccine" temp={v.temperature_at_receipt} threshold={8} />
          ))}
          
          <div className="bg-white p-6 rounded-lg shadow">
            <h2 className="text-lg font-semibold mb-4 text-navy">Recent Orders</h2>
            <DataTable 
              columns={[
                { header: 'Order Code', accessor: 'order_code' },
                { header: 'From', accessor: 'from_sap_code' },
                { header: 'To', accessor: 'to_sap_code' },
                { header: 'Amount', cell: (row) => formatCurrency(row.total_amount) },
                { header: 'Status', cell: (row) => <StatusBadge status={row.status} /> }
              ]} 
              data={orders} 
            />
          </div>
        </div>
        
        <div className="bg-white p-6 rounded-lg shadow flex flex-col">
          <div className="flex items-center justify-between gap-3 mb-4">
            <h2 className="text-lg font-semibold text-navy flex items-center gap-2">
              <SparklesIcon className="w-5 h-5 text-teal" />
              Claude AI Alerts
            </h2>
            <button
              type="button"
              onClick={handleRunAiAnalysis}
              disabled={aiLoading}
              className="px-3 py-1.5 text-sm font-medium rounded-md bg-navy text-white hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition cursor-pointer"
            >
              {aiLoading ? 'Analyzing...' : 'Run AI analysis'}
            </button>
          </div>

          {aiError && (
            <div className="mb-3 p-3 rounded border border-red-200 bg-red-50 text-red-700 text-sm">
              {aiError}
            </div>
          )}

          {aiLoading ? (
            <div className="bg-light rounded p-6 text-sm text-gray-600 text-center border border-dashed border-gray-300 flex items-center justify-center gap-2">
              <span className="inline-block w-4 h-4 border-2 border-navy border-t-transparent rounded-full animate-spin" />
              Running anomaly analysis...
            </div>
          ) : aiAlerts === null ? (
            <div className="bg-light rounded p-4 text-sm text-gray-500 italic text-center h-48 flex items-center justify-center border border-dashed border-gray-300">
              Click "Run AI analysis" to scan supply chain data for anomalies.
            </div>
          ) : aiAlerts.length === 0 ? (
            <div className="bg-light rounded p-4 text-sm text-gray-600 text-center border border-dashed border-gray-300">
              No anomalies detected.
            </div>
          ) : (
            <div className="space-y-3 max-h-[32rem] overflow-y-auto pr-1">
              {aiAlerts.map((alert, idx) => (
                <div key={idx} className="border border-gray-200 rounded-lg p-3.5 bg-gray-50/60 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold text-navy leading-snug">{alert.title}</h3>
                    <span
                      className={`shrink-0 text-xs font-semibold px-2 py-0.5 rounded border ${
                        SEVERITY_BADGE_CLASSES[alert.severity] || 'bg-gray-100 text-gray-800 border-gray-200'
                      }`}
                    >
                      {alert.severity}
                    </span>
                  </div>
                  <p className="text-xs text-gray-700 leading-relaxed">{alert.explanation}</p>
                  {Array.isArray(alert.order_codes) && alert.order_codes.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {alert.order_codes.map((code) => (
                        <Link
                          key={code}
                          to={`/orders/${encodeURIComponent(code)}`}
                          className="text-xs font-mono px-2 py-0.5 rounded bg-white border border-gray-300 text-teal hover:border-teal hover:underline"
                        >
                          {code}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}