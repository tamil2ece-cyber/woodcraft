import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  Download,
  Eye,
  FileCheck2,
  History,
  Image as ImageIcon,
  Loader2,
  MapPin,
  PauseCircle,
  Phone,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Truck,
  X,
} from 'lucide-react';
import api from '../api/client';
import StatusBadge from '../components/StatusBadge';
import ProjectTrackingBar from '../components/ProjectTrackingBar';
import {
  isImageAttachment,
  openOrderAttachment,
  openPaymentProof,
} from '../utils/attachments';

const WORKFLOW_STEPS = [
  { id: 1, label: 'Payment-Cleared Job', icon: CreditCard },
  { id: 2, label: 'Verify QC Gate (M09)', icon: ShieldCheck },
  { id: 3, label: 'Verify Invoice & Payment', icon: FileCheck2 },
  { id: 4, label: 'Confirm Delivery Address', icon: MapPin },
  { id: 5, label: 'Approve / Hold / Return', icon: ClipboardCheck },
  { id: 6, label: 'Forward to Sales Exec (M12)', icon: Send },
];

const STATUS_FLOW = [
  { id: 1, title: 'Payment Cleared', sub: 'from Module 10' },
  { id: 2, title: 'Gate Verification', sub: 'QC + Pay + Addr' },
  { id: 3, title: 'Admin Decision', sub: 'Approve / Hold / Return' },
  { id: 4, title: 'Dispatch Authorized', sub: 'Completed' },
  { id: 5, title: 'Delivery Coord.', sub: 'Module 12' },
];

