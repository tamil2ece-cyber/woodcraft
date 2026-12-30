import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Loader2, RefreshCw } from 'lucide-react';
import api from '../api/client';
import StatusBadge from '../components/StatusBadge';

export default function ReportsPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('jobs');

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/dashboard/reports');
      setData(res.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load reports data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center gap-2 p-10 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin text-woodcraft-green" /> Loading reports...
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center space-y-3">
        <AlertCircle className="mx-auto h-6 w-6 text-rose-600" />
        <p className="text-sm font-bold text-rose-800">{error}</p>
        <button type="button" onClick={loadReports} className="btn-primary mx-auto text-xs">
          <RefreshCw className="h-3.5 w-3.5" /> Retry
        </button>
      </div>
    );
  }

  const jobs = data?.jobs || [];
  const orders = data?.orders || [];
  const payments = data?.payments || [];
  const inventory = data?.inventory || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-woodcraft-navy">Reports &amp; Analytics</h1>
          <p className="text-xs text-slate-500">Orders, Jobs, Payments, and Raw Material Inventory reports</p>
        </div>
        <button type="button" onClick={loadReports} className="btn-secondary text-xs">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700">
          {error}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {[
          { id: 'jobs', label: `Job ID Tracking (${jobs.length})` },
          { id: 'orders', label: `Customer Orders (${orders.length})` },
          { id: 'payments', label: `Payments (${payments.length})` },
          { id: 'inventory', label: `Inventory Stock (${inventory.length})` },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`rounded-lg px-4 py-2 text-xs font-semibold ${
              tab === t.id ? 'bg-woodcraft-green text-white' : 'border border-slate-200 bg-white text-slate-600'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="card overflow-x-auto p-0">
        {tab === 'jobs' && (
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-woodcraft-surface text-[11px] uppercase text-slate-600">
              <tr>
                <th className="px-4 py-3">Job ID</th>
                <th className="px-4 py-3">Order ID</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Current Module</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Team Leader</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {jobs.map((j) => (
                <tr key={j._id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-bold text-woodcraft-green">
                    <Link to={`/app/jobs/${j._id}`} className="hover:underline">{j.jobId}</Link>
                  </td>
                  <td className="px-4 py-3 font-semibold">{j.order?.orderId}</td>
                  <td className="px-4 py-3">{j.order?.customer?.name}</td>
                  <td className="px-4 py-3">Module {j.currentModule}</td>
                  <td className="px-4 py-3"><StatusBadge status={j.overallStatus} /></td>
                  <td className="px-4 py-3">{j.projectReview?.assignedTeamLeader?.name || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === 'orders' && (
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-woodcraft-surface text-[11px] uppercase text-slate-600">
              <tr>
                <th className="px-4 py-3">Order ID</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Order Value</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orders.map((o) => (
                <tr key={o._id}>
                  <td className="px-4 py-3 font-bold text-woodcraft-navy">{o.orderId || 'Draft'}</td>
                  <td className="px-4 py-3">{o.customer?.name}</td>
                  <td className="px-4 py-3">₹{(o.orderValue || 0).toLocaleString('en-IN')}</td>
                  <td className="px-4 py-3"><StatusBadge status={o.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === 'payments' && (
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-woodcraft-surface text-[11px] uppercase text-slate-600">
              <tr>
                <th className="px-4 py-3">Order ID</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Method</th>
                <th className="px-4 py-3">Ref</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {payments.map((p) => (
                <tr key={p._id}>
                  <td className="px-4 py-3 font-bold">{p.order?.orderId}</td>
                  <td className="px-4 py-3">{p.paymentType}</td>
                  <td className="px-4 py-3 font-bold text-woodcraft-green">₹{(p.amount || 0).toLocaleString('en-IN')}</td>
                  <td className="px-4 py-3">{p.paymentMethod}</td>
                  <td className="px-4 py-3">{p.transactionReference || '—'}</td>
                  <td className="px-4 py-3"><StatusBadge status={p.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === 'inventory' && (
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-woodcraft-surface text-[11px] uppercase text-slate-600">
              <tr>
                <th className="px-4 py-3">Material</th>
                <th className="px-4 py-3">SKU</th>
                <th className="px-4 py-3">Available Qty</th>
                <th className="px-4 py-3">Reorder Level</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {inventory.map((i) => (
                <tr key={i._id}>
                  <td className="px-4 py-3 font-bold">{i.materialName}</td>
                  <td className="px-4 py-3">{i.sku}</td>
                  <td className="px-4 py-3 font-semibold">{i.availableQty} {i.unit}</td>
                  <td className="px-4 py-3">{i.reorderLevel} {i.unit}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={i.availableQty <= i.reorderLevel ? 'Low Stock' : 'Available'} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
