import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Eraser,
  Hammer,
  History,
  Loader2,
  MapPin,
  PackageCheck,
  PenTool,
  Phone,
  Search,
  Star,
  Trash2,
  Truck,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import api from '../api/client';
import StatusBadge from '../components/StatusBadge';
import ProjectTrackingBar from '../components/ProjectTrackingBar';
import { isImageAttachment, openOrderAttachment } from '../utils/attachments';

const WORKFLOW_STEPS = [
  { id: 1, label: 'Receive Assigned Job', icon: ClipboardCheck },
  { id: 2, label: 'Pick Up Furniture', icon: PackageCheck },
  { id: 3, label: 'Deliver to Customer', icon: Truck },
  { id: 4, label: 'Install & Assemble', icon: Wrench },
  { id: 5, label: 'Verify with Customer', icon: CheckCircle2 },
  { id: 6, label: 'Upload On-site Photos', icon: Camera },
  { id: 7, label: 'Signature / OTP', icon: PenTool },
  { id: 8, label: 'Complete Job', icon: Star },
];

const STATUS_FLOW = [
  { id: 1, title: 'Job Assigned', sub: 'from Module 12' },
  { id: 2, title: 'Picked Up', sub: 'Ready for Delivery' },
  { id: 3, title: 'Installed', sub: 'On-site' },
  { id: 4, title: 'Customer Confirmed', sub: 'Signature / OTP' },
  { id: 5, title: 'Completed', sub: 'To Sales Exec' },
];

const INSTALL_STEPS = [
  { id: 1, label: 'Delivery', desc: 'Unload & inspect', icon: Truck },
  { id: 2, label: 'Assembly', desc: 'Structure & frame', icon: Hammer },
  { id: 3, label: 'Installation', desc: 'Fit & secure', icon: Wrench },
  { id: 4, label: 'Final Setup', desc: 'Clean & handover', icon: CheckCircle2 },
];

const DEFAULT_CHECKLIST = [
  'Picked up furniture (from production/store)',
  'Verified item, quantity & condition',
  'Delivered to customer location',
  'Unloading and safe handling',
  'Installation / assembly (as per design)',
  'Quality check (stability, finish, fit)',
  'Customer verification & confirmation',
];

const DELIVERY_STATUSES = [
  'Assigned',
  'Picked Up',
  'Out for Delivery',
  'Delivered',
  'Installation In Progress',
  'Installed',
  'Failed',
];

const ALLOWED_IMG_EXT = ['.jpg', '.jpeg', '.png', '.webp'];
const MAX_IMG_BYTES = 10 * 1024 * 1024;

const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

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

function getInstallStepIndex(status) {
  if (status === 'Installed') return 4;
  if (status === 'Installation In Progress') return 3;
  if (status === 'Delivered') return 2;
  if (status === 'Out for Delivery' || status === 'Picked Up') return 1;
  return 0;
}

