import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Eye, Layers, Loader2, Printer, Search, Truck } from 'lucide-react';
import api from '../api/client';
import StatusBadge from '../components/StatusBadge';
import ProjectTrackingBar, { getProjectTracking } from '../components/ProjectTrackingBar';
import { openQuotationPdf } from '../utils/quotationPdf';

const STAGE_FILTERS = [
  { key: 'ALL', label: 'All Projects' },
  { key: 'M01_M03', label: 'M01–M03 Sales & Pay', range: [1, 3] },
  { key: 'M04_M07', label: 'M04–M07 Prep & Review', range: [4, 7] },
  { key: 'M08_M09', label: 'M08–M09 Prod & QC', range: [8, 9] },
  { key: 'M10_M11', label: 'M10–M11 Final Pay & Dispatch', range: [10, 11] },
  { key: 'M12_M13', label: 'M12–M13 Delivery', range: [12, 13] },
  { key: 'DONE', label: 'Completed' },
];

export default function OrderTrackingPage() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filterKey, setFilterKey] = useState('ALL');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/orders');
      setOrders(res.data || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load live project tracking');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const enriched = useMemo(
    () => orders.map((order) => ({ order, tracking: getProjectTracking(order, order.jobSummary) })),
    [orders]
  );

  const stats = useMemo(() => {
    const total = enriched.length;
    const completed = enriched.filter((x) => x.tracking.isCompleted).length;
    const inProd = enriched.filter((x) => !x.tracking.isCompleted && x.tracking.currentStage >= 8 && x.tracking.currentStage <= 9).length;
    const inDelivery = enriched.filter((x) => !x.tracking.isCompleted && x.tracking.currentStage >= 12).length;
    const attention = enriched.filter((x) => ['hold', 'returned', 'rejected'].includes(x.tracking.state)).length;
    return { total, completed, inProd, inDelivery, attention };
  }, [enriched]);

  const filtered = useMemo(() => {
    const fDef = STAGE_FILTERS.find((f) => f.key === filterKey);
    const q = search.trim().toLowerCase();
    return enriched.filter(({ order, tracking }) => {
      if (filterKey === 'DONE' && !tracking.isCompleted) return false;
      if (fDef?.range) {
        if (tracking.isCompleted) return false;
        if (tracking.currentStage < fDef.range[0] || tracking.currentStage > fDef.range[1]) {
          return false;
        }
      }
      if (!q) return true;
      return (
        (order.orderId || 'draft').toLowerCase().includes(q) ||
        (tracking.jobId || '').toLowerCase().includes(q) ||
        (order.customer?.name || '').toLowerCase().includes(q) ||
        (order.customer?.mobile || '').toLowerCase().includes(q)
      );
    });
  }, [enriched, filterKey, search]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-woodcraft-green">
            M01 → M13 Real-Time Pipeline
          </span>
          <h1 className="text-xl font-extrabold text-woodcraft-navy">
            Live Order &amp; Project Tracking
          </h1>
          <p className="text-xs text-slate-500">
            Track every furniture project across all 13 modules from registration to delivery &amp; installation.
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            placeholder="Search Order ID, Job ID, customer..."
            className="input-field pl-8 text-xs"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="card p-3.5">
          <p className="text-[10px] font-bold uppercase text-slate-500">Total Projects</p>
          <p className="mt-1 text-xl font-extrabold text-woodcraft-navy">{stats.total}</p>
        </div>
        <div className="card p-3.5">
          <p className="text-[10px] font-bold uppercase text-blue-600">Prod &amp; QC (M08–M09)</p>
          <p className="mt-1 flex items-center gap-1.5 text-xl font-extrabold text-blue-700">
            <Layers className="h-4 w-4" /> {stats.inProd}
          </p>
        </div>
        <div className="card p-3.5">
          <p className="text-[10px] font-bold uppercase text-indigo-600">Delivery (M12–M13)</p>
          <p className="mt-1 flex items-center gap-1.5 text-xl font-extrabold text-indigo-700">
            <Truck className="h-4 w-4" /> {stats.inDelivery}
          </p>
        </div>
        <div className="card p-3.5">
          <p className="text-[10px] font-bold uppercase text-amber-600">Hold / Returned</p>
          <p className="mt-1 text-xl font-extrabold text-amber-700">{stats.attention}</p>
        </div>
        <div className="card p-3.5">
          <p className="text-[10px] font-bold uppercase text-emerald-600">Completed</p>
          <p className="mt-1 flex items-center gap-1.5 text-xl font-extrabold text-emerald-700">
            <CheckCircle2 className="h-4 w-4" /> {stats.completed}
          </p>
        </div>
      </div>

      {/* Stage Filter Pills */}
      <div className="flex flex-wrap gap-1.5">
        {STAGE_FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setFilterKey(f.key)}
            className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
              filterKey === f.key
                ? 'border-woodcraft-green bg-woodcraft-green text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:border-woodcraft-green'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          <span>{error}</span>
          <button type="button" onClick={load} className="font-bold underline">
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="card flex items-center justify-center gap-2 py-16 text-xs text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading project tracker...
        </div>
      ) : filtered.length === 0 ? (
        <div className="card py-14 text-center text-xs text-slate-400">
          No projects match this tracking filter.
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map(({ order, tracking }) => (
            <div key={order._id} className="card space-y-3 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-extrabold text-woodcraft-navy">
                      {order.orderId || 'Draft Order'}
                    </span>
                    {tracking.jobId && (
                      <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                        {tracking.jobId}
                      </span>
                    )}
                    <StatusBadge status={tracking.statusLabel} />
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    <strong>{order.customer?.name || '—'}</strong>
                    {order.customer?.mobile ? ` • ${order.customer.mobile}` : ''} • ₹
                    {(order.orderValue || 0).toLocaleString('en-IN')}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      openQuotationPdf({
                        quotationNumber: order.quotation?.quotationNumber,
                        orderId: order.orderId,
                        issuedAt: order.quotation?.issuedAt || order.createdAt,
                        validUntil: order.quotation?.validUntil,
                        customer: order.customer || {},
                        deliveryAddress: order.deliveryAddress,
                        requiredDeliveryDate: order.requiredDeliveryDate,
                        items: order.items || [],
                        discountPercent: order.quotation?.discountPercent ?? 0,
                        taxPercent: order.quotation?.taxPercent ?? 18,
                        deliveryCharges: order.quotation?.deliveryCharges ?? 0,
                        advancePercent:
                          order.quotation?.advancePercent ?? order.requiredAdvancePercent ?? 40,
                        fallbackOrderValue: order.orderValue || 0,
                        terms: order.quotation?.terms || undefined,
                        preparedBy: order.createdBy?.name || 'Sales Executive',
                      })
                    }
                    className="btn-secondary px-2.5 py-1 text-[11px]"
                  >
                    <Printer className="h-3 w-3 text-woodcraft-green" />
                    Quotation
                  </button>
                  <Link
                    to={`/app/orders/${order._id}`}
                    className="btn-secondary px-2.5 py-1 text-[11px]"
                  >
                    <Eye className="h-3 w-3" /> Order
                  </Link>
                  {order.jobSummary?._id && (
                    <Link
                      to={`/app/jobs/${order.jobSummary._id}`}
                      className="btn-primary px-2.5 py-1 text-[11px]"
                    >
                      Job Trail
                    </Link>
                  )}
                </div>
              </div>

              <ProjectTrackingBar order={order} job={order.jobSummary} showHeader={false} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
