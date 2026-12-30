import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  Coins,
  CreditCard,
  Download,
  Eye,
  FileText,
  Receipt,
  Search,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import api from '../api/client';
import StatusBadge from '../components/StatusBadge';
import ProjectTrackingBar from '../components/ProjectTrackingBar';
import {
  formatFileSize,
  isCloudinaryUrl,
  isImageAttachment,
  openPaymentProof,
} from '../utils/attachments';

const ACCOUNTS_STEPS = [
  { id: 1, label: 'Admin-Approved Orders', icon: ClipboardList },
  { id: 2, label: 'Verify Advance Payment', icon: Coins },
  { id: 3, label: 'Upload Proof / UTR', icon: Receipt },
  { id: 4, label: 'Update Payment Status', icon: CheckCircle2 },
  { id: 5, label: 'Forward to PO Team', icon: Send },
];

const QUEUE_TABS = [
  { key: 'PENDING', label: 'Pending Advance', match: (s) => ['Approved', 'Partially Paid'].includes(s) },
  { key: 'Partially Paid', label: 'Partially Paid', match: (s) => s === 'Partially Paid' },
  { key: 'Advance Verified', label: 'Advance Verified', match: (s) => s === 'Advance Verified' },
];

const REF_REQUIRED_METHODS = new Set(['UPI', 'Bank Transfer', 'Card', 'Cheque']);
const PROOF_REQUIRED_METHODS = new Set(['UPI', 'Bank Transfer', 'Card', 'Cheque']);
const ALLOWED_PROOF_EXT = ['.jpg', '.jpeg', '.png', '.webp', '.pdf'];
const MAX_PROOF_BYTES = 10 * 1024 * 1024;

