import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Eye,
  FileSearch,
  FileText,
  FolderCheck,
  Inbox,
  PackageCheck,
  PauseCircle,
  Search,
  Send,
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

const M06_STEPS = [
  { id: 1, label: 'Receive Verified Job', icon: Inbox },
  { id: 2, label: 'Review Inventory Report', icon: FileSearch },
  { id: 3, label: 'Verify Design & Specs', icon: FolderCheck },
  { id: 4, label: 'Confirm Requirements', icon: ClipboardCheck },
  { id: 5, label: 'Mark Readiness', icon: PackageCheck },
  { id: 6, label: 'Forward to Sales Mgr', icon: Send },
];

const READINESS_CHECKLIST = [
  'Inventory verification completed',
  'All required materials are available',
  'Design files (PDF / DWG) are verified',
  'Measurements & specifications are clear',
  'Customer requirements are complete',
  'No pending information or documents',
  'Job is ready for production',
];

const STOCK_LABEL = {
  Available: 'Available',
  Partial: 'Partially Available',
  Shortage: 'Unavailable',
};

const DECISION_META = {
  'Production Ready': {
    title: 'Production Ready',
    nextAction: 'All requirements met — forward job to Sales Manager (Module 07 — Project Review)',
    btnClass: 'bg-emerald-600 text-white hover:bg-emerald-700',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    icon: CheckCircle2,
  },
  'On Hold': {
    title: 'On Hold',
    nextAction: 'Hold job at Module 06 pending missing materials/documents & notify Inventory',
    btnClass: 'bg-amber-500 text-white hover:bg-amber-600',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
    icon: PauseCircle,
  },
  'Not Ready': {
    title: 'Not Ready',
    nextAction: 'Return job to Inventory (Module 05 Shortage/Hold) for clarification & notify Inventory',
    btnClass: 'bg-rose-600 text-white hover:bg-rose-700',
    badgeClass: 'border-rose-200 bg-rose-50 text-rose-800',
    icon: XCircle,
  },
};

function makeChecklist() {
  return READINESS_CHECKLIST.map((label) => ({ label, checked: false }));
}

