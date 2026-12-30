import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Eye,
  FileText,
  Printer,
  RotateCcw,
  Trash2,
  XCircle,
} from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import ProjectTrackingBar from '../components/ProjectTrackingBar';
import {
  ATTACHMENT_CATEGORIES,
  formatFileSize,
  isCloudinaryUrl,
  isImageAttachment,
  openOrderAttachment,
} from '../utils/attachments';
import { openQuotationPdf } from '../utils/quotationPdf';

const LIFECYCLE_STAGES = [
  { key: 'Draft', label: 'Draft', icon: CheckCircle2, color: 'emerald' },
  { key: 'Submitted', label: 'Submitted', icon: CheckCircle2, color: 'teal' },
  { key: 'Pending Admin Approval', label: 'Pending Admin Approval', icon: Clock, color: 'amber' },
  { key: 'Approved', label: 'Approved', icon: CheckCircle2, color: 'emerald' },
  { key: 'Rejected', label: 'Rejected', icon: XCircle, color: 'rose' },
  { key: 'Returned for Correction', label: 'Returned for Correction', icon: RotateCcw, color: 'purple' },
];

function getLifecycleState(status) {
  const s = status || 'Draft';
  if (s === 'Draft') return { active: new Set(['Draft']), current: 'Draft' };
  if (s === 'Submitted' || s === 'Under Review') {
    return { active: new Set(['Draft', 'Submitted', 'Pending Admin Approval']), current: 'Pending Admin Approval' };
  }
  if (s === 'Returned for Correction') {
    return {
      active: new Set(['Draft', 'Submitted', 'Pending Admin Approval', 'Returned for Correction']),
      current: 'Returned for Correction',
    };
  }
  if (s === 'Rejected') {
    return {
      active: new Set(['Draft', 'Submitted', 'Pending Admin Approval', 'Rejected']),
      current: 'Rejected',
    };
  }
  // Approved or downstream statuses
  return {
    active: new Set(['Draft', 'Submitted', 'Pending Admin Approval', 'Approved']),
    current: 'Approved',
  };
}

const COLOR_STYLES = {
  emerald: 'border-emerald-600 bg-emerald-600 text-white',
  teal: 'border-teal-600 bg-teal-600 text-white',
  amber: 'border-amber-500 bg-amber-500 text-white',
  rose: 'border-rose-600 bg-rose-600 text-white',
  purple: 'border-purple-600 bg-purple-600 text-white',
};

