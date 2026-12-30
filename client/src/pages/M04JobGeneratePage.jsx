import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Eye,
  FilePlus2,
  FileSearch,
  FileText,
  FolderCheck,
  Inbox,
  Search,
  Send,
  X,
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

const PO_STEPS = [
  { id: 1, label: 'Payment-Verified Orders', icon: Inbox },
  { id: 2, label: 'Generate Unique Job ID', icon: FilePlus2 },
  { id: 3, label: 'Review Specs & Details', icon: FileSearch },
  { id: 4, label: 'Verify Design Docs', icon: FolderCheck },
  { id: 5, label: 'Mark as Verified', icon: ClipboardCheck },
  { id: 6, label: 'Forward to Inventory', icon: Send },
];

const DEFAULT_CHECKLIST = [
  'Customer requirements are complete',
  'Measurements & specifications are clear',
  'Design files / drawings are available',
  'Material details are mentioned',
  'Order is ready for inventory verification',
];

function makeChecklist() {
  return DEFAULT_CHECKLIST.map((label) => ({
    label,
    checked: false,
    notApplicable: false,
    reason: '',
  }));
}

export default function M04JobGeneratePage() {
  const [pendingOrders, setPendingOrders] = useState([]);
  const [verifiedJobs, setVerifiedJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('PENDING');
  const [search, setSearch] = useState('');
  const [selectedKey, setSelectedKey] = useState(null);

  const [checklist, setChecklist] = useState(makeChecklist);
  const [remarks, setRemarks] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [lightboxImage, setLightboxImage] = useState(null);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const currentYear = new Date().getFullYear();

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [oRes, jRes] = await Promise.all([
        api.get('/orders?status=Advance Verified'),
        api.get('/jobs'),
      ]);
      const pList = oRes.data || [];
      const jList = jRes.data || [];
      setPendingOrders(pList);
      setVerifiedJobs(jList);

      if (activeTab === 'PENDING') {
        setSelectedKey((prev) =>
          prev && pList.some((o) => o._id === prev) ? prev : pList[0]?._id || null
        );
      } else {
        setSelectedKey((prev) =>
          prev && jList.some((j) => j._id === prev) ? prev : jList[0]?._id || null
        );
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load orders and jobs');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredPending = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return pendingOrders;
    return pendingOrders.filter(
      (o) =>
        (o.orderId || '').toLowerCase().includes(q) ||
        (o.customer?.name || '').toLowerCase().includes(q) ||
        (o.customer?.mobile || '').toLowerCase().includes(q)
    );
  }, [pendingOrders, search]);

  const filteredJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return verifiedJobs;
    return verifiedJobs.filter(
      (j) =>
        (j.jobId || '').toLowerCase().includes(q) ||
        (j.order?.orderId || '').toLowerCase().includes(q) ||
        (j.order?.customer?.name || '').toLowerCase().includes(q) ||
        (j.order?.customer?.mobile || '').toLowerCase().includes(q)
    );
  }, [verifiedJobs, search]);

  const selectedOrder =
    activeTab === 'PENDING'
      ? pendingOrders.find((o) => o._id === selectedKey) || filteredPending[0] || null
      : null;

  const selectedJob =
    activeTab === 'VERIFIED'
      ? verifiedJobs.find((j) => j._id === selectedKey) || filteredJobs[0] || null
      : null;

  const activeOrder = activeTab === 'PENDING' ? selectedOrder : selectedJob?.order || null;

  // Reset checklist & remarks when switching selected order
  useEffect(() => {
    setChecklist(makeChecklist());
    setRemarks('');
    setError('');
  }, [selectedOrder?._id, activeTab]);

  const featuredImage = useMemo(() => {
    if (!activeOrder?.attachments?.length) return null;
    return activeOrder.attachments.find((a) => isImageAttachment(a) && isCloudinaryUrl(a)) || null;
  }, [activeOrder]);

  const verifiedCount = checklist.filter((c) => c.checked || (c.notApplicable && c.reason.trim())).length;

  const activeStep = useMemo(() => {
    if (activeTab === 'VERIFIED' && selectedJob) return 6;
    if (!selectedOrder) return 1;
    if (verifiedCount === checklist.length) return 5;
    if (verifiedCount > 0) return 4;
    return 3;
  }, [activeTab, selectedJob, selectedOrder, verifiedCount, checklist.length]);

  const handlePreSubmit = (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    if (!selectedOrder) return;

    for (const item of checklist) {
      if (!item.checked && !item.notApplicable) {
        setError(`Please verify "${item.label}" or mark it N/A with a reason.`);
        return;
      }
      if (item.notApplicable && !item.reason.trim()) {
        setError(`Please enter a reason for N/A item "${item.label}".`);
        return;
      }
    }
    if (remarks.trim().length > 500) {
      setError('Verification Remarks cannot exceed 500 characters.');
      return;
    }
    setConfirmOpen(true);
  };

  const handleConfirmGenerate = async () => {
    if (!selectedOrder) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await api.post('/jobs/generate', {
        orderId: selectedOrder._id,
        checklist,
        remarks: remarks.trim(),
      });
      const job = res.data;
      setConfirmOpen(false);
      setSuccessMsg(
        `Job ${job.jobId} generated for ${selectedOrder.orderId}, marked Verified, and forwarded to Inventory Team!`
      );
      setChecklist(makeChecklist());
      setRemarks('');
      await loadData();
      setActiveTab('VERIFIED');
      setSelectedKey(job._id);
    } catch (err) {
      setConfirmOpen(false);
      setError(err.response?.data?.message || 'Failed to generate Job ID');
    } finally {
      setSubmitting(false);
    }
  };

  const previewDoc = (att) => {
    if (isImageAttachment(att) && isCloudinaryUrl(att)) {
      setLightboxImage(att);
      return;
    }
    openOrderAttachment(activeOrder._id, att, false);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-woodcraft-green">
            Module 04 • PO Team
          </span>
          <h1 className="text-xl font-extrabold text-woodcraft-navy">
            Job ID Generation &amp; Order Verification
          </h1>
        </div>
        <button type="button" onClick={loadData} className="btn-secondary text-xs">
          Refresh Queue
        </button>
      </div>

      {/* 6-Step PO Team Workflow Bar */}
      <div className="card overflow-x-auto p-4">
        <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">
          PO Team Workflow (6 Steps)
        </p>
        <div className="flex min-w-[660px] items-center justify-between gap-1">
          {PO_STEPS.map((step, i) => {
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
                {i < PO_STEPS.length - 1 && (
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
          <button type="button" onClick={() => setSuccessMsg('')}>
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
          <button type="button" onClick={() => setError('')}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Tabs + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => {
              setActiveTab('PENDING');
              setSelectedKey(pendingOrders[0]?._id || null);
              setSuccessMsg('');
            }}
            className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
              activeTab === 'PENDING'
                ? 'border-woodcraft-green bg-woodcraft-green text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:border-woodcraft-green'
            }`}
          >
            Pending Verification ({pendingOrders.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('VERIFIED');
              setSelectedKey(verifiedJobs[0]?._id || null);
              setSuccessMsg('');
            }}
            className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
              activeTab === 'VERIFIED'
                ? 'border-woodcraft-green bg-woodcraft-green text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:border-woodcraft-green'
            }`}
          >
            Verified Jobs ({verifiedJobs.length})
          </button>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Job ID, Order ID, Customer..."
            className="input-field w-72 pl-8"
          />
        </div>
      </div>

      {/* Main Content */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Queue Sidebar */}
        <div className="card space-y-2 lg:col-span-1">
          <h2 className="text-sm font-bold text-woodcraft-navy">
            {activeTab === 'PENDING'
              ? `Payment-Verified Orders (${filteredPending.length})`
              : `Generated & Verified Jobs (${filteredJobs.length})`}
          </h2>
          {loading ? (
            <p className="py-8 text-center text-xs text-slate-400">Loading...</p>
          ) : activeTab === 'PENDING' ? (
            filteredPending.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400">No orders awaiting Job ID generation</p>
            ) : (
              <div className="max-h-[680px] space-y-2 overflow-y-auto pr-1">
                {filteredPending.map((o) => (
                  <button
                    key={o._id}
                    type="button"
                    onClick={() => {
                      setSelectedKey(o._id);
                      setSuccessMsg('');
                    }}
                    className={`block w-full rounded-xl border p-3 text-left transition ${
                      selectedOrder?._id === o._id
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
                  </button>
                ))}
              </div>
            )
          ) : filteredJobs.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">No verified jobs generated yet</p>
          ) : (
            <div className="max-h-[680px] space-y-2 overflow-y-auto pr-1">
              {filteredJobs.map((j) => (
                <button
                  key={j._id}
                  type="button"
                  onClick={() => {
                    setSelectedKey(j._id);
                    setSuccessMsg('');
                  }}
                  className={`block w-full rounded-xl border p-3 text-left transition ${
                    selectedJob?._id === j._id
                      ? 'border-woodcraft-green bg-emerald-50/50'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-woodcraft-navy">{j.jobId}</span>
                    <StatusBadge status={j.overallStatus} />
                  </div>
                  <p className="mt-1 text-xs font-semibold text-slate-800">
                    {j.order?.customer?.name} ({j.order?.orderId})
                  </p>
                  <p className="text-[11px] text-slate-500">{j.order?.items?.[0]?.name || 'Furniture job'}</p>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Detail & Verification Panel */}
        <div className="card space-y-5 lg:col-span-2">
          {!activeOrder ? (
            <p className="py-16 text-center text-xs text-slate-400">
              Select an entry from the left to inspect order details and documents.
            </p>
          ) : (
            <>
              {/* Header + Job ID Badge */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-base font-extrabold text-woodcraft-navy">
                    Order: {activeOrder.orderId}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {activeTab === 'PENDING'
                      ? 'Verify details & technical documents before generating Job ID'
                      : 'Verified order forwarded to Inventory Team'}
                  </p>
                </div>
                <span className="rounded-lg bg-woodcraft-navy px-3 py-1.5 text-xs font-bold text-white">
                  {selectedJob ? selectedJob.jobId : `JOB-${currentYear}-XXX (Auto)`}
                </span>
              </div>

              {/* Live 13-Stage Project Tracking */}
              <ProjectTrackingBar order={activeOrder} job={selectedJob || activeOrder?.jobSummary} />

              {/* Customer & Order Details + Job Information */}
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5 rounded-xl bg-woodcraft-surface p-4 text-xs">
                  <p className="font-bold text-woodcraft-navy">Customer &amp; Order Details</p>
                  <p><span className="font-semibold text-slate-600">Order ID:</span> {activeOrder.orderId}</p>
                  <p><span className="font-semibold text-slate-600">Customer:</span> {activeOrder.customer?.name}</p>
                  <p><span className="font-semibold text-slate-600">Mobile:</span> {activeOrder.customer?.mobile}</p>
                  <p>
                    <span className="font-semibold text-slate-600">Order Date:</span>{' '}
                    {new Date(activeOrder.createdAt).toLocaleDateString()}
                  </p>
                  <p>
                    <span className="font-semibold text-slate-600">Order Value:</span>{' '}
                    ₹{(activeOrder.orderValue || 0).toLocaleString('en-IN')}
                  </p>
                  <p className="flex items-center gap-2">
                    <span className="font-semibold text-slate-600">Advance Status:</span>
                    <StatusBadge status="Verified" />
                  </p>
                </div>

                <div className="space-y-1.5 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 text-xs">
                  <p className="font-bold text-woodcraft-navy">Job Information</p>
                  <p>
                    <span className="font-semibold text-slate-600">Job ID:</span>{' '}
                    <span className="font-bold text-woodcraft-navy">
                      {selectedJob?.jobId || `Pending (JOB-${currentYear}-XXX)`}
                    </span>
                  </p>
                  <p>
                    <span className="font-semibold text-slate-600">Linked Order ID:</span>{' '}
                    {activeOrder.orderId}
                  </p>
                  <p>
                    <span className="font-semibold text-slate-600">Created By:</span>{' '}
                    {selectedJob?.orderVerification?.verifiedBy?.name || 'PO Team'}
                  </p>
                  <p>
                    <span className="font-semibold text-slate-600">Created Date:</span>{' '}
                    {selectedJob?.orderVerification?.verifiedAt
                      ? new Date(selectedJob.orderVerification.verifiedAt).toLocaleString()
                      : 'On confirmation'}
                  </p>
                  <p className="flex items-center gap-2">
                    <span className="font-semibold text-slate-600">Verification Status:</span>
                    <StatusBadge status={selectedJob ? 'Verified' : 'Pending'} />
                  </p>
                  <p>
                    <span className="font-semibold text-slate-600">Next Department:</span>{' '}
                    <span className="font-semibold text-emerald-800">Inventory Team</span>
                  </p>
                </div>
              </div>

              {/* Furniture Requirements with Featured Image */}
              <div className="space-y-2">
                <p className="label-text">Furniture Requirements ({activeOrder.items?.length || 0})</p>
                <div className="flex flex-col gap-3 sm:flex-row">
                  {featuredImage && (
                    <button
                      type="button"
                      onClick={() => setLightboxImage(featuredImage)}
                      className="h-32 w-full flex-shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-50 sm:w-40"
                    >
                      <img
                        src={featuredImage.path}
                        alt={featuredImage.originalName}
                        className="h-full w-full object-cover"
                      />
                    </button>
                  )}
                  <div className="flex-1 space-y-2">
                    {activeOrder.items?.map((it, idx) => (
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
                <p className="label-text">Uploaded Documents ({activeOrder.attachments?.length || 0})</p>
                {!activeOrder.attachments?.length ? (
                  <p className="text-xs text-slate-400">No design or reference documents attached.</p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {ATTACHMENT_CATEGORIES.map((cat) => {
                      const docs = activeOrder.attachments.filter((a) => a.kind === cat.kind);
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
                                    onClick={() => previewDoc(a)}
                                    className="rounded p-1 text-slate-600 hover:bg-slate-100 hover:text-woodcraft-green"
                                    title="Preview"
                                  >
                                    <Eye className="h-3.5 w-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openOrderAttachment(activeOrder._id, a, true)}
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

              {/* Verification Checklist Form (Pending) OR Read-only Summary (Verified) */}
              {activeTab === 'PENDING' && selectedOrder ? (
                <form onSubmit={handlePreSubmit} className="space-y-4 rounded-xl border border-slate-200 bg-woodcraft-surface p-4">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-woodcraft-navy">
                      Order Verification Checklist * ({verifiedCount}/{checklist.length})
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setChecklist((prev) =>
                          prev.map((c) => ({ ...c, checked: true, notApplicable: false, reason: '' }))
                        )
                      }
                      className="text-[11px] font-semibold text-woodcraft-green hover:underline"
                    >
                      Mark all verified
                    </button>
                  </div>

                  <div className="space-y-2">
                    {checklist.map((item, idx) => (
                      <div key={item.label} className="space-y-1.5 rounded-lg bg-white p-2.5 text-xs shadow-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-700">
                            <input
                              type="checkbox"
                              checked={item.checked}
                              onChange={(e) =>
                                setChecklist((prev) =>
                                  prev.map((c, i) =>
                                    i === idx
                                      ? { ...c, checked: e.target.checked, notApplicable: false, reason: '' }
                                      : c
                                  )
                                )
                              }
                              className="rounded border-slate-300 text-woodcraft-green"
                            />
                            {item.label}
                          </label>
                          <label className="flex cursor-pointer items-center gap-1 text-[11px] text-slate-500">
                            <input
                              type="checkbox"
                              checked={item.notApplicable}
                              onChange={(e) =>
                                setChecklist((prev) =>
                                  prev.map((c, i) =>
                                    i === idx
                                      ? { ...c, notApplicable: e.target.checked, checked: false }
                                      : c
                                  )
                                )
                              }
                              className="rounded border-slate-300"
                            />
                            N/A
                          </label>
                        </div>

                        {item.notApplicable && (
                          <input
                            type="text"
                            maxLength={200}
                            value={item.reason}
                            onChange={(e) =>
                              setChecklist((prev) =>
                                prev.map((c, i) => (i === idx ? { ...c, reason: e.target.value } : c))
                              )
                            }
                            placeholder="Reason why this item is N/A (required)..."
                            className="input-field py-1.5 text-[11px]"
                          />
                        )}
                      </div>
                    ))}
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <label className="label-text">Verification Remarks (Optional)</label>
                      <span className="text-[10px] text-slate-400">{remarks.length}/500</span>
                    </div>
                    <textarea
                      rows={2}
                      maxLength={500}
                      className="input-field"
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      placeholder="Note any observations or missing details..."
                    />
                  </div>

                  <button type="submit" disabled={submitting} className="btn-primary disabled:opacity-60">
                    <ClipboardCheck className="h-4 w-4" />
                    Generate Job ID &amp; Send to Inventory Team
                  </button>
                </form>
              ) : (
                selectedJob && (
                  <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 text-xs">
                    <p className="font-bold text-woodcraft-navy">Completed Verification Checklist</p>
                    {(selectedJob.orderVerification?.checklist || []).map((c, idx) => (
                      <div key={idx} className="flex flex-wrap items-center justify-between gap-2 rounded bg-white px-2.5 py-1.5">
                        <span className="text-slate-700">{c.label}</span>
                        <span className="font-semibold text-emerald-700">
                          {c.notApplicable ? `N/A (${c.reason})` : 'Verified'}
                        </span>
                      </div>
                    ))}
                    {selectedJob.orderVerification?.remarks && (
                      <p className="pt-1 text-slate-600">
                        <strong>Remarks:</strong> {selectedJob.orderVerification.remarks}
                      </p>
                    )}
                  </div>
                )
              )}
            </>
          )}
        </div>
      </div>

      {/* Confirmation Modal */}
      {confirmOpen && selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="text-base font-extrabold text-woodcraft-navy">
              Confirm Job ID Generation
            </h3>
            <div className="space-y-1.5 rounded-xl bg-woodcraft-surface p-3 text-xs text-slate-700">
              <p><span className="font-semibold">Linked Order:</span> {selectedOrder.orderId}</p>
              <p><span className="font-semibold">Customer:</span> {selectedOrder.customer?.name}</p>
              <p><span className="font-semibold">Generated ID:</span> Auto-assigned (<code>JOB-{currentYear}-NNN</code>)</p>
              <p><span className="font-semibold">Checklist Verified:</span> {verifiedCount}/{checklist.length}</p>
              <p><span className="font-semibold">Next Department:</span> Inventory Team (Raw Material Check)</p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmOpen(false)}
                className="btn-secondary text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmGenerate}
                className="btn-primary text-xs disabled:opacity-60"
              >
                {submitting ? 'Generating...' : 'Confirm & Forward to Inventory'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox Preview */}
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
                  onClick={() => openOrderAttachment(activeOrder._id, lightboxImage, true)}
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
