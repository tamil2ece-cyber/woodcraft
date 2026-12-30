import { Check, AlertTriangle, PauseCircle, RotateCcw, XCircle } from 'lucide-react';

export const WORKFLOW_STAGES = [
  { id: 1, code: 'M01', short: 'Order', name: 'Order Registration', role: 'Sales Executive' },
  { id: 2, code: 'M02', short: 'Approval', name: 'Admin Approval', role: 'Admin' },
  { id: 3, code: 'M03', short: 'Advance', name: 'Advance Payment', role: 'Accounts' },
  { id: 4, code: 'M04', short: 'Job ID', name: 'Job Generation', role: 'PO Team' },
  { id: 5, code: 'M05', short: 'Stock', name: 'Inventory Check', role: 'Inventory' },
  { id: 6, code: 'M06', short: 'Ready', name: 'Prod. Readiness', role: 'PO Team' },
  { id: 7, code: 'M07', short: 'Review', name: 'Project Review', role: 'Sales Manager' },
  { id: 8, code: 'M08', short: 'Prod.', name: 'Production', role: 'Production Team' },
  { id: 9, code: 'M09', short: 'QC', name: 'Quality Control', role: 'Sales Manager' },
  { id: 10, code: 'M10', short: 'Final Pay', name: 'Final Payment', role: 'Accounts' },
  { id: 11, code: 'M11', short: 'Dispatch', name: 'Dispatch Auth', role: 'Admin' },
  { id: 12, code: 'M12', short: 'Schedule', name: 'Delivery Coord.', role: 'Sales Executive' },
  { id: 13, code: 'M13', short: 'Install', name: 'Delivery & Install', role: 'Delivery Team' },
];

export function getProjectTracking(order, job) {
  const j = job || order?.jobSummary || null;
  const oStatus = order?.status || '';
  const jStatus = j?.overallStatus || '';
  const isCompleted = jStatus === 'Completed' || oStatus === 'Completed';

  let currentStage = 1;
  let state = 'active'; // active | completed | hold | returned | rejected

  if (isCompleted) {
    currentStage = 13;
    state = 'completed';
  } else if (j && Number.isFinite(Number(j.currentModule))) {
    currentStage = Math.min(Math.max(Number(j.currentModule), 4), 13);
    if (jStatus === 'On Hold' || jStatus === 'Shortage Raised') state = 'hold';
    else if (jStatus === 'Rework Required' || jStatus === 'Not Ready') state = 'returned';
    else if (jStatus === 'Project Rejected' || jStatus === 'QC Rejected') state = 'rejected';
  } else if (oStatus === 'Advance Verified') {
    currentStage = 4;
  } else if (oStatus === 'Approved' || oStatus === 'Partially Paid') {
    currentStage = 3;
  } else if (oStatus === 'Submitted' || oStatus === 'Under Review') {
    currentStage = 2;
  } else if (oStatus === 'Returned for Correction') {
    currentStage = 1;
    state = 'returned';
  } else if (oStatus === 'Rejected') {
    currentStage = 2;
    state = 'rejected';
  } else {
    currentStage = 1;
  }

  const stageMeta = WORKFLOW_STAGES[currentStage - 1] || WORKFLOW_STAGES[0];
  const progressPercent = isCompleted
    ? 100
    : Math.max(Math.round(((currentStage - 1) / 13) * 100) + (oStatus === 'Draft' ? 2 : 5), 5);

  return {
    currentStage,
    completedCount: isCompleted ? 13 : Math.max(currentStage - 1, 0),
    progressPercent: Math.min(progressPercent, 100),
    isCompleted,
    state,
    stageMeta,
    jobId: j?.jobId || '',
    orderId: order?.orderId || j?.order?.orderId || 'Draft',
    statusLabel: jStatus || oStatus || 'Draft',
  };
}

const ACTIVE_NODE_STYLES = {
  completed: 'border-emerald-600 bg-emerald-600 text-white',
  active: 'border-woodcraft-navy bg-woodcraft-navy text-white ring-2 ring-emerald-300',
  hold: 'border-amber-500 bg-amber-500 text-white ring-2 ring-amber-200',
  returned: 'border-purple-600 bg-purple-600 text-white ring-2 ring-purple-200',
  rejected: 'border-rose-600 bg-rose-600 text-white ring-2 ring-rose-200',
};

