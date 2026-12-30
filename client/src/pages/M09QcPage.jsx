import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Eye,
  FileText,
  Image as ImageIcon,
  Inbox,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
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

const QC_STEPS = [
  { id: 1, label: 'Receive Completed Job', icon: Inbox },
  { id: 2, label: 'Inspect Furniture', icon: ShieldCheck },
  { id: 3, label: 'Verify Specs & Finish', icon: ClipboardCheck },
  { id: 4, label: 'Upload QC Photos', icon: Camera },
  { id: 5, label: 'Approve / Fail (Rework)', icon: CheckCircle2 },
  { id: 6, label: 'Forward to Accounts', icon: Send },
];

const DEFAULT_QC_ITEMS = [
  'Dimensions (L × W × H)',
  'Design & Model',
  'Material & Build Quality',
  'Finishing & Polish',
  'Fittings & Stability',
  'Overall Quality',
];

const DECISION_META = {
  Approved: {
    title: 'QC Passed',
    nextAction: 'Furniture meets all quality standards — forward to Accounts (Module 10 — Final Payment)',
    btnClass: 'bg-emerald-600 text-white hover:bg-emerald-700',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    icon: CheckCircle2,
  },
  'Rework Required': {
    title: 'QC Failed (Rework)',
    nextAction: 'Send back to Production (Module 08) with defect remarks for rework & re-inspection',
    btnClass: 'bg-amber-500 text-white hover:bg-amber-600',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
    icon: RotateCcw,
  },
  Rejected: {
    title: 'Reject (QC)',
    nextAction: 'Close QC as rejected with mandatory defect description & notify Admin',
    btnClass: 'bg-rose-600 text-white hover:bg-rose-700',
    badgeClass: 'border-rose-200 bg-rose-50 text-rose-800',
    icon: XCircle,
  },
};

function makeChecklist() {
  return DEFAULT_QC_ITEMS.map((item) => ({ item, status: 'Pass', remarks: '' }));
}

