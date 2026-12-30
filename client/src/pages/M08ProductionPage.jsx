import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  Eye,
  FileText,
  Hammer,
  Image as ImageIcon,
  Layers,
  Package,
  Play,
  Plus,
  Save,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Upload,
  Users,
  X,
} from 'lucide-react';
import api from '../api/client';
import StatusBadge from '../components/StatusBadge';
import ProjectTrackingBar from '../components/ProjectTrackingBar';
import { useAuth } from '../context/AuthContext';
import {
  ATTACHMENT_CATEGORIES,
  formatFileSize,
  isCloudinaryUrl,
  isDwgAttachment,
  isImageAttachment,
  openOrderAttachment,
} from '../utils/attachments';

const WORKFLOW_STEPS = [
  { id: 1, label: 'Receive Assigned Job', icon: Package },
  { id: 2, label: 'Plan & Assign Tasks', icon: Users },
  { id: 3, label: 'Execute Production', icon: Hammer },
  { id: 4, label: 'Update Progress', icon: ClipboardCheck },
  { id: 5, label: 'Upload Photos', icon: ImageIcon },
  { id: 6, label: 'Mark Completed', icon: CheckCircle2 },
  { id: 7, label: 'Forward to QC Team', icon: Send },
];

const PRODUCTION_STAGES = [
  { name: 'Cutting', desc: 'wood cutting as per design' },
  { name: 'Assembly', desc: 'structure & fitting' },
  { name: 'Finishing', desc: 'sanding & surface finish' },
  { name: 'Polishing', desc: 'final coat & touch-up' },
  { name: 'Pre-QC', desc: 'internal quality check' },
];

const STATUS_FLOW = [
  { key: 'assigned', label: 'Job Assigned', sub: 'from Sales Manager', icon: Package },
  { key: 'started', label: 'Production Started', sub: 'Cutting', icon: Play },
  { key: 'in_progress', label: 'In Progress', sub: 'Assembly / Finishing', icon: Hammer },
  { key: 'pre_qc', label: 'Pre-QC', sub: 'Internal Check', icon: ShieldCheck },
  { key: 'completed', label: 'Production Completed', sub: 'All stages done', icon: CheckCircle2 },
  { key: 'qc', label: 'To QC Team', sub: 'Module 09', icon: Send },
];

const STAGE_BADGE = {
  Completed: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  'In Progress': 'border-blue-200 bg-blue-50 text-blue-700',
  Blocked: 'border-rose-200 bg-rose-50 text-rose-700',
  'Not Started': 'border-slate-200 bg-slate-50 text-slate-600',
};

