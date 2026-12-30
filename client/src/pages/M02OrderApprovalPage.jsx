import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileSearch,
  FileText,
  Inbox,
  PlayCircle,
  RotateCcw,
  Search,
  Send,
  ThumbsUp,
  X,
  XCircle,
} from 'lucide-react';
import api from '../api/client';
import StatusBadge from '../components/StatusBadge';
import ProjectTrackingBar from '../components/ProjectTrackingBar';
import {
  ATTACHMENT_CATEGORIES,
  formatFileSize,
  isCloudinaryUrl,
  isDwgAttachment,
  isImageAttachment,
  openOrderAttachment,
} from '../utils/attachments';

const ADMIN_STEPS = [
  { id: 1, label: 'View Submitted Orders', icon: Inbox },
  { id: 2, label: 'Review Details & Docs', icon: FileSearch },
  { id: 3, label: 'Verify Specs & Value', icon: ClipboardCheck },
  { id: 4, label: 'Approve / Reject / Return', icon: ThumbsUp },
  { id: 5, label: 'Forward to Accounts', icon: Send },
];

const QUEUE_TABS = [
  { key: 'PENDING', label: 'Pending Review', match: (s) => ['Submitted', 'Under Review'].includes(s) },
  { key: 'Under Review', label: 'Under Review', match: (s) => s === 'Under Review' },
  { key: 'Approved', label: 'Approved', match: (s) => s === 'Approved' },
  { key: 'Returned for Correction', label: 'Returned', match: (s) => s === 'Returned for Correction' },
  { key: 'Rejected', label: 'Rejected', match: (s) => s === 'Rejected' },
];

const DEFAULT_CHECKLIST = [
  'Client contact & address details are complete',
  'Furniture category, quantity & material verified',
  'Measurements (L × W × H) & specifications are clear',
  'Uploaded reference images / design files reviewed',
  'Delivery address & required date confirmed',
  'Quoted order value verified for Accounts (M03)',
];

const DECISION_META = {
  Approve: {
    title: 'Approve Order',
    nextAction: 'Send to Accounts (Module 03 — Advance Payment Verification) & notify Sales Executive',
    btnClass: 'bg-emerald-600 text-white hover:bg-emerald-700',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    icon: CheckCircle2,
  },
  'Return for Correction': {
    title: 'Return for Correction',
    nextAction: 'Send back to Sales Executive for corrections & resubmission (remarks required)',
    btnClass: 'bg-amber-500 text-white hover:bg-amber-600',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
    icon: RotateCcw,
  },
  Reject: {
    title: 'Reject Order',
    nextAction: 'Close the order permanently with remarks & notify Sales Executive',
    btnClass: 'bg-rose-600 text-white hover:bg-rose-700',
    badgeClass: 'border-rose-200 bg-rose-50 text-rose-800',
    icon: XCircle,
  },
};

function makeChecklist() {
  return DEFAULT_CHECKLIST.map((label) => ({ label, checked: false }));
}

