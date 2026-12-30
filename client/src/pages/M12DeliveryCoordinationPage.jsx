import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  History,
  Loader2,
  MapPin,
  MessageSquarePlus,
  Phone,
  PhoneCall,
  Search,
  Send,
  Star,
  Truck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import api from '../api/client';
import StatusBadge from '../components/StatusBadge';
import ProjectTrackingBar from '../components/ProjectTrackingBar';
import { isImageAttachment, openOrderAttachment } from '../utils/attachments';

const WORKFLOW_STEPS = [
  { id: 1, label: 'Receive Dispatch Job', icon: ClipboardCheck },
  { id: 2, label: 'Contact & Confirm', icon: PhoneCall },
  { id: 3, label: 'Finalize Plan & Team', icon: Calendar },
  { id: 4, label: 'Share to Team (M13)', icon: Users },
  { id: 5, label: 'Track Delivery & Install', icon: Truck },
  { id: 6, label: 'Collect Confirmation', icon: Star },
  { id: 7, label: 'Close Order', icon: CheckCircle2 },
];

const STATUS_FLOW = [
  { id: 1, title: 'Dispatch Approved', sub: 'from Module 11' },
  { id: 2, title: 'Customer Coord.', sub: 'Confirmed' },
  { id: 3, title: 'Schedule Finalized', sub: 'Date & Team' },
  { id: 4, title: 'Installation Done', sub: 'Confirmed' },
  { id: 5, title: 'Order Closed', sub: 'Completed' },
];

const TRACKING_STEPS = [
  { id: 1, label: 'Dispatched', sub: 'from Admin', icon: ClipboardCheck },
  { id: 2, label: 'Out for Delivery', sub: 'On the way', icon: Truck },
  { id: 3, label: 'Installation', sub: 'In Progress', icon: Wrench },
  { id: 4, label: 'Installed', sub: 'Completed', icon: CheckCircle2 },
];

const DEFAULT_DELIVERY_TEAMS = ['DT-01', 'DT-02', 'DT-03'];
const DEFAULT_INSTALL_TEAMS = ['IT-01', 'IT-02', 'IT-03'];

