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
  RotateCcw,
  Search,
  UserCheck,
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

const M07_STEPS = [
  { id: 1, label: 'Receive Ready Job', icon: Inbox },
  { id: 2, label: 'Review Project Details', icon: FileSearch },
  { id: 3, label: 'Verify Design & Materials', icon: FolderCheck },
  { id: 4, label: 'Check Readiness Report', icon: ClipboardCheck },
  { id: 5, label: 'Approve / Reject / Return', icon: CheckCircle2 },
  { id: 6, label: 'Assign Team Leader', icon: UserCheck },
];

const REVIEW_CHECKLIST = [
  'Customer requirements are complete',
  'Design files and drawings are approved',
  'Measurements and specifications are clear',
  'Required materials are available',
  'Production readiness is confirmed',
  'Estimated production timeline is feasible',
];

const DECISION_META = {
  Approve: {
    title: 'Approve Project',
    nextAction: 'Assign project to selected Team Leader & forward to Production (Module 08)',
    btnClass: 'bg-emerald-600 text-white hover:bg-emerald-700',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    icon: CheckCircle2,
  },
  Reject: {
    title: 'Reject Project',
    nextAction: 'Close project with remarks & notify PO Team',
    btnClass: 'bg-rose-600 text-white hover:bg-rose-700',
    badgeClass: 'border-rose-200 bg-rose-50 text-rose-800',
    icon: XCircle,
  },
  Return: {
    title: 'Return for Rework',
    nextAction: 'Send back to PO Team (Module 06) for clarification / readiness update',
    btnClass: 'bg-amber-500 text-white hover:bg-amber-600',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
    icon: RotateCcw,
  },
};

function makeChecklist() {
  return REVIEW_CHECKLIST.map((label) => ({ label, checked: false }));
}

const todayStr = () => new Date().toISOString().slice(0, 10);
const weekLaterStr = () => new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);