export default function M02OrderApprovalPage() {
  const [allOrders, setAllOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('PENDING');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState(null);

  const [orderValue, setOrderValue] = useState('');
  const [remarks, setRemarks] = useState('');
  const [checklist, setChecklist] = useState(makeChecklist);

  const [startingReview, setStartingReview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmDecision, setConfirmDecision] = useState(null);
  const [lightboxImage, setLightboxImage] = useState(null);

  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const loadOrders = async (preferSelectId = null) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get(
        '/orders?status=Submitted,Under Review,Approved,Returned for Correction,Rejected'
      );
      const list = res.data || [];
      setAllOrders(list);
      if (preferSelectId) {
        const stillExists = list.find((o) => o._id === preferSelectId);
        if (stillExists) {
          setSelectedId(stillExists._id);
          setOrderValue(stillExists.orderValue || '');
          return;
        }
      }
      const pending = list.filter((o) => ['Submitted', 'Under Review'].includes(o.status));
      if (pending.length > 0 && activeTab === 'PENDING') {
        setSelectedId(pending[0]._id);
        setOrderValue(pending[0].orderValue || '');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load orders for review');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOrders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredOrders = useMemo(() => {
    const tabDef = QUEUE_TABS.find((t) => t.key === activeTab) || QUEUE_TABS[0];
    const q = search.trim().toLowerCase();
    return allOrders.filter((o) => {
      if (!tabDef.match(o.status)) return false;
      if (!q) return true;
      return (
        (o.orderId || '').toLowerCase().includes(q) ||
        (o.customer?.name || '').toLowerCase().includes(q) ||
        (o.customer?.mobile || '').toLowerCase().includes(q) ||
        (o.createdBy?.name || '').toLowerCase().includes(q)
      );
    });
  }, [allOrders, activeTab, search]);

  const selected = useMemo(
    () => allOrders.find((o) => o._id === selectedId) || filteredOrders[0] || null,
    [allOrders, selectedId, filteredOrders]
  );

  // Sync form state cleanly whenever the active order changes (prevents stale remarks leaking!)
  useEffect(() => {
    if (!selected) {
      setOrderValue('');
      setRemarks('');
      setChecklist(makeChecklist());
      return;
    }
    setOrderValue(selected.orderValue || '');
    setRemarks('');
    setChecklist(makeChecklist());
    setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?._id]);

  const isPending = selected && ['Submitted', 'Under Review'].includes(selected.status);
  const featuredImage = useMemo(() => {
    if (!selected?.attachments?.length) return null;
    return selected.attachments.find((a) => isImageAttachment(a) && isCloudinaryUrl(a)) || null;
  }, [selected]);

  const checkedCount = checklist.filter((c) => c.checked).length;

  const activeStep = useMemo(() => {
    if (!selected) return 1;
    if (selected.status === 'Approved') return 5;
    if (['Rejected', 'Returned for Correction'].includes(selected.status)) return 4;
    if (checkedCount === checklist.length && Number(orderValue) > 0) return 4;
    if (selected.status === 'Under Review' || checkedCount > 0) return 3;
    return 2;
  }, [selected, checkedCount, checklist.length, orderValue]);

  const handleSelectOrder = (order) => {
    setSelectedId(order._id);
    setSuccessMsg('');
    setError('');
  };

  const handleStartReview = async () => {
    if (!selected) return;
    setStartingReview(true);
    setError('');
    try {
      const res = await api.patch(`/orders/${selected._id}/start-review`);
      setAllOrders((prev) => prev.map((o) => (o._id === res.data._id ? res.data : o)));
      setSuccessMsg(`Order ${res.data.orderId} is now marked Under Review.`);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to mark order Under Review');
    } finally {
      setStartingReview(false);
    }
  };

  const requestDecision = (decision) => {
    setError('');
    setSuccessMsg('');
    if (!selected) return;
    if (['Return for Correction', 'Reject'].includes(decision) && !remarks.trim()) {
      setError(`Approval Remarks are required when choosing "${decision}".`);
      return;
    }
    if (remarks.trim().length > 500) {
      setError('Approval Remarks cannot exceed 500 characters.');
      return;
    }
    if (decision === 'Approve') {
      const val = Number(orderValue);
      if (!Number.isFinite(val) || val <= 0) {
        setError('Confirmed Order Value must be greater than ₹0 before approving for Accounts.');
        return;
      }
    }
    setConfirmDecision(decision);
  };

  const executeDecision = async () => {
    if (!selected || !confirmDecision) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await api.post(`/orders/${selected._id}/approve`, {
        decision: confirmDecision,
        remarks: remarks.trim(),
        orderValue: orderValue !== '' ? Number(orderValue) : undefined,
        verificationChecklist: checklist,
      });
      const updated = res.data;
      setConfirmDecision(null);
      setRemarks('');
      setChecklist(makeChecklist());
      setSuccessMsg(
        confirmDecision === 'Approve'
          ? `Order ${updated.orderId} approved (₹${(updated.orderValue || 0).toLocaleString('en-IN')}) and forwarded to Accounts (Module 03)!`
          : confirmDecision === 'Return for Correction'
            ? `Order ${updated.orderId} returned to Sales Executive for correction.`
            : `Order ${updated.orderId} rejected and Sales Executive notified.`
      );
      await loadOrders();
      // Select next pending order automatically if one exists
      setSelectedId(null);
    } catch (err) {
      setConfirmDecision(null);
      setError(err.response?.data?.message || 'Failed to submit approval decision');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleCheck = (idx) => {
    setChecklist((prev) => prev.map((c, i) => (i === idx ? { ...c, checked: !c.checked } : c)));
  };

  const previewDocument = (att) => {
    if (isImageAttachment(att) && isCloudinaryUrl(att)) {
      setLightboxImage(att);
      return;
    }
    openOrderAttachment(selected._id, att, false);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-woodcraft-green">
            Module 02 • Admin
          </span>
          <h1 className="text-xl font-extrabold text-woodcraft-navy">Order Approval &amp; Review</h1>
        </div>
        <button type="button" onClick={() => loadOrders(selected?.id || selected?._id)} className="btn-secondary text-xs">
          Refresh Queue
        </button>
      </div>

      {/* 5-Step Admin Workflow Bar */}
      <div className="card overflow-x-auto p-4">
        <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">
          Admin Order Approval Workflow (5 Steps)
        </p>
        <div className="flex min-w-[600px] items-center justify-between gap-2">
          {ADMIN_STEPS.map((step, i) => {
            const Icon = step.icon;
            const done = step.id < activeStep;
            const current = step.id === activeStep;
            return (
              <div key={step.id} className="flex flex-1 items-center">
                <div className="flex flex-col items-center text-center">
                  <div
                    className={`flex h-9 w-9 items-center justify-center rounded-full border-2 transition ${
                      done
                        ? 'border-woodcraft-green bg-woodcraft-green text-white'
                        : current
                          ? 'border-woodcraft-green bg-emerald-50 text-woodcraft-green ring-4 ring-emerald-100'
                          : 'border-slate-200 bg-woodcraft-surface text-slate-400'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <span className="mt-1.5 text-[10px] font-semibold leading-tight text-slate-700">
                    {step.id}. {step.label}
                  </span>
                </div>
                {i < ADMIN_STEPS.length - 1 && (
                  <div
                    className={`mx-1 mb-5 h-0.5 flex-1 ${
                      done ? 'bg-woodcraft-green' : 'bg-slate-200'
                    }`}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Feedback Banners */}
      {successMsg && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
            {successMsg}
          </span>
          <button type="button" onClick={() => setSuccessMsg('')} className="text-emerald-700 hover:text-emerald-900">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 flex-shrink-0" />
            {error}
          </span>
          <button type="button" onClick={() => setError('')} className="text-rose-600 hover:text-rose-800">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Tabs + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {QUEUE_TABS.map((tab) => {
            const count = allOrders.filter((o) => tab.match(o.status)).length;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setActiveTab(tab.key);
                  setSelectedId(null);
                  setSuccessMsg('');
                }}
                className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                  activeTab === tab.key
                    ? 'border-woodcraft-green bg-woodcraft-green text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-woodcraft-green'
                }`}
              >
                {tab.label} ({count})
              </button>
            );
          })}
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Order ID, Customer, Mobile..."
            className="input-field w-72 pl-8"
          />
        </div>
      </div>

      {/* Main Layout */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Queue Sidebar */}
        <div className="card space-y-2 lg:col-span-1">
          <h2 className="text-sm font-bold text-woodcraft-navy">
            {QUEUE_TABS.find((t) => t.key === activeTab)?.label} ({filteredOrders.length})
          </h2>
          {loading ? (
            <p className="py-8 text-center text-xs text-slate-400">Loading orders...</p>
          ) : filteredOrders.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">No orders in this queue</p>
          ) : (
            <div className="max-h-[650px] space-y-2 overflow-y-auto pr-1">
              {filteredOrders.map((o) => (
                <button
                  key={o._id}
                  type="button"
                  onClick={() => handleSelectOrder(o)}
                  className={`block w-full rounded-xl border p-3 text-left transition ${
                    selected?._id === o._id
                      ? 'border-woodcraft-green bg-emerald-50/50'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-woodcraft-navy">{o.orderId}</span>
                    <StatusBadge status={o.status} />
                  </div>
                  <p className="mt-1 text-xs font-semibold text-slate-800">{o.customer?.name}</p>
                  <p className="text-[11px] text-slate-500">
                    {o.items?.[0]?.name || 'Furniture order'} • ₹{(o.orderValue || 0).toLocaleString('en-IN')}
                  </p>
                  <p className="mt-0.5 text-[10px] text-slate-400">
                    By {o.createdBy?.name || 'Sales Executive'}
                    {o.approvalHistory?.length > 0 && ` • ${o.approvalHistory.length} history note(s)`}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Review Panel */}
        <div className="card lg:col-span-2">
          {!selected ? (
            <p className="py-16 text-center text-xs text-slate-400">
              Select an order from the queue to review details and documents.
            </p>
          ) : (
            <div className="space-y-5">
              {/* Live 13-Stage Order Tracking */}
              <ProjectTrackingBar order={selected} job={selected.jobSummary} />

              {/* Order Header */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-extrabold text-woodcraft-navy">
                      Order ID: {selected.orderId}
                    </h2>
                    <StatusBadge status={selected.status} />
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Submitted by <span className="font-semibold text-slate-700">{selected.createdBy?.name || 'Sales Executive'}</span>
                    {selected.submittedAt ? ` • ${new Date(selected.submittedAt).toLocaleString()}` : ''}
                  </p>
                  {selected.reviewedBy && (
                    <p className="mt-0.5 flex items-center gap-1 text-[11px] text-amber-700">
                      <Clock className="h-3 w-3" />
                      Review started by {selected.reviewedBy.name}
                      {selected.reviewStartedAt
                        ? ` on ${new Date(selected.reviewStartedAt).toLocaleString()}`
                        : ''}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {selected.status === 'Submitted' && (
                    <button
                      type="button"
                      disabled={startingReview}
                      onClick={handleStartReview}
                      className="btn-secondary border-amber-300 bg-amber-50 text-xs text-amber-800 hover:bg-amber-100"
                    >
                      <PlayCircle className="h-3.5 w-3.5" />
                      {startingReview ? 'Updating...' : 'Start Review'}
                    </button>
                  )}
                  <Link to={`/app/orders/${selected._id}`} className="btn-secondary text-xs">
                    <ExternalLink className="h-3.5 w-3.5" /> Full Record
                  </Link>
                </div>
              </div>

              {/* Client & Delivery Info */}
              <div className="grid gap-4 rounded-xl bg-woodcraft-surface p-4 text-xs sm:grid-cols-2">
                <div className="space-y-1">
                  <p className="font-bold text-slate-700">Client Information</p>
                  <p className="font-semibold text-slate-800">
                    {selected.customer?.name} ({selected.customer?.mobile})
                  </p>
                  {selected.customer?.email && (
                    <p className="text-slate-500">{selected.customer.email}</p>
                  )}
                  <p className="text-slate-600">
                    {[selected.customer?.address, selected.customer?.city, selected.customer?.state]
                      .filter(Boolean)
                      .join(', ')}
                    {selected.customer?.pinCode ? ` - ${selected.customer.pinCode}` : ''}
                  </p>
                </div>
                <div className="space-y-1">
                  <p className="font-bold text-slate-700">Delivery Information</p>
                  <p className="text-slate-600">{selected.deliveryAddress}</p>
                  {selected.deliveryInstructions && (
                    <p className="text-slate-600">
                      <span className="font-semibold">Instructions:</span> {selected.deliveryInstructions}
                    </p>
                  )}
                  {selected.requiredDeliveryDate && (
                    <p className="text-slate-600">
                      <span className="font-semibold">Required Date:</span>{' '}
                      {new Date(selected.requiredDeliveryDate).toLocaleDateString()}
                    </p>
                  )}
                </div>
              </div>

              {/* Furniture Requirements with Featured Image */}
              <div className="space-y-2">
                <p className="label-text">Furniture Requirements ({selected.items?.length || 0})</p>
                <div className="flex flex-col gap-3 sm:flex-row">
                  {featuredImage && (
                    <button
                      type="button"
                      onClick={() => setLightboxImage(featuredImage)}
                      className="h-32 w-full flex-shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-50 sm:w-40"
                      title="Click to enlarge reference image"
                    >
                      <img
                        src={featuredImage.path}
                        alt={featuredImage.originalName}
                        className="h-full w-full object-cover"
                      />
                    </button>
                  )}
                  <div className="flex-1 space-y-2">
                    {selected.items?.map((it, idx) => (
                      <div key={idx} className="rounded-xl border border-slate-200 bg-white p-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-bold text-woodcraft-navy">
                            #{idx + 1} {it.name} ({it.category})
                          </p>
                          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-700">
                            Qty: {it.quantity}
                          </span>
                        </div>
                        <p className="mt-1 text-slate-600">
                          Material:{' '}
                          {it.material === 'Other' && it.materialOther
                            ? `Other (${it.materialOther})`
                            : it.material}
                          {it.length || it.width || it.height
                            ? ` • L ${it.length ?? '-'} × W ${it.width ?? '-'} × H ${it.height ?? '-'} ${it.unit}`
                            : ''}
                          {it.colour ? ` • Colour: ${it.colour}` : ''}
                          {it.finishType ? ` • Finish: ${it.finishType}` : ''}
                        </p>
                        {it.specifications && (
                          <p className="mt-1 rounded bg-slate-50 px-2 py-1 text-slate-600">
                            <span className="font-semibold">Specs:</span> {it.specifications}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Grouped Uploaded Documents */}
              <div className="space-y-2">
                <p className="label-text">Uploaded Documents ({selected.attachments?.length || 0})</p>
                {!selected.attachments?.length ? (
                  <p className="text-xs text-slate-400">No documents attached to this order.</p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {ATTACHMENT_CATEGORIES.map((cat) => {
                      const docs = selected.attachments.filter((a) => a.kind === cat.kind);
                      if (!docs.length) return null;
                      return (
                        <div key={cat.kind} className="space-y-1.5">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                            {cat.label} ({docs.length})
                          </p>
                          {docs.map((a) => (
                            <div
                              key={a._id}
                              className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
                            >
                              <div className="flex min-w-0 items-center gap-2 truncate">
                                {isImageAttachment(a) && isCloudinaryUrl(a) ? (
                                  <img
                                    src={a.path}
                                    alt={a.originalName}
                                    className="h-9 w-9 flex-shrink-0 rounded object-cover"
                                  />
                                ) : (
                                  <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded bg-slate-100 text-woodcraft-navy">
                                    <FileText className="h-4 w-4" />
                                  </div>
                                )}
                                <div className="min-w-0 truncate">
                                  <p className="truncate font-semibold text-slate-800">{a.originalName}</p>
                                  <p className="text-[10px] text-slate-400">
                                    v{a.version || 1} • {formatFileSize(a.size)}
                                    {isDwgAttachment(a) ? ' • CAD' : ''}
                                  </p>
                                </div>
                              </div>
                              <div className="flex flex-shrink-0 items-center gap-1">
                                {!isDwgAttachment(a) && (
                                  <button
                                    type="button"
                                    onClick={() => previewDocument(a)}
                                    className="rounded p-1 text-slate-600 hover:bg-slate-100 hover:text-woodcraft-green"
                                    title="Preview"
                                  >
                                    <Eye className="h-3.5 w-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openOrderAttachment(selected._id, a, true)}
                                  className="rounded p-1 text-slate-600 hover:bg-slate-100 hover:text-woodcraft-green"
                                  title="Download"
                                >
                                  <Download className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Embedded Approval History Timeline */}
              {selected.approvalHistory?.length > 0 && (
                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Approval History ({selected.approvalHistory.length})
                  </p>
                  <div className="space-y-2">
                    {[...selected.approvalHistory].reverse().map((h, i) => (
                      <div key={h._id || i} className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <StatusBadge status={h.decision} />
                          <span className="text-[11px] text-slate-500">
                            {h.decidedBy?.name || 'Admin'} • {new Date(h.decidedAt).toLocaleString()}
                          </span>
                        </div>
                        {h.previousOrderValue !== undefined &&
                          h.confirmedOrderValue !== undefined &&
                          h.previousOrderValue !== h.confirmedOrderValue && (
                            <p className="mt-1 text-[11px] text-slate-600">
                              Order value updated: ₹{h.previousOrderValue.toLocaleString('en-IN')} →{' '}
                              <strong>₹{h.confirmedOrderValue.toLocaleString('en-IN')}</strong>
                            </p>
                          )}
                        {h.remarks && <p className="mt-1 text-slate-700">{h.remarks}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Decision Controls (Pending Orders Only) */}
              {isPending ? (
                <div className="space-y-4 rounded-xl border border-slate-200 bg-woodcraft-surface p-4">
                  {/* Verification Checklist */}
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <p className="text-xs font-bold text-woodcraft-navy">
                        Verification Checklist ({checkedCount}/{checklist.length})
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          setChecklist((prev) => prev.map((c) => ({ ...c, checked: true })))
                        }
                        className="text-[11px] font-semibold text-woodcraft-green hover:underline"
                      >
                        Mark all verified
                      </button>
                    </div>
                    <div className="grid gap-1.5 sm:grid-cols-2">
                      {checklist.map((item, idx) => (
                        <label
                          key={item.label}
                          className="flex cursor-pointer items-center gap-2 rounded-lg bg-white px-2.5 py-2 text-[11px] text-slate-700 shadow-sm"
                        >
                          <input
                            type="checkbox"
                            checked={item.checked}
                            onChange={() => toggleCheck(idx)}
                            className="rounded border-slate-300 text-woodcraft-green"
                          />
                          <span>{item.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* Order Value & Remarks */}
                  <div className="grid gap-4 sm:grid-cols-3">
                    <div>
                      <label className="label-text">Confirm Order Value (₹) *</label>
                      <input
                        type="number"
                        min={0}
                        className="input-field"
                        value={orderValue}
                        onChange={(e) => setOrderValue(e.target.value)}
                        placeholder="Required to Approve"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <div className="flex items-center justify-between">
                        <label className="label-text">
                          Approval Remarks <span className="font-normal text-slate-400">(Required for Return / Reject)</span>
                        </label>
                        <span className="text-[10px] text-slate-400">{remarks.length}/500</span>
                      </div>
                      <textarea
                        rows={2}
                        maxLength={500}
                        className="input-field"
                        value={remarks}
                        onChange={(e) => setRemarks(e.target.value)}
                        placeholder="Enter review notes, correction details, or rejection reason..."
                      />
                    </div>
                  </div>

                  {/* 3 Color-Coded Action Buttons (matches Reference Diagram) */}
                  <div className="grid gap-2.5 sm:grid-cols-3">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => requestDecision('Approve')}
                      className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Approve Order
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => requestDecision('Reject')}
                      className="flex items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-rose-700 disabled:opacity-60"
                    >
                      <XCircle className="h-4 w-4" />
                      Reject Order
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => requestDecision('Return for Correction')}
                      className="flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-amber-600 disabled:opacity-60"
                    >
                      <RotateCcw className="h-4 w-4" />
                      Return for Correction
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
                  <span>
                    This order is <strong>{selected.status}</strong> (read-only view).
                  </span>
                  {selected.status === 'Approved' && (
                    <Link to="/app/payments/advance" className="btn-primary py-1 text-xs">
                      View in Module 03 (Accounts)
                    </Link>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Confirmation Modal */}
      {confirmDecision && selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center gap-3">
              {(() => {
                const Icon = DECISION_META[confirmDecision].icon;
                return (
                  <div className={`flex h-10 w-10 items-center justify-center rounded-full border ${DECISION_META[confirmDecision].badgeClass}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                );
              })()}
              <div>
                <h3 className="text-base font-extrabold text-woodcraft-navy">
                  Confirm: {DECISION_META[confirmDecision].title}
                </h3>
                <p className="text-xs text-slate-500">Order {selected.orderId} • {selected.customer?.name}</p>
              </div>
            </div>

            <div className="space-y-1.5 rounded-xl bg-woodcraft-surface p-3 text-xs text-slate-700">
              <p>
                <span className="font-semibold">Next Action:</span>{' '}
                {DECISION_META[confirmDecision].nextAction}
              </p>
              <p>
                <span className="font-semibold">Order Value:</span> ₹
                {(Number(orderValue) || 0).toLocaleString('en-IN')}
              </p>
              {remarks.trim() && (
                <p>
                  <span className="font-semibold">Remarks:</span> {remarks.trim()}
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmDecision(null)}
                className="btn-secondary text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={executeDecision}
                className={`rounded-lg px-4 py-2 text-xs font-bold shadow-sm transition disabled:opacity-60 ${DECISION_META[confirmDecision].btnClass}`}
              >
                {submitting ? 'Submitting...' : `Confirm ${DECISION_META[confirmDecision].title}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Image Lightbox Preview */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="relative max-h-[90vh] max-w-4xl overflow-hidden rounded-2xl bg-white p-2 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-3 py-2">
              <p className="truncate text-xs font-bold text-woodcraft-navy">{lightboxImage.originalName}</p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openOrderAttachment(selected._id, lightboxImage, true)}
                  className="btn-secondary py-1 text-[11px]"
                >
                  <Download className="h-3.5 w-3.5" /> Download
                </button>
                <button
                  type="button"
                  onClick={() => setLightboxImage(null)}
                  className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <img
              src={lightboxImage.path}
              alt={lightboxImage.originalName}
              className="max-h-[78vh] w-auto rounded-lg object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
