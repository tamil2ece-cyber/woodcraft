import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import api from '../api/client';
import StatusBadge from '../components/StatusBadge';
import ProjectTrackingBar from '../components/ProjectTrackingBar';

export default function JobDetailPage() {
  const { id } = useParams();
  const [job, setJob] = useState(null);

  useEffect(() => {
    api.get(`/jobs/${id}`).then((res) => setJob(res.data));
  }, [id]);

  if (!job) return <div className="p-6 text-sm text-slate-500">Loading job details...</div>;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="card flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase text-woodcraft-green">
            End-to-End Job Record • Module {job.currentModule}
          </span>
          <h1 className="text-2xl font-extrabold text-woodcraft-navy">
            {job.jobId} <span className="text-base font-normal text-slate-400">({job.order?.orderId})</span>
          </h1>
          <p className="text-xs text-slate-500">
            Customer: {job.order?.customer?.name} • {job.order?.customer?.mobile} • {job.order?.deliveryAddress}
          </p>
        </div>
        <StatusBadge status={job.overallStatus} />
      </div>

      <ProjectTrackingBar order={job.order} job={job} />

      {/* Audit Trail */}
      <div className="card">
        <h2 className="mb-3 text-sm font-bold text-woodcraft-navy">Complete Workflow Audit Trail</h2>
        <div className="space-y-2">
          {(job.auditTrail || []).map((a, idx) => (
            <div key={idx} className="flex flex-wrap items-center justify-between rounded-lg bg-woodcraft-surface px-3 py-2 text-xs">
              <div>
                <span className="mr-2 rounded bg-woodcraft-navy px-1.5 py-0.5 text-[10px] font-bold text-white">{a.module}</span>
                <span className="font-bold text-slate-800">{a.action}</span>
                <span className="ml-2 text-slate-600">— {a.details}</span>
              </div>
              <span className="text-[11px] text-slate-400">
                {a.performedBy?.name || 'System'} • {new Date(a.performedAt).toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