const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const addDaysStr = (days) => {
  const d = new Date(Date.now() + days * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const fmtDate = (val) => {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const fmtDateTime = (val) => {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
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

function getTrackingStage(job) {
  if (!job) return 1;
  const ov = job.overallStatus;
  const dm = job.deliveryManagement?.status;
  if (ov === 'Completed' || ov === 'Installed' || dm === 'Installed') return 4;
  if (dm === 'Installation In Progress' || ov === 'Delivered' || dm === 'Delivered') return 3;
  if (ov === 'Out for Delivery' || dm === 'Out for Delivery' || dm === 'Picked Up') return 2;
  return 1;
}

export default function M12DeliveryCoordinationPage() {
  const [m12Jobs, setM12Jobs] = useState([]);
  const [m13Jobs, setM13Jobs] = useState([]);
  const [timeSlots, setTimeSlots] = useState(['10:00 AM - 02:00 PM', '02:00 PM - 06:00 PM']);
  const [activeTab, setActiveTab] = useState('SCHEDULE'); // SCHEDULE | TRACKING | COMPLETED
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);

  const [selected, setSelected] = useState(null);

  // Schedule form state
  const [contactConfirmation, setContactConfirmation] = useState('Confirmed');
  const [confirmedDeliveryDate, setConfirmedDeliveryDate] = useState(addDaysStr(1));
  const [installationDate, setInstallationDate] = useState(addDaysStr(1));
  const [deliveryTeam, setDeliveryTeam] = useState('DT-01');
  const [installationTeam, setInstallationTeam] = useState('IT-01');
  const [timeSlot, setTimeSlot] = useState('10:00 AM - 02:00 PM');
  const [installationRequired, setInstallationRequired] = useState(true);
  const [notes, setNotes] = useState('');

  // Coordination log input
  const [logText, setLogText] = useState('');
  const [logSubmitting, setLogSubmitting] = useState(false);

  // Customer confirmation & feedback form state
  const [deliveryConfirmed, setDeliveryConfirmed] = useState(false);
  const [installationConfirmed, setInstallationConfirmed] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [rating, setRating] = useState(5);
  const [finalRemarks, setFinalRemarks] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [feedbackSubmitting, setFeedbackSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const hydrateFormsFromJob = (job) => {
    const dc = job?.deliveryCoordination || {};
    const defDel = dc.confirmedDeliveryDate
      ? new Date(dc.confirmedDeliveryDate).toISOString().slice(0, 10)
      : addDaysStr(1);
    const defInst = dc.installationDate
      ? new Date(dc.installationDate).toISOString().slice(0, 10)
      : defDel;
    setContactConfirmation(dc.contactConfirmation || 'Confirmed');
    setConfirmedDeliveryDate(defDel);
    setInstallationDate(defInst);
    setDeliveryTeam(dc.deliveryTeam || 'DT-01');
    setInstallationTeam(dc.installationTeam || 'IT-01');
    setTimeSlot(dc.timeSlot || timeSlots[0] || '10:00 AM - 02:00 PM');
    setInstallationRequired(dc.installationRequired !== undefined ? dc.installationRequired : true);
    setNotes(dc.notes || '');

    const cf = job?.customerFeedback || {};
    setDeliveryConfirmed(Boolean(cf.deliveryConfirmed));
    setInstallationConfirmed(Boolean(cf.installationConfirmed));
    setFeedback(cf.feedback || '');
    setRating(cf.rating || 5);
    setFinalRemarks(cf.finalRemarks || '');
    setLogText('');
    setError('');
  };

  const selectJob = async (jobSummary) => {
    if (!jobSummary?._id) {
      setSelected(null);
      return;
    }
    setDetailLoading(true);
    setError('');
    try {
      const res = await api.get(`/jobs/${jobSummary._id}`);
      setSelected(res.data);
      hydrateFormsFromJob(res.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load job details');
    } finally {
      setDetailLoading(false);
    }
  };

  const loadAll = async (preserveSuccess = false, preferredTab = activeTab, keepJobId = null) => {
    setLoading(true);
    if (!preserveSuccess) setSuccessMsg('');
    setError('');
    try {
      const [j12Res, j13Res, mRes] = await Promise.all([
        api.get('/jobs?module=12'),
        api.get('/jobs?module=13'),
        api.get('/masters'),
      ]);
      const l12 = j12Res.data || [];
      const l13 = j13Res.data || [];
      const slots = mRes.data?.master?.timeSlots || ['10:00 AM - 02:00 PM', '02:00 PM - 06:00 PM'];
      setM12Jobs(l12);
      setM13Jobs(l13);
      setTimeSlots(slots);

      const trackingList = l13.filter((j) => j.overallStatus !== 'Completed');
      const completedList = l13.filter((j) => j.overallStatus === 'Completed');
      const activeList =
        preferredTab === 'TRACKING'
          ? trackingList
          : preferredTab === 'COMPLETED'
            ? completedList
            : l12;

      const match = keepJobId ? activeList.find((x) => x._id === keepJobId) : activeList[0];
      if (match) {
        await selectJob(match);
      } else {
        setSelected(null);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load delivery coordination jobs');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const trackingJobs = useMemo(
    () => m13Jobs.filter((j) => j.overallStatus !== 'Completed'),
    [m13Jobs]
  );
  const completedJobs = useMemo(
    () => m13Jobs.filter((j) => j.overallStatus === 'Completed'),
    [m13Jobs]
  );

  const visibleList = useMemo(() => {
    const base =
      activeTab === 'TRACKING' ? trackingJobs : activeTab === 'COMPLETED' ? completedJobs : m12Jobs;
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (j) =>
        j.jobId?.toLowerCase().includes(q) ||
        j.order?.orderId?.toLowerCase().includes(q) ||
        j.order?.customer?.name?.toLowerCase().includes(q) ||
        j.order?.customer?.mobile?.toLowerCase().includes(q)
    );
  }, [activeTab, m12Jobs, trackingJobs, completedJobs, search]);

  const handleTabChange = async (tab) => {
    setActiveTab(tab);
    setError('');
    const list = tab === 'TRACKING' ? trackingJobs : tab === 'COMPLETED' ? completedJobs : m12Jobs;
    if (list.length > 0) await selectJob(list[0]);
    else setSelected(null);
  };

  const handleScheduleSubmit = async (e) => {
    e.preventDefault();
    if (!selected || submitting) return;
    setError('');
    if (contactConfirmation === 'Confirmed') {
      if (!confirmedDeliveryDate || !timeSlot) {
        setError('Delivery Date and Time Slot are required when confirmed.');
        return;
      }
      if (confirmedDeliveryDate < todayStr()) {
        setError('Delivery Date cannot be in the past.');
        return;
      }
      if (installationRequired && installationDate && installationDate < confirmedDeliveryDate) {
        setError('Installation Date cannot be earlier than the Delivery Date.');
        return;
      }
    }
    setSubmitting(true);
    try {
      const targetJobId = selected.jobId;
      const targetId = selected._id;
      await api.post(`/jobs/${targetId}/delivery-coordination`, {
        contactConfirmation,
        confirmedDeliveryDate,
        installationDate: installationRequired ? installationDate : '',
        deliveryTeam,
        installationTeam: installationRequired ? installationTeam : '',
        timeSlot,
        installationRequired,
        notes,
      });
      if (contactConfirmation === 'Confirmed') {
        setSuccessMsg(
          `Delivery scheduled for ${targetJobId}! Shared with Delivery & Installation Team (Module 13).`
        );
        setActiveTab('TRACKING');
        await loadAll(true, 'TRACKING', targetId);
      } else {
        setSuccessMsg(`Coordination update (${contactConfirmation}) logged for ${targetJobId}.`);
        await loadAll(true, 'SCHEDULE', targetId);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save delivery schedule');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddLog = async (e) => {
    e.preventDefault();
    if (!selected || logSubmitting) return;
    const clean = logText.trim();
    if (clean.length < 3) {
      setError('Log activity must be at least 3 characters.');
      return;
    }
    setLogSubmitting(true);
    setError('');
    try {
      const res = await api.post(`/jobs/${selected._id}/coordination-log`, { activity: clean });
      setSelected(res.data);
      setLogText('');
      setSuccessMsg('Coordination log entry added.');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to add log entry');
    } finally {
      setLogSubmitting(false);
    }
  };

  const handleSaveFeedback = async (closeOrder) => {
    if (!selected || feedbackSubmitting) return;
    setError('');
    const instReq = Boolean(selected.deliveryCoordination?.installationRequired);
    if (closeOrder) {
      if (!deliveryConfirmed) {
        setError('Delivery Confirmation (Yes) is required to close the order.');
        return;
      }
      if (instReq && !installationConfirmed) {
        setError('Installation Confirmation (Yes) is required before closing this order.');
        return;
      }
    }
    setFeedbackSubmitting(true);
    try {
      const targetJobId = selected.jobId;
      const targetId = selected._id;
      const res = await api.post(`/jobs/${targetId}/customer-feedback`, {
        deliveryConfirmed,
        installationConfirmed,
        feedback,
        rating,
        finalRemarks,
        closeOrder,
      });
      setSelected(res.data);
      if (closeOrder) {
        setSuccessMsg(`Order ${targetJobId} completed & closed with customer feedback!`);
        setActiveTab('COMPLETED');
        await loadAll(true, 'COMPLETED', targetId);
      } else {
        setSuccessMsg(`Customer feedback saved for ${targetJobId}.`);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save customer feedback');
    } finally {
      setFeedbackSubmitting(false);
    }
  };

  const trackingStage = getTrackingStage(selected);
  const flowStep = !selected
    ? 1
    : selected.overallStatus === 'Completed'
      ? 5
      : trackingStage >= 4
        ? 4
        : selected.currentModule === 13
          ? 3
          : 2;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-woodcraft-green">
            Module 12 • Role: Sales Executive
          </span>
          <h1 className="text-xl font-extrabold text-woodcraft-navy">
            Customer Delivery Coordination
          </h1>
          <p className="text-xs text-slate-500">
            Coordinate schedule, log updates, track delivery &amp; installation, capture feedback/rating, and close orders.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1">
          {[
            { key: 'SCHEDULE', label: `Awaiting Schedule (${m12Jobs.length})`, icon: PhoneCall },
            { key: 'TRACKING', label: `Tracking & Feedback (${trackingJobs.length})`, icon: Truck },
            { key: 'COMPLETED', label: `Completed (${completedJobs.length})`, icon: History },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => handleTabChange(tab.key)}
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

      {/* 7-Step Workflow Bar */}
      <div className="card overflow-x-auto p-3">
        <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">
          Workflow — Sales Executive (Delivery Coordination)
        </p>
        <div className="flex min-w-[780px] items-center justify-between gap-2">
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
              placeholder="Search Job ID, Order ID, customer, phone..."
              className="input-field pl-8 text-xs"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading jobs...
            </div>
          ) : visibleList.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-400">
              No jobs in this tab
            </p>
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
                    {j.order?.customer?.name || 'Customer'} • {j.order?.customer?.mobile || ''}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {j.deliveryCoordination?.confirmedDeliveryDate
                      ? `${fmtDate(j.deliveryCoordination.confirmedDeliveryDate)} • ${j.deliveryCoordination.timeSlot || ''}`
                      : j.order?.orderId || 'Awaiting Schedule'}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right Detail Panel */}
        <div className="space-y-5 lg:col-span-8">
          {detailLoading ? (
            <div className="card flex items-center justify-center gap-2 py-16 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading details...
            </div>
          ) : !selected ? (
            <div className="card py-16 text-center text-xs text-slate-400">
              Select a job from the left queue to coordinate delivery and track updates.
            </div>
          ) : (
            <>
              {/* Live 13-Stage Project Tracking */}
              <ProjectTrackingBar order={selected.order} job={selected} />

              {/* Order & Customer Details */}
              <div className="card space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <h2 className="text-base font-extrabold text-woodcraft-navy">
                      Order &amp; Customer Details — {selected.jobId}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {selected.order?.orderId} • Dispatch-approved from Admin (Module 11)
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
                    <div className="flex items-start justify-between gap-3 sm:col-span-2">
                      <span className="inline-flex flex-shrink-0 items-center gap-1 text-slate-500">
                        <MapPin className="h-3 w-3 text-woodcraft-green" /> Delivery Address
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

              {/* Delivery & Installation Schedule (editable in M12, summary in M13) */}
              {selected.currentModule === 12 ? (
                <form onSubmit={handleScheduleSubmit} className="card space-y-4">
                  <h3 className="text-sm font-extrabold text-woodcraft-navy">
                    Delivery &amp; Installation Schedule
                  </h3>

                  <div>
                    <label className="label-text">Customer Contact Confirmation *</label>
                    <div className="flex flex-wrap gap-3 pt-1 text-xs font-semibold">
                      {['Confirmed', 'Not Reachable', 'Reschedule Requested'].map((opt) => (
                        <label
                          key={opt}
                          className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 transition ${
                            contactConfirmation === opt
                              ? 'border-woodcraft-green bg-emerald-50 text-emerald-800'
                              : 'border-slate-200 text-slate-600'
                          }`}
                        >
                          <input
                            type="radio"
                            name="cConf"
                            checked={contactConfirmation === opt}
                            onChange={() => setContactConfirmation(opt)}
                          />
                          {opt}
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                    <div>
                      <label className="label-text">
                        Delivery Date {contactConfirmation === 'Confirmed' ? '*' : ''}
                      </label>
                      <input
                        type="date"
                        min={todayStr()}
                        required={contactConfirmation === 'Confirmed'}
                        className="input-field"
                        value={confirmedDeliveryDate}
                        onChange={(e) => {
                          setConfirmedDeliveryDate(e.target.value);
                          if (installationDate < e.target.value) setInstallationDate(e.target.value);
                        }}
                      />
                    </div>
                    <div>
                      <label className="label-text">Installation Required *</label>
                      <div className="flex gap-4 pt-2 text-xs font-semibold">
                        <label className="flex items-center gap-1.5">
                          <input
                            type="radio"
                            checked={installationRequired}
                            onChange={() => setInstallationRequired(true)}
                          />{' '}
                          Yes
                        </label>
                        <label className="flex items-center gap-1.5">
                          <input
                            type="radio"
                            checked={!installationRequired}
                            onChange={() => setInstallationRequired(false)}
                          />{' '}
                          No
                        </label>
                      </div>
                    </div>
                    {installationRequired && (
                      <div>
                        <label className="label-text">Installation Date</label>
                        <input
                          type="date"
                          min={confirmedDeliveryDate || todayStr()}
                          className="input-field"
                          value={installationDate}
                          onChange={(e) => setInstallationDate(e.target.value)}
                        />
                      </div>
                    )}
                    <div>
                      <label className="label-text">Time Slot {contactConfirmation === 'Confirmed' ? '*' : ''}</label>
                      <select
                        className="input-field"
                        value={timeSlot}
                        onChange={(e) => setTimeSlot(e.target.value)}
                      >
                        {timeSlots.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="label-text">Delivery Team</label>
                      <input
                        type="text"
                        list="dt-list"
                        maxLength={80}
                        placeholder="e.g. DT-02"
                        className="input-field"
                        value={deliveryTeam}
                        onChange={(e) => setDeliveryTeam(e.target.value)}
                      />
                      <datalist id="dt-list">
                        {DEFAULT_DELIVERY_TEAMS.map((t) => (
                          <option key={t} value={t} />
                        ))}
                      </datalist>
                    </div>
                    {installationRequired && (
                      <div>
                        <label className="label-text">Installation Team</label>
                        <input
                          type="text"
                          list="it-list"
                          maxLength={80}
                          placeholder="e.g. IT-01"
                          className="input-field"
                          value={installationTeam}
                          onChange={(e) => setInstallationTeam(e.target.value)}
                        />
                        <datalist id="it-list">
                          {DEFAULT_INSTALL_TEAMS.map((t) => (
                            <option key={t} value={t} />
                          ))}
                        </datalist>
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <label className="label-text">Coordination Notes</label>
                      <span className="text-[10px] text-slate-400">{notes.length}/500</span>
                    </div>
                    <textarea
                      rows={2}
                      maxLength={500}
                      placeholder="Call notes, gate access, or reschedule details..."
                      className="input-field"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                    />
                  </div>

                  <button type="submit" disabled={submitting} className="btn-primary w-full justify-center">
                    {submitting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                    {contactConfirmation === 'Confirmed'
                      ? 'Confirm Delivery Schedule & Share with Team (M13)'
                      : `Log "${contactConfirmation}" Status`}
                  </button>
                </form>
              ) : (
                /* Scheduled Summary + Live Tracking */
                <div className="card space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-extrabold text-woodcraft-navy">
                      Delivery &amp; Installation Schedule &amp; Live Tracking
                    </h3>
                    <StatusBadge status={selected.deliveryCoordination?.contactConfirmation || 'Confirmed'} />
                  </div>

                  <div className="grid gap-3 rounded-xl bg-woodcraft-surface p-3.5 text-xs sm:grid-cols-3">
                    <div>
                      <p className="text-[10px] text-slate-500">Delivery Date</p>
                      <p className="font-bold text-woodcraft-navy">
                        {fmtDate(selected.deliveryCoordination?.confirmedDeliveryDate)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-500">Installation Date</p>
                      <p className="font-bold text-woodcraft-navy">
                        {selected.deliveryCoordination?.installationRequired
                          ? fmtDate(selected.deliveryCoordination?.installationDate || selected.deliveryCoordination?.confirmedDeliveryDate)
                          : 'Not Required'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-500">Time Slot</p>
                      <p className="inline-flex items-center gap-1 font-bold text-woodcraft-navy">
                        <Clock className="h-3 w-3 text-woodcraft-green" />
                        {selected.deliveryCoordination?.timeSlot || '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-500">Delivery Team</p>
                      <p className="font-bold text-slate-800">
                        {selected.deliveryCoordination?.deliveryTeam || '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-500">Installation Team</p>
                      <p className="font-bold text-slate-800">
                        {selected.deliveryCoordination?.installationRequired
                          ? selected.deliveryCoordination?.installationTeam || '—'
                          : 'N/A'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-500">Live M13 Status</p>
                      <p className="font-bold text-emerald-700">
                        {selected.deliveryManagement?.status || selected.overallStatus}
                      </p>
                    </div>
                  </div>

                  {/* 4-Step Live Delivery & Installation Tracking Stepper */}
                  <div className="pt-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {TRACKING_STEPS.map((st, idx) => {
                        const Icon = st.icon;
                        const done = st.id <= trackingStage;
                        return (
                          <div key={st.id} className="flex min-w-[100px] flex-1 items-center gap-2">
                            <div className="flex flex-1 flex-col items-center text-center">
                              <div
                                className={`flex h-8 w-8 items-center justify-center rounded-full ${
                                  done
                                    ? 'bg-woodcraft-green text-white'
                                    : 'bg-slate-200 text-slate-500'
                                }`}
                              >
                                <Icon className="h-4 w-4" />
                              </div>
                              <p className="mt-1 text-[11px] font-bold text-woodcraft-navy">
                                {st.label}
                              </p>
                              <p className="text-[10px] text-slate-400">{st.sub}</p>
                            </div>
                            {idx < TRACKING_STEPS.length - 1 && (
                              <div
                                className={`hidden h-0.5 flex-1 sm:block ${
                                  st.id < trackingStage ? 'bg-woodcraft-green' : 'bg-slate-200'
                                }`}
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* Customer Coordination Log Table */}
              <div className="card space-y-3">
                <h3 className="text-sm font-extrabold text-woodcraft-navy">
                  Customer Coordination Log ({selected.coordinationLogs?.length || 0})
                </h3>

                {selected.coordinationLogs?.length > 0 ? (
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-woodcraft-surface text-[10px] uppercase tracking-wider text-slate-500">
                        <tr>
                          <th className="px-3 py-2">Date &amp; Time</th>
                          <th className="px-3 py-2">Activity / Update</th>
                          <th className="px-3 py-2">By</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {[...selected.coordinationLogs].reverse().map((l, i) => (
                          <tr key={l._id || i}>
                            <td className="whitespace-nowrap px-3 py-2 text-[11px] text-slate-500">
                              {fmtDateTime(l.loggedAt)}
                            </td>
                            <td className="px-3 py-2 text-slate-700">{l.activity}</td>
                            <td className="whitespace-nowrap px-3 py-2 font-semibold text-woodcraft-navy">
                              {l.loggedBy?.name || 'Sales Exec.'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="rounded-xl border border-dashed border-slate-200 py-4 text-center text-xs text-slate-400">
                    No coordination updates logged yet.
                  </p>
                )}

                <form onSubmit={handleAddLog} className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    maxLength={500}
                    placeholder="Add update (e.g. Delivery team on the way, ETA 11:00 AM)..."
                    className="input-field flex-1 text-xs"
                    value={logText}
                    onChange={(e) => setLogText(e.target.value)}
                  />
                  <button
                    type="submit"
                    disabled={logSubmitting}
                    className="btn-secondary flex-shrink-0 justify-center text-xs"
                  >
                    {logSubmitting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <MessageSquarePlus className="h-3.5 w-3.5" />
                    )}
                    Add Log
                  </button>
                </form>
              </div>

              {/* Customer Confirmation & Feedback (Active Tracking & Completed Tabs) */}
              {selected.currentModule >= 13 && (
                <div className="card space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                    <h3 className="text-sm font-extrabold text-woodcraft-navy">
                      Customer Confirmation &amp; Feedback
                    </h3>
                    {selected.overallStatus === 'Completed' && (
                      <StatusBadge status="Order Closed" />
                    )}
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label className="label-text">Delivery Confirmation *</label>
                      <div className="flex gap-3 text-xs font-semibold">
                        {[
                          { val: true, label: 'Yes' },
                          { val: false, label: 'No' },
                        ].map((o) => (
                          <label
                            key={o.label}
                            className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 ${
                              deliveryConfirmed === o.val
                                ? 'border-woodcraft-green bg-emerald-50 text-emerald-800'
                                : 'border-slate-200 text-slate-600'
                            }`}
                          >
                            <input
                              type="radio"
                              checked={deliveryConfirmed === o.val}
                              onChange={() => setDeliveryConfirmed(o.val)}
                            />
                            {o.label}
                          </label>
                        ))}
                      </div>
                    </div>

                    {selected.deliveryCoordination?.installationRequired && (
                      <div className="space-y-1.5">
                        <label className="label-text">Installation Confirmation *</label>
                        <div className="flex gap-3 text-xs font-semibold">
                          {[
                            { val: true, label: 'Yes' },
                            { val: false, label: 'No' },
                          ].map((o) => (
                            <label
                              key={o.label}
                              className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 ${
                                installationConfirmed === o.val
                                  ? 'border-woodcraft-green bg-emerald-50 text-emerald-800'
                                  : 'border-slate-200 text-slate-600'
                              }`}
                            >
                              <input
                                type="radio"
                                checked={installationConfirmed === o.val}
                                onChange={() => setInstallationConfirmed(o.val)}
                              />
                              {o.label}
                            </label>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="label-text">Customer Rating</label>
                    <div className="flex items-center gap-1 pt-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setRating(star)}
                          className="p-0.5 transition hover:scale-110"
                          aria-label={`Rate ${star} stars`}
                        >
                          <Star
                            className={`h-6 w-6 ${
                              star <= rating
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-slate-300'
                            }`}
                          />
                        </button>
                      ))}
                      <span className="ml-2 text-xs font-bold text-slate-600">{rating}/5</span>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <label className="label-text">Customer Feedback</label>
                      <span className="text-[10px] text-slate-400">{feedback.length}/1000</span>
                    </div>
                    <textarea
                      rows={2}
                      maxLength={1000}
                      placeholder="e.g. Excellent service and quality installation."
                      className="input-field"
                      value={feedback}
                      onChange={(e) => setFeedback(e.target.value)}
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <label className="label-text">Final Closure Remarks</label>
                      <span className="text-[10px] text-slate-400">{finalRemarks.length}/500</span>
                    </div>
                    <input
                      type="text"
                      maxLength={500}
                      placeholder="Optional closing note..."
                      className="input-field"
                      value={finalRemarks}
                      onChange={(e) => setFinalRemarks(e.target.value)}
                    />
                  </div>

                  <div className="space-y-2">
                    {!(
                      selected.deliveryManagement?.completedAt ||
                      ['Delivered', 'Installed'].includes(selected.deliveryManagement?.status)
                    ) &&
                      selected.overallStatus !== 'Completed' && (
                        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
                          Waiting for <strong>Module 13 (Delivery &amp; Installation Team)</strong> to mark delivery/installation done before closing the order. You can save feedback anytime.
                        </p>
                      )}
                    <div className="flex flex-wrap gap-3">
                      <button
                        type="button"
                        disabled={feedbackSubmitting}
                        onClick={() => handleSaveFeedback(false)}
                        className="btn-secondary"
                      >
                        Save Feedback
                      </button>
                      {selected.overallStatus !== 'Completed' && (
                        <button
                          type="button"
                          disabled={
                            feedbackSubmitting ||
                            !(
                              selected.deliveryManagement?.completedAt ||
                              ['Delivered', 'Installed'].includes(selected.deliveryManagement?.status)
                            )
                          }
                          onClick={() => handleSaveFeedback(true)}
                          className="btn-primary"
                        >
                          {feedbackSubmitting ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-4 w-4" />
                          )}
                          Close Order (Completed)
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          {/* 5-Step Status Flow Tracker */}
          <div className="card p-4">
            <p className="mb-3 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Delivery Coordination Status Flow (Module 12)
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
    </div>
  );
}