export default function M13DeliveryPage() {
  const [allJobs, setAllJobs] = useState([]);
  const [members, setMembers] = useState([]);
  const [activeTab, setActiveTab] = useState('ACTIVE'); // ACTIVE | COMPLETED
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);

  const [selected, setSelected] = useState(null);
  const [assignedMember, setAssignedMember] = useState('');
  const [status, setStatus] = useState('Assigned');
  const [checklist, setChecklist] = useState(DEFAULT_CHECKLIST.map((task) => ({ task, done: false })));
  const [completionDate, setCompletionDate] = useState(todayStr());
  const [installationNotes, setInstallationNotes] = useState('');
  const [completionRemarks, setCompletionRemarks] = useState('');
  const [customerConfirmed, setCustomerConfirmed] = useState(false);
  const [acknowledgementType, setAcknowledgementType] = useState('Signature');
  const [customerAcknowledgement, setCustomerAcknowledgement] = useState('');
  const [signatureDataUrl, setSignatureDataUrl] = useState('');
  const [photos, setPhotos] = useState([]);

  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [lightboxUrl, setLightboxUrl] = useState(null);

  // Canvas signature pad state
  const canvasRef = useRef(null);
  const drawingRef = useRef(false);

  const hydrateFromJob = (job, memberList = members) => {
    const dm = job?.deliveryManagement || {};
    const existingMemberId = dm.assignedMember?._id || dm.assignedMember || '';
    setAssignedMember(existingMemberId || memberList[0]?._id || '');
    setStatus(dm.status && dm.status !== 'Pending' ? dm.status : 'Assigned');
    setChecklist(
      dm.checklist?.length
        ? dm.checklist.map((c) => ({ task: c.task, done: Boolean(c.done) }))
        : DEFAULT_CHECKLIST.map((task) => ({ task, done: false }))
    );
    setCompletionDate(
      dm.completionDate ? new Date(dm.completionDate).toISOString().slice(0, 10) : todayStr()
    );
    setInstallationNotes(dm.installationNotes || '');
    setCompletionRemarks(dm.completionRemarks || '');
    setCustomerConfirmed(Boolean(dm.customerConfirmed));
    setAcknowledgementType(dm.acknowledgementType || 'Signature');
    setCustomerAcknowledgement(dm.customerAcknowledgement || '');
    setSignatureDataUrl(dm.signatureDataUrl || '');
    setPhotos([]);
    setError('');
  };

  const selectJob = async (jobSummary, memberList = members) => {
    if (!jobSummary?._id) {
      setSelected(null);
      return;
    }
    setDetailLoading(true);
    setError('');
    try {
      const res = await api.get(`/jobs/${jobSummary._id}`);
      setSelected(res.data);
      hydrateFromJob(res.data, memberList);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load job details');
    } finally {
      setDetailLoading(false);
    }
  };

  const loadAll = async (preserveSuccess = false, preferredTab = activeTab, keepId = null) => {
    setLoading(true);
    if (!preserveSuccess) setSuccessMsg('');
    setError('');
    try {
      const [jobsResult, membersResult] = await Promise.allSettled([
        api.get('/jobs?module=13'),
        api.get('/auth/users?role=delivery_team'),
      ]);
      if (jobsResult.status === 'rejected') {
        throw jobsResult.reason;
      }
      const jobsList = jobsResult.value.data || [];
      const memberList = membersResult.status === 'fulfilled' ? membersResult.value.data || [] : [];
      setAllJobs(jobsList);
      setMembers(memberList);

      const activeList = jobsList.filter((j) => j.overallStatus !== 'Completed');
      const completedList = jobsList.filter((j) => j.overallStatus === 'Completed');
      const list = preferredTab === 'COMPLETED' ? completedList : activeList;
      const target = keepId ? list.find((j) => j._id === keepId) : list[0];
      if (target) {
        await selectJob(target, memberList);
      } else {
        setSelected(null);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load scheduled deliveries');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Draw saved signature onto canvas when loaded
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || acknowledgementType !== 'Signature') return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (signatureDataUrl) {
      const img = new Image();
      img.onload = () => ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      img.src = signatureDataUrl;
    }
  }, [selected?._id, acknowledgementType]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeJobs = useMemo(
    () => allJobs.filter((j) => j.overallStatus !== 'Completed'),
    [allJobs]
  );
  const completedJobs = useMemo(
    () => allJobs.filter((j) => j.overallStatus === 'Completed'),
    [allJobs]
  );

  const visibleList = useMemo(() => {
    const base = activeTab === 'COMPLETED' ? completedJobs : activeJobs;
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (j) =>
        j.jobId?.toLowerCase().includes(q) ||
        j.order?.orderId?.toLowerCase().includes(q) ||
        j.order?.customer?.name?.toLowerCase().includes(q) ||
        j.order?.customer?.mobile?.toLowerCase().includes(q)
    );
  }, [activeTab, activeJobs, completedJobs, search]);

  const handleTabChange = async (tab) => {
    setActiveTab(tab);
    setError('');
    const list = tab === 'COMPLETED' ? completedJobs : activeJobs;
    if (list.length > 0) await selectJob(list[0]);
    else setSelected(null);
  };

  const handleToggleChecklist = (idx) => {
    setChecklist((prev) => prev.map((item, i) => (i === idx ? { ...item, done: !item.done } : item)));
  };

  const handlePhotoSelect = (e) => {
    setError('');
    const picked = Array.from(e.target.files || []);
    e.target.value = '';
    const valid = [];
    for (const f of picked) {
      const ext = `.${(f.name.split('.').pop() || '').toLowerCase()}`;
      if (!ALLOWED_IMG_EXT.includes(ext)) {
        setError('Allowed photo formats: JPG, JPEG, PNG, or WEBP.');
        return;
      }
      if (f.size > MAX_IMG_BYTES) {
        setError(`${f.name} exceeds the 10 MB limit.`);
        return;
      }
      valid.push(f);
    }
    setPhotos((prev) => [...prev, ...valid].slice(0, 5));
  };

  // Signature canvas pointer handlers
  const getCanvasPoint = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: ((clientX - rect.left) / rect.width) * canvas.width,
      y: ((clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const startDraw = (e) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const pt = getCanvasPoint(e);
    ctx.strokeStyle = '#0f2942';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    drawingRef.current = true;
  };

  const moveDraw = (e) => {
    if (!drawingRef.current) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const pt = getCanvasPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const endDraw = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = canvasRef.current;
    if (canvas) setSignatureDataUrl(canvas.toDataURL('image/png'));
  };

  const clearSignature = () => {
    const canvas = canvasRef.current;
    if (canvas) canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    setSignatureDataUrl('');
  };

  const validateBeforeComplete = () => {
    if (!['Delivered', 'Installed'].includes(status)) {
      return 'Status must be Delivered or Installed to complete the job.';
    }
    if (selected?.deliveryCoordination?.installationRequired && status !== 'Installed') {
      return 'Installation is required for this order; status must be Installed.';
    }
    const pending = checklist.filter((c) => !c.done).length;
    if (pending > 0) {
      return `Please complete all 7 delivery & installation checklist tasks (${pending} remaining).`;
    }
    if (completionDate && completionDate > todayStr()) {
      return 'Completion Date cannot be in the future.';
    }
    if (!customerConfirmed) {
      return 'Customer Confirmation (Yes) is required to complete the job.';
    }
    if (acknowledgementType === 'OTP') {
      if (!/^\d{4,6}$/.test(customerAcknowledgement.trim())) {
        return 'Enter a valid 4–6 digit Customer OTP.';
      }
    } else if (!signatureDataUrl && customerAcknowledgement.trim().length < 2) {
      return 'Capture customer signature on the pad or enter signed customer name.';
    }
    return '';
  };

  const submitDelivery = async (completeJob) => {
    if (!selected || submitting) return;
    setError('');
    if (completionDate && completionDate > todayStr()) {
      setError('Completion Date cannot be in the future.');
      return;
    }
    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append(
        'data',
        JSON.stringify({
          assignedMember,
          status,
          checklist,
          installationNotes,
          completionDate,
          customerConfirmed,
          acknowledgementType,
          customerAcknowledgement,
          signatureDataUrl: acknowledgementType === 'Signature' ? signatureDataUrl : '',
          completionRemarks,
          completeJob,
        })
      );
      for (const f of photos) formData.append('deliveryPhotos', f);

      // Do NOT set Content-Type manually so Axios attaches the multipart boundary
      const res = await api.post(`/jobs/${selected._id}/delivery`, formData);
      setConfirmOpen(false);
      setPhotos([]);
      if (completeJob) {
        setSuccessMsg(
          `Job ${selected.jobId} completed & closed! Sales Executive notified for customer feedback (Module 12).`
        );
        setActiveTab('COMPLETED');
        await loadAll(true, 'COMPLETED', selected._id);
      } else {
        setSelected(res.data);
        hydrateFromJob(res.data);
        setSuccessMsg(`Progress saved for ${selected.jobId} (${status}).`);
        const refreshed = await api.get('/jobs?module=13');
        setAllJobs(refreshed.data || []);
      }
    } catch (err) {
      setConfirmOpen(false);
      setError(err.response?.data?.message || 'Failed to update delivery');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteSavedPhoto = async (photoId) => {
    if (!selected || submitting) return;
    setError('');
    try {
      const res = await api.delete(`/jobs/${selected._id}/delivery/photos/${photoId}`);
      setSelected(res.data);
      setSuccessMsg('On-site photo removed.');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to remove photo');
    }
  };

  const isReadOnly = selected?.overallStatus === 'Completed' || activeTab === 'COMPLETED';
  const doneCount = checklist.filter((c) => c.done).length;
  const installStepIdx = getInstallStepIndex(status);
  const flowStep = !selected
    ? 0
    : selected.overallStatus === 'Completed'
      ? 5
      : customerConfirmed && (signatureDataUrl || customerAcknowledgement)
        ? 4
        : status === 'Installed'
          ? 3
          : ['Picked Up', 'Out for Delivery', 'Delivered', 'Installation In Progress'].includes(status)
            ? 2
            : 1;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-woodcraft-green">
            Module 13 • Role: Delivery &amp; Installation Team
          </span>
          <h1 className="text-xl font-extrabold text-woodcraft-navy">
            Delivery &amp; Installation Management
          </h1>
          <p className="text-xs text-slate-500">
            Pick up, deliver, assemble, upload Cloudinary on-site photos, capture Signature/OTP confirmation, and close jobs.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
          <button
            type="button"
            onClick={() => handleTabChange('ACTIVE')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              activeTab === 'ACTIVE'
                ? 'bg-woodcraft-green text-white'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Truck className="h-3.5 w-3.5" />
            Scheduled ({activeJobs.length})
          </button>
          <button
            type="button"
            onClick={() => handleTabChange('COMPLETED')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              activeTab === 'COMPLETED'
                ? 'bg-woodcraft-green text-white'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            Completed ({completedJobs.length})
          </button>
        </div>
      </div>

      {/* 8-Step Workflow Bar */}
      <div className="card overflow-x-auto p-3">
        <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">
          Workflow — Installation / Delivery Team
        </p>
        <div className="flex min-w-[820px] items-center justify-between gap-1.5">
          {WORKFLOW_STEPS.map((step, idx) => {
            const Icon = step.icon;
            return (
              <div key={step.id} className="flex flex-1 items-center gap-1.5">
                <div className="flex flex-1 flex-col items-center rounded-xl border border-emerald-100 bg-emerald-50/50 px-1.5 py-2 text-center">
                  <div className="flex h-6 w-6 items-center justify-center rounded-full bg-woodcraft-green text-white">
                    <Icon className="h-3 w-3" />
                  </div>
                  <span className="mt-1 text-[9px] font-semibold leading-tight text-woodcraft-navy">
                    {step.label}
                  </span>
                </div>
                {idx < WORKFLOW_STEPS.length - 1 && (
                  <span className="text-[10px] font-bold text-emerald-400">→</span>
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
        <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => loadAll()}
            className="flex-shrink-0 rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
          >
            Retry
          </button>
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
              placeholder="Search Job ID, Order ID, customer..."
              className="input-field pl-8 text-xs"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading deliveries...
            </div>
          ) : visibleList.length === 0 ? (
            <div className="space-y-2 rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-400">
              <p>{activeTab === 'COMPLETED' ? 'No completed jobs yet' : 'No pending deliveries'}</p>
              {activeTab === 'ACTIVE' && completedJobs.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleTabChange('COMPLETED')}
                  className="text-xs font-bold text-woodcraft-green hover:underline"
                >
                  View Completed ({completedJobs.length}) →
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {visibleList.map((j) => (
                <button
                  key={j._id}
                  type="button"
                  onClick={() => selectJob(j)}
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
                  <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500">
                    <span>{fmtDate(j.deliveryCoordination?.confirmedDeliveryDate)}</span>
                    <span>{j.deliveryCoordination?.timeSlot || ''}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right Detail Panel */}
        <div className="space-y-5 lg:col-span-8">
          {detailLoading ? (
            <div className="card flex items-center justify-center gap-2 py-16 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading delivery details...
            </div>
          ) : !selected ? (
            <div className="card py-16 text-center text-xs text-slate-400">
              Select a scheduled job from the left queue to manage delivery and installation.
            </div>
          ) : (
            <>
              {/* Live 13-Stage Project Tracking */}
              <ProjectTrackingBar order={selected.order} job={selected} />

              {/* Assigned Job Details */}
              <div className="card space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <h2 className="text-base font-extrabold text-woodcraft-navy">
                      Assigned Job — {selected.jobId}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {selected.order?.orderId} • Assigned from Sales Executive (Module 12)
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
                      <span className="text-slate-500">Mobile No.</span>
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
                      <span className="inline-flex items-center gap-1 text-slate-500">
                        <Calendar className="h-3 w-3 text-woodcraft-green" /> Scheduled Date
                      </span>
                      <span className="font-semibold text-slate-800">
                        {fmtDate(selected.deliveryCoordination?.confirmedDeliveryDate)}
                      </span>
                    </div>
                    <div className="flex justify-between border-b border-dashed border-slate-200 pb-1">
                      <span className="inline-flex items-center gap-1 text-slate-500">
                        <Clock className="h-3 w-3 text-woodcraft-green" /> Time Slot
                      </span>
                      <span className="font-semibold text-slate-800">
                        {selected.deliveryCoordination?.timeSlot || '—'}
                      </span>
                    </div>
                    <div className="flex justify-between border-b border-dashed border-slate-200 pb-1">
                      <span className="text-slate-500">Delivery Team</span>
                      <span className="font-bold text-woodcraft-navy">
                        {selected.deliveryCoordination?.deliveryTeam || '—'}
                      </span>
                    </div>
                    <div className="flex justify-between border-b border-dashed border-slate-200 pb-1">
                      <span className="text-slate-500">Installation Team</span>
                      <span className="font-bold text-woodcraft-navy">
                        {selected.deliveryCoordination?.installationRequired
                          ? selected.deliveryCoordination?.installationTeam || '—'
                          : 'Not Required'}
                      </span>
                    </div>
                    <div className="flex items-start justify-between gap-2 sm:col-span-2">
                      <span className="inline-flex flex-shrink-0 items-center gap-1 text-slate-500">
                        <MapPin className="h-3 w-3 text-woodcraft-green" /> Address
                      </span>
                      <span className="text-right font-medium text-slate-700">
                        {selected.order?.deliveryAddress || '—'}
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

              {/* 4-Step On-site Installation Steps */}
              <div className="card space-y-3">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  Installation Steps (On-site)
                </h3>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {INSTALL_STEPS.map((st) => {
                    const Icon = st.icon;
                    const active = st.id <= installStepIdx;
                    return (
                      <div
                        key={st.id}
                        className={`rounded-xl border p-3 text-center transition ${
                          active
                            ? 'border-emerald-300 bg-emerald-50/70'
                            : 'border-slate-200 bg-slate-50/50'
                        }`}
                      >
                        <div
                          className={`mx-auto flex h-8 w-8 items-center justify-center rounded-full ${
                            active ? 'bg-woodcraft-green text-white' : 'bg-slate-200 text-slate-500'
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </div>
                        <p className="mt-1.5 text-xs font-extrabold text-woodcraft-navy">
                          {st.id}. {st.label}
                        </p>
                        <p className="text-[10px] text-slate-500">{st.desc}</p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 7-Item Delivery & Installation Task Checklist */}
              <div className="card space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-extrabold text-woodcraft-navy">
                    Delivery &amp; Installation Task Checklist
                  </h3>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 border border-emerald-200">
                    {doneCount}/{checklist.length} Done
                  </span>
                </div>
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {checklist.map((item, idx) => (
                    <div
                      key={item.task}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                    >
                      <span
                        className={`font-medium ${
                          item.done ? 'text-woodcraft-navy' : 'text-slate-600'
                        }`}
                      >
                        {item.task}
                      </span>
                      <button
                        type="button"
                        disabled={isReadOnly}
                        onClick={() => handleToggleChecklist(idx)}
                        className={`rounded-full border px-3 py-1 text-[11px] font-bold transition ${
                          item.done
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                            : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
                        } disabled:cursor-default`}
                      >
                        {item.done ? '✓ Done' : 'Pending'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Status Update & Remarks */}
              <div className="card space-y-4">
                <h3 className="text-sm font-extrabold text-woodcraft-navy">
                  Status Update &amp; Remarks
                </h3>
                <div className="grid gap-3.5 sm:grid-cols-3">
                  <div>
                    <label className="label-text">Assigned Team Member *</label>
                    <select
                      disabled={isReadOnly}
                      className="input-field"
                      value={assignedMember}
                      onChange={(e) => setAssignedMember(e.target.value)}
                    >
                      {members.length === 0 && <option value="">Unassigned</option>}
                      {members.map((m) => (
                        <option key={m._id} value={m._id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="label-text">Current Status *</label>
                    <select
                      disabled={isReadOnly}
                      className="input-field"
                      value={status}
                      onChange={(e) => setStatus(e.target.value)}
                    >
                      {DELIVERY_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="label-text">Completion Date</label>
                    <input
                      type="date"
                      disabled={isReadOnly}
                      max={todayStr()}
                      className="input-field"
                      value={completionDate}
                      onChange={(e) => setCompletionDate(e.target.value)}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <label className="label-text">Installation Notes</label>
                    <span className="text-[10px] text-slate-400">
                      {installationNotes.length}/1000
                    </span>
                  </div>
                  <textarea
                    rows={2}
                    disabled={isReadOnly}
                    maxLength={1000}
                    placeholder="On-site assembly notes, site conditions, fittings check..."
                    className="input-field"
                    value={installationNotes}
                    onChange={(e) => setInstallationNotes(e.target.value)}
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <label className="label-text">Completion Remarks</label>
                    <span className="text-[10px] text-slate-400">
                      {completionRemarks.length}/500
                    </span>
                  </div>
                  <textarea
                    rows={2}
                    disabled={isReadOnly}
                    maxLength={500}
                    placeholder="e.g. Delivered and installed successfully. Customer is satisfied."
                    className="input-field"
                    value={completionRemarks}
                    onChange={(e) => setCompletionRemarks(e.target.value)}
                  />
                </div>
              </div>

              {/* On-site Photos Gallery & Upload (Cloudinary) */}
              <div className="card space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-extrabold text-woodcraft-navy">
                    On-site Photos (Delivery &amp; Installation)
                  </h3>
                  <span className="text-[11px] text-slate-500">
                    {(selected.deliveryManagement?.deliveryPhotos?.length || 0) + photos.length} photo(s)
                  </span>
                </div>

                {selected.deliveryManagement?.deliveryPhotos?.length > 0 && (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {selected.deliveryManagement.deliveryPhotos.map((ph, idx) => (
                      <div
                        key={ph._id || idx}
                        className="group relative overflow-hidden rounded-xl border border-slate-200 bg-slate-50"
                      >
                        <button
                          type="button"
                          onClick={() => setLightboxUrl(ph.path)}
                          className="block h-24 w-full"
                        >
                          <img
                            src={ph.path}
                            alt={ph.originalName || `Photo ${idx + 1}`}
                            className="h-full w-full object-cover transition group-hover:scale-105"
                          />
                        </button>
                        <div className="flex items-center justify-between px-2 py-1 text-[10px] text-slate-600">
                          <span className="truncate">{ph.originalName || `Photo ${idx + 1}`}</span>
                          {!isReadOnly && (
                            <button
                              type="button"
                              onClick={() => handleDeleteSavedPhoto(ph._id)}
                              className="text-rose-600 hover:text-rose-800"
                              title="Delete photo"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {!isReadOnly && (
                  <>
                    <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-emerald-300 bg-emerald-50/30 px-4 py-4 text-center text-xs text-slate-600 transition hover:bg-emerald-50">
                      <Upload className="mb-1 h-5 w-5 text-woodcraft-green" />
                      <span className="font-semibold text-woodcraft-navy">
                        Upload Delivery, Assembly, Installation &amp; Final Setup Photos
                      </span>
                      <span className="mt-0.5 text-[10px] text-slate-400">
                        JPG, PNG, or WEBP • Max 10 MB each (stored in Cloudinary)
                      </span>
                      <input
                        type="file"
                        accept=".jpg,.jpeg,.png,.webp"
                        multiple
                        className="hidden"
                        onChange={handlePhotoSelect}
                      />
                    </label>

                    {photos.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {photos.map((f, i) => (
                          <div
                            key={`${f.name}-${i}`}
                            className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800"
                          >
                            <span className="max-w-[160px] truncate">{f.name}</span>
                            <button
                              type="button"
                              onClick={() => setPhotos((prev) => prev.filter((_, x) => x !== i))}
                              className="text-rose-600 hover:text-rose-800"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Customer Confirmation (Signature Pad / OTP) */}
              <div className="card space-y-4">
                <h3 className="text-sm font-extrabold text-woodcraft-navy">
                  Customer Confirmation
                </h3>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="label-text">Customer Confirmed? *</label>
                    <div className="flex gap-3 pt-1 text-xs font-semibold">
                      {[
                        { val: true, label: 'Yes' },
                        { val: false, label: 'No' },
                      ].map((o) => (
                        <label
                          key={o.label}
                          className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 ${
                            customerConfirmed === o.val
                              ? 'border-woodcraft-green bg-emerald-50 text-emerald-800'
                              : 'border-slate-200 text-slate-600'
                          }`}
                        >
                          <input
                            type="radio"
                            disabled={isReadOnly}
                            checked={customerConfirmed === o.val}
                            onChange={() => setCustomerConfirmed(o.val)}
                          />
                          {o.label}
                        </label>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="label-text">Confirmation Type *</label>
                    <select
                      disabled={isReadOnly}
                      className="input-field"
                      value={acknowledgementType}
                      onChange={(e) => setAcknowledgementType(e.target.value)}
                    >
                      <option value="Signature">Customer Signature</option>
                      <option value="OTP">Customer OTP (4–6 digits)</option>
                    </select>
                  </div>
                </div>

                {acknowledgementType === 'OTP' ? (
                  <div>
                    <label className="label-text">Customer OTP *</label>
                    <input
                      type="text"
                      disabled={isReadOnly}
                      maxLength={6}
                      placeholder="e.g. 4829"
                      className="input-field max-w-xs font-bold tracking-widest"
                      value={customerAcknowledgement}
                      onChange={(e) =>
                        setCustomerAcknowledgement(e.target.value.replace(/\D/g, '').slice(0, 6))
                      }
                    />
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div>
                      <div className="flex items-center justify-between">
                        <label className="label-text">Draw Customer Signature</label>
                        {!isReadOnly && (
                          <button
                            type="button"
                            onClick={clearSignature}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 hover:underline"
                          >
                            <Eraser className="h-3 w-3" /> Clear Pad
                          </button>
                        )}
                      </div>
                      {isReadOnly ? (
                        signatureDataUrl ? (
                          <img
                            src={signatureDataUrl}
                            alt="Customer signature"
                            className="h-28 rounded-xl border border-slate-200 bg-white p-2 object-contain"
                          />
                        ) : (
                          <p className="text-xs italic text-slate-500">
                            Signed Name: {customerAcknowledgement || '—'}
                          </p>
                        )
                      ) : (
                        <canvas
                          ref={canvasRef}
                          width={520}
                          height={140}
                          onMouseDown={startDraw}
                          onMouseMove={moveDraw}
                          onMouseUp={endDraw}
                          onMouseLeave={endDraw}
                          onTouchStart={startDraw}
                          onTouchMove={moveDraw}
                          onTouchEnd={endDraw}
                          className="w-full touch-none rounded-xl border border-slate-300 bg-white cursor-crosshair"
                        />
                      )}
                    </div>
                    {!isReadOnly && (
                      <div>
                        <label className="label-text">Or Typed Customer Name</label>
                        <input
                          type="text"
                          maxLength={120}
                          placeholder="Signed customer name"
                          className="input-field max-w-sm"
                          value={customerAcknowledgement}
                          onChange={(e) => setCustomerAcknowledgement(e.target.value)}
                        />
                      </div>
                    )}
                  </div>
                )}

                {!isReadOnly && (
                  <div className="flex flex-wrap gap-3 pt-2">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => submitDelivery(false)}
                      className="btn-secondary"
                    >
                      {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                      Save Progress
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => {
                        const msg = validateBeforeComplete();
                        if (msg) {
                          setError(msg);
                          return;
                        }
                        setError('');
                        setConfirmOpen(true);
                      }}
                      className="btn-primary"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Complete &amp; Close Job
                    </button>
                  </div>
                )}
              </div>

              {/* Sales Executive M12 Customer Feedback (read-only if recorded) */}
              {selected.customerFeedback?.submittedAt && (
                <div className="card space-y-2 border border-amber-200 bg-amber-50/40 text-xs">
                  <div className="flex items-center justify-between">
                    <h3 className="font-extrabold text-woodcraft-navy">
                      Customer Feedback (from Sales Executive — Module 12)
                    </h3>
                    {selected.customerFeedback.rating && (
                      <span className="inline-flex items-center gap-1 font-bold text-amber-700">
                        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                        {selected.customerFeedback.rating}/5
                      </span>
                    )}
                  </div>
                  {selected.customerFeedback.feedback && (
                    <p className="text-slate-700">"{selected.customerFeedback.feedback}"</p>
                  )}
                </div>
              )}
            </>
          )}

          {/* 5-Step Status Flow Tracker */}
          <div className="card p-4">
            <p className="mb-3 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Delivery &amp; Installation Status Flow (Module 13)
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
                  Confirm Job Completion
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
            <div className="space-y-1.5 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-900">
              <p>
                <strong>Checklist:</strong> {doneCount}/{checklist.length} tasks done ✓
              </p>
              <p>
                <strong>Status:</strong> {status}
              </p>
              <p>
                <strong>Confirmation:</strong> {acknowledgementType}{' '}
                {acknowledgementType === 'OTP' ? `(${customerAcknowledgement})` : 'verified'}
              </p>
              <p className="pt-1 text-[11px] text-emerald-800">
                This will mark Order &amp; Job as <strong>Completed</strong> and notify Sales
                Executive for customer feedback &amp; rating.
              </p>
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
                onClick={() => submitDelivery(true)}
                className="btn-primary"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                Complete &amp; Close Job
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Photo Lightbox */}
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
            alt="On-site photo preview"
            className="max-h-[85vh] max-w-[90vw] rounded-xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