const fmtCurrency = (val) =>
  `₹${(Number(val) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const fmtDate = (val) => {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const furnitureSummary = (order) => {
  const items = order?.items || [];
  if (!items.length) return 'Custom Furniture';
  return items.map((it) => `${it.name || it.category || 'Item'} (${it.quantity || 1} Qty)`).join(', ');
};

const getReferenceImage = (order) => {
  const atts = order?.attachments || [];
  return atts.find((a) => a.kind === 'reference_image') || atts.find((a) => isImageAttachment(a));
};

export default function M11DispatchApprovalPage() {
  const [queueJobs, setQueueJobs] = useState([]);
  const [historyJobs, setHistoryJobs] = useState([]);
  const [activeTab, setActiveTab] = useState('PENDING'); // PENDING | HOLD | HISTORY
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);

  const [selected, setSelected] = useState(null);
  const [deliveryAddressConfirmed, setDeliveryAddressConfirmed] = useState(false);
  const [decision, setDecision] = useState('Approve Dispatch');
  const [remarks, setRemarks] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [lightboxUrl, setLightboxUrl] = useState(null);

  const resetDecisionForm = () => {
    setDeliveryAddressConfirmed(false);
    setDecision('Approve Dispatch');
    setRemarks('');
    setError('');
  };

  const loadJobDetail = async (jobSummary) => {
    if (!jobSummary?._id) {
      setSelected(null);
      return;
    }
    setDetailLoading(true);
    setError('');
    try {
      const res = await api.get(`/jobs/${jobSummary._id}`);
      setSelected(res.data);
      resetDecisionForm();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load job details');
    } finally {
      setDetailLoading(false);
    }
  };

  const loadAll = async (preserveSuccess = false, preferredTab = activeTab) => {
    setLoading(true);
    if (!preserveSuccess) setSuccessMsg('');
    setError('');
    try {
      const [m11Res, histRes] = await Promise.all([
        api.get('/jobs?module=11'),
        api.get(
          '/jobs?status=Dispatch Authorized,Delivery Scheduled,Out for Delivery,Delivered,Installed,Completed'
        ),
      ]);
      const m11List = m11Res.data || [];
      const hList = histRes.data || [];
      setQueueJobs(m11List);
      setHistoryJobs(hList);

      const pendingList = m11List.filter((j) => j.overallStatus !== 'On Hold');
      const holdList = m11List.filter((j) => j.overallStatus === 'On Hold');
      const activeList =
        preferredTab === 'HOLD' ? holdList : preferredTab === 'HISTORY' ? hList : pendingList;

      if (activeList.length > 0) {
        await loadJobDetail(activeList[0]);
      } else {
        setSelected(null);
        resetDecisionForm();
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load dispatch authorization queue');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pendingJobs = useMemo(
    () => queueJobs.filter((j) => j.overallStatus !== 'On Hold'),
    [queueJobs]
  );
  const holdJobs = useMemo(
    () => queueJobs.filter((j) => j.overallStatus === 'On Hold'),
    [queueJobs]
  );

  const visibleList = useMemo(() => {
    const base = activeTab === 'HOLD' ? holdJobs : activeTab === 'HISTORY' ? historyJobs : pendingJobs;
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (j) =>
        j.jobId?.toLowerCase().includes(q) ||
        j.order?.orderId?.toLowerCase().includes(q) ||
        j.order?.customer?.name?.toLowerCase().includes(q) ||
        j.finalBilling?.invoiceNumber?.toLowerCase().includes(q)
    );
  }, [activeTab, pendingJobs, holdJobs, historyJobs, search]);

  const handleSwitchTab = async (tab) => {
    setActiveTab(tab);
    setError('');
    const list = tab === 'HOLD' ? holdJobs : tab === 'HISTORY' ? historyJobs : pendingJobs;
    if (list.length > 0) {
      await loadJobDetail(list[0]);
    } else {
      setSelected(null);
      resetDecisionForm();
    }
  };

  // Real gate computations from live DB data
  const payments = useMemo(
    () =>
      (selected?.payments || []).filter((p) =>
        ['Partially Paid', 'Verified', 'Cleared'].includes(p.status)
      ),
    [selected]
  );
  const orderValue = Number(selected?.order?.orderValue || 0);
  const totalPaid = useMemo(
    () => Math.round(payments.reduce((sum, p) => sum + p.amount, 0) * 100) / 100,
    [payments]
  );
  const balanceRemaining = Math.max(Math.round((orderValue - totalPaid) * 100) / 100, 0);
  const qcGatePassed = selected?.qcInspection?.result === 'Approved';
  const hasClearedStatus =
    selected?.order?.status === 'Payment Cleared' ||
    selected?.overallStatus === 'Final Payment Cleared' ||
    Boolean(selected?.finalBilling?.invoiceNumber);
  const paymentGatePassed = hasClearedStatus && (orderValue <= 0 || balanceRemaining <= 0.01);
  const remarksRequired = decision === 'Hold' || decision === 'Return';
  const isReadOnly = activeTab === 'HISTORY' || selected?.currentModule !== 11;

  const validateBeforeConfirm = () => {
    if (!selected) return 'Select a job first.';
    if (remarks.trim().length > 500) return 'Remarks cannot exceed 500 characters.';
    if (remarksRequired && remarks.trim().length < 3) {
      return `Remarks (min 3 characters) are required when selecting "${decision}".`;
    }
    if (decision === 'Approve Dispatch') {
      if (!qcGatePassed) return 'Gate 1 failed: QC must be Approved before dispatch authorization.';
      if (!paymentGatePassed) {
        return `Gate 2 failed: Payment must be 100% cleared (Balance remaining: ${fmtCurrency(balanceRemaining)}).`;
      }
      if (!deliveryAddressConfirmed) {
        return 'Gate 3 required: Please confirm the delivery address checkbox before authorizing dispatch.';
      }
    }
    return '';
  };

  const handleOpenConfirm = (e) => {
    e.preventDefault();
    const msg = validateBeforeConfirm();
    if (msg) {
      setError(msg);
      return;
    }
    setError('');
    setConfirmOpen(true);
  };

  const handleConfirmSubmit = async () => {
    if (!selected || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const targetJobId = selected.jobId;
      await api.post(`/jobs/${selected._id}/dispatch-approval`, {
        deliveryAddressConfirmed,
        decision,
        remarks: remarks.trim(),
      });
      setConfirmOpen(false);
      const nextMsg =
        decision === 'Approve Dispatch'
          ? `Dispatch authorized for ${targetJobId}! Forwarded to Sales Executive for Delivery Coordination (Module 12).`
          : decision === 'Return'
            ? `${targetJobId} returned to Accounts (Module 10) with your remarks.`
            : `${targetJobId} placed On Hold at Module 11.`;
      setSuccessMsg(nextMsg);
      await loadAll(true, decision === 'Hold' ? 'HOLD' : activeTab);
    } catch (err) {
      setConfirmOpen(false);
      setError(err.response?.data?.message || 'Failed to save dispatch decision');
    } finally {
      setSubmitting(false);
    }
  };

  const flowStep = isReadOnly
    ? 5
    : selected?.overallStatus === 'On Hold'
      ? 3
      : selected
        ? 2
        : 1;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-woodcraft-green">
            Module 11 • Role: Admin
          </span>
          <h1 className="text-xl font-extrabold text-woodcraft-navy">
            Final Approval &amp; Dispatch Authorization
          </h1>
          <p className="text-xs text-slate-500">
            Verify QC, full payment clearance (Invoice/Receipt), and delivery address before authorizing dispatch to Module 12.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
          {[
            { key: 'PENDING', label: `Pending (${pendingJobs.length})`, icon: Truck },
            { key: 'HOLD', label: `On Hold (${holdJobs.length})`, icon: PauseCircle },
            { key: 'HISTORY', label: `Authorized (${historyJobs.length})`, icon: History },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => handleSwitchTab(tab.key)}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  activeTab === tab.key
                    ? 'bg-woodcraft-green text-white'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 6-Step Workflow Bar */}
      <div className="card overflow-x-auto p-3">
        <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">
          Workflow — Admin (Final Dispatch Authorization)
        </p>
        <div className="flex min-w-[720px] items-center justify-between gap-2">
          {WORKFLOW_STEPS.map((step, idx) => {
            const Icon = step.icon;
            return (
              <div key={step.id} className="flex flex-1 items-center gap-2">
                <div className="flex flex-1 flex-col items-center rounded-xl border border-emerald-100 bg-emerald-50/50 px-2 py-2 text-center">
                  <div className="flex h-7 w-7 items-center justify-center rounded-full bg-woodcraft-green text-white">
                    <Icon className="h-3.5 w-3.5" />
                  </div>
                  <span className="mt-1 text-[10px] font-semibold leading-tight text-woodcraft-navy">
                    {step.label}
                  </span>
                </div>
                {idx < WORKFLOW_STEPS.length - 1 && (
                  <span className="text-xs font-bold text-emerald-400">→</span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Success Banner */}
      {successMsg && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 flex-shrink-0 text-emerald-600" />
            <span>{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg('')}
            className="rounded-lg p-1 text-emerald-600 hover:bg-emerald-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Global Error */}
      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Main Grid */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left Queue */}
        <div className="card space-y-3 lg:col-span-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              placeholder="Search Job ID, Order ID, Invoice, Customer..."
              className="input-field pl-8 text-xs"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading jobs...
            </div>
          ) : (
            <div className="space-y-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                {activeTab === 'HOLD'
                  ? `On Hold (${visibleList.length})`
                  : activeTab === 'HISTORY'
                    ? `Authorized History (${visibleList.length})`
                    : `Payment-Cleared Queue (${visibleList.length})`}
              </h2>
              {visibleList.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-400">
                  No jobs in this view
                </p>
              ) : (
                visibleList.map((j) => (
                  <button
                    key={j._id}
                    type="button"
                    onClick={() => loadJobDetail(j)}
                    className={`block w-full rounded-xl border p-3 text-left transition ${
                      selected?._id === j._id
                        ? 'border-woodcraft-green bg-emerald-50/60 shadow-sm'
                        : 'border-slate-200 hover:border-emerald-300 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-woodcraft-navy">{j.jobId}</span>
                      <StatusBadge status={j.overallStatus} />
                    </div>
                    <p className="mt-1 text-xs font-semibold text-slate-700">
                      {j.order?.customer?.name || 'Customer'}
                    </p>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                      <span>{j.finalBilling?.invoiceNumber || j.order?.orderId || '—'}</span>
                      <span className="font-bold text-woodcraft-navy">
                        {fmtCurrency(j.order?.orderValue)}
                      </span>
                    </div>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* Right Detail Panel */}
        <div className="space-y-5 lg:col-span-8">
          {detailLoading ? (
            <div className="card flex items-center justify-center gap-2 py-16 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading verification details...
            </div>
          ) : !selected ? (
            <div className="card py-16 text-center text-xs text-slate-400">
              Select a job from the left list to review dispatch authorization gates.
            </div>
          ) : (
            <>
              {/* Live 13-Stage Project Tracking */}
              <ProjectTrackingBar order={selected.order} job={selected} />

              {/* Order & Furniture Details */}
              <div className="card space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <h2 className="text-base font-extrabold text-woodcraft-navy">
                      {selected.jobId} — Final Approval Gates
                    </h2>
                    <p className="text-xs text-slate-500">
                      {selected.order?.orderId} • {selected.order?.customer?.name}
                    </p>
                  </div>
                  <StatusBadge status={selected.overallStatus} />
                </div>

                <div className="flex flex-col gap-4 sm:flex-row">
                  <div className="grid flex-1 gap-x-6 gap-y-2 text-xs sm:grid-cols-2">
                    <div className="flex justify-between border-b border-dashed border-slate-200 pb-1">
                      <span className="text-slate-500">Customer</span>
                      <span className="font-bold text-slate-800">
                        {selected.order?.customer?.name || '—'}
                      </span>
                    </div>
                    <div className="flex justify-between border-b border-dashed border-slate-200 pb-1">
                      <span className="text-slate-500">Mobile</span>
                      <span className="inline-flex items-center gap-1 font-semibold text-woodcraft-navy">
                        <Phone className="h-3 w-3 text-woodcraft-green" />
                        {selected.order?.customer?.mobile || '—'}
                      </span>
                    </div>
                    <div className="flex justify-between border-b border-dashed border-slate-200 pb-1 sm:col-span-2">
                      <span className="text-slate-500">Furniture</span>
                      <span className="max-w-[70%] truncate text-right font-semibold text-slate-800">
                        {furnitureSummary(selected.order)}
                      </span>
                    </div>
                    <div className="flex justify-between border-b border-dashed border-slate-200 pb-1">
                      <span className="text-slate-500">Order Value</span>
                      <span className="font-extrabold text-woodcraft-navy">
                        {fmtCurrency(orderValue)}
                      </span>
                    </div>
                    <div className="flex justify-between border-b border-dashed border-slate-200 pb-1">
                      <span className="text-slate-500">Required Delivery</span>
                      <span className="font-semibold text-slate-800">
                        {fmtDate(selected.order?.requiredDeliveryDate)}
                      </span>
                    </div>
                  </div>

                  {(() => {
                    const refImg = getReferenceImage(selected.order);
                    if (!refImg) return null;
                    return (
                      <button
                        type="button"
                        onClick={() => openOrderAttachment(selected.order._id, refImg, false)}
                        className="group relative h-24 w-full flex-shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-50 sm:w-28"
                      >
                        <img
                          src={refImg.path}
                          alt="Furniture reference"
                          className="h-full w-full object-cover transition group-hover:scale-105"
                        />
                        <span className="absolute bottom-1 right-1 rounded bg-black/60 px-1.5 py-0.5 text-[9px] font-semibold text-white">
                          View
                        </span>
                      </button>
                    );
                  })()}
                </div>
              </div>

              {/* 3-Gate Verification Summary */}
              <div className="grid gap-4 md:grid-cols-2">
                {/* Gate 1: QC Approval */}
                <div
                  className={`card space-y-2.5 border ${
                    qcGatePassed ? 'border-emerald-200 bg-emerald-50/30' : 'border-rose-200 bg-rose-50/30'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-woodcraft-navy">
                      Gate 1: Quality Control (M09)
                    </span>
                    <StatusBadge status={selected.qcInspection?.result || 'Pending'} />
                  </div>
                  <div className="text-[11px] text-slate-600 space-y-1">
                    <p>
                      <strong>Inspector:</strong>{' '}
                      {selected.qcInspection?.inspectedBy?.name || 'Sales Manager'}
                    </p>
                    <p>
                      <strong>Inspected On:</strong> {fmtDate(selected.qcInspection?.inspectedAt)}
                    </p>
                    {selected.qcInspection?.defectDescription && (
                      <p>
                        <strong>Notes:</strong> {selected.qcInspection.defectDescription}
                      </p>
                    )}
                  </div>
                  {selected.qcInspection?.photos?.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {selected.qcInspection.photos.map((ph, idx) => (
                        <button
                          key={ph._id || idx}
                          type="button"
                          onClick={() => setLightboxUrl(ph.path)}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2 py-1 text-[10px] font-semibold text-emerald-700 hover:bg-emerald-50"
                        >
                          <ImageIcon className="h-3 w-3" /> QC Photo {idx + 1}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Gate 2: Payment Clearance */}
                <div
                  className={`card space-y-2.5 border ${
                    paymentGatePassed
                      ? 'border-emerald-200 bg-emerald-50/30'
                      : 'border-rose-200 bg-rose-50/30'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-woodcraft-navy">
                      Gate 2: Payment Clearance (M10)
                    </span>
                    <StatusBadge
                      status={
                        paymentGatePassed
                          ? 'Payment Cleared'
                          : balanceRemaining > 0
                            ? 'Pending Balance'
                            : 'Pending'
                      }
                    />
                  </div>
                  <div className="text-[11px] text-slate-600 space-y-1">
                    <div className="flex justify-between">
                      <span>Total Paid / Order Value</span>
                      <strong className="text-woodcraft-navy">
                        {fmtCurrency(totalPaid)} / {fmtCurrency(orderValue)}
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Balance Remaining</span>
                      <strong className={balanceRemaining > 0.01 ? 'text-rose-700' : 'text-emerald-700'}>
                        {fmtCurrency(balanceRemaining)}
                      </strong>
                    </div>
                    {selected.finalBilling?.invoiceNumber && (
                      <p>
                        <strong>Invoice / Receipt:</strong>{' '}
                        {selected.finalBilling.invoiceNumber} /{' '}
                        {selected.finalBilling.receiptNumber || '—'}
                      </p>
                    )}
                    {selected.finalBilling?.clearedAt && (
                      <p>
                        <strong>Cleared On:</strong> {fmtDate(selected.finalBilling.clearedAt)} by{' '}
                        {selected.finalBilling.clearedBy?.name || 'Accounts'}
                      </p>
                    )}
                  </div>
                  {payments.filter((p) => p.proofAttachment?.path).length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {payments
                        .filter((p) => p.proofAttachment?.path)
                        .map((p) => (
                          <div key={p._id} className="inline-flex items-center rounded-lg border border-emerald-200 bg-white overflow-hidden">
                            <button
                              type="button"
                              onClick={() => openPaymentProof(p, false)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-semibold text-emerald-700 hover:bg-emerald-50"
                            >
                              <Eye className="h-3 w-3" /> {p.paymentType} Proof
                            </button>
                            <button
                              type="button"
                              onClick={() => openPaymentProof(p, true)}
                              className="border-l border-emerald-100 px-1.5 py-1 text-slate-600 hover:bg-slate-50"
                              title="Download proof"
                            >
                              <Download className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Gate 3 & Decision Panel */}
              {!isReadOnly ? (
                <form onSubmit={handleOpenConfirm} className="card space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <h3 className="text-sm font-extrabold text-woodcraft-navy">
                      Gate 3: Delivery Address &amp; Admin Decision
                    </h3>
                    <StatusBadge
                      status={deliveryAddressConfirmed ? 'Verified' : 'Pending'}
                    />
                  </div>

                  <div className="rounded-xl bg-woodcraft-surface p-3.5 text-xs space-y-1.5">
                    <p className="font-bold text-slate-600">Delivery Address</p>
                    <p className="text-slate-800">{selected.order?.deliveryAddress || '—'}</p>
                    {selected.order?.deliveryInstructions && (
                      <p className="pt-1 text-[11px] text-slate-500">
                        <strong>Instructions:</strong> {selected.order.deliveryInstructions}
                      </p>
                    )}
                  </div>

                  <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4 accent-woodcraft-green"
                      checked={deliveryAddressConfirmed}
                      onChange={(e) => setDeliveryAddressConfirmed(e.target.checked)}
                    />
                    <span>
                      I confirm the customer contact, delivery address, and dispatch instructions are
                      verified and accurate for dispatch.
                    </span>
                  </label>

                  <div>
                    <label className="label-text">Dispatch Decision *</label>
                    <div className="grid gap-2.5 pt-1 sm:grid-cols-3">
                      {[
                        {
                          value: 'Approve Dispatch',
                          label: 'Approve Dispatch',
                          desc: 'Forward to M12',
                          icon: CheckCircle2,
                          activeCls: 'border-emerald-500 bg-emerald-50 text-emerald-800',
                        },
                        {
                          value: 'Hold',
                          label: 'On Hold',
                          desc: 'Pause at M11',
                          icon: PauseCircle,
                          activeCls: 'border-amber-500 bg-amber-50 text-amber-800',
                        },
                        {
                          value: 'Return',
                          label: 'Return to Accounts',
                          desc: 'Send back to M10',
                          icon: RotateCcw,
                          activeCls: 'border-rose-500 bg-rose-50 text-rose-800',
                        },
                      ].map((opt) => {
                        const Icon = opt.icon;
                        const selectedOpt = decision === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setDecision(opt.value)}
                            className={`flex items-center gap-2.5 rounded-xl border p-3 text-left transition ${
                              selectedOpt ? opt.activeCls : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            <Icon className="h-4 w-4 flex-shrink-0" />
                            <div>
                              <p className="text-xs font-extrabold">{opt.label}</p>
                              <p className="text-[10px] opacity-80">{opt.desc}</p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <label className="label-text">
                        Final Approval Remarks {remarksRequired ? '*' : '(Optional)'}
                      </label>
                      <span className="text-[10px] text-slate-400">{remarks.length}/500</span>
                    </div>
                    <textarea
                      rows={2}
                      maxLength={500}
                      required={remarksRequired}
                      placeholder={
                        remarksRequired
                          ? `Explain reason for "${decision}" (required)...`
                          : 'Optional remarks for Sales Executive & dispatch record...'
                      }
                      className="input-field"
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="btn-primary w-full justify-center"
                  >
                    {submitting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    {decision === 'Approve Dispatch'
                      ? 'Authorize Dispatch & Notify Sales Executive (M12)'
                      : decision === 'Hold'
                        ? 'Place Job On Hold'
                        : 'Return Job to Accounts (Module 10)'}
                  </button>
                </form>
              ) : (
                <div className="card space-y-2 text-xs">
                  <h3 className="text-sm font-extrabold text-woodcraft-navy">
                    Authorization Summary
                  </h3>
                  <p>
                    <strong>Decision:</strong> {selected.dispatchApproval?.decision || 'Approve Dispatch'}
                  </p>
                  <p>
                    <strong>Authorized By:</strong>{' '}
                    {selected.dispatchApproval?.authorizedBy?.name || 'Admin'} on{' '}
                    {fmtDate(selected.dispatchApproval?.authorizedAt)}
                  </p>
                  <p>
                    <strong>Delivery Address:</strong> {selected.order?.deliveryAddress || '—'}
                  </p>
                  {selected.dispatchApproval?.remarks && (
                    <p>
                      <strong>Remarks:</strong> {selected.dispatchApproval.remarks}
                    </p>
                  )}
                </div>
              )}

              {/* Dispatch Decision History */}
              {selected.dispatchHistory?.length > 0 && (
                <div className="card space-y-2.5">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                    Dispatch Decision History ({selected.dispatchHistory.length})
                  </h3>
                  <div className="space-y-2">
                    {[...selected.dispatchHistory].reverse().map((h, i) => (
                      <div
                        key={h._id || i}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs"
                      >
                        <div>
                          <p className="font-bold text-woodcraft-navy">{h.decision}</p>
                          <p className="text-[11px] text-slate-600">
                            {h.remarks || 'No remarks'}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            By {h.authorizedBy?.name || 'Admin'} • {fmtDate(h.authorizedAt)}
                          </p>
                        </div>
                        <StatusBadge
                          status={
                            h.decision === 'Approve Dispatch'
                              ? 'Authorized'
                              : h.decision === 'Hold'
                                ? 'On Hold'
                                : 'Returned'
                          }
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {/* 5-Step Status Flow Tracker */}
          <div className="card p-4">
            <p className="mb-3 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Dispatch Authorization Status Flow (Module 11)
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              {STATUS_FLOW.map((step, idx) => {
                const done = step.id < flowStep;
                const active = step.id === flowStep;
                return (
                  <div key={step.id} className="flex min-w-[110px] flex-1 items-center gap-2">
                    <div className="flex flex-1 flex-col items-center text-center">
                      <div
                        className={`flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-bold ${
                          done || active
                            ? 'bg-woodcraft-green text-white'
                            : 'bg-slate-200 text-slate-500'
                        }`}
                      >
                        {done ? '✓' : step.id}
                      </div>
                      <p className="mt-1 text-[11px] font-bold leading-tight text-woodcraft-navy">
                        {step.title}
                      </p>
                      <p className="text-[10px] text-slate-400">{step.sub}</p>
                    </div>
                    {idx < STATUS_FLOW.length - 1 && (
                      <div
                        className={`hidden h-0.5 flex-1 sm:block ${
                          done ? 'bg-woodcraft-green' : 'bg-slate-200'
                        }`}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Confirmation Modal */}
      {confirmOpen && selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-extrabold text-woodcraft-navy">
                  Confirm {decision}
                </h3>
                <p className="text-xs text-slate-500">
                  {selected.jobId} • {selected.order?.orderId}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-1.5 rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
              <p>
                <strong>QC Gate:</strong> {qcGatePassed ? 'Passed ✓' : 'Failed ✗'}
              </p>
              <p>
                <strong>Payment Gate:</strong>{' '}
                {paymentGatePassed
                  ? '100% Cleared ✓'
                  : `Balance Due (${fmtCurrency(balanceRemaining)})`}
              </p>
              <p>
                <strong>Address Confirmed:</strong> {deliveryAddressConfirmed ? 'Yes ✓' : 'No'}
              </p>
              {remarks.trim() && (
                <p>
                  <strong>Remarks:</strong> {remarks.trim()}
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmOpen(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmSubmit}
                className="btn-primary"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                Confirm Decision
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Image Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="absolute right-4 top-4 rounded-full bg-white/10 p-2 text-white hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="QC Preview"
            className="max-h-[85vh] max-w-[90vw] rounded-xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