const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function M03AdvancePaymentPage() {
  const [orders, setOrders] = useState([]);
  const [payments, setPayments] = useState([]);
  const [paymentMethods, setPaymentMethods] = useState([
    'Cash',
    'UPI',
    'Bank Transfer',
    'Card',
    'Cheque',
    'Other',
  ]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('PENDING');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState(null);

  const [advancePercent, setAdvancePercent] = useState(40);
  const [amount, setAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(todayStr());
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [transactionReference, setTransactionReference] = useState('');
  const [remarks, setRemarks] = useState('');
  const [proof, setProof] = useState(null);
  const [proofPreviewUrl, setProofPreviewUrl] = useState('');
  const [forwardAnyway, setForwardAnyway] = useState(false);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [forwardingPo, setForwardingPo] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleForwardPartialToPO = async () => {
    if (!selected || forwardingPo) return;
    setError('');
    setSuccessMsg('');
    setForwardingPo(true);
    try {
      const res = await api.post(`/payments/advance/${selected._id}/forward-po`);
      setSuccessMsg(
        `Order ${res.data.orderId} submitted to PO Team (Module 04)! Total advance: ₹${(res.data.totalReceived || 0).toLocaleString('en-IN')}.`
      );
      await loadData();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to submit order to PO Team');
    } finally {
      setForwardingPo(false);
    }
  };
  const [lightboxUrl, setLightboxUrl] = useState(null);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [oRes, pRes, mRes] = await Promise.all([
        api.get('/orders?status=Approved,Partially Paid,Advance Verified'),
        api.get('/payments?paymentType=Advance'),
        api.get('/masters'),
      ]);
      const oList = oRes.data || [];
      setOrders(oList);
      setPayments(pRes.data || []);
      if (mRes.data?.master?.paymentMethods?.length) {
        setPaymentMethods(mRes.data.master.paymentMethods);
      }
      const pending = oList.filter((o) => ['Approved', 'Partially Paid'].includes(o.status));
      setSelectedId((prev) => {
        if (prev && oList.some((o) => o._id === prev)) return prev;
        return pending[0]?._id || oList[0]?._id || null;
      });
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load orders and payments');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Build local preview URL for newly selected image proof
  useEffect(() => {
    if (!proof || !proof.type?.startsWith('image/')) {
      setProofPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(proof);
    setProofPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [proof]);

  const paymentsByOrder = useMemo(() => {
    const map = {};
    for (const p of payments) {
      const oid = p.order?._id || p.order;
      if (!oid) continue;
      if (!map[oid]) map[oid] = [];
      map[oid].push(p);
    }
    return map;
  }, [payments]);

  const filteredOrders = useMemo(() => {
    const tabDef = QUEUE_TABS.find((t) => t.key === activeTab) || QUEUE_TABS[0];
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (!tabDef.match(o.status)) return false;
      if (!q) return true;
      const orderPayments = paymentsByOrder[o._id] || [];
      const utrMatch = orderPayments.some((p) =>
        (p.transactionReference || '').toLowerCase().includes(q)
      );
      return (
        (o.orderId || '').toLowerCase().includes(q) ||
        (o.customer?.name || '').toLowerCase().includes(q) ||
        (o.customer?.mobile || '').toLowerCase().includes(q) ||
        utrMatch
      );
    });
  }, [orders, activeTab, search, paymentsByOrder]);

  const selected = useMemo(
    () => orders.find((o) => o._id === selectedId) || filteredOrders[0] || null,
    [orders, selectedId, filteredOrders]
  );

  // Reset form cleanly whenever active order changes (prevents stale state leaks)
  useEffect(() => {
    if (!selected) {
      setAmount('');
      setTransactionReference('');
      setRemarks('');
      setProof(null);
      setForwardAnyway(false);
      setAdvancePercent(40);
      return;
    }
    setAdvancePercent(selected.requiredAdvancePercent || 40);
    setAmount('');
    setPaymentDate(todayStr());
    setPaymentMethod('UPI');
    setTransactionReference('');
    setRemarks('');
    setProof(null);
    setForwardAnyway(false);
    setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?._id]);

  const selectedPayments = useMemo(
    () => (selected ? (paymentsByOrder[selected._id] || []).filter((p) => p.paymentType === 'Advance') : []),
    [selected, paymentsByOrder]
  );

  const summary = useMemo(() => {
    const total = Number(selected?.orderValue) || 0;
    const pct = Math.min(Math.max(Number(advancePercent) || 40, 1), 100);
    const expectedAdvance = Math.round(((total * pct) / 100) * 100) / 100;
    const received = selectedPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const remainingTotal = Math.max(total - received, 0);
    const remainingAdvance = Math.max(expectedAdvance - received, 0);
    return { total, pct, expectedAdvance, received, remainingTotal, remainingAdvance };
  }, [selected, advancePercent, selectedPayments]);

  const canRecordAdvance =
    selected && ['Approved', 'Partially Paid'].includes(selected.status);

  const numEnteredAmount = Number(amount) || 0;
  const projectedTotalReceived = summary.received + numEnteredAmount;
  const willMeetAdvance =
    summary.expectedAdvance <= 0 || projectedTotalReceived + 0.01 >= summary.expectedAdvance;
  const willForwardToPO = willMeetAdvance || forwardAnyway;

  const activeStep = useMemo(() => {
    if (!selected) return 1;
    if (!['Approved', 'Partially Paid'].includes(selected.status)) return 5;
    if (proof && numEnteredAmount > 0) return 4;
    if (numEnteredAmount > 0) return 3;
    return 2;
  }, [selected, proof, numEnteredAmount]);

  const handleSelectProof = (file) => {
    if (!file) return;
    const ext = `.${(file.name.split('.').pop() || '').toLowerCase()}`;
    if (!ALLOWED_PROOF_EXT.includes(ext)) {
      setError(`Unsupported file type "${file.name}". Use JPG, PNG, WEBP, or PDF.`);
      return;
    }
    if (file.size > MAX_PROOF_BYTES) {
      setError(`"${file.name}" exceeds the 10 MB limit.`);
      return;
    }
    setError('');
    setProof(file);
  };

  const handlePreSubmit = (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    if (!selected) return;

    if (!Number.isFinite(numEnteredAmount) || numEnteredAmount <= 0) {
      setError('Advance Amount Received must be greater than zero.');
      return;
    }
    if (summary.total > 0 && numEnteredAmount > summary.remainingTotal + 0.01) {
      setError(
        `Amount cannot exceed remaining balance (₹${summary.remainingTotal.toLocaleString('en-IN')}).`
      );
      return;
    }
    if (!paymentDate || paymentDate > todayStr()) {
      setError('Payment Date is required and cannot be in the future.');
      return;
    }
    if (REF_REQUIRED_METHODS.has(paymentMethod) && transactionReference.trim().length < 3) {
      setError(`Transaction / Reference No. (min 3 chars) is required for ${paymentMethod}.`);
      return;
    }
    if (PROOF_REQUIRED_METHODS.has(paymentMethod) && !proof) {
      setError(`Payment proof receipt/screenshot is required for ${paymentMethod}.`);
      return;
    }
    setConfirmOpen(true);
  };

  const handleConfirmSubmit = async () => {
    if (!selected) return;
    setSubmitting(true);
    setError('');
    try {
      const formData = new FormData();
      formData.append('orderId', selected._id);
      formData.append('amount', String(numEnteredAmount));
      formData.append('paymentDate', paymentDate);
      formData.append('paymentMethod', paymentMethod);
      formData.append('transactionReference', transactionReference.trim());
      formData.append('remarks', remarks.trim());
      formData.append('requiredAdvancePercent', String(summary.pct));
      formData.append('forwardAnyway', String(forwardAnyway));
      if (proof) formData.append('paymentProof', proof);

      const res = await api.post('/payments/advance', formData);
      const forwarded = res.data?.summary?.forwardedToPO;
      setConfirmOpen(false);
      setSuccessMsg(
        forwarded
          ? `Advance payment verified for ${selected.orderId} (₹${res.data.summary.totalReceived.toLocaleString('en-IN')} total)! Forwarded to PO Team (Module 04).`
          : `Partial payment of ₹${numEnteredAmount.toLocaleString('en-IN')} recorded for ${selected.orderId}. Status set to Partially Paid.`
      );
      setAmount('');
      setTransactionReference('');
      setRemarks('');
      setProof(null);
      setForwardAnyway(false);
      await loadData();
    } catch (err) {
      setConfirmOpen(false);
      setError(err.response?.data?.message || 'Failed to verify advance payment');
    } finally {
      setSubmitting(false);
    }
  };

  const lastApprove = useMemo(() => {
    if (!selected?.approvalHistory?.length) return null;
    return [...selected.approvalHistory].reverse().find((h) => h.decision === 'Approve') || null;
  }, [selected]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-woodcraft-green">
            Module 03 • Accounts Team
          </span>
          <h1 className="text-xl font-extrabold text-woodcraft-navy">Advance Payment Verification</h1>
        </div>
        <button type="button" onClick={loadData} className="btn-secondary text-xs">
          Refresh Queue
        </button>
      </div>

      {/* 5-Step Accounts Workflow Bar */}
      <div className="card overflow-x-auto p-4">
        <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">
          Accounts Verification Workflow (5 Steps)
        </p>
        <div className="flex min-w-[600px] items-center justify-between gap-2">
          {ACCOUNTS_STEPS.map((step, i) => {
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
                {i < ACCOUNTS_STEPS.length - 1 && (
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
          {QUEUE_TABS.map((tab) => {
            const count = orders.filter((o) => tab.match(o.status)).length;
            return (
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
                {tab.label} ({count})
              </button>
            );
          })}
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Order ID, Customer, Mobile, UTR..."
            className="input-field w-72 pl-8"
          />
        </div>
      </div>

      {/* Main Content */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Queue Sidebar */}
        <div className="card space-y-2 lg:col-span-1">
          <h2 className="text-sm font-bold text-woodcraft-navy">
            {QUEUE_TABS.find((t) => t.key === activeTab)?.label} ({filteredOrders.length})
          </h2>
          {loading ? (
            <p className="py-8 text-center text-xs text-slate-400">Loading orders...</p>
          ) : filteredOrders.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">No orders in this queue</p>
          ) : (
            <div className="max-h-[680px] space-y-2 overflow-y-auto pr-1">
              {filteredOrders.map((o) => {
                const paid = (paymentsByOrder[o._id] || [])
                  .filter((p) => p.paymentType === 'Advance')
                  .reduce((s, p) => s + p.amount, 0);
                return (
                  <button
                    key={o._id}
                    type="button"
                    onClick={() => {
                      setSelectedId(o._id);
                      setSuccessMsg('');
                    }}
                    className={`block w-full rounded-xl border p-3 text-left transition ${
                      selected?._id === o._id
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
                      Value: ₹{(o.orderValue || 0).toLocaleString('en-IN')}
                      {paid > 0 ? ` • Paid: ₹${paid.toLocaleString('en-IN')}` : ''}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Verification Panel */}
        <div className="card space-y-5 lg:col-span-2">
          {!selected ? (
            <p className="py-16 text-center text-xs text-slate-400">
              Select an order from the queue to verify advance payment.
            </p>
          ) : (
            <>
              {/* Live 13-Stage Order Tracking */}
              <ProjectTrackingBar order={selected} job={selected.jobSummary} />

              {/* Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-extrabold text-woodcraft-navy">
                      Order ID: {selected.orderId}
                    </h2>
                    <StatusBadge status={selected.status} />
                  </div>
                  <p className="text-xs text-slate-500">
                    Order Date: {new Date(selected.createdAt).toLocaleDateString()}
                  </p>
                </div>
              </div>

              {/* Order & Customer Info + Order Value Summary */}
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5 rounded-xl bg-woodcraft-surface p-4 text-xs">
                  <p className="font-bold text-woodcraft-navy">Order &amp; Customer Information</p>
                  <p><span className="font-semibold text-slate-600">Customer:</span> {selected.customer?.name}</p>
                  <p><span className="font-semibold text-slate-600">Mobile:</span> {selected.customer?.mobile}</p>
                  <p>
                    <span className="font-semibold text-slate-600">Furniture:</span>{' '}
                    {selected.items?.map((i) => `${i.name} (${i.quantity} Qty)`).join(', ') || '—'}
                  </p>
                  {lastApprove && (
                    <p className="mt-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] text-emerald-900">
                      <strong>Approved by {lastApprove.decidedBy?.name || 'Admin'}</strong>
                      {lastApprove.remarks ? ` — "${lastApprove.remarks}"` : ''}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 text-xs">
                  <div className="flex items-center justify-between">
                    <p className="font-bold text-woodcraft-navy">Order Value Summary</p>
                    {canRecordAdvance && (
                      <label className="flex items-center gap-1 text-[10px] font-semibold text-slate-600">
                        Advance %
                        <input
                          type="number"
                          min={1}
                          max={100}
                          value={advancePercent}
                          onChange={(e) => setAdvancePercent(e.target.value)}
                          className="w-12 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-center text-[11px]"
                        />
                      </label>
                    )}
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Total Order Amount</span>
                    <span className="font-bold text-woodcraft-navy">
                      ₹{summary.total.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Expected Advance ({summary.pct}%)</span>
                    <span className="font-semibold text-emerald-800">
                      ₹{summary.expectedAdvance.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Advance Received</span>
                    <span className="font-semibold text-woodcraft-green">
                      ₹{summary.received.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-emerald-200 pt-1.5">
                    <span className="font-bold text-slate-700">Remaining Amount</span>
                    <span className="font-extrabold text-woodcraft-navy">
                      ₹{summary.remainingTotal.toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Payment Verification Form (Approved / Partially Paid only) */}
              {canRecordAdvance ? (
                <form onSubmit={handlePreSubmit} className="space-y-4 rounded-xl border border-slate-200 bg-woodcraft-surface p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-woodcraft-navy">
                      Record &amp; Verify Advance Payment
                    </h3>
                    {summary.remainingAdvance > 0 && (
                      <button
                        type="button"
                        onClick={() => setAmount(String(summary.remainingAdvance))}
                        className="text-[11px] font-semibold text-woodcraft-green hover:underline"
                      >
                        Fill expected remaining (₹{summary.remainingAdvance.toLocaleString('en-IN')})
                      </button>
                    )}
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="label-text">Payment Method *</label>
                      <select
                        className="input-field"
                        value={paymentMethod}
                        onChange={(e) => setPaymentMethod(e.target.value)}
                      >
                        {paymentMethods.map((m) => (
                          <option key={m} value={m}>{m}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="label-text">Payment Date *</label>
                      <input
                        type="date"
                        required
                        max={todayStr()}
                        className="input-field"
                        value={paymentDate}
                        onChange={(e) => setPaymentDate(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="label-text">
                        Transaction / Reference No. {REF_REQUIRED_METHODS.has(paymentMethod) ? '*' : '(Optional)'}
                      </label>
                      <input
                        type="text"
                        className="input-field"
                        value={transactionReference}
                        onChange={(e) => setTransactionReference(e.target.value)}
                        placeholder={paymentMethod === 'Cheque' ? 'Cheque #123456' : 'UTR1234567890'}
                      />
                    </div>
                    <div>
                      <label className="label-text">Advance Amount Received (₹) *</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        className="input-field"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        placeholder="e.g., 50000"
                      />
                    </div>
                  </div>

                  {/* Upload Payment Proof */}
                  <div className="space-y-1.5">
                    <label className="label-text">
                      Upload Payment Proof {PROOF_REQUIRED_METHODS.has(paymentMethod) ? '*' : '(Optional)'}{' '}
                      <span className="font-normal text-slate-400">(JPG / PNG / WEBP / PDF, max 10 MB)</span>
                    </label>
                    {!proof ? (
                      <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 bg-white px-3 py-3 text-xs text-slate-600 transition hover:border-woodcraft-green hover:bg-emerald-50/40">
                        <Upload className="h-4 w-4 text-woodcraft-green" />
                        <span>Click to upload Payment Receipt / UTR Screenshot</span>
                        <input
                          type="file"
                          accept=".jpg,.jpeg,.png,.webp,.pdf"
                          className="hidden"
                          onChange={(e) => {
                            handleSelectProof(e.target.files?.[0]);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    ) : (
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs">
                        <div className="flex min-w-0 items-center gap-2.5 truncate">
                          {proofPreviewUrl ? (
                            <img
                              src={proofPreviewUrl}
                              alt={proof.name}
                              className="h-10 w-10 flex-shrink-0 rounded object-cover"
                            />
                          ) : (
                            <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded bg-emerald-50 text-woodcraft-green">
                              <FileText className="h-5 w-5" />
                            </div>
                          )}
                          <div className="min-w-0 truncate">
                            <p className="truncate font-semibold text-slate-800">{proof.name}</p>
                            <p className="text-[10px] text-slate-400">{formatFileSize(proof.size)}</p>
                          </div>
                        </div>
                        <div className="flex flex-shrink-0 items-center gap-1">
                          {proofPreviewUrl && (
                            <button
                              type="button"
                              onClick={() => setLightboxUrl({ src: proofPreviewUrl, name: proof.name })}
                              className="rounded p-1.5 text-slate-600 hover:bg-slate-100 hover:text-woodcraft-green"
                              title="Preview"
                            >
                              <Eye className="h-4 w-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setProof(null)}
                            className="rounded p-1.5 text-rose-600 hover:bg-rose-50"
                            title="Remove"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Remarks */}
                  <div>
                    <div className="flex items-center justify-between">
                      <label className="label-text">Remarks (Optional)</label>
                      <span className="text-[10px] text-slate-400">{remarks.length}/500</span>
                    </div>
                    <textarea
                      rows={2}
                      maxLength={500}
                      className="input-field"
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      placeholder="Advance payment verified and confirmed..."
                    />
                  </div>

                  {/* Partial Payment Notice */}
                  {numEnteredAmount > 0 && !willMeetAdvance && (
                    <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                      <p>
                        Cumulative received will be <strong>₹{projectedTotalReceived.toLocaleString('en-IN')}</strong>,
                        which is below the expected advance of{' '}
                        <strong>₹{summary.expectedAdvance.toLocaleString('en-IN')} ({summary.pct}%)</strong>.
                        By default this will be saved as <strong>Partially Paid</strong>.
                      </p>
                      <label className="flex items-center gap-2 font-semibold">
                        <input
                          type="checkbox"
                          checked={forwardAnyway}
                          onChange={(e) => setForwardAnyway(e.target.checked)}
                          className="rounded border-amber-400 text-woodcraft-green"
                        />
                        Forward to PO Team now even though advance is partial
                      </label>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button type="submit" disabled={submitting || forwardingPo} className="btn-primary disabled:opacity-60">
                      <CreditCard className="h-4 w-4" />
                      {willForwardToPO
                        ? 'Verify Advance & Submit to PO Team (M04)'
                        : 'Record Partial Advance Payment'}
                    </button>
                    {selected.status === 'Partially Paid' && selectedPayments.length > 0 && (
                      <button
                        type="button"
                        disabled={submitting || forwardingPo}
                        onClick={handleForwardPartialToPO}
                        className="btn-navy disabled:opacity-60"
                      >
                        <Send className="h-4 w-4" />
                        {forwardingPo ? 'Submitting...' : 'Submit / Forward to PO Team (M04)'}
                      </button>
                    )}
                  </div>
                </form>
              ) : (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-900">
                  Advance payment for <strong>{selected.orderId}</strong> is verified and forwarded to PO Team.
                </div>
              )}

              {/* Payment History & Proof Repository for Order */}
              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Payment History &amp; Receipts ({selectedPayments.length})
                </p>
                {!selectedPayments.length ? (
                  <p className="text-xs text-slate-400">No advance payments recorded yet for this order.</p>
                ) : (
                  <div className="space-y-2">
                    {selectedPayments.map((p) => (
                      <div
                        key={p._id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 text-xs"
                      >
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-extrabold text-woodcraft-navy">
                              ₹{(p.amount || 0).toLocaleString('en-IN')}
                            </span>
                            <StatusBadge status={p.status} />
                            <span className="text-slate-500">{p.paymentMethod}</span>
                            {p.transactionReference && (
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-mono text-slate-700">
                                {p.transactionReference}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500">
                            Paid {new Date(p.paymentDate).toLocaleDateString()} • Verified by{' '}
                            {p.verifiedBy?.name || 'Accounts'}
                          </p>
                          {p.remarks && <p className="text-[11px] text-slate-600">{p.remarks}</p>}
                        </div>

                        {p.proofAttachment?.path && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                if (isImageAttachment(p.proofAttachment) && isCloudinaryUrl(p.proofAttachment)) {
                                  setLightboxUrl({ src: p.proofAttachment.path, name: p.proofAttachment.originalName });
                                } else {
                                  openPaymentProof(p, false);
                                }
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:border-woodcraft-green hover:text-woodcraft-green"
                            >
                              <Eye className="h-3 w-3" /> Receipt
                            </button>
                            <button
                              type="button"
                              onClick={() => openPaymentProof(p, true)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:border-woodcraft-green hover:text-woodcraft-green"
                              title="Download receipt"
                            >
                              <Download className="h-3 w-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Confirmation Modal */}
      {confirmOpen && selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="text-base font-extrabold text-woodcraft-navy">
              {willForwardToPO
                ? 'Confirm Advance Verification & Forward'
                : 'Confirm Partial Advance Payment'}
            </h3>
            <div className="space-y-1.5 rounded-xl bg-woodcraft-surface p-3 text-xs text-slate-700">
              <p><span className="font-semibold">Order:</span> {selected.orderId} ({selected.customer?.name})</p>
              <p><span className="font-semibold">Amount:</span> ₹{numEnteredAmount.toLocaleString('en-IN')} via {paymentMethod}</p>
              {transactionReference.trim() && (
                <p><span className="font-semibold">Ref / UTR:</span> {transactionReference.trim()}</p>
              )}
              <p><span className="font-semibold">Cumulative Received:</span> ₹{projectedTotalReceived.toLocaleString('en-IN')} / ₹{summary.total.toLocaleString('en-IN')}</p>
              <p>
                <span className="font-semibold">Resulting Status:</span>{' '}
                {willForwardToPO ? 'Advance Verified → Forwarded to PO Team (M04)' : 'Partially Paid (held in Accounts)'}
              </p>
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
                onClick={handleConfirmSubmit}
                className="btn-primary text-xs disabled:opacity-60"
              >
                {submitting ? 'Saving...' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox Preview */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <div
            className="relative max-h-[90vh] max-w-3xl overflow-hidden rounded-2xl bg-white p-2 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-3 py-2">
              <p className="truncate text-xs font-bold text-woodcraft-navy">{lightboxUrl.name}</p>
              <button
                type="button"
                onClick={() => setLightboxUrl(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={lightboxUrl.src}
              alt={lightboxUrl.name}
              className="max-h-[78vh] w-auto rounded-lg object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