export default function M08ProductionPage() {
  const { user } = useAuth();
  const isTeamLeader = user?.role === 'team_leader';
  const isWorker = user?.role === 'worker';

  const [allJobs, setAllJobs] = useState([]);
  const [workers, setWorkers] = useState([]);
  const [inventory, setInventory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('ACTIVE');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState(null);

  // Task assignment form (Team Leader)
  const [taskName, setTaskName] = useState(PRODUCTION_STAGES[0].name);
  const [assignedWorker, setAssignedWorker] = useState('');
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10));

  // Progress update panel
  const [currentTaskId, setCurrentTaskId] = useState('');
  const [stageStatus, setStageStatus] = useState('In Progress');
  const [stageProgress, setStageProgress] = useState(0);
  const [stageRemarks, setStageRemarks] = useState('');

  // Material consumption log (optional)
  const [consMat, setConsMat] = useState('');
  const [consQty, setConsQty] = useState('');
  const [consNotes, setConsNotes] = useState('');

  // Submit for QC
  const [completionRemarks, setCompletionRemarks] = useState('');

  const [busy, setBusy] = useState(false);
  const [lightboxImage, setLightboxImage] = useState(null);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [jRes, wRes, mRes] = await Promise.all([
        api.get('/jobs'),
        api.get('/auth/users?role=worker'),
        api.get('/masters'),
      ]);
      const jList = jRes.data || [];
      const wList = wRes.data || [];
      const invList = mRes.data?.inventory || [];

      setAllJobs(jList);
      setWorkers(wList);
      setInventory(invList);
      if (wList.length > 0 && !assignedWorker) setAssignedWorker(wList[0]._id);
      if (invList.length > 0 && !consMat) setConsMat(invList[0].materialName);

      const active = jList.filter((j) => j.currentModule === 8);
      const done = jList.filter((j) => j.currentModule >= 9);
      const target = activeTab === 'DONE' ? done : active;
      setSelectedId((prev) =>
        prev && jList.some((x) => x._id === prev) ? prev : target[0]?._id || null
      );
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load production jobs');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeJobs = useMemo(() => allJobs.filter((j) => j.currentModule === 8), [allJobs]);
  const completedJobs = useMemo(() => allJobs.filter((j) => j.currentModule >= 9), [allJobs]);

  const visibleJobs = useMemo(() => {
    const base = activeTab === 'ACTIVE' ? activeJobs : completedJobs;
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (j) =>
        (j.jobId || '').toLowerCase().includes(q) ||
        (j.order?.orderId || '').toLowerCase().includes(q) ||
        (j.order?.customer?.name || '').toLowerCase().includes(q) ||
        (j.order?.items?.[0]?.name || '').toLowerCase().includes(q)
    );
  }, [activeTab, activeJobs, completedJobs, search]);

  const selected = useMemo(
    () => allJobs.find((j) => j._id === selectedId) || visibleJobs[0] || null,
    [allJobs, selectedId, visibleJobs]
  );

  // Sync progress panel when selected job or its tasks change
  useEffect(() => {
    const tasks = selected?.productionTasks || [];
    if (!tasks.length) {
      setCurrentTaskId('');
      setStageStatus('In Progress');
      setStageProgress(0);
      setStageRemarks('');
      return;
    }
    const existingTask =
      tasks.find((t) => t._id === currentTaskId) ||
      tasks.find((t) => t.status === 'In Progress') ||
      tasks.find((t) => t.status !== 'Completed') ||
      tasks[0];
    setCurrentTaskId(existingTask._id);
    setStageStatus(existingTask.status || 'Not Started');
    setStageProgress(existingTask.progressPercent ?? 0);
    setStageRemarks(existingTask.remarks || '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?._id, selected?.productionTasks?.length]);

  const handleSelectStageForUpdate = (taskId) => {
    setCurrentTaskId(taskId);
    const t = (selected?.productionTasks || []).find((x) => x._id === taskId);
    if (!t) return;
    setStageStatus(t.status || 'Not Started');
    setStageProgress(t.progressPercent ?? 0);
    setStageRemarks(t.remarks || '');
  };

  const tasks = selected?.productionTasks || [];
  const tasksByStage = useMemo(() => {
    const m = {};
    for (const t of tasks) m[t.taskName] = t;
    return m;
  }, [tasks]);

  const completedTasks = tasks.filter((t) => t.status === 'Completed').length;
  const allTasksDone = tasks.length > 0 && completedTasks === tasks.length;
  const overallProgress = tasks.length
    ? Math.round(tasks.reduce((s, t) => s + (Number(t.progressPercent) || 0), 0) / tasks.length)
    : 0;

  const allPhotos = useMemo(() => {
    const list = [];
    for (const t of tasks) {
      for (const p of t.photos || []) {
        list.push({ ...p, taskName: t.taskName, taskStatus: t.status });
      }
    }
    return list;
  }, [tasks]);

  const featuredImage = useMemo(() => {
    if (!selected?.order?.attachments?.length) return null;
    return selected.order.attachments.find((a) => isImageAttachment(a) && isCloudinaryUrl(a)) || null;
  }, [selected]);

  const isEditable = selected && selected.currentModule === 8 && activeTab === 'ACTIVE';

  const statusFlowIndex = useMemo(() => {
    if (!selected) return -1;
    if (selected.currentModule >= 9) return 5;
    if (allTasksDone) return 4;
    const preQc = tasksByStage['Pre-QC'];
    if (preQc && preQc.status !== 'Not Started') return 3;
    const assembly = tasksByStage.Assembly;
    const finishing = tasksByStage.Finishing;
    const polishing = tasksByStage.Polishing;
    if (
      (assembly && assembly.status !== 'Not Started') ||
      (finishing && finishing.status !== 'Not Started') ||
      (polishing && polishing.status !== 'Not Started')
    ) {
      return 2;
    }
    const cutting = tasksByStage.Cutting;
    if (cutting && cutting.status !== 'Not Started') return 1;
    return 0;
  }, [selected, allTasksDone, tasksByStage]);

  const activeWorkflowStep = useMemo(() => {
    if (!selected) return 1;
    if (selected.currentModule >= 9) return 7;
    if (allTasksDone) return 6;
    if (allPhotos.length > 0) return 5;
    if (tasks.some((t) => t.progressPercent > 0)) return 4;
    if (tasks.length > 0) return 3;
    return 2;
  }, [selected, allTasksDone, allPhotos.length, tasks]);

  const addTask = async (e) => {
    e.preventDefault();
    if (!selected) return;
    setBusy(true);
    setError('');
    setSuccessMsg('');
    try {
      await api.post(`/jobs/${selected._id}/tasks`, { taskName, assignedWorker, dueDate });
      setSuccessMsg(`Assigned "${taskName}" stage.`);
      await loadData();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to assign task');
    } finally {
      setBusy(false);
    }
  };

  const generateAllStages = async () => {
    if (!selected || !assignedWorker) {
      setError('Please select a worker first.');
      return;
    }
    setBusy(true);
    setError('');
    setSuccessMsg('');
    try {
      const existing = new Set(tasks.map((t) => t.taskName));
      const baseTime = selected.projectReview?.plannedStartDate
        ? new Date(selected.projectReview.plannedStartDate).getTime()
        : Date.now();
      let added = 0;
      for (let i = 0; i < PRODUCTION_STAGES.length; i += 1) {
        const st = PRODUCTION_STAGES[i].name;
        if (existing.has(st)) continue;
        const target = new Date(baseTime + (i + 1) * 86400000).toISOString().slice(0, 10);
        await api.post(`/jobs/${selected._id}/tasks`, {
          taskName: st,
          assignedWorker,
          dueDate: target,
        });
        added += 1;
      }
      setSuccessMsg(
        added > 0
          ? `Created ${added} production stage(s): Cutting, Assembly, Finishing, Polishing, Pre-QC.`
          : 'All 5 production stages are already assigned.'
      );
      await loadData();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to create stages');
    } finally {
      setBusy(false);
    }
  };

  const saveProgress = async (e) => {
    e.preventDefault();
    if (!selected || !currentTaskId) return;
    setBusy(true);
    setError('');
    setSuccessMsg('');
    try {
      const formData = new FormData();
      const finalPct = stageStatus === 'Completed' ? 100 : Number(stageProgress);
      formData.append('status', stageStatus);
      formData.append('progressPercent', String(finalPct));
      formData.append('remarks', stageRemarks.trim());
      await api.patch(`/jobs/${selected._id}/tasks/${currentTaskId}`, formData);
      const tName = tasks.find((t) => t._id === currentTaskId)?.taskName || 'Stage';
      setSuccessMsg(`Updated ${tName} → ${stageStatus} (${finalPct}%).`);
      await loadData();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update progress');
    } finally {
      setBusy(false);
    }
  };

  const uploadPhoto = async (file) => {
    if (!selected || !currentTaskId || !file) return;
    setBusy(true);
    setError('');
    setSuccessMsg('');
    try {
      const formData = new FormData();
      formData.append('progressPhotos', file);
      await api.patch(`/jobs/${selected._id}/tasks/${currentTaskId}`, formData);
      const tName = tasks.find((t) => t._id === currentTaskId)?.taskName || 'stage';
      setSuccessMsg(`Uploaded production photo to ${tName} (Cloudinary).`);
      await loadData();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to upload photo');
    } finally {
      setBusy(false);
    }
  };

  const logConsumption = async (e) => {
    e.preventDefault();
    if (!selected || !consMat || !consQty) return;
    const inv = inventory.find((i) => i.materialName === consMat);
    setBusy(true);
    setError('');
    setSuccessMsg('');
    try {
      await api.post(`/jobs/${selected._id}/consumption`, {
        materialName: consMat,
        usedQty: Number(consQty),
        unit: inv?.unit || 'units',
        notes: consNotes.trim(),
      });
      setConsQty('');
      setConsNotes('');
      setSuccessMsg(`Logged consumption: ${consQty} ${inv?.unit || 'units'} of ${consMat}.`);
      await loadData();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to log consumption');
    } finally {
      setBusy(false);
    }
  };

  const submitForQc = async () => {
    if (!selected) return;
    setBusy(true);
    setError('');
    setSuccessMsg('');
    try {
      const remarksToSend =
        completionRemarks.trim() ||
        'All 5 production stages & Pre-QC completed. Ready for Quality Control.';
      await api.post(`/jobs/${selected._id}/submit-qc`, {
        completionRemarks: remarksToSend,
      });
      setSuccessMsg(`Job ${selected.jobId} marked Production Completed & forwarded to QC Team (Module 09)!`);
      setCompletionRemarks('');
      await loadData();
      setActiveTab('DONE');
      setSelectedId(selected._id);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err.response?.data?.message || 'Cannot submit for QC');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-woodcraft-green">
            Module 08 • Team Leader &amp; Workers
          </span>
          <h1 className="text-xl font-extrabold text-woodcraft-navy">
            Production Module – Furniture Production
          </h1>
        </div>
        <button type="button" onClick={loadData} className="btn-secondary text-xs">
          Refresh Jobs
        </button>
      </div>

      {/* 7-Step Production Workflow (matches Reference Image) */}
      <div className="card overflow-x-auto p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Workflow – Production (Team Leader &amp; Workers)
          </p>
          {selected && (
            <span className="text-xs font-bold text-woodcraft-navy">
              Overall Progress: <span className="text-woodcraft-green">{overallProgress}%</span> ({completedTasks}/{tasks.length || 5} stages)
            </span>
          )}
        </div>
        <div className="flex min-w-[720px] items-center justify-between gap-1">
          {WORKFLOW_STEPS.map((step, i) => {
            const Icon = step.icon;
            const done = step.id < activeWorkflowStep;
            const current = step.id === activeWorkflowStep;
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
                {i < WORKFLOW_STEPS.length - 1 && (
                  <div className={`mx-1 mb-5 h-0.5 flex-1 ${done ? 'bg-woodcraft-green' : 'bg-slate-200'}`} />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Feedback Banners */}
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
            { key: 'ACTIVE', label: `Active Production (${activeJobs.length})` },
            { key: 'DONE', label: `Sent to QC / Completed (${completedJobs.length})` },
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
        {/* Left Sidebar: Active Jobs + 5 Production Stages Legend */}
        <div className="space-y-4 lg:col-span-1">
          <div className="card space-y-2">
            <h2 className="text-sm font-bold text-woodcraft-navy">
              {activeTab === 'ACTIVE' ? `Active Jobs (${visibleJobs.length})` : `Completed Jobs (${visibleJobs.length})`}
            </h2>
            {loading ? (
              <p className="py-6 text-center text-xs text-slate-400">Loading...</p>
            ) : visibleJobs.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">No jobs in this queue</p>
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
                  <p className="mt-1 text-xs font-semibold text-slate-800">{j.order?.items?.[0]?.name}</p>
                  <p className="text-[11px] text-slate-500">
                    TL: {j.projectReview?.assignedTeamLeader?.name || 'N/A'} • {j.productionTasks?.length || 0}/5 stages
                  </p>
                </button>
              ))
            )}
          </div>

          {/* 5 Production Stages Card (matches Reference Image) */}
          <div className="card space-y-2">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-woodcraft-navy">
              <Layers className="h-4 w-4 text-woodcraft-green" /> Production Stages
            </h3>
            <div className="space-y-1.5">
              {PRODUCTION_STAGES.map((st, idx) => {
                const t = tasksByStage[st.name];
                return (
                  <div key={st.name} className="flex items-center justify-between gap-2 rounded-lg bg-woodcraft-surface px-2.5 py-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span
                        className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold ${
                          t?.status === 'Completed'
                            ? 'bg-emerald-600 text-white'
                            : t?.status === 'In Progress'
                              ? 'bg-blue-600 text-white'
                              : 'bg-woodcraft-green text-white'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <div>
                        <p className="font-bold text-woodcraft-navy">{st.name}</p>
                        <p className="text-[10px] text-slate-500">({st.desc})</p>
                      </div>
                    </div>
                    <span className="text-[10px] font-semibold text-slate-500">
                      {t ? `${t.progressPercent}%` : '—'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Main Workspace */}
        <div className="space-y-5 lg:col-span-2">
          {!selected ? (
            <div className="card py-16 text-center text-xs text-slate-400">
              Select a job from the left to view production workflow and update stages.
            </div>
          ) : (
            <>
              {/* Live 13-Stage Project Tracking */}
              <ProjectTrackingBar order={selected.order} job={selected} />

              {/* Assigned Job – Production Details Card */}
              <div className="card space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                  <h2 className="text-sm font-bold text-woodcraft-navy">Assigned Job – Production Details</h2>
                  <StatusBadge status={selected.overallStatus} />
                </div>
                <div className="flex flex-col gap-4 sm:flex-row">
                  <div className="grid flex-1 grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                    <p><span className="font-semibold text-slate-500">Job ID:</span> <strong>{selected.jobId}</strong></p>
                    <p><span className="font-semibold text-slate-500">Order ID:</span> <strong>{selected.order?.orderId}</strong></p>
                    <p><span className="font-semibold text-slate-500">Customer:</span> {selected.order?.customer?.name}</p>
                    <p>
                      <span className="font-semibold text-slate-500">Furniture:</span>{' '}
                      {selected.order?.items?.map((i) => `${i.name} (${i.quantity} Qty)`).join(', ')}
                    </p>
                    <p>
                      <span className="font-semibold text-slate-500">Target Start:</span>{' '}
                      {selected.projectReview?.plannedStartDate
                        ? new Date(selected.projectReview.plannedStartDate).toLocaleDateString()
                        : '—'}
                    </p>
                    <p>
                      <span className="font-semibold text-slate-500">Target Completion:</span>{' '}
                      {selected.projectReview?.plannedCompletionDate
                        ? new Date(selected.projectReview.plannedCompletionDate).toLocaleDateString()
                        : '—'}
                    </p>
                    <p>
                      <span className="font-semibold text-slate-500">Assigned By:</span>{' '}
                      {selected.projectReview?.reviewedBy?.name || 'Sales Manager'}
                    </p>
                    <p>
                      <span className="font-semibold text-slate-500">Assigned TL:</span>{' '}
                      {selected.projectReview?.assignedTeamLeader?.name || '—'}
                    </p>
                  </div>
                  {featuredImage && (
                    <button
                      type="button"
                      onClick={() => setLightboxImage(featuredImage)}
                      className="h-28 w-full flex-shrink-0 overflow-hidden rounded-xl border border-slate-200 sm:w-36"
                    >
                      <img src={featuredImage.path} alt={featuredImage.originalName} className="h-full w-full object-cover" />
                    </button>
                  )}
                </div>

                {/* Reference & Design Downloads */}
                {selected.order?.attachments?.length > 0 && (
                  <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-2">
                    {ATTACHMENT_CATEGORIES.flatMap((cat) =>
                      selected.order.attachments
                        .filter((a) => a.kind === cat.kind)
                        .map((a) => (
                          <div key={a._id} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-woodcraft-surface px-2 py-1 text-[11px]">
                            <FileText className="h-3 w-3 text-woodcraft-green" />
                            <span className="max-w-[140px] truncate">{a.originalName}</span>
                            <span className="text-slate-400">({formatFileSize(a.size)})</span>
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
                                <Eye className="h-3 w-3" />
                              </button>
                            )}
                            <button type="button" onClick={() => openOrderAttachment(selected.order._id, a, true)} className="text-slate-600 hover:text-woodcraft-green">
                              <Download className="h-3 w-3" />
                            </button>
                          </div>
                        ))
                    )}
                  </div>
                )}
              </div>

              {/* Task Assignment to Workers Table */}
              <div className="card space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-woodcraft-navy">Task Assignment to Workers</h2>
                  {isEditable && isTeamLeader && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={generateAllStages}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-100 px-3 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-200 disabled:opacity-60"
                    >
                      <Sparkles className="h-3.5 w-3.5" /> Generate All 5 Stages
                    </button>
                  )}
                </div>

                {isEditable && isTeamLeader && (
                  <form onSubmit={addTask} className="grid gap-2.5 rounded-xl bg-woodcraft-surface p-3 sm:grid-cols-4">
                    <select className="input-field py-1.5 text-xs" value={taskName} onChange={(e) => setTaskName(e.target.value)}>
                      {PRODUCTION_STAGES.map((s) => (
                        <option key={s.name} value={s.name}>{s.name}</option>
                      ))}
                    </select>
                    <select className="input-field py-1.5 text-xs" value={assignedWorker} onChange={(e) => setAssignedWorker(e.target.value)}>
                      {workers.map((w) => (
                        <option key={w._id} value={w._id}>{w.name}</option>
                      ))}
                    </select>
                    <input type="date" className="input-field py-1.5 text-xs" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
                    <button type="submit" disabled={busy} className="btn-secondary py-1.5 text-xs disabled:opacity-60">
                      <Plus className="h-3.5 w-3.5" /> Assign Stage
                    </button>
                  </form>
                )}

                {tasks.length === 0 ? (
                  <div className="flex items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-xs text-slate-600">
                    <Clock className="h-5 w-5 flex-shrink-0 text-amber-500" />
                    <p>
                      No tasks assigned yet.{' '}
                      {isTeamLeader
                        ? 'Click "Generate All 5 Stages" above to set up Cutting → Assembly → Finishing → Polishing → Pre-QC.'
                        : 'Waiting for Team Leader to assign the 5 production stages.'}
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-woodcraft-surface text-[11px] uppercase text-slate-600">
                        <tr>
                          <th className="px-3 py-2">Task / Stage</th>
                          <th className="px-3 py-2">Assigned Worker</th>
                          <th className="px-3 py-2">Target Date</th>
                          <th className="px-3 py-2">Progress</th>
                          <th className="px-3 py-2">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {tasks.map((t) => (
                          <tr
                            key={t._id}
                            onClick={() => handleSelectStageForUpdate(t._id)}
                            className={`cursor-pointer hover:bg-emerald-50/40 ${currentTaskId === t._id ? 'bg-emerald-50/60' : ''}`}
                          >
                            <td className="px-3 py-2 font-bold text-woodcraft-navy">{t.taskName}</td>
                            <td className="px-3 py-2">{t.assignedWorker?.name || 'Worker'}</td>
                            <td className="px-3 py-2">{t.dueDate ? new Date(t.dueDate).toLocaleDateString() : '—'}</td>
                            <td className="px-3 py-2 font-semibold">{t.progressPercent}%</td>
                            <td className="px-3 py-2">
                              <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${STAGE_BADGE[t.status] || STAGE_BADGE['Not Started']}`}>
                                {t.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Production Progress Update + Production Photos (side by side matching image!) */}
              {tasks.length > 0 && (
                <div className="grid gap-4 md:grid-cols-2">
                  {/* Production Progress Update */}
                  <form onSubmit={saveProgress} className="card space-y-3">
                    <h3 className="text-sm font-bold text-woodcraft-navy">Production Progress Update</h3>
                    <div>
                      <label className="label-text">Current Stage *</label>
                      <select
                        className="input-field"
                        value={currentTaskId}
                        onChange={(e) => handleSelectStageForUpdate(e.target.value)}
                      >
                        {tasks.map((t) => (
                          <option key={t._id} value={t._id}>
                            {t.taskName} ({t.status})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="label-text">Stage Status</label>
                        <select
                          disabled={!isEditable || (!isTeamLeader && !isWorker)}
                          className="input-field"
                          value={stageStatus}
                          onChange={(e) => {
                            const next = e.target.value;
                            setStageStatus(next);
                            if (next === 'Completed') setStageProgress(100);
                            else if (next === 'Not Started') setStageProgress(0);
                          }}
                        >
                          {['Not Started', 'In Progress', 'Blocked', 'Completed'].map((s) => (
                            <option key={s} value={s}>{s}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="label-text">Progress % *</label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          disabled={!isEditable || (!isTeamLeader && !isWorker)}
                          className="input-field"
                          value={stageProgress}
                          onChange={(e) => {
                            const val = e.target.value;
                            const num = Number(val);
                            setStageProgress(val);
                            if (val !== '' && Number.isFinite(num)) {
                              if (num >= 100) setStageStatus('Completed');
                              else if (num > 0 && stageStatus === 'Not Started') setStageStatus('In Progress');
                              else if (num === 0 && stageStatus === 'Completed') setStageStatus('Not Started');
                            }
                          }}
                        />
                      </div>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      disabled={!isEditable || (!isTeamLeader && !isWorker)}
                      value={stageProgress}
                      onChange={(e) => {
                        const num = Number(e.target.value);
                        setStageProgress(num);
                        if (num >= 100) setStageStatus('Completed');
                        else if (num > 0 && stageStatus === 'Not Started') setStageStatus('In Progress');
                        else if (num === 0 && stageStatus === 'Completed') setStageStatus('Not Started');
                      }}
                      className="w-full accent-woodcraft-green"
                    />
                    <div>
                      <label className="label-text">Remarks</label>
                      <textarea
                        rows={2}
                        disabled={!isEditable || (!isTeamLeader && !isWorker)}
                        className="input-field"
                        value={stageRemarks}
                        onChange={(e) => setStageRemarks(e.target.value)}
                        placeholder="Frame assembly completed. Cushion fitting in progress."
                      />
                    </div>
                    {isEditable && (isTeamLeader || isWorker) && (
                      <button type="submit" disabled={busy} className="btn-primary w-full text-xs disabled:opacity-60">
                        <Save className="h-3.5 w-3.5" /> Save Progress Update
                      </button>
                    )}
                  </form>

                  {/* Production Photos (Work Progress) */}
                  <div className="card space-y-3">
                    <h3 className="text-sm font-bold text-woodcraft-navy">
                      Production Photos (Work Progress)
                    </h3>
                    <div className="grid grid-cols-3 gap-2">
                      {allPhotos.map((p, i) => (
                        <button
                          key={p._id || i}
                          type="button"
                          onClick={() => setLightboxImage(p)}
                          className="group overflow-hidden rounded-lg border border-slate-200 bg-white text-left"
                        >
                          <img src={p.path} alt={p.originalName} className="h-20 w-full object-cover" />
                          <p className="truncate px-1.5 py-1 text-[10px] font-semibold text-slate-700">
                            {p.taskName} {p.taskStatus === 'Completed' ? '✓' : '…'}
                          </p>
                        </button>
                      ))}
                      {isEditable && (isTeamLeader || isWorker) && (
                        <label className="flex h-[104px] cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-emerald-300 bg-emerald-50/40 text-center text-[10px] font-semibold text-woodcraft-green transition hover:bg-emerald-50">
                          <Upload className="mb-1 h-5 w-5" />
                          Upload Photo
                          <input
                            type="file"
                            accept=".jpg,.jpeg,.png,.webp"
                            className="hidden"
                            onChange={(e) => {
                              if (e.target.files?.[0]) {
                                uploadPhoto(e.target.files[0]);
                                e.target.value = '';
                              }
                            }}
                          />
                        </label>
                      )}
                    </div>
                    {allPhotos.length === 0 && (
                      <p className="text-[11px] text-slate-400">
                        Select a stage and upload in-process or completion photos (stored in Cloudinary).
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* Optional Material Consumption Log */}
              <div className="card space-y-3">
                <h3 className="text-sm font-bold text-woodcraft-navy">
                  Material Consumption Log <span className="text-xs font-normal text-slate-400">(Optional)</span>
                </h3>
                {isEditable && (isTeamLeader || isWorker) && (
                  <form onSubmit={logConsumption} className="grid gap-2 sm:grid-cols-4">
                    <select className="input-field py-1.5 text-xs" value={consMat} onChange={(e) => setConsMat(e.target.value)}>
                      {inventory.map((i) => (
                        <option key={i._id} value={i.materialName}>{i.materialName} ({i.unit})</option>
                      ))}
                    </select>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      placeholder="Qty Used"
                      value={consQty}
                      onChange={(e) => setConsQty(e.target.value)}
                      className="input-field py-1.5 text-xs"
                    />
                    <input
                      placeholder="Notes (optional)"
                      value={consNotes}
                      onChange={(e) => setConsNotes(e.target.value)}
                      className="input-field py-1.5 text-xs"
                    />
                    <button type="submit" disabled={busy || !consQty} className="btn-secondary py-1.5 text-xs disabled:opacity-50">
                      <Plus className="h-3.5 w-3.5" /> Log Usage
                    </button>
                  </form>
                )}
                {selected.materialConsumption?.length > 0 && (
                  <div className="space-y-1">
                    {selected.materialConsumption.map((c, idx) => (
                      <div key={c._id || idx} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-woodcraft-surface px-3 py-1.5 text-xs">
                        <span><strong>{c.materialName}</strong> — {c.usedQty} {c.unit}{c.notes ? ` (${c.notes})` : ''}</span>
                        <span className="text-[10px] text-slate-500">{c.loggedBy?.name || 'Staff'} • {new Date(c.loggedAt).toLocaleDateString()}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Production Status Flow (matches bottom bar of Reference Image) */}
              <div className="card overflow-x-auto p-4">
                <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Production Status Flow (Module 08)
                </p>
                <div className="flex min-w-[620px] items-center justify-between gap-1">
                  {STATUS_FLOW.map((sf, idx) => {
                    const Icon = sf.icon;
                    const active = idx <= statusFlowIndex;
                    return (
                      <div key={sf.key} className="flex flex-1 items-center">
                        <div className="flex flex-col items-center text-center">
                          <div
                            className={`flex h-8 w-8 items-center justify-center rounded-full border-2 ${
                              active ? 'border-woodcraft-green bg-woodcraft-green text-white' : 'border-slate-200 bg-slate-50 text-slate-400'
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                          </div>
                          <span className="mt-1 text-[10px] font-bold leading-tight text-slate-700">{sf.label}</span>
                          <span className="text-[9px] text-slate-400">{sf.sub}</span>
                        </div>
                        {idx < STATUS_FLOW.length - 1 && (
                          <div className={`mx-1 mb-6 h-0.5 flex-1 ${idx < statusFlowIndex ? 'bg-woodcraft-green' : 'bg-slate-200'}`} />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Forward to QC Team (Team Leader & Workers) */}
              {isEditable && (isTeamLeader || isWorker) && (
                <div className="card space-y-3 border-emerald-200 bg-emerald-50/40">
                  <label className="label-text">Production Completion Remarks <span className="font-normal text-slate-400">(Optional)</span></label>
                  <textarea
                    rows={2}
                    maxLength={1000}
                    className="input-field"
                    value={completionRemarks}
                    onChange={(e) => setCompletionRemarks(e.target.value)}
                    placeholder="All 5 production stages & Pre-QC completed. Ready for Quality Control (Module 09)."
                  />
                  {error && (
                    <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{error}</p>
                  )}
                  <button
                    type="button"
                    disabled={busy || !allTasksDone}
                    onClick={submitForQc}
                    className="btn-primary disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Mark Production Completed &amp; Forward to QC Team (Module 09)
                  </button>
                  {!allTasksDone && tasks.length > 0 && (
                    <p className="text-[11px] text-amber-700">
                      Complete all {tasks.length} stage(s) to enable QC forwarding ({completedTasks}/{tasks.length} done).
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>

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