export default function M09QcPage() {
  const [allJobs, setAllJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('PENDING');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState(null);

  const [checklist, setChecklist] = useState(makeChecklist);
  const [defectDescription, setDefectDescription] = useState('');
  const [photos, setPhotos] = useState([]);
  const [photoPreviews, setPhotoPreviews] = useState([]);

  const [confirmResult, setConfirmResult] = useState(null);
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
      const pending = list.filter((j) => j.currentModule === 9 && j.overallStatus !== 'QC Rejected');
      setSelectedId((prev) =>
        prev && list.some((j) => j._id === prev) ? prev : pending[0]?._id || null
      );
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load QC jobs');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const urls = photos.map((f) => ({ name: f.name, size: f.size, url: URL.createObjectURL(f) }));
    setPhotoPreviews(urls);
    return () => urls.forEach((u) => URL.revokeObjectURL(u.url));
  }, [photos]);

  const pendingJobs = useMemo(
    () => allJobs.filter((j) => j.currentModule === 9 && j.overallStatus !== 'QC Rejected'),
    [allJobs]
  );
  const reworkJobs = useMemo(
    () => allJobs.filter((j) => j.overallStatus === 'Rework Required'),
    [allJobs]
  );
  const passedJobs = useMemo(
    () => allJobs.filter((j) => j.qcInspection?.result === 'Approved' && j.currentModule >= 10),
    [allJobs]
  );
  const rejectedJobs = useMemo(
    () => allJobs.filter((j) => j.overallStatus === 'QC Rejected'),
    [allJobs]
  );

  const visibleJobs = useMemo(() => {
    const base =
      activeTab === 'PENDING'
        ? pendingJobs
        : activeTab === 'REWORK'
          ? reworkJobs
          : activeTab === 'PASSED'
            ? passedJobs
            : rejectedJobs;
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (j) =>
        (j.jobId || '').toLowerCase().includes(q) ||
        (j.order?.orderId || '').toLowerCase().includes(q) ||
        (j.order?.customer?.name || '').toLowerCase().includes(q) ||
        (j.order?.items?.[0]?.name || '').toLowerCase().includes(q)
    );
  }, [activeTab, pendingJobs, reworkJobs, passedJobs, rejectedJobs, search]);

  const selected = useMemo(
    () => allJobs.find((j) => j._id === selectedId) || visibleJobs[0] || null,
    [allJobs, selectedId, visibleJobs]
  );

  useEffect(() => {
    setChecklist(makeChecklist());
    setDefectDescription('');
    setPhotos([]);
    setError('');
  }, [selected?._id, activeTab]);

  const hasFail = checklist.some((c) => c.status === 'Fail');
  const isEditable = selected && selected.currentModule === 9 && activeTab === 'PENDING';

  const productionPhotos = useMemo(() => {
    const list = [];
    for (const t of selected?.productionTasks || []) {
      for (const p of t.photos || []) list.push({ ...p, taskName: t.taskName });
    }
    return list;
  }, [selected]);

  const featuredImage = useMemo(() => {
    if (!selected?.order?.attachments?.length) return null;
    return selected.order.attachments.find((a) => isImageAttachment(a) && isCloudinaryUrl(a)) || null;
  }, [selected]);

  const activeStep = useMemo(() => {
    if (activeTab === 'PASSED') return 6;
    if (!selected) return 1;
    if (photos.length > 0) return 5;
    if (checklist.some((c) => c.remarks.trim() || c.status === 'Fail')) return 3;
    return 2;
  }, [activeTab, selected, photos.length, checklist]);

  const addPhotos = (fileList) => {
    const incoming = Array.from(fileList || []);
    const valid = [];
    const bad = [];
    for (const f of incoming) {
      const ext = `.${(f.name.split('.').pop() || '').toLowerCase()}`;
      if (!['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
        bad.push(`"${f.name}" is not a supported image (JPG/PNG/WEBP)`);
      } else if (f.size > 10 * 1024 * 1024) {
        bad.push(`"${f.name}" exceeds 10 MB`);
      } else {
        valid.push(f);
      }
    }
    if (bad.length) setError(bad.join('. '));
    else setError('');
    setPhotos((prev) => [...prev, ...valid].slice(0, 5));
  };

  const requestDecision = (resType) => {
    setError('');
    setSuccessMsg('');
    if (!selected) return;
    if (resType === 'Approved' && hasFail) {
      setError('Cannot mark QC Passed while any checklist parameter is marked Fail.');
      return;
    }
    if (['Rework Required', 'Rejected'].includes(resType) && !defectDescription.trim()) {
      setError(`Defect Description is required when choosing "${resType}".`);
      return;
    }
    setConfirmResult(resType);
  };

  const executeDecision = async () => {
    if (!selected || !confirmResult) return;
    setSubmitting(true);
    setError('');
    try {
      const formData = new FormData();
      formData.append(
        'data',
        JSON.stringify({
          checklist,
          result: confirmResult,
          defectDescription: defectDescription.trim(),
        })
      );
      for (const f of photos) formData.append('qcPhotos', f);
      await api.post(`/jobs/${selected._id}/qc`, formData);
      setConfirmResult(null);
      setSuccessMsg(
        confirmResult === 'Approved'
          ? `Job ${selected.jobId} passed QC and forwarded to Accounts (Module 10 — Final Payment)!`
          : confirmResult === 'Rework Required'
            ? `Job ${selected.jobId} sent back to Production (Module 08) for rework.`
            : `Job ${selected.jobId} rejected in QC and Admin notified.`
      );
      setPhotos([]);
      setDefectDescription('');
      await loadData();
    } catch (err) {
      setConfirmResult(null);
      setError(err.response?.data?.message || 'Failed to submit QC result');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-woodcraft-green">
            Module 09 • Sales Manager (QC)
          </span>
          <h1 className="text-xl font-extrabold text-woodcraft-navy">
            Quality Control (QC) Inspection
          </h1>
        </div>
        <button type="button" onClick={loadData} className="btn-secondary text-xs">
          Refresh Queue
        </button>
      </div>

      {/* 6-Step QC Workflow Bar */}
      <div className="card overflow-x-auto p-4">
        <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">
          Workflow – Quality Control (6 Steps)
        </p>
        <div className="flex min-w-[660px] items-center justify-between gap-1">
          {QC_STEPS.map((step, i) => {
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
                {i < QC_STEPS.length - 1 && (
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
            { key: 'PENDING', label: `Pending QC (${pendingJobs.length})` },
            { key: 'REWORK', label: `Rework Sent (${reworkJobs.length})` },
            { key: 'PASSED', label: `QC Passed (${passedJobs.length})` },
            { key: 'REJECTED', label: `Rejected (${rejectedJobs.length})` },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setActiveTab(tab.key);
                setSelectedId(null);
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
              ? `Jobs Pending QC (${visibleJobs.length})`
              : activeTab === 'REWORK'
                ? `In Rework (${visibleJobs.length})`
                : activeTab === 'PASSED'
                  ? `QC Passed (${visibleJobs.length})`
                  : `QC Rejected (${visibleJobs.length})`}
          </h2>
          {loading ? (
            <p className="py-8 text-center text-xs text-slate-400">Loading...</p>
          ) : visibleJobs.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">No jobs in this queue</p>
          ) : (
            visibleJobs.map((j) => (
              <button
                key={j._id}
                type="button"
                onClick={() => setSelectedId(j._id)}
                className={`block w-full rounded-xl border p-3 text-left transition ${
                  selected?._id === j._id
                    ? 'border-woodcraft-green bg-emerald-50/50'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-woodcraft-navy">{j.jobId}</span>
                  <StatusBadge status={j.overallStatus} />
                </div>
                <p className="mt-1 text-xs font-semibold text-slate-800">{j.order?.customer?.name}</p>
                <p className="text-[11px] text-slate-500">
                  {j.order?.items?.[0]?.name}
                  {j.qcHistory?.length > 0 && ` • ${j.qcHistory.length} QC round(s)`}
                </p>
              </button>
            ))
          )}
        </div>

        {/* Inspection Workspace */}
        <div className="card space-y-5 lg:col-span-2">
          {!selected ? (
            <p className="py-16 text-center text-xs text-slate-400">
              Select a completed job to inspect furniture quality and record QC result.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-base font-extrabold text-woodcraft-navy">
                    {selected.jobId} <span className="text-xs font-normal text-slate-500">({selected.order?.orderId})</span>
                  </h2>
                  <p className="text-xs text-slate-500">
                    {selected.order?.items?.map((i) => `${i.name} (${i.quantity} Qty)`).join(', ')}
                  </p>
                </div>
                <StatusBadge status={selected.overallStatus} />
              </div>

              {/* Live 13-Stage Project Tracking */}
              <ProjectTrackingBar order={selected.order} job={selected} />

              {/* Job Details + QC Status Summary */}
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
                    <p className="font-bold text-woodcraft-navy">QC Inspection – Job Details</p>
                    <p><span className="font-semibold text-slate-600">Customer:</span> {selected.order?.customer?.name}</p>
                    <p>
                      <span className="font-semibold text-slate-600">Production Completed:</span>{' '}
                      {selected.productionCompletedAt
                        ? new Date(selected.productionCompletedAt).toLocaleDateString()
                        : '—'}
                    </p>
                    <p>
                      <span className="font-semibold text-slate-600">Completed By:</span>{' '}
                      {selected.productionCompletedBy?.name || 'Production Team'}
                    </p>
                    {selected.productionCompletionRemarks && (
                      <p className="text-slate-600">
                        <span className="font-semibold">Prod. Remarks:</span> {selected.productionCompletionRemarks}
                      </p>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 text-xs">
                  <p className="font-bold text-woodcraft-navy">QC Status Summary</p>
                  <p className="flex items-center gap-2">
                    <span className="font-semibold text-slate-600">QC Status:</span>
                    <StatusBadge status={selected.qcInspection?.result || 'Pending'} />
                  </p>
                  <p>
                    <span className="font-semibold text-slate-600">Inspected By:</span>{' '}
                    {selected.qcInspection?.inspectedBy?.name || 'Sales Manager'}
                  </p>
                  <p>
                    <span className="font-semibold text-slate-600">Inspection Date:</span>{' '}
                    {selected.qcInspection?.inspectedAt
                      ? new Date(selected.qcInspection.inspectedAt).toLocaleString()
                      : 'Pending'}
                  </p>
                  {selected.qcInspection?.defectDescription && (
                    <p className="text-slate-700">
                      <span className="font-semibold">Remarks:</span> {selected.qcInspection.defectDescription}
                    </p>
                  )}
                </div>
              </div>

              {/* Production Photos Comparison & Design Files */}
              {(productionPhotos.length > 0 || selected.order?.attachments?.length > 0) && (
                <div className="grid gap-4 md:grid-cols-2">
                  {productionPhotos.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Production Photos from M08 ({productionPhotos.length})
                      </p>
                      <div className="grid grid-cols-3 gap-2">
                        {productionPhotos.map((p, i) => (
                          <button key={p._id || i} type="button" onClick={() => setLightboxImage(p)} className="overflow-hidden rounded-lg border border-slate-200 bg-white text-left">
                            <img src={p.path} alt={p.originalName} className="h-16 w-full object-cover" />
                            <p className="truncate px-1 py-0.5 text-[9px] font-semibold text-slate-600">{p.taskName}</p>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {selected.order?.attachments?.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Approved Design References ({selected.order.attachments.length})
                      </p>
                      <div className="space-y-1.5">
                        {ATTACHMENT_CATEGORIES.flatMap((cat) =>
                          selected.order.attachments
                            .filter((a) => a.kind === cat.kind)
                            .map((a) => (
                              <div key={a._id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px]">
                                <div className="flex min-w-0 items-center gap-1.5 truncate">
                                  <FileText className="h-3.5 w-3.5 flex-shrink-0 text-woodcraft-green" />
                                  <span className="truncate font-medium">{a.originalName}</span>
                                  <span className="text-slate-400">({formatFileSize(a.size)})</span>
                                </div>
                                <div className="flex items-center gap-1">
                                  {!isDwgAttachment(a) && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        isImageAttachment(a) && isCloudinaryUrl(a)
                                          ? setLightboxImage(a)
                                          : openOrderAttachment(selected.order._id, a, false)
                                      }
                                      className="text-slate-600 hover:text-woodcraft-green"
                                    >
                                      <Eye className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                  <button type="button" onClick={() => openOrderAttachment(selected.order._id, a, true)} className="text-slate-600 hover:text-woodcraft-green">
                                    <Download className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>
                            ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Checklist & Decision Controls */}
              {isEditable ? (
                <div className="space-y-4 rounded-xl border border-slate-200 bg-woodcraft-surface p-4">
                  <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-woodcraft-surface text-[11px] uppercase text-slate-600">
                        <tr>
                          <th className="px-3 py-2">QC Parameter</th>
                          <th className="px-3 py-2">Check</th>
                          <th className="px-3 py-2">Remarks</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {checklist.map((c, idx) => (
                          <tr key={c.item}>
                            <td className="px-3 py-2 font-semibold text-slate-700">{c.item}</td>
                            <td className="px-3 py-2">
                              <select
                                className="input-field w-32 py-1 text-xs"
                                value={c.status}
                                onChange={(e) =>
                                  setChecklist((prev) =>
                                    prev.map((x, i) => (i === idx ? { ...x, status: e.target.value } : x))
                                  )
                                }
                              >
                                {['Pass', 'Fail', 'Not Applicable'].map((s) => (
                                  <option key={s} value={s}>{s}</option>
                                ))}
                              </select>
                            </td>
                            <td className="px-3 py-2">
                              <input
                                type="text"
                                maxLength={300}
                                value={c.remarks}
                                onChange={(e) =>
                                  setChecklist((prev) =>
                                    prev.map((x, i) => (i === idx ? { ...x, remarks: e.target.value } : x))
                                  )
                                }
                                placeholder="e.g., As per spec"
                                className="input-field py-1 text-xs"
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Upload QC Photos */}
                  <div className="space-y-2">
                    <p className="label-text">QC Photos &amp; Inspection Evidence (JPG/PNG/WEBP, max 5 × 10 MB)</p>
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                      {photoPreviews.map((p, idx) => (
                        <div key={`${p.name}-${idx}`} className="relative overflow-hidden rounded-lg border border-slate-200 bg-white">
                          <img src={p.url} alt={p.name} className="h-20 w-full object-cover" />
                          <button
                            type="button"
                            onClick={() => setPhotos((prev) => prev.filter((_, i) => i !== idx))}
                            className="absolute right-1 top-1 rounded-full bg-white/90 p-1 text-rose-600 shadow"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                      {photos.length < 5 && (
                        <label className="flex h-20 cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-emerald-300 bg-white text-[10px] font-semibold text-woodcraft-green hover:bg-emerald-50">
                          <Upload className="mb-1 h-4 w-4" /> Upload
                          <input
                            type="file"
                            accept=".jpg,.jpeg,.png,.webp"
                            multiple
                            className="hidden"
                            onChange={(e) => {
                              addPhotos(e.target.files);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      )}
                    </div>
                  </div>

                  {/* Remarks / Defect Description */}
                  <div>
                    <div className="flex items-center justify-between">
                      <label className="label-text">
                        Inspection Remarks / Defect Description{' '}
                        <span className="font-normal text-slate-400">(Required for Rework / Reject)</span>
                      </label>
                      <span className="text-[10px] text-slate-400">{defectDescription.length}/1000</span>
                    </div>
                    <textarea
                      rows={2}
                      maxLength={1000}
                      className="input-field"
                      value={defectDescription}
                      onChange={(e) => setDefectDescription(e.target.value)}
                      placeholder="Quality verified and ready for final payment, or describe defects for rework..."
                    />
                  </div>

                  {hasFail && (
                    <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
                      One or more checklist parameters are marked <strong>Fail</strong>. QC Passed is disabled until resolved.
                    </p>
                  )}

                  {/* 3 Color-Coded Action Buttons */}
                  <div className="grid gap-2.5 sm:grid-cols-3">
                    <button
                      type="button"
                      disabled={submitting || hasFail}
                      onClick={() => requestDecision('Approved')}
                      className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-4 w-4" /> QC Passed
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => requestDecision('Rework Required')}
                      className="flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-amber-600 disabled:opacity-60"
                    >
                      <RotateCcw className="h-4 w-4" /> QC Failed (Rework)
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => requestDecision('Rejected')}
                      className="flex items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-rose-700 disabled:opacity-60"
                    >
                      <XCircle className="h-4 w-4" /> Reject
                    </button>
                  </div>
                </div>
              ) : (
                selected.qcInspection?.photos?.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Saved QC Evidence Photos ({selected.qcInspection.photos.length})
                    </p>
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                      {selected.qcInspection.photos.map((p, i) => (
                        <button key={p._id || i} type="button" onClick={() => setLightboxImage(p)} className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                          <img src={p.path} alt={p.originalName} className="h-20 w-full object-cover" />
                        </button>
                      ))}
                    </div>
                  </div>
                )
              )}

              {/* QC History (Re-inspection Audit Trail) */}
              {selected.qcHistory?.length > 0 && (
                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    QC History ({selected.qcHistory.length} Round(s))
                  </p>
                  <div className="space-y-2">
                    {[...selected.qcHistory].reverse().map((h, i) => (
                      <div key={h._id || i} className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <StatusBadge status={h.result} />
                          <span className="text-[11px] text-slate-500">
                            {h.inspectedBy?.name || 'Sales Manager'} • {new Date(h.inspectedAt).toLocaleString()}
                          </span>
                        </div>
                        {h.defectDescription && <p className="mt-1 text-slate-700">{h.defectDescription}</p>}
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
      {confirmResult && selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center gap-3">
              {(() => {
                const Icon = DECISION_META[confirmResult].icon;
                return (
                  <div className={`flex h-10 w-10 items-center justify-center rounded-full border ${DECISION_META[confirmResult].badgeClass}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                );
              })()}
              <div>
                <h3 className="text-base font-extrabold text-woodcraft-navy">
                  Confirm: {DECISION_META[confirmResult].title}
                </h3>
                <p className="text-xs text-slate-500">{selected.jobId} • {selected.order?.orderId}</p>
              </div>
            </div>
            <div className="space-y-1.5 rounded-xl bg-woodcraft-surface p-3 text-xs text-slate-700">
              <p><span className="font-semibold">Next Action:</span> {DECISION_META[confirmResult].nextAction}</p>
              <p><span className="font-semibold">Photos Attached:</span> {photos.length}</p>
              {defectDescription.trim() && <p><span className="font-semibold">Remarks:</span> {defectDescription.trim()}</p>}
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" disabled={submitting} onClick={() => setConfirmResult(null)} className="btn-secondary text-xs">Cancel</button>
              <button
                type="button"
                disabled={submitting}
                onClick={executeDecision}
                className={`rounded-lg px-4 py-2 text-xs font-bold shadow-sm transition disabled:opacity-60 ${DECISION_META[confirmResult].btnClass}`}
              >
                {submitting ? 'Submitting...' : `Confirm ${DECISION_META[confirmResult].title}`}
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