export default function OrderDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setLoading(true);
    api
      .get(`/orders/${id}`)
      .then((res) => setOrder(res.data))
      .catch((err) => setError(err.response?.data?.message || 'Failed to load order'))
      .finally(() => setLoading(false));
  }, [id]);

  const handleDeleteDraft = async () => {
    if (!window.confirm('Delete this Draft order permanently?')) return;
    setDeleting(true);
    try {
      await api.delete(`/orders/${id}`);
      navigate('/app/orders');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to delete draft');
      setDeleting(false);
    }
  };

  if (loading) return <div className="p-8 text-center text-sm text-slate-500">Loading order details...</div>;
  if (error && !order) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          <AlertCircle className="h-4 w-4" />
          {error}
        </div>
        <Link to="/app/orders" className="btn-secondary text-xs">Back to Orders</Link>
      </div>
    );
  }
  if (!order) return null;

  const canEdit =
    ['sales_executive', 'admin'].includes(user?.role) &&
    ['Draft', 'Returned for Correction'].includes(order.status);
  const canDelete =
    ['sales_executive', 'admin'].includes(user?.role) && order.status === 'Draft';

  const lifecycle = getLifecycleState(order.status);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-woodcraft-green">
            Module 01 • Order Record
          </span>
          <h1 className="text-xl font-extrabold text-woodcraft-navy">
            {order.orderId || 'Draft Order'}
          </h1>
          <p className="text-xs text-slate-500">
            Created by {order.createdBy?.name || 'Sales Executive'} on{' '}
            {new Date(order.createdAt).toLocaleString()}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={order.status} />
          <button
            type="button"
            onClick={() =>
              openQuotationPdf({
                quotationNumber: order.quotation?.quotationNumber,
                orderId: order.orderId,
                issuedAt: order.quotation?.issuedAt || order.createdAt,
                validUntil: order.quotation?.validUntil,
                customer: order.customer || {},
                deliveryAddress: order.deliveryAddress,
                requiredDeliveryDate: order.requiredDeliveryDate,
                items: order.items || [],
                discountPercent: order.quotation?.discountPercent ?? 0,
                taxPercent: order.quotation?.taxPercent ?? 18,
                deliveryCharges: order.quotation?.deliveryCharges ?? 0,
                advancePercent: order.quotation?.advancePercent ?? order.requiredAdvancePercent ?? 40,
                fallbackOrderValue: order.orderValue || 0,
                terms: order.quotation?.terms || undefined,
                preparedBy: order.createdBy?.name || 'Sales Executive',
              })
            }
            className="btn-secondary text-xs"
          >
            <Printer className="h-3.5 w-3.5 text-woodcraft-green" />
            Quotation PDF
          </button>
          {canEdit && (
            <Link to={`/app/orders/${order._id}/edit`} className="btn-primary text-xs">
              <Edit3 className="h-3.5 w-3.5" />
              {order.status === 'Returned for Correction' ? 'Correct & Resubmit' : 'Edit / Submit Draft'}
            </Link>
          )}
          {canDelete && (
            <button
              type="button"
              disabled={deleting}
              onClick={handleDeleteDraft}
              className="btn-secondary border-rose-200 text-xs text-rose-600 hover:bg-rose-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete Draft
            </button>
          )}
          <Link to="/app/orders" className="btn-secondary text-xs">All Orders</Link>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700">
          {error}
        </div>
      )}

      {/* Live 13-Stage Project Tracking */}
      <ProjectTrackingBar order={order} job={order.jobSummary} />

      {/* 6-Stage Order Status Lifecycle */}
      <div className="card overflow-x-auto p-4">
        <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">
          Order Status Lifecycle
        </p>
        <div className="flex min-w-[640px] items-center justify-between gap-2">
          {LIFECYCLE_STAGES.map((stage, i) => {
            const Icon = stage.icon;
            const isActive = lifecycle.active.has(stage.key);
            const isCurrent = lifecycle.current === stage.key;
            return (
              <div key={stage.key} className="flex flex-1 items-center">
                <div className="flex flex-col items-center text-center">
                  <div
                    className={`flex h-9 w-9 items-center justify-center rounded-full border-2 ${
                      isActive
                        ? COLOR_STYLES[stage.color]
                        : 'border-slate-200 bg-slate-50 text-slate-300'
                    } ${isCurrent ? 'ring-4 ring-slate-200' : ''}`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <span
                    className={`mt-1.5 text-[10px] leading-tight ${
                      isCurrent ? 'font-bold text-woodcraft-navy' : 'font-medium text-slate-500'
                    }`}
                  >
                    {stage.label}
                  </span>
                </div>
                {i < LIFECYCLE_STAGES.length - 1 && (
                  <div className="mx-1 mb-5 h-0.5 flex-1 bg-slate-200" />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Client & Delivery Details */}
      <div className="grid gap-6 md:grid-cols-2">
        <div className="card space-y-2 text-xs">
          <h2 className="border-b border-slate-100 pb-2 text-sm font-bold text-woodcraft-navy">
            Client Information
          </h2>
          <p><span className="font-semibold text-slate-600">Name:</span> {order.customer?.name || '—'}</p>
          <p><span className="font-semibold text-slate-600">Mobile:</span> {order.customer?.mobile || '—'}</p>
          <p><span className="font-semibold text-slate-600">Email:</span> {order.customer?.email || '—'}</p>
          <p>
            <span className="font-semibold text-slate-600">Address:</span>{' '}
            {[order.customer?.address, order.customer?.city, order.customer?.state]
              .filter(Boolean)
              .join(', ')}
            {order.customer?.pinCode ? ` - ${order.customer.pinCode}` : ''}
          </p>
        </div>

        <div className="card space-y-2 text-xs">
          <h2 className="border-b border-slate-100 pb-2 text-sm font-bold text-woodcraft-navy">
            Delivery &amp; Quotation
          </h2>
          <p><span className="font-semibold text-slate-600">Delivery Address:</span> {order.deliveryAddress || '—'}</p>
          <p>
            <span className="font-semibold text-slate-600">Delivery Instructions:</span>{' '}
            {order.deliveryInstructions || '—'}
          </p>
          <p>
            <span className="font-semibold text-slate-600">Required Delivery Date:</span>{' '}
            {order.requiredDeliveryDate
              ? new Date(order.requiredDeliveryDate).toLocaleDateString()
              : '—'}
          </p>
          <p>
            <span className="font-semibold text-slate-600">Estimated Order Value:</span>{' '}
            <span className="font-bold text-woodcraft-navy">
              ₹{(order.orderValue || 0).toLocaleString('en-IN')}
            </span>
          </p>
        </div>
      </div>

      {/* Furniture Requirements */}
      <div className="card space-y-3">
        <h2 className="border-b border-slate-100 pb-2 text-sm font-bold text-woodcraft-navy">
          Furniture Requirements ({order.items?.length || 0})
        </h2>
        {!order.items?.length ? (
          <p className="text-xs text-slate-400">No furniture items added yet.</p>
        ) : (
          <div className="grid gap-3">
            {order.items.map((it, idx) => (
              <div key={it._id || idx} className="rounded-xl border border-slate-200 bg-woodcraft-surface p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold text-woodcraft-navy">
                    #{idx + 1} {it.name || 'Unnamed item'} ({it.category || 'Uncategorized'})
                  </p>
                  <span className="rounded-full bg-white px-2.5 py-0.5 font-semibold text-slate-700">
                    Qty: {it.quantity}
                  </span>
                </div>
                <div className="mt-2 grid gap-2 sm:grid-cols-3">
                  <p>
                    <span className="font-semibold text-slate-600">Material:</span>{' '}
                    {it.material === 'Other' && it.materialOther
                      ? `Other (${it.materialOther})`
                      : it.material || '—'}
                  </p>
                  <p>
                    <span className="font-semibold text-slate-600">Dimensions (L×W×H):</span>{' '}
                    {it.length || it.width || it.height
                      ? `${it.length ?? '-'} × ${it.width ?? '-'} × ${it.height ?? '-'} ${it.unit || ''}`
                      : '—'}
                  </p>
                  <p>
                    <span className="font-semibold text-slate-600">Colour / Finish:</span>{' '}
                    {[it.colour, it.finishType].filter(Boolean).join(' • ') || '—'}
                  </p>
                </div>
                {it.specifications && (
                  <p className="mt-2 rounded-lg bg-white p-2 text-slate-600">
                    <span className="font-semibold text-slate-700">Specifications:</span> {it.specifications}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Uploaded Document Repository */}
      <div className="card space-y-3">
        <h2 className="border-b border-slate-100 pb-2 text-sm font-bold text-woodcraft-navy">
          Uploaded Document Repository ({order.attachments?.length || 0})
        </h2>
        {!order.attachments?.length ? (
          <p className="text-xs text-slate-400">No documents uploaded for this order.</p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {ATTACHMENT_CATEGORIES.map((cat) => {
              const docs = order.attachments.filter((a) => a.kind === cat.kind);
              if (!docs.length) return null;
              return (
                <div key={cat.kind} className="space-y-1.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    {cat.label} ({docs.length})
                  </p>
                  {docs.map((att) => (
                    <div
                      key={att._id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-2.5 truncate">
                        {isImageAttachment(att) && isCloudinaryUrl(att) ? (
                          <img
                            src={att.path}
                            alt={att.originalName}
                            className="h-10 w-10 flex-shrink-0 rounded-md border border-slate-200 object-cover"
                          />
                        ) : (
                          <FileText className="h-4 w-4 flex-shrink-0 text-woodcraft-green" />
                        )}
                        <div className="min-w-0 truncate">
                          <p className="truncate font-semibold text-slate-800">{att.originalName}</p>
                          <p className="text-[10px] text-slate-400">
                            v{att.version || 1} • {formatFileSize(att.size)}
                            {isCloudinaryUrl(att) ? ' • Cloudinary' : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openOrderAttachment(order._id, att, false)}
                          className="rounded p-1 text-slate-600 hover:bg-slate-100 hover:text-woodcraft-green"
                          title="Preview"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openOrderAttachment(order._id, att, true)}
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

      {/* Approval History */}
      <div className="card space-y-3">
        <h2 className="border-b border-slate-100 pb-2 text-sm font-bold text-woodcraft-navy">
          Admin Approval History
        </h2>
        {!order.approvalHistory?.length ? (
          <p className="text-xs text-slate-400">No approval decisions recorded yet.</p>
        ) : (
          <div className="space-y-2">
            {order.approvalHistory.map((h, i) => (
              <div key={h._id || i} className="rounded-lg border border-slate-200 bg-woodcraft-surface p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <StatusBadge status={h.decision} />
                  <span className="text-[11px] text-slate-500">
                    {h.decidedBy?.name || 'Admin'} • {new Date(h.decidedAt).toLocaleString()}
                  </span>
                </div>
                {h.remarks && <p className="mt-1.5 text-slate-700">{h.remarks}</p>}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Output Handoff Banner */}
      {order.status === 'Submitted' && (
        <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <span>
            <strong>Output Flow:</strong> Order {order.orderId} is queued for{' '}
            <strong>Module 02 — Admin Order Approval</strong>.
          </span>
          {user?.role === 'admin' && (
            <Link to="/app/approvals" className="btn-primary py-1 text-xs">
              Review in M02
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