export default function M06ReadinessPage() {
  const [allJobs, setAllJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('PENDING');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState(null);

  const [checklist, setChecklist] = useState(makeChecklist);
  const [remarks, setRemarks] = useState('');
  const [confirmStatus, setConfirmStatus] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [lightboxImage, setLightboxImage] = useState(null);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/jobs');
      const list = res.data || [];
      setAllJobs(list);
      const pending = list.filter((j) => j.currentModule === 6 && j.overallStatus !== 'On Hold');
      const hold = list.filter((j) => j.currentModule === 6 && j.overallStatus === 'On Hold');
      const target = activeTab === 'HOLD' ? hold : pending;
      setSelectedId((prev) =>
        prev && list.some((j) => j._id === prev) ? prev : target[0]?._id || null
      );
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load jobs for readiness review');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pendingJobs = useMemo(
    () => allJobs.filter((j) => j.currentModule === 6 && j.overallStatus !== 'On Hold'),
    [allJobs]
  );
  const holdJobs = useMemo(
    () => allJobs.filter((j) => j.currentModule === 6 && j.overallStatus === 'On Hold'),
    [allJobs]
  );
  const readyJobs = useMemo(
    () => allJobs.filter((j) => j.readiness?.status === 'Production Ready' && j.currentModule >= 7),
    [allJobs]
  );

  const visibleJobs = useMemo(() => {
    const base =
      activeTab === 'PENDING' ? pendingJobs : activeTab === 'HOLD' ? holdJobs : readyJobs;
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (j) =>
        (j.jobId || '').toLowerCase().includes(q) ||
        (j.order?.orderId || '').toLowerCase().includes(q) ||
        (j.order?.customer?.name || '').toLowerCase().includes(q) ||
        (j.order?.customer?.mobile || '').toLowerCase().includes(q)
    );
  }, [activeTab, pendingJobs, holdJobs, readyJobs, search]);

  const selected = useMemo(
    () => allJobs.find((j) => j._id === selectedId) || visibleJobs[0] || null,
    [allJobs, selectedId, visibleJobs]
  );

  useEffect(() => {
    setChecklist(makeChecklist());
    setRemarks(selected?.currentModule === 6 ? selected?.readiness?.remarks || '' : '');
    setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?._id, activeTab]);

  const featuredImage = useMemo(() => {
    if (!selected?.order?.attachments?.length) return null;
    return selected.order.attachments.find((a) => isImageAttachment(a) && isCloudinaryUrl(a)) || null;
  }, [selected]);

  const checkedCount = checklist.filter((c) => c.checked).length;
  const isEditable = selected && selected.currentModule === 6 && activeTab !== 'READY';

  const activeStep = useMemo(() => {
    if (activeTab === 'READY') return 6;
    if (!selected) return 1;
    if (checkedCount === checklist.length) return 5;
    if (checkedCount > 0) return 4;
    return 2;
  }, [activeTab, selected, checkedCount, checklist.length]);

  const requestDecision = (targetStatus) => {
    setError('');
    setSuccessMsg('');
    if (!selected) return;

    if (['On Hold', 'Not Ready'].includes(targetStatus) && !remarks.trim()) {
      setError(`Remarks are required when marking a job as "${targetStatus}".`);
      return;
    }
    if (remarks.trim().length > 500) {
      setError('Readiness Remarks cannot exceed 500 characters.');
      return;
    }
    if (targetStatus === 'Production Ready') {
      if (selected.stockVerificationStatus !== 'Available') {
        setError('Cannot mark Production Ready while Inventory status has shortages. Use On Hold or Not Ready.');
        return;
      }
      if (checkedCount < checklist.length) {
        setError('Please verify all 7 Production Readiness checklist items before forwarding.');
        return;
      }
    }
    setConfirmStatus(targetStatus);
  };

  const executeDecision = async () => {
    if (!selected || !confirmStatus) return;
    setSubmitting(true);
    setError('');
    try {
      await api.post(`/jobs/${selected._id}/readiness`, {
        materialAvailability: selected.stockVerificationStatus === 'Available' ? 'Available' : 'Shortage',
        designAndSpecReady: checklist.every((c) => c.checked),
        checklist,
        status: confirmStatus,
        remarks: remarks.trim(),
      });
      const msg =
        confirmStatus === 'Production Ready'
          ? `Job ${selected.jobId} marked Production Ready and forwarded to Sales Manager (Module 07)!`
          : confirmStatus === 'On Hold'
            ? `Job ${selected.jobId} placed On Hold and Inventory notified.`
            : `Job ${selected.jobId} returned to Inventory (Module 05) as Not Ready.`;
      setConfirmStatus(null);
      setSuccessMsg(msg);
      await loadData();
    } catch (err) {
      setConfirmStatus(null);
      setError(err.response?.data?.message || 'Failed to update readiness');
    } finally {
      setSubmitting(false);
    }
  };

  const previewDoc = (att) => {
    if (isImageAttachment(att) && isCloudinaryUrl(att)) {
      setLightboxImage(att);
      return;
    }
    openOrderAttachment(selected.order._id, att, false);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-woodcraft-green">
            Module 06 • PO Team
          </span>
          <h1 className="text-xl font-extrabold text-woodcraft-navy">
            Production Readiness Confirmation
          </h1>
        </div>
        <button type="button" onClick={loadData} className="btn-secondary text-xs">
          Refresh Queue
        </button>
      </div>

      {/* 6-Step Workflow Bar */}
      <div className="card overflow-x-auto p-4">
        <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">
          Production Readiness Workflow (6 Steps)
        </p>
        <div className="flex min-w-[660px] items-center justify-between gap-1">
          {M06_STEPS.map((step, i) => {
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
                {i < M06_STEPS.length - 1 && (
                  <div className={`mx-1 mb-5 h-0.5 flex-1 ${done ? 'bg-woodcraft-green' : 'bg-slate-200'}`} />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Banners */}
      {successMsg && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          <span className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 flex-shrink-0" />{successMsg}</span>
          <button type="button" onClick={() => setSuccessMsg('')}><X className="h-4 w-4" /></button>
        </div>
      )}
      {error && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          <span className="flex items-center gap-2"><AlertCircle className="h-4 w-4 flex-shrink-0" />{error}</span>
          <button type="button" onClick={() => setError('')}><X className="h-4 w-4" /></button>
        </div>
      )}

      {/* Tabs + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            { key: 'PENDING', label: `Pending Review (${pendingJobs.length})` },
            { key: 'HOLD', label: `On Hold (${holdJobs.length})` },
            { key: 'READY', label: `Production Ready (${readyJobs.length})` },
          ].map((tab) => (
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
              {tab.label}
            </button>
          ))}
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

      {/* Main Layout */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Queue Sidebar */}
        <div className="card space-y-2 lg:col-span-1">
          <h2 className="text-sm font-bold text-woodcraft-navy">
            {activeTab === 'PENDING'
              ? `Inventory-Verified Jobs (${visibleJobs.length})`
              : activeTab === 'HOLD'
                ? `Jobs On Hold (${visibleJobs.length})`
                : `Production Ready (${visibleJobs.length})`}
          </h2>
          {loading ? (
            <p className="py-8 text-center text-xs text-slate-400">Loading...</p>
          ) : visibleJobs.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">No jobs in this queue</p>
          ) : (
            <div className="max-h-[680px] space-y-2 overflow-y-auto pr-1">
              {visibleJobs.map((j) => (
                <button
                  key={j._id}
                  type="button"
                  onClick={() => {
                    setSelectedId(j._id);
                    setSuccessMsg('');
                  }}
                  className={`block w-full rounded-xl border p-3 text-left transition ${
                    selected?._id === j._id
                      ? 'border-woodcraft-green bg-emerald-50/50'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-woodcraft-navy">{j.jobId}</span>
                    <StatusBadge status={j.stockVerificationStatus} />
                  </div>
                  <p className="mt-1 text-xs font-semibold text-slate-800">
                    {j.order?.customer?.name} ({j.order?.orderId})
                  </p>
                  <p className="text-[11px] text-slate-500">{j.order?.items?.[0]?.name}</p>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Review Panel */}
        <div className="card space-y-5 lg:col-span-2">
          {!selected ? (
            <p className="py-16 text-center text-xs text-slate-400">
              Select a job to review inventory report and confirm production readiness.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-base font-extrabold text-woodcraft-navy">
                    {selected.jobId} <span className="text-xs font-normal text-slate-500">({selected.order?.orderId})</span>
                  </h2>
                  <p className="text-xs text-slate-500">
                    Inventory Verified by {selected.stockVerifiedBy?.name || 'Inventory Team'}
                    {selected.stockVerifiedAt ? ` • ${new Date(selected.stockVerifiedAt).toLocaleString()}` : ''}
                  </p>
                </div>
                <StatusBadge status={`Stock: ${selected.stockVerificationStatus}`} />
              </div>

              {/* Live 13-Stage Project Tracking */}
              <ProjectTrackingBar order={selected.order} job={selected} />

              {/* Job & Verification Details + Status Panel */}
              <div className="grid gap-4 md:grid-cols-2">
                <div className="flex gap-3 rounded-xl bg-woodcraft-surface p-4 text-xs">
                  {featuredImage && (
                    <button
                      type="button"
                      onClick={() => setLightboxImage(featuredImage)}
                      className="h-24 w-24 flex-shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white"
                    >
                      <img src={featuredImage.path} alt={featuredImage.originalName} className="h-full w-full object-cover" />
                    </button>
                  )}
                  <div className="space-y-1">
                    <p className="font-bold text-woodcraft-navy">Job &amp; Verification Details</p>
                    <p><span className="font-semibold text-slate-600">Customer:</span> {selected.order?.customer?.name}</p>
                    <p>
                      <span className="font-semibold text-slate-600">Furniture:</span>{' '}
                      {selected.order?.items?.map((i) => `${i.name} (${i.quantity} Qty)`).join(', ')}
                    </p>
                    <p>
                      <span className="font-semibold text-slate-600">Order Value:</span>{' '}
                      ₹{(selected.order?.orderValue || 0).toLocaleString('en-IN')}
                    </p>
                    <p>
                      <span className="font-semibold text-slate-600">Material Status:</span>{' '}
                      <strong>{selected.stockVerificationStatus}</strong>
                    </p>
                    {selected.stockVerificationRemarks && (
                      <p className="text-slate-600">
                        <span className="font-semibold">Inventory Remarks:</span> {selected.stockVerificationRemarks}
                      </p>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 text-xs">
                  <p className="font-bold text-woodcraft-navy">Production Readiness Status</p>
                  <p className="flex items-center gap-2">
                    <span className="font-semibold text-slate-600">Current Status:</span>
                    <StatusBadge status={selected.readiness?.status || 'Pending'} />
                  </p>
                  <p>
                    <span className="font-semibold text-slate-600">Updated By:</span>{' '}
                    {selected.readiness?.updatedBy?.name || 'PO Team'}
                  </p>
                  <p>
                    <span className="font-semibold text-slate-600">Updated Date:</span>{' '}
                    {selected.readiness?.updatedAt
                      ? new Date(selected.readiness.updatedAt).toLocaleString()
                      : 'Pending confirmation'}
                  </p>
                  {selected.readiness?.remarks && (
                    <p className="text-slate-700">
                      <span className="font-semibold">Remarks:</span> {selected.readiness.remarks}
                    </p>
                  )}
                </div>
              </div>

              {/* Inventory Verification Report (Read-Only) */}
              {selected.materialRequirements?.length > 0 && (
                <div className="space-y-2">
                  <p className="label-text">Inventory Verification Report ({selected.materialRequirements.length} materials)</p>
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-woodcraft-surface text-[11px] uppercase text-slate-600">
                        <tr>
                          <th className="px-3 py-2">S.No</th>
                          <th className="px-3 py-2">Raw Material</th>
                          <th className="px-3 py-2">Required</th>
                          <th className="px-3 py-2">Available</th>
                          <th className="px-3 py-2">Shortage</th>
                          <th className="px-3 py-2">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selected.materialRequirements.map((m, idx) => (
                          <tr key={idx}>
                            <td className="px-3 py-1.5 text-slate-500">{idx + 1}</td>
                            <td className="px-3 py-1.5 font-semibold">{m.materialName}</td>
                            <td className="px-3 py-1.5">{m.requiredQty} {m.unit}</td>
                            <td className="px-3 py-1.5">{m.availableQty} {m.unit}</td>
                            <td className="px-3 py-1.5 text-rose-600">{m.shortageQty} {m.unit}</td>
                            <td className="px-3 py-1.5">
                              <StatusBadge status={STOCK_LABEL[m.status] || m.status} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* References & Documents */}
              {selected.order?.attachments?.length > 0 && (
                <div className="space-y-2">
                  <p className="label-text">References &amp; Documents ({selected.order.attachments.length})</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {ATTACHMENT_CATEGORIES.flatMap((cat) =>
                      selected.order.attachments
                        .filter((a) => a.kind === cat.kind)
                        .map((a) => (
                          <div
                            key={a._id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
                          >
                            <div className="flex min-w-0 items-center gap-2 truncate">
                              {isImageAttachment(a) && isCloudinaryUrl(a) ? (
                                <img src={a.path} alt={a.originalName} className="h-9 w-9 flex-shrink-0 rounded object-cover" />
                              ) : (
                                <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded bg-slate-100 text-woodcraft-navy">
                                  <FileText className="h-4 w-4" />
                                </div>
                              )}
                              <div className="min-w-0 truncate">
                                <p className="truncate font-semibold text-slate-800">{a.originalName}</p>
                                <p className="text-[10px] text-slate-400">{cat.label} • {formatFileSize(a.size)}</p>
                              </div>
                            </div>
                            <div className="flex flex-shrink-0 items-center gap-1">
                              {!isDwgAttachment(a) && (
                                <button type="button" onClick={() => previewDoc(a)} className="rounded p-1 text-slate-600 hover:bg-slate-100 hover:text-woodcraft-green" title="Preview">
                                  <Eye className="h-3.5 w-3.5" />
                                </button>
                              )}
                              <button type="button" onClick={() => openOrderAttachment(selected.order._id, a, true)} className="rounded p-1 text-slate-600 hover:bg-slate-100 hover:text-woodcraft-green" title="Download">
                                <Download className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))
                    )}
                  </div>
                </div>
              )}

              {/* Checklist & 3 Color-Coded Action Buttons */}
              {isEditable ? (
                <div className="space-y-4 rounded-xl border border-slate-200 bg-woodcraft-surface p-4">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-woodcraft-navy">
                      Production Readiness Checklist ({checkedCount}/{checklist.length})
                    </p>
                    <button
                      type="button"
                      onClick={() => setChecklist((prev) => prev.map((c) => ({ ...c, checked: true })))}
                      className="text-[11px] font-semibold text-woodcraft-green hover:underline"
                    >
                      Mark all verified
                    </button>
                  </div>

                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {checklist.map((item, idx) => (
                      <label key={item.label} className="flex cursor-pointer items-center gap-2 rounded-lg bg-white px-2.5 py-2 text-[11px] text-slate-700 shadow-sm">
                        <input
                          type="checkbox"
                          checked={item.checked}
                          onChange={() =>
                            setChecklist((prev) =>
                              prev.map((c, i) => (i === idx ? { ...c, checked: !c.checked } : c))
                            )
                          }
                          className="rounded border-slate-300 text-woodcraft-green"
                        />
                        <span>{item.label}</span>
                      </label>
                    ))}
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <label className="label-text">
                        Readiness Remarks <span className="font-normal text-slate-400">(Required for On Hold / Not Ready)</span>
                      </label>
                      <span className="text-[10px] text-slate-400">{remarks.length}/500</span>
                    </div>
                    <textarea
                      rows={2}
                      maxLength={500}
                      className="input-field"
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      placeholder="Confirm readiness or specify missing materials/documents..."
                    />
                  </div>

                  <div className="grid gap-2.5 sm:grid-cols-3">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => requestDecision('Production Ready')}
                      className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-4 w-4" /> Production Ready
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => requestDecision('On Hold')}
                      className="flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-amber-600 disabled:opacity-60"
                    >
                      <PauseCircle className="h-4 w-4" /> On Hold
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => requestDecision('Not Ready')}
                      className="flex items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-rose-700 disabled:opacity-60"
                    >
                      <XCircle className="h-4 w-4" /> Not Ready
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 text-xs">
                  <p className="font-bold text-woodcraft-navy">Completed Readiness Checklist</p>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {(selected.readiness?.checklist || []).map((c, idx) => (
                      <div key={idx} className="flex items-center justify-between rounded bg-white px-2.5 py-1.5">
                        <span className="text-slate-700">{c.label}</span>
                        <span className="font-semibold text-emerald-700">{c.checked ? 'Verified' : '—'}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Confirmation Modal */}
      {confirmStatus && selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center gap-3">
              {(() => {
                const Icon = DECISION_META[confirmStatus].icon;
                return (
                  <div className={`flex h-10 w-10 items-center justify-center rounded-full border ${DECISION_META[confirmStatus].badgeClass}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                );
              })()}
              <div>
                <h3 className="text-base font-extrabold text-woodcraft-navy">
                  Confirm: {DECISION_META[confirmStatus].title}
                </h3>
                <p className="text-xs text-slate-500">{selected.jobId} • {selected.order?.orderId}</p>
              </div>
            </div>
            <div className="space-y-1.5 rounded-xl bg-woodcraft-surface p-3 text-xs text-slate-700">
              <p><span className="font-semibold">Next Action:</span> {DECISION_META[confirmStatus].nextAction}</p>
              {remarks.trim() && <p><span className="font-semibold">Remarks:</span> {remarks.trim()}</p>}
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" disabled={submitting} onClick={() => setConfirmStatus(null)} className="btn-secondary text-xs">Cancel</button>
              <button
                type="button"
                disabled={submitting}
                onClick={executeDecision}
                className={`rounded-lg px-4 py-2 text-xs font-bold shadow-sm transition disabled:opacity-60 ${DECISION_META[confirmStatus].btnClass}`}
              >
                {submitting ? 'Submitting...' : `Confirm ${DECISION_META[confirmStatus].title}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox Preview */}
      {lightboxImage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4" onClick={() => setLightboxImage(null)}>
          <div className="relative max-h-[90vh] max-w-4xl overflow-hidden rounded-2xl bg-white p-2 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-3 py-2">
              <p className="truncate text-xs font-bold text-woodcraft-navy">{lightboxImage.originalName}</p>
              <button type="button" onClick={() => setLightboxImage(null)} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <img src={lightboxImage.path} alt={lightboxImage.originalName} className="max-h-[78vh] w-auto rounded-lg object-contain" />
          </div>
        </div>
      )}
    </div>
  );
}