export default function M07ProjectReviewPage() {
  const [allJobs, setAllJobs] = useState([]);
  const [leaders, setLeaders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('PENDING');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState(null);

  const [checklist, setChecklist] = useState(makeChecklist);
  const [assignedTeamLeader, setAssignedTeamLeader] = useState('');
  const [plannedStartDate, setPlannedStartDate] = useState(todayStr());
  const [plannedCompletionDate, setPlannedCompletionDate] = useState(weekLaterStr());
  const [notes, setNotes] = useState('');

  const [confirmDecision, setConfirmDecision] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [lightboxImage, setLightboxImage] = useState(null);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [jRes, uRes] = await Promise.all([
        api.get('/jobs'),
        api.get('/auth/users?role=team_leader'),
      ]);
      const jList = jRes.data || [];
      const lList = uRes.data || [];
      setAllJobs(jList);
      setLeaders(lList);
      if (lList.length > 0 && !assignedTeamLeader) {
        setAssignedTeamLeader(lList[0]._id);
      }
      const pending = jList.filter((j) => j.currentModule === 7 && j.overallStatus !== 'Project Rejected');
      setSelectedId((prev) =>
        prev && jList.some((j) => j._id === prev) ? prev : pending[0]?._id || null
      );
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load jobs for project review');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pendingJobs = useMemo(
    () => allJobs.filter((j) => j.currentModule === 7 && j.overallStatus !== 'Project Rejected'),
    [allJobs]
  );
  const approvedJobs = useMemo(
    () => allJobs.filter((j) => j.projectReview?.decision === 'Approve' && j.currentModule >= 8),
    [allJobs]
  );
  const rejectedJobs = useMemo(
    () => allJobs.filter((j) => j.overallStatus === 'Project Rejected'),
    [allJobs]
  );

  const visibleJobs = useMemo(() => {
    const base =
      activeTab === 'PENDING' ? pendingJobs : activeTab === 'APPROVED' ? approvedJobs : rejectedJobs;
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (j) =>
        (j.jobId || '').toLowerCase().includes(q) ||
        (j.order?.orderId || '').toLowerCase().includes(q) ||
        (j.order?.customer?.name || '').toLowerCase().includes(q) ||
        (j.projectReview?.assignedTeamLeader?.name || '').toLowerCase().includes(q)
    );
  }, [activeTab, pendingJobs, approvedJobs, rejectedJobs, search]);

  const selected = useMemo(
    () => allJobs.find((j) => j._id === selectedId) || visibleJobs[0] || null,
    [allJobs, selectedId, visibleJobs]
  );

  useEffect(() => {
    setChecklist(makeChecklist());
    setPlannedStartDate(todayStr());
    setPlannedCompletionDate(weekLaterStr());
    setNotes('');
    setError('');
    if (leaders.length > 0 && !assignedTeamLeader) {
      setAssignedTeamLeader(leaders[0]._id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?._id, activeTab]);

  const featuredImage = useMemo(() => {
    if (!selected?.order?.attachments?.length) return null;
    return selected.order.attachments.find((a) => isImageAttachment(a) && isCloudinaryUrl(a)) || null;
  }, [selected]);

  const checkedCount = checklist.filter((c) => c.checked).length;
  const isEditable = selected && selected.currentModule === 7 && activeTab === 'PENDING';

  const activeStep = useMemo(() => {
    if (activeTab === 'APPROVED') return 6;
    if (activeTab === 'REJECTED') return 5;
    if (!selected) return 1;
    if (checkedCount === checklist.length && assignedTeamLeader) return 5;
    if (checkedCount > 0) return 3;
    return 2;
  }, [activeTab, selected, checkedCount, checklist.length, assignedTeamLeader]);

  const requestDecision = (dec) => {
    setError('');
    setSuccessMsg('');
    if (!selected) return;

    if (['Return', 'Reject'].includes(dec) && !notes.trim()) {
      setError(`Review Remarks are required when choosing "${dec}".`);
      return;
    }
    if (notes.trim().length > 1000) {
      setError('Review Remarks cannot exceed 1000 characters.');
      return;
    }
    if (dec === 'Approve') {
      if (checkedCount < checklist.length) {
        setError('Please verify all 6 Project Review checklist items before approving.');
        return;
      }
      if (!assignedTeamLeader || !plannedStartDate || !plannedCompletionDate) {
        setError('Team Leader, Target Start Date, and Expected Completion Date are required.');
        return;
      }
      if (plannedStartDate > plannedCompletionDate) {
        setError('Target Start Date must be on or before Expected Completion Date.');
        return;
      }
    }
    setConfirmDecision(dec);
  };

  const executeDecision = async () => {
    if (!selected || !confirmDecision) return;
    setSubmitting(true);
    setError('');
    try {
      await api.post(`/jobs/${selected._id}/project-review`, {
        decision: confirmDecision,
        checklist,
        notes: notes.trim(),
        assignedTeamLeader: confirmDecision === 'Approve' ? assignedTeamLeader : undefined,
        plannedStartDate: confirmDecision === 'Approve' ? plannedStartDate : undefined,
        plannedCompletionDate: confirmDecision === 'Approve' ? plannedCompletionDate : undefined,
      });
      const tlName = leaders.find((l) => l._id === assignedTeamLeader)?.name || 'Team Leader';
      setConfirmDecision(null);
      setSuccessMsg(
        confirmDecision === 'Approve'
          ? `Project ${selected.jobId} approved and assigned to ${tlName} (Module 08 — Production)!`
          : confirmDecision === 'Return'
            ? `Project ${selected.jobId} returned to PO Team (Module 06) for rework.`
            : `Project ${selected.jobId} rejected and PO Team notified.`
      );
      await loadData();
    } catch (err) {
      setConfirmDecision(null);
      setError(err.response?.data?.message || 'Failed to submit project review');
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
            Module 07 • Sales Manager
          </span>
          <h1 className="text-xl font-extrabold text-woodcraft-navy">
            Project Review &amp; Approval
          </h1>
        </div>
        <button type="button" onClick={loadData} className="btn-secondary text-xs">
          Refresh Queue
        </button>
      </div>

      {/* 6-Step Workflow Bar */}
      <div className="card overflow-x-auto p-4">
        <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">
          Sales Manager Workflow (6 Steps)
        </p>
        <div className="flex min-w-[660px] items-center justify-between gap-1">
          {M07_STEPS.map((step, i) => {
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
                {i < M07_STEPS.length - 1 && (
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
            { key: 'APPROVED', label: `Approved & Assigned (${approvedJobs.length})` },
            { key: 'REJECTED', label: `Rejected (${rejectedJobs.length})` },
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
              ? `Production-Ready Jobs (${visibleJobs.length})`
              : activeTab === 'APPROVED'
                ? `Approved & Assigned (${visibleJobs.length})`
                : `Rejected Projects (${visibleJobs.length})`}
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
                    <StatusBadge status={j.overallStatus} />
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
              Select a production-ready job to review and assign.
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

              {/* Job Details + Review Summary */}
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
                    <p className="font-bold text-woodcraft-navy">Project Review – Job Details</p>
                    <p><span className="font-semibold text-slate-600">Customer:</span> {selected.order?.customer?.name}</p>
                    <p>
                      <span className="font-semibold text-slate-600">Order Value:</span>{' '}
                      ₹{(selected.order?.orderValue || 0).toLocaleString('en-IN')}
                    </p>
                    <p><span className="font-semibold text-slate-600">Advance Status:</span> Verified</p>
                    <p>
                      <span className="font-semibold text-slate-600">Material Status:</span>{' '}
                      <strong>{selected.stockVerificationStatus}</strong>
                    </p>
                    <p>
                      <span className="font-semibold text-slate-600">Production Readiness:</span>{' '}
                      <strong>{selected.readiness?.status || 'Pending'}</strong>
                      {selected.readiness?.updatedBy?.name ? ` (${selected.readiness.updatedBy.name})` : ''}
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 text-xs">
                  <p className="font-bold text-woodcraft-navy">Review Summary</p>
                  <p className="flex items-center gap-2">
                    <span className="font-semibold text-slate-600">Review Status:</span>
                    <StatusBadge status={selected.projectReview?.decision || 'Pending'} />
                  </p>
                  <p>
                    <span className="font-semibold text-slate-600">Assigned Team Leader:</span>{' '}
                    {selected.projectReview?.assignedTeamLeader?.name || 'Not assigned yet'}
                  </p>
                  <p>
                    <span className="font-semibold text-slate-600">Target Timeline:</span>{' '}
                    {selected.projectReview?.plannedStartDate && selected.projectReview?.plannedCompletionDate
                      ? `${new Date(selected.projectReview.plannedStartDate).toLocaleDateString()} – ${new Date(selected.projectReview.plannedCompletionDate).toLocaleDateString()}`
                      : 'Pending'}
                  </p>
                  <p>
                    <span className="font-semibold text-slate-600">Reviewed By:</span>{' '}
                    {selected.projectReview?.reviewedBy?.name || 'Sales Manager'}
                  </p>
                  {selected.projectReview?.notes && (
                    <p className="text-slate-700"><span className="font-semibold">Remarks:</span> {selected.projectReview.notes}</p>
                  )}
                </div>
              </div>

              {/* Specifications & Materials Snapshot */}
              {selected.readiness?.remarks && (
                <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
                  <strong>PO Readiness Remarks:</strong> {selected.readiness.remarks}
                </p>
              )}

              {/* Design Documents */}
              {selected.order?.attachments?.length > 0 && (
                <div className="space-y-2">
                  <p className="label-text">Design &amp; Technical Documents ({selected.order.attachments.length})</p>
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

              {/* Checklist + Assignment + 3 Decision Buttons */}
              {isEditable ? (
                <div className="space-y-4 rounded-xl border border-slate-200 bg-woodcraft-surface p-4">
                  {/* Checklist */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-bold text-woodcraft-navy">
                        Project Review Checklist ({checkedCount}/{checklist.length})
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
                  </div>

                  {/* Assignment Inputs */}
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className="label-text">Assign to Team Leader *</label>
                      <select
                        className="input-field"
                        value={assignedTeamLeader}
                        onChange={(e) => setAssignedTeamLeader(e.target.value)}
                      >
                        {leaders.map((l) => (
                          <option key={l._id} value={l._id}>{l.name}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="label-text">Target Start Date *</label>
                      <input
                        type="date"
                        className="input-field"
                        value={plannedStartDate}
                        onChange={(e) => setPlannedStartDate(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="label-text">Expected Completion Date *</label>
                      <input
                        type="date"
                        className="input-field"
                        value={plannedCompletionDate}
                        onChange={(e) => setPlannedCompletionDate(e.target.value)}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <label className="label-text">
                        Review Remarks <span className="font-normal text-slate-400">(Required for Return / Reject)</span>
                      </label>
                      <span className="text-[10px] text-slate-400">{notes.length}/1000</span>
                    </div>
                    <textarea
                      rows={2}
                      maxLength={1000}
                      className="input-field"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Approved for production, or explain rework/rejection reason..."
                    />
                  </div>

                  {/* 3 Color-Coded Action Buttons */}
                  <div className="grid gap-2.5 sm:grid-cols-3">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => requestDecision('Approve')}
                      className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-4 w-4" /> Approve Project
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => requestDecision('Reject')}
                      className="flex items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-rose-700 disabled:opacity-60"
                    >
                      <XCircle className="h-4 w-4" /> Reject Project
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => requestDecision('Return')}
                      className="flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-amber-600 disabled:opacity-60"
                    >
                      <RotateCcw className="h-4 w-4" /> Return for Rework
                    </button>
                  </div>
                </div>
              ) : (
                selected.projectReview?.checklist?.length > 0 && (
                  <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 text-xs">
                    <p className="font-bold text-woodcraft-navy">Completed Review Checklist</p>
                    <div className="grid gap-1.5 sm:grid-cols-2">
                      {selected.projectReview.checklist.map((c, idx) => (
                        <div key={idx} className="flex items-center justify-between rounded bg-white px-2.5 py-1.5">
                          <span className="text-slate-700">{c.label}</span>
                          <span className="font-semibold text-emerald-700">{c.checked ? 'Verified' : '—'}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )
              )}
            </>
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
                <p className="text-xs text-slate-500">{selected.jobId} • {selected.order?.orderId}</p>
              </div>
            </div>
            <div className="space-y-1.5 rounded-xl bg-woodcraft-surface p-3 text-xs text-slate-700">
              <p><span className="font-semibold">Next Action:</span> {DECISION_META[confirmDecision].nextAction}</p>
              {confirmDecision === 'Approve' && (
                <>
                  <p><span className="font-semibold">Team Leader:</span> {leaders.find((l) => l._id === assignedTeamLeader)?.name}</p>
                  <p><span className="font-semibold">Timeline:</span> {plannedStartDate} → {plannedCompletionDate}</p>
                </>
              )}
              {notes.trim() && <p><span className="font-semibold">Remarks:</span> {notes.trim()}</p>}
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" disabled={submitting} onClick={() => setConfirmDecision(null)} className="btn-secondary text-xs">Cancel</button>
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