const STATE_BADGE_STYLES = {
  completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  active: 'bg-blue-50 text-blue-700 border-blue-200',
  hold: 'bg-amber-50 text-amber-700 border-amber-200',
  returned: 'bg-purple-50 text-purple-700 border-purple-200',
  rejected: 'bg-rose-50 text-rose-700 border-rose-200',
};

export default function ProjectTrackingBar({
  order,
  job,
  compact = false,
  className = '',
  showHeader = true,
}) {
  const effectiveOrder = order || job?.order || null;
  const info = getProjectTracking(effectiveOrder, job);

  if (compact) {
    return (
      <div className={`space-y-1 ${className}`}>
        <div className="flex items-center justify-between gap-2 text-[10px]">
          <span className="truncate font-bold text-woodcraft-navy">
            {info.stageMeta.code}: {info.stageMeta.short}
            {info.jobId ? ` • ${info.jobId}` : ''}
          </span>
          <span className="flex-shrink-0 font-bold text-emerald-700">{info.progressPercent}%</span>
        </div>
        <div className="flex items-center gap-0.5">
          {WORKFLOW_STAGES.map((s) => {
            const done = info.isCompleted || s.id < info.currentStage;
            const current = !info.isCompleted && s.id === info.currentStage;
            let barCls = 'bg-slate-200';
            if (done) barCls = 'bg-emerald-500';
            else if (current) {
              barCls =
                info.state === 'hold'
                  ? 'bg-amber-500'
                  : info.state === 'rejected'
                    ? 'bg-rose-500'
                    : info.state === 'returned'
                      ? 'bg-purple-500'
                      : 'bg-woodcraft-navy';
            }
            return (
              <span
                key={s.id}
                title={`${s.code}: ${s.name} (${s.role})`}
                className={`h-1.5 flex-1 rounded-full ${barCls}`}
              />
            );
          })}
        </div>
      </div>
    );
  }

  const StateIcon =
    info.state === 'hold'
      ? PauseCircle
      : info.state === 'returned'
        ? RotateCcw
        : info.state === 'rejected'
          ? XCircle
          : AlertTriangle;

  return (
    <div
      className={`rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm ${className}`}
    >
      {showHeader && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-extrabold text-woodcraft-navy">
              Live Project Tracking
            </span>
            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700">
              {info.orderId}
            </span>
            {info.jobId && (
              <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-700">
                {info.jobId}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 text-[11px]">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-bold ${STATE_BADGE_STYLES[info.state]}`}
            >
              {info.isCompleted ? (
                <>
                  <Check className="h-3 w-3" /> Completed (13/13)
                </>
              ) : (
                <>
                  {info.state !== 'active' && <StateIcon className="h-3 w-3" />}
                  {info.stageMeta.code}: {info.stageMeta.name} ({info.stageMeta.role})
                </>
              )}
            </span>
            <span className="font-extrabold text-woodcraft-navy">{info.progressPercent}%</span>
          </div>
        </div>
      )}

      <div className="overflow-x-auto pb-1">
        <div className="flex min-w-[760px] items-start justify-between gap-1">
          {WORKFLOW_STAGES.map((stage, idx) => {
            const done = info.isCompleted || stage.id < info.currentStage;
            const current = !info.isCompleted && stage.id === info.currentStage;
            const circleCls = done
              ? 'border-emerald-600 bg-emerald-600 text-white'
              : current
                ? ACTIVE_NODE_STYLES[info.state]
                : 'border-slate-200 bg-slate-50 text-slate-400';

            return (
              <div key={stage.id} className="flex flex-1 items-start">
                <div
                  className="flex flex-col items-center text-center"
                  title={`${stage.code}: ${stage.name} — ${stage.role}`}
                >
                  <div
                    className={`flex h-6 w-6 items-center justify-center rounded-full border text-[9px] font-extrabold transition ${circleCls}`}
                  >
                    {done ? <Check className="h-3 w-3" /> : stage.id}
                  </div>
                  <span
                    className={`mt-1 text-[9px] font-bold leading-tight ${
                      done
                        ? 'text-emerald-700'
                        : current
                          ? 'text-woodcraft-navy'
                          : 'text-slate-400'
                    }`}
                  >
                    {stage.short}
                  </span>
                  <span className="text-[8px] text-slate-400">{stage.code}</span>
                </div>
                {idx < WORKFLOW_STAGES.length - 1 && (
                  <div
                    className={`mt-3 h-0.5 flex-1 ${
                      done ? 'bg-emerald-500' : 'bg-slate-200'
                    }`}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
