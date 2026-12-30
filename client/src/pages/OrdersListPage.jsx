import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Edit3, Eye } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import ProjectTrackingBar from '../components/ProjectTrackingBar';

const STATUS_TABS = [
  { key: 'ALL', label: 'All Orders' },
  { key: 'Draft', label: 'Draft' },
  { key: 'Submitted', label: 'Pending Admin Approval' },
  { key: 'Approved', label: 'Approved' },
  { key: 'Returned for Correction', label: 'Returned' },
  { key: 'Rejected', label: 'Rejected' },
  { key: 'In Production', label: 'In Production' },
  { key: 'Completed', label: 'Completed' },
];

export default function OrdersListPage() {
  const { user } = useAuth();
  const [orders, setOrders] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [error, setError] = useState('');

  const canCreate = ['sales_executive', 'admin'].includes(user?.role);

  useEffect(() => {
    Promise.all([api.get('/orders'), api.get('/jobs')])
      .then(([oRes, jRes]) => {
        setOrders(oRes.data || []);
        setJobs(jRes.data || []);
      })
      .catch((err) => {
        setError(err.response?.data?.message || 'Failed to load orders');
      });
  }, []);

  const jobByOrder = {};
  for (const j of jobs) {
    const orderKey = j.order?._id || j.order;
    if (orderKey) jobByOrder[orderKey] = j;
  }

  const filtered = orders.filter((o) => {
    if (statusFilter !== 'ALL') {
      if (statusFilter === 'Submitted' && !['Submitted', 'Under Review'].includes(o.status)) {
        return false;
      }
      if (statusFilter !== 'Submitted' && o.status !== statusFilter) {
        return false;
      }
    }
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      (o.orderId || 'draft').toLowerCase().includes(q) ||
      (o.customer?.name || '').toLowerCase().includes(q) ||
      (o.customer?.mobile || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-extrabold text-woodcraft-navy">
            {user?.role === 'sales_executive' ? 'My Customer Orders' : 'All Customer Orders'}
          </h1>
          <p className="text-xs text-slate-500">
            Track orders from registration through approval and job completion
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            placeholder="Search Order ID, Customer or Mobile..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="input-field w-72"
          />
          {canCreate && (
            <Link to="/app/orders/new" className="btn-primary">+ New Order</Link>
          )}
        </div>
      </div>

      {/* Status Filter Tabs */}
      <div className="flex flex-wrap gap-1.5">
        {STATUS_TABS.map((tab) => {
          const count =
            tab.key === 'ALL'
              ? orders.length
              : orders.filter((o) =>
                  tab.key === 'Submitted'
                    ? ['Submitted', 'Under Review'].includes(o.status)
                    : o.status === tab.key
                ).length;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                statusFilter === tab.key
                  ? 'border-woodcraft-green bg-woodcraft-green text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-woodcraft-green'
              }`}
            >
              {tab.label} ({count})
            </button>
          );
        })}
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700">
          {error}
        </div>
      )}

      <div className="card overflow-x-auto p-0">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-woodcraft-surface text-[11px] uppercase text-slate-600">
            <tr>
              <th className="px-4 py-3">Order ID</th>
              <th className="px-4 py-3">Customer</th>
              <th className="px-4 py-3">Furniture Item(s)</th>
              <th className="px-4 py-3">Order Value</th>
              <th className="px-4 py-3">Order Status</th>
              <th className="px-4 py-3 min-w-[200px]">Live Tracking (M01–M13)</th>
              <th className="px-4 py-3">Linked Job ID</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-xs text-slate-400">
                  No orders match the current filter.
                </td>
              </tr>
            ) : (
              filtered.map((o) => {
                const job = jobByOrder[o._id];
                const canEdit =
                  canCreate && ['Draft', 'Returned for Correction'].includes(o.status);
                return (
                  <tr key={o._id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-bold text-woodcraft-navy">
                      <Link to={`/app/orders/${o._id}`} className="hover:text-woodcraft-green hover:underline">
                        {o.orderId || 'Draft'}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-800">{o.customer?.name || '—'}</p>
                      <p className="text-[11px] text-slate-500">
                        {[o.customer?.mobile, o.customer?.city].filter(Boolean).join(' • ')}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      {!o.items?.length ? (
                        <span className="text-slate-400">Not added yet</span>
                      ) : (
                        o.items.map((it, idx) => (
                          <div key={idx}>
                            {it.name || 'Unnamed'} ({it.quantity} Qty)
                            {it.material ? ` — ${it.material}` : ''}
                          </div>
                        ))
                      )}
                    </td>
                    <td className="px-4 py-3 font-semibold">
                      ₹{(o.orderValue || 0).toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={o.status} />
                    </td>
                    <td className="px-4 py-3">
                      <ProjectTrackingBar order={o} job={job || o.jobSummary} compact />
                    </td>
                    <td className="px-4 py-3">
                      {job ? (
                        <Link to={`/app/jobs/${job._id}`} className="font-bold text-woodcraft-green hover:underline">
                          {job.jobId} (M{String(job.currentModule).padStart(2, '0')})
                        </Link>
                      ) : (
                        <span className="text-slate-400">Not generated</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1.5">
                        <Link
                          to={`/app/orders/${o._id}`}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:border-woodcraft-green hover:text-woodcraft-green"
                        >
                          <Eye className="h-3 w-3" /> View
                        </Link>
                        {canEdit && (
                          <Link
                            to={`/app/orders/${o._id}/edit`}
                            className="inline-flex items-center gap-1 rounded-md bg-woodcraft-green px-2 py-1 text-[11px] font-semibold text-white hover:opacity-90"
                          >
                            <Edit3 className="h-3 w-3" />
                            {o.status === 'Returned for Correction' ? 'Fix' : 'Edit'}
                          </Link>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
