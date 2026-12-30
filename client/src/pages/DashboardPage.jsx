import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Hammer,
  IndianRupee,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import ProjectTrackingBar from '../components/ProjectTrackingBar';

export default function DashboardPage() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const loadSummary = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      const res = await api.get('/dashboard/summary');
      setData(res.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load dashboard data');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadSummary(false);
    const timer = setInterval(() => loadSummary(true), 30000);
    const onFocus = () => loadSummary(true);
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [loadSummary]);

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin text-woodcraft-green" />
        Loading dashboard...
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center space-y-3">
        <AlertCircle className="mx-auto h-6 w-6 text-rose-600" />
        <p className="text-sm font-bold text-rose-800">{error}</p>
        <button
          type="button"
          onClick={() => loadSummary(false)}
          className="btn-primary mx-auto text-xs"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Retry
        </button>
      </div>
    );
  }

  const kpis = data?.kpis || {};
  const recentOrders = data?.recentOrders || [];
  const recentJobs = data?.recentJobs || [];

  const cards = [
    { label: 'Total Orders', value: kpis.totalOrders ?? 0, icon: ClipboardList, color: 'text-woodcraft-navy bg-slate-100' },
    {
      label: 'Pending Admin Approval (M02)',
      value: kpis.pendingApprovals ?? 0,
      icon: CheckCircle2,
      color: 'text-amber-700 bg-amber-50',
      to: user?.role === 'admin' ? '/app/approvals' : undefined,
    },
    {
      label: 'Awaiting Advance (M03)',
      value: kpis.approvedAwaitingAdvance ?? 0,
      icon: IndianRupee,
      color: 'text-amber-700 bg-amber-50',
      to: user?.role === 'accounts' ? '/app/payments/advance' : undefined,
    },
    {
      label: 'Awaiting Final Pay (M10)',
      value: kpis.pendingFinalPaymentJobs ?? 0,
      icon: IndianRupee,
      color: 'text-purple-700 bg-purple-50',
      to: user?.role === 'accounts' ? '/app/payments/final' : undefined,
    },
    { label: 'In Production', value: kpis.inProductionJobs ?? 0, icon: Hammer, color: 'text-blue-700 bg-blue-50' },
    { label: 'QC Pending', value: kpis.qcPendingJobs ?? 0, icon: ShieldCheck, color: 'text-purple-700 bg-purple-50' },
    { label: 'Ready / Out for Delivery', value: kpis.readyForDeliveryJobs ?? 0, icon: Truck, color: 'text-emerald-700 bg-emerald-50' },
    { label: 'Completed Jobs', value: kpis.completedJobs ?? 0, icon: CheckCircle2, color: 'text-woodcraft-green bg-emerald-50' },
    { label: 'Low Stock Materials', value: kpis.lowStockItems ?? 0, icon: AlertTriangle, color: 'text-rose-700 bg-rose-50' },
    {
      label: 'Total Payments Verified',
      value: `₹${(kpis.totalCollected || 0).toLocaleString('en-IN')}`,
      icon: IndianRupee,
      color: 'text-woodcraft-green bg-emerald-50',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-extrabold text-woodcraft-navy">
            Welcome back, {user?.name}
          </h1>
          <p className="text-xs text-slate-500">
            Role: <span className="font-semibold text-woodcraft-green">{user?.roleLabel}</span> • Department: {user?.department}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={refreshing}
            onClick={() => loadSummary(true)}
            className="btn-secondary text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          {['sales_executive', 'admin'].includes(user?.role) && (
            <Link to="/app/orders/new" className="btn-primary text-xs">
              + New Customer Order (M01)
            </Link>
          )}
        </div>
      </div>

      {error && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          <span>{error}</span>
          <button type="button" onClick={() => loadSummary(true)} className="font-bold underline">
            Retry
          </button>
        </div>
      )}

      {/* KPI Grid */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        {cards.map((c) => {
          const Icon = c.icon;
          const body = (
            <div className={`card flex h-full items-center gap-3.5 p-4 ${c.to ? 'transition hover:border-woodcraft-green hover:shadow-md' : ''}`}>
              <div className={`flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl ${c.color}`}>
                <Icon className="h-5 w-5" />
              </div>
              <div>
                <p className="text-[11px] font-medium text-slate-500">{c.label}</p>
                <p className="text-lg font-extrabold text-woodcraft-navy">{c.value}</p>
              </div>
            </div>
          );
          return c.to ? (
            <Link key={c.label} to={c.to}>
              {body}
            </Link>
          ) : (
            <div key={c.label}>{body}</div>
          );
        })}
      </div>

      {/* Recent Orders & Jobs */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-woodcraft-navy">Recent Customer Orders</h2>
            <Link to="/app/orders" className="inline-flex items-center gap-1 text-xs font-semibold text-woodcraft-green hover:underline">
              View All <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {recentOrders.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">No orders yet</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentOrders.map((o) => (
                <div key={o._id} className="space-y-1.5 py-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-woodcraft-navy">{o.orderId || 'Draft Order'}</p>
                      <p className="text-slate-500">
                        {o.customer?.name} • {o.items?.[0]?.name || 'Custom Furniture'}
                      </p>
                    </div>
                    <StatusBadge status={o.status} />
                  </div>
                  <ProjectTrackingBar order={o} job={o.jobSummary} compact />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-woodcraft-navy">Active Production &amp; Delivery Jobs</h2>
            <Link to="/app/reports" className="inline-flex items-center gap-1 text-xs font-semibold text-woodcraft-green hover:underline">
              Job Reports <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {recentJobs.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">No jobs yet</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentJobs.map((j) => (
                <Link
                  key={j._id}
                  to={`/app/jobs/${j._id}`}
                  className="block space-y-1.5 rounded-lg px-2 py-2.5 text-xs hover:bg-slate-50"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-woodcraft-navy">
                        {j.jobId} <span className="font-normal text-slate-400">({j.order?.orderId})</span>
                      </p>
                      <p className="text-slate-500">
                        {j.order?.customer?.name} • Module {j.currentModule}
                      </p>
                    </div>
                    <StatusBadge status={j.overallStatus} />
                  </div>
                  <ProjectTrackingBar order={j.order} job={j} compact />
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
