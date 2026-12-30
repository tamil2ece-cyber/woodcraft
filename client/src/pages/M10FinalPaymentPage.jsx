import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  Download,
  Eye,
  FileCheck2,
  FileText,
  History,
  Image as ImageIcon,
  Loader2,
  Printer,
  Receipt,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import api from '../api/client';
import StatusBadge from '../components/StatusBadge';
import ProjectTrackingBar from '../components/ProjectTrackingBar';
import {
  formatFileSize,
  isImageAttachment,
  openOrderAttachment,
  openPaymentProof,
} from '../utils/attachments';

const WORKFLOW_STEPS = [
  { id: 1, label: 'Receive QC-Approved Job', icon: ShieldCheck },
  { id: 2, label: 'Verify Order & Payment', icon: ClipboardCheck },
  { id: 3, label: 'Collect Final Balance', icon: Wallet },
  { id: 4, label: 'Upload Proof / UTR', icon: Upload },
  { id: 5, label: 'Mark Payment Cleared', icon: CheckCircle2 },
  { id: 6, label: 'Generate Invoice / Receipt', icon: FileCheck2 },
  { id: 7, label: 'Forward to Dispatch (M11)', icon: Send },
];

const STATUS_FLOW = [
  { id: 1, title: 'QC Approved', sub: 'from Module 09' },
  { id: 2, title: 'Payment Verification', sub: 'In Progress' },
  { id: 3, title: 'Payment Cleared', sub: 'Completed' },
  { id: 4, title: 'Invoice Generated', sub: 'INV & RECP' },
  { id: 5, title: 'To Dispatch Auth', sub: 'Module 11' },
];

const REF_REQUIRED_METHODS = new Set(['UPI', 'Bank Transfer', 'Card', 'Cheque']);
const PROOF_REQUIRED_METHODS = new Set(['UPI', 'Bank Transfer', 'Card', 'Cheque']);
const ALLOWED_PROOF_EXT = ['.jpg', '.jpeg', '.png', '.webp', '.pdf'];
const MAX_PROOF_BYTES = 10 * 1024 * 1024;
const PAYMENT_METHODS = ['UPI', 'Bank Transfer', 'Card', 'Cheque', 'Cash', 'Other'];

const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const fmtCurrency = (val) => `₹${(Number(val) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const fmtPct = (part, total) => {
  if (!total || total <= 0) return '0%';
  return `${Math.round((Number(part || 0) / Number(total)) * 100)}%`;
};

const fmtDate = (val) => {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const escapeHtml = (str) =>
  String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

function openPrintableDocument(docData, docType) {
  const isInvoice = docType === 'invoice';
  const docNumber = isInvoice ? docData.invoiceNumber : docData.receiptNumber;
  const title = isInvoice ? 'FINAL TAX INVOICE' : 'PAYMENT RECEIPT';
  const items = Array.isArray(docData.items) ? docData.items : [];
  const itemRows = items.length
    ? items
        .map(
          (it, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td><strong>${escapeHtml(it.name || it.category || 'Furniture Item')}</strong><br/><span class="muted">${escapeHtml(
            [it.material, it.finishType, it.colour].filter(Boolean).join(' • ')
          )}</span></td>
        <td class="num">${escapeHtml(it.quantity || 1)}</td>
        <td class="num">${escapeHtml(
          it.length && it.width && it.height ? `${it.length}×${it.width}×${it.height} ${it.unit || ''}` : '—'
        )}</td>
      </tr>`
        )
        .join('')
    : `<tr><td>1</td><td>Custom Furniture Order</td><td class="num">1</td><td class="num">—</td></tr>`;

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)} - ${escapeHtml(docNumber || 'WoodCraft')}</title>
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; padding: 32px; background: #fff; }
    .sheet { max-width: 780px; margin: 0 auto; border: 1px solid #cbd5e1; border-radius: 12px; padding: 28px 32px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #15803d; padding-bottom: 16px; }
    .brand h1 { margin: 0; font-size: 22px; color: #0f2942; }
    .brand p { margin: 3px 0 0; font-size: 12px; color: #64748b; }
    .doc-badge { text-align: right; }
    .doc-badge .type { font-size: 11px; font-weight: 700; letter-spacing: 0.08em; color: #15803d; }
    .doc-badge .num { font-size: 18px; font-weight: 800; color: #0f2942; margin-top: 2px; }
    .doc-badge .date { font-size: 12px; color: #64748b; margin-top: 2px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 20px; }
    .box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 14px; font-size: 12px; }
    .box h3 { margin: 0 0 6px; font-size: 10px; text-transform: uppercase; letter-spacing: 0.06em; color: #64748b; }
    .box p { margin: 3px 0; }
    table { width: 100%; border-collapse: collapse; margin-top: 20px; font-size: 12px; }
    th { text-align: left; background: #0f2942; color: #fff; padding: 8px 10px; font-size: 11px; }
    td { border-bottom: 1px solid #e2e8f0; padding: 8px 10px; vertical-align: top; }
    .num { text-align: right; }
    .muted { color: #64748b; font-size: 11px; }
    .totals { margin-top: 20px; margin-left: auto; width: 320px; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden; font-size: 12px; }
    .totals .row { display: flex; justify-content: space-between; padding: 8px 12px; border-bottom: 1px solid #e2e8f0; }
    .totals .row.final { background: #ecfdf5; color: #065f46; font-weight: 800; font-size: 13px; border-bottom: none; }
    .stamp { display: inline-block; margin-top: 16px; padding: 5px 12px; border-radius: 999px; background: #dcfce7; color: #166534; font-weight: 700; font-size: 11px; border: 1px solid #86efac; }
    .footer { margin-top: 28px; padding-top: 14px; border-top: 1px dashed #cbd5e1; display: flex; justify-content: space-between; font-size: 11px; color: #64748b; }
    .actions { text-align: center; margin-top: 18px; }
    .actions button { background: #15803d; color: #fff; border: none; border-radius: 8px; padding: 9px 18px; font-weight: 700; cursor: pointer; font-size: 12px; }
    @media print { body { padding: 0; } .sheet { border: none; } .actions { display: none; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div class="brand">
        <h1>WoodCraft Furniture Manufacturing</h1>
        <p>Order &amp; Production Management System • Accounts Department</p>
      </div>
      <div class="doc-badge">
        <div class="type">${escapeHtml(title)}</div>
        <div class="num">${escapeHtml(docNumber || 'PENDING')}</div>
        <div class="date">Issued: ${escapeHtml(fmtDate(docData.clearedAt || docData.paymentDate))}</div>
      </div>
    </div>

    <div class="grid">
      <div class="box">
        <h3>Customer Details</h3>
        <p><strong>${escapeHtml(docData.customerName || '—')}</strong></p>
        <p>${escapeHtml(docData.customerPhone || '')}</p>
        <p>${escapeHtml(docData.deliveryAddress || '')}</p>
      </div>
      <div class="box">
        <h3>Order &amp; Job Reference</h3>
        <p><strong>Job ID:</strong> ${escapeHtml(docData.jobId || '—')}</p>
        <p><strong>Order ID:</strong> ${escapeHtml(docData.orderId || '—')}</p>
        <p><strong>QC Status:</strong> Approved</p>
        <p><strong>Linked ${isInvoice ? 'Receipt' : 'Invoice'}:</strong> ${escapeHtml(
          isInvoice ? docData.receiptNumber || '—' : docData.invoiceNumber || '—'
        )}</p>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th style="width:40px">#</th>
          <th>Furniture Description</th>
          <th class="num" style="width:60px">Qty</th>
          <th class="num" style="width:140px">Dimensions</th>
        </tr>
      </thead>
      <tbody>${itemRows}</tbody>
    </table>

    <div class="grid" style="align-items:start;">
      <div class="box">
        <h3>Payment Details</h3>
        <p><strong>Method:</strong> ${escapeHtml(docData.paymentMethod || '—')}</p>
        <p><strong>Payment Date:</strong> ${escapeHtml(fmtDate(docData.paymentDate))}</p>
        <p><strong>UTR / Ref No.:</strong> ${escapeHtml(docData.transactionReference || 'N/A')}</p>
        <p><strong>Verified By:</strong> ${escapeHtml(docData.clearedBy || 'Accounts Team')}</p>
        ${docData.remarks ? `<p><strong>Remarks:</strong> ${escapeHtml(docData.remarks)}</p>` : ''}
        <span class="stamp">✓ PAYMENT CLEARED</span>
      </div>
      <div class="totals">
        <div class="row"><span>Total Order Value</span><strong>${escapeHtml(fmtCurrency(docData.totalOrderValue))}</strong></div>
        <div class="row"><span>Advance Received (${escapeHtml(fmtPct(docData.advancePaid, docData.totalOrderValue))})</span><span>${escapeHtml(fmtCurrency(docData.advancePaid))}</span></div>
        <div class="row"><span>Final Payment (${escapeHtml(fmtPct(docData.finalPayment, docData.totalOrderValue))})</span><span>${escapeHtml(fmtCurrency(docData.finalPayment))}</span></div>
        <div class="row final"><span>Balance Remaining</span><span>₹0</span></div>
      </div>
    </div>

    <div class="footer">
      <span>Computer-generated ${isInvoice ? 'invoice' : 'receipt'} — no physical signature required.</span>
      <span>WoodCraft ERP • Module 10 Accounts</span>
    </div>
  </div>
  <div class="actions">
    <button onclick="window.print()">Print / Save as PDF</button>
  </div>
</body>
</html>`;

  const w = window.open('', '_blank', 'width=860,height=920');
  if (w) {
    w.document.open();
    w.document.write(html);
    w.document.close();
  }
}

export default function M10FinalPaymentPage() {
  const [jobs, setJobs] = useState([]);
  const [clearedPayments, setClearedPayments] = useState([]);
  const [activeTab, setActiveTab] = useState('PENDING');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);

  const [selectedJob, setSelectedJob] = useState(null);
  const [selectedHistory, setSelectedHistory] = useState(null);
  const [historyJobDetail, setHistoryJobDetail] = useState(null);

  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [paymentDate, setPaymentDate] = useState(todayStr());
  const [transactionReference, setTransactionReference] = useState('');
  const [amount, setAmount] = useState('');
  const [remarks, setRemarks] = useState('');
  const [proof, setProof] = useState(null);
  const [proofPreviewUrl, setProofPreviewUrl] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState('');
  const [successInfo, setSuccessInfo] = useState(null);
  const [lightboxUrl, setLightboxUrl] = useState(null);

  const resetForm = (bal = '') => {
    setPaymentMethod('UPI');
    setPaymentDate(todayStr());
    setTransactionReference('');
    setAmount(bal !== '' && bal !== null && bal !== undefined ? String(bal) : '');
    setRemarks('');
    setProof(null);
    if (proofPreviewUrl) {
      URL.revokeObjectURL(proofPreviewUrl);
      setProofPreviewUrl('');
    }
    setError('');
  };

  const selectJob = async (jobSummary) => {
    if (!jobSummary?._id) return;
    setDetailLoading(true);
    setError('');
    try {
      const res = await api.get(`/jobs/${jobSummary._id}`);
      const fullJob = res.data;
      setSelectedJob(fullJob);
      const payments = fullJob.payments || [];
      const paid = payments
        .filter((p) => ['Partially Paid', 'Verified', 'Cleared'].includes(p.status))
        .reduce((s, p) => s + p.amount, 0);
      const bal = Math.max(Math.round(((fullJob.order?.orderValue || 0) - paid) * 100) / 100, 0);
      resetForm(bal);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load job details');
    } finally {
      setDetailLoading(false);
    }
  };

  const selectHistoryItem = async (payment) => {
    setSelectedHistory(payment);
    setHistoryJobDetail(null);
    setError('');
    if (payment?.job?._id) {
      setDetailLoading(true);
      try {
        const res = await api.get(`/jobs/${payment.job._id}`);
        setHistoryJobDetail(res.data);
      } catch {
        // Keep displaying payment summary if job detail fails
      } finally {
        setDetailLoading(false);
      }
    }
  };

  const loadAll = async (preserveSuccess = false) => {
    setLoading(true);
    if (!preserveSuccess) setSuccessInfo(null);
    setError('');
    try {
      const [jobsRes, payRes] = await Promise.all([
        api.get('/jobs?module=10'),
        api.get('/payments?paymentType=Final'),
      ]);
      const jList = jobsRes.data || [];
      const pList = payRes.data || [];
      setJobs(jList);
      setClearedPayments(pList);

      if (jList.length > 0) {
        await selectJob(jList[0]);
      } else {
        setSelectedJob(null);
        resetForm('');
      }
      if (pList.length > 0) {
        setSelectedHistory((prev) =>
          prev && pList.some((p) => p._id === prev._id) ? prev : pList[0]
        );
      } else {
        setSelectedHistory(null);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load final payment queue');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    return () => {
      if (proofPreviewUrl) URL.revokeObjectURL(proofPreviewUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return jobs;
    return jobs.filter(
      (j) =>
        j.jobId?.toLowerCase().includes(q) ||
        j.order?.orderId?.toLowerCase().includes(q) ||
        j.order?.customer?.name?.toLowerCase().includes(q)
    );
  }, [jobs, search]);

  const filteredHistory = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return clearedPayments;
    return clearedPayments.filter(
      (p) =>
        p.invoiceNumber?.toLowerCase().includes(q) ||
        p.receiptNumber?.toLowerCase().includes(q) ||
        p.job?.jobId?.toLowerCase().includes(q) ||
        p.order?.orderId?.toLowerCase().includes(q) ||
        p.order?.customer?.name?.toLowerCase().includes(q) ||
        p.transactionReference?.toLowerCase().includes(q)
    );
  }, [clearedPayments, search]);

  // Derived metrics for selected pending job
  const jobPayments = useMemo(
    () =>
      (selectedJob?.payments || []).filter((p) =>
        ['Partially Paid', 'Verified', 'Cleared'].includes(p.status)
      ),
    [selectedJob]
  );
  const totalOrderValue = Number(selectedJob?.order?.orderValue || 0);
  const advancePaid = useMemo(
    () =>
      Math.round(
        jobPayments
          .filter((p) => p.paymentType === 'Advance')
          .reduce((s, p) => s + p.amount, 0) * 100
      ) / 100,
    [jobPayments]
  );
  const totalPaidBefore = useMemo(
    () => Math.round(jobPayments.reduce((s, p) => s + p.amount, 0) * 100) / 100,
    [jobPayments]
  );
  const balanceDue = Math.round(Math.max(totalOrderValue - totalPaidBefore, 0) * 100) / 100;
  const isZeroBalanceClose = totalOrderValue > 0 && balanceDue <= 0.01;
  const refRequired = !isZeroBalanceClose && REF_REQUIRED_METHODS.has(paymentMethod);
  const proofRequired = !isZeroBalanceClose && PROOF_REQUIRED_METHODS.has(paymentMethod);

  const furnitureSummary = (order) => {
    const items = order?.items || [];
    if (!items.length) return 'Custom Furniture';
    return items.map((it) => `${it.name || it.category || 'Item'} (${it.quantity || 1} Qty)`).join(', ');
  };

  const getReferenceImage = (order) => {
    const atts = order?.attachments || [];
    return atts.find((a) => a.kind === 'reference_image') || atts.find((a) => isImageAttachment(a));
  };

  const handleFileChange = (e) => {
    setError('');
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const ext = `.${(file.name.split('.').pop() || '').toLowerCase()}`;
    if (!ALLOWED_PROOF_EXT.includes(ext)) {
      setError('Allowed proof formats: JPG, JPEG, PNG, WEBP, or PDF.');
      return;
    }
    if (file.size > MAX_PROOF_BYTES) {
      setError('Payment proof must be 10 MB or smaller.');
      return;
    }
    if (proofPreviewUrl) URL.revokeObjectURL(proofPreviewUrl);
    setProof(file);
    setProofPreviewUrl(URL.createObjectURL(file));
  };

  const clearProofFile = () => {
    if (proofPreviewUrl) URL.revokeObjectURL(proofPreviewUrl);
    setProofPreviewUrl('');
    setProof(null);
  };

  const validateBeforeConfirm = () => {
    if (!selectedJob) return 'Select a QC-approved job first.';
    if (remarks.trim().length > 500) return 'Remarks cannot exceed 500 characters.';
    if (isZeroBalanceClose) return '';

    const numAmt = Number(amount);
    if (!Number.isFinite(numAmt) || numAmt <= 0) {
      return 'Final Payment Amount must be greater than zero.';
    }
    if (totalOrderValue > 0 && Math.abs(numAmt - balanceDue) > 0.01) {
      return `Final Payment Amount must equal the exact remaining balance (${fmtCurrency(balanceDue)}) to mark Payment Cleared.`;
    }
    if (!paymentDate) return 'Payment Date is required.';
    if (paymentDate > todayStr()) return 'Payment Date cannot be a future date.';
    if (refRequired && transactionReference.trim().length < 3) {
      return `Transaction / UTR No. (min 3 characters) is required for ${paymentMethod}.`;
    }
    if (proofRequired && !proof) {
      return `Payment proof receipt / screenshot is required for ${paymentMethod}.`;
    }
    return '';
  };

  const handleOpenConfirm = (e) => {
    e.preventDefault();
    const validationErr = validateBeforeConfirm();
    if (validationErr) {
      setError(validationErr);
      return;
    }
    setError('');
    setConfirmOpen(true);
  };

  const handleConfirmSubmit = async () => {
    if (!selectedJob || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const formData = new FormData();
      formData.append('jobId', selectedJob._id);
      formData.append('amount', isZeroBalanceClose ? '0' : String(amount));
      formData.append('paymentDate', paymentDate);
      formData.append('paymentMethod', paymentMethod);
      formData.append('transactionReference', transactionReference.trim());
      formData.append('remarks', remarks.trim());
      if (proof) formData.append('paymentProof', proof);

      // Do NOT set Content-Type manually so Axios attaches the multipart boundary
      const res = await api.post('/payments/final', formData);
      const summary = res.data?.summary || {};
      const docPayload = {
        ...summary,
        customerPhone: selectedJob.order?.customer?.phone || '',
        deliveryAddress: selectedJob.order?.deliveryAddress || '',
        items: selectedJob.order?.items || [],
        remarks: remarks.trim(),
      };

      setConfirmOpen(false);
      setSuccessInfo({
        jobId: summary.jobId || selectedJob.jobId,
        orderId: summary.orderId || selectedJob.order?.orderId,
        invoiceNumber: summary.invoiceNumber,
        receiptNumber: summary.receiptNumber,
        amount: summary.finalPayment,
        docPayload,
      });

      await loadAll(true);
    } catch (err) {
      setConfirmOpen(false);
      setError(err.response?.data?.message || 'Failed to clear final payment');
    } finally {
      setSubmitting(false);
    }
  };

  const buildDocDataFromHistory = (p, jobObj) => {
    const order = jobObj?.order || p.order || {};
    const fb = jobObj?.finalBilling || {};
    const orderVal = Number(fb.totalOrderValue ?? order.orderValue ?? 0);
    const advPaid = Number(
      fb.advancePaid ??
        (jobObj?.payments || [])
          .filter((x) => x.paymentType === 'Advance' && ['Partially Paid', 'Verified', 'Cleared'].includes(x.status))
          .reduce((s, x) => s + x.amount, 0)
    );
    return {
      invoiceNumber: p.invoiceNumber || fb.invoiceNumber || '',
      receiptNumber: p.receiptNumber || fb.receiptNumber || '',
      jobId: jobObj?.jobId || p.job?.jobId || '',
      orderId: order.orderId || '',
      customerName: order.customer?.name || '',
      customerPhone: order.customer?.phone || '',
      deliveryAddress: order.deliveryAddress || '',
      items: order.items || [],
      totalOrderValue: orderVal,
      advancePaid: advPaid,
      finalPayment: Number(p.amount ?? fb.finalPayment ?? 0),
      paymentMethod: p.paymentMethod || fb.paymentMethod || '',
      transactionReference: p.transactionReference || fb.transactionReference || '',
      paymentDate: p.paymentDate || fb.paymentDate,
      clearedAt: p.verifiedAt || fb.clearedAt || p.createdAt,
      clearedBy: p.verifiedBy?.name || fb.clearedBy?.name || 'Accounts Team',
      remarks: p.remarks || fb.remarks || '',
    };
  };

  const currentFlowStep = selectedJob ? (submitting ? 3 : 2) : activeTab === 'HISTORY' && selectedHistory ? 5 : 1;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-woodcraft-green">
            Module 10 • Role: Accounts
          </span>
          <h1 className="text-xl font-extrabold text-woodcraft-navy">
            Final Payment Verification
          </h1>
          <p className="text-xs text-slate-500">
            Verify balance payment, issue Final Invoice &amp; Receipt, and forward to Dispatch Authorization (Module 11).
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-1">
          <button
            type="button"
            onClick={() => setActiveTab('PENDING')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              activeTab === 'PENDING'
                ? 'bg-woodcraft-green text-white'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <CreditCard className="h-3.5 w-3.5" />
            QC-Approved Queue ({jobs.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('HISTORY');
              if (clearedPayments.length > 0 && !selectedHistory) {
                selectHistoryItem(clearedPayments[0]);
              }
            }}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              activeTab === 'HISTORY'
                ? 'bg-woodcraft-green text-white'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            Cleared History ({clearedPayments.length})
          </button>
        </div>
      </div>

      {/* 7-Step Workflow Bar */}
      <div className="card overflow-x-auto p-3">
        <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">
          Workflow — Accounts (Final Payment Verification)
        </p>
        <div className="flex min-w-[760px] items-center justify-between gap-2">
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
      {successInfo && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-600" />
            <div>
              <p className="font-bold">
                Final Payment Cleared for {successInfo.jobId} ({successInfo.orderId})!
              </p>
              <p className="mt-0.5 text-emerald-800">
                Invoice <strong>{successInfo.invoiceNumber}</strong> &amp; Receipt{' '}
                <strong>{successInfo.receiptNumber}</strong> issued. Forwarded to Admin for Dispatch
                Authorization (Module 11).
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openPrintableDocument(successInfo.docPayload, 'invoice')}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              <Printer className="h-3.5 w-3.5" />
              Final Invoice
            </button>
            <button
              type="button"
              onClick={() => openPrintableDocument(successInfo.docPayload, 'receipt')}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              <Receipt className="h-3.5 w-3.5" />
              Payment Receipt
            </button>
            <button
              type="button"
              onClick={() => setSuccessInfo(null)}
              className="rounded-lg p-1 text-emerald-600 hover:bg-emerald-100"
              aria-label="Dismiss"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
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
        {/* Left Sidebar Queue / History */}
        <div className="card space-y-3 lg:col-span-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              placeholder={
                activeTab === 'PENDING'
                  ? 'Search Job ID, Order ID, customer...'
                  : 'Search Invoice, Receipt, UTR, Job...'
              }
              className="input-field pl-8 text-xs"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading records...
            </div>
          ) : activeTab === 'PENDING' ? (
            <div className="space-y-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                QC-Approved Jobs ({filteredJobs.length})
              </h2>
              {filteredJobs.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-400">
                  No jobs awaiting final payment
                </p>
              ) : (
                filteredJobs.map((j) => (
                  <button
                    key={j._id}
                    type="button"
                    onClick={() => selectJob(j)}
                    className={`block w-full rounded-xl border p-3 text-left transition ${
                      selectedJob?._id === j._id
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
                    <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                      <span>{j.order?.orderId || '—'}</span>
                      <span className="font-bold text-woodcraft-navy">
                        {fmtCurrency(j.order?.orderValue)}
                      </span>
                    </div>
                  </button>
                ))
              )}
            </div>
          ) : (
            <div className="space-y-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Cleared Final Payments ({filteredHistory.length})
              </h2>
              {filteredHistory.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-400">
                  No cleared final payments yet
                </p>
              ) : (
                filteredHistory.map((p) => (
                  <button
                    key={p._id}
                    type="button"
                    onClick={() => selectHistoryItem(p)}
                    className={`block w-full rounded-xl border p-3 text-left transition ${
                      selectedHistory?._id === p._id
                        ? 'border-woodcraft-green bg-emerald-50/60 shadow-sm'
                        : 'border-slate-200 hover:border-emerald-300 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-woodcraft-navy">
                        {p.invoiceNumber || p.job?.jobId || p.order?.orderId}
                      </span>
                      <StatusBadge status={p.status} />
                    </div>
                    <p className="mt-0.5 text-[11px] font-semibold text-emerald-700">
                      {p.job?.jobId || '—'} • {p.order?.orderId || '—'}
                    </p>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                      <span className="truncate">{p.order?.customer?.name || 'Customer'}</span>
                      <span className="font-bold text-woodcraft-navy">{fmtCurrency(p.amount)}</span>
                    </div>
                    <p className="mt-0.5 text-[10px] text-slate-400">
                      {p.paymentMethod} • {fmtDate(p.paymentDate)}
                    </p>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* Right Detail Panel */}
        <div className="space-y-5 lg:col-span-8">
          {detailLoading ? (
            <div className="card flex items-center justify-center gap-2 py-16 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading details...
            </div>
          ) : activeTab === 'PENDING' ? (
            !selectedJob ? (
              <div className="card py-16 text-center text-xs text-slate-400">
                Select a QC-approved job from the left queue to verify final payment.
              </div>
            ) : (
              <>
                {/* Live 13-Stage Project Tracking */}
                <ProjectTrackingBar order={selectedJob.order} job={selectedJob} />

                {/* Order & Payment Details Card */}
                <div className="card space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                    <div>
                      <h2 className="text-sm font-extrabold text-woodcraft-navy">
                        Order &amp; Payment Details
                      </h2>
                      <p className="text-[11px] text-slate-500">
                        Verified QC-approved job received from Sales Manager (Module 09)
                      </p>
                    </div>
                    <StatusBadge status={`QC: ${selectedJob.qcInspection?.result || 'Pending'}`} />
                  </div>

                  <div className="flex flex-col gap-4 sm:flex-row">
                    <div className="grid flex-1 gap-x-6 gap-y-2 text-xs sm:grid-cols-2">
                      <div className="flex justify-between border-b border-dashed border-slate-200 pb-1">
                        <span className="text-slate-500">Job ID</span>
                        <span className="font-bold text-woodcraft-navy">{selectedJob.jobId}</span>
                      </div>
                      <div className="flex justify-between border-b border-dashed border-slate-200 pb-1">
                        <span className="text-slate-500">Order ID</span>
                        <span className="font-bold text-woodcraft-navy">
                          {selectedJob.order?.orderId}
                        </span>
                      </div>
                      <div className="flex justify-between border-b border-dashed border-slate-200 pb-1">
                        <span className="text-slate-500">Customer</span>
                        <span className="font-semibold text-slate-800">
                          {selectedJob.order?.customer?.name || '—'}
                        </span>
                      </div>
                      <div className="flex justify-between border-b border-dashed border-slate-200 pb-1">
                        <span className="text-slate-500">QC Status</span>
                        <span className="font-bold text-emerald-700">
                          {selectedJob.qcInspection?.result || 'Approved'}
                        </span>
                      </div>
                      <div className="flex justify-between border-b border-dashed border-slate-200 pb-1 sm:col-span-2">
                        <span className="text-slate-500">Furniture</span>
                        <span className="max-w-[70%] truncate text-right font-semibold text-slate-800">
                          {furnitureSummary(selectedJob.order)}
                        </span>
                      </div>
                      <div className="flex justify-between border-b border-dashed border-slate-200 pb-1">
                        <span className="text-slate-500">Order Value</span>
                        <span className="font-extrabold text-woodcraft-navy">
                          {fmtCurrency(totalOrderValue)}
                        </span>
                      </div>
                      <div className="flex justify-between border-b border-dashed border-slate-200 pb-1">
                        <span className="text-slate-500">Advance Paid</span>
                        <span className="font-bold text-emerald-700">
                          {fmtCurrency(advancePaid)} ({fmtPct(advancePaid, totalOrderValue)})
                        </span>
                      </div>
                      <div className="flex justify-between sm:col-span-2">
                        <span className="font-semibold text-slate-600">Balance Amount</span>
                        <span className="text-sm font-extrabold text-rose-700">
                          {fmtCurrency(balanceDue)} ({fmtPct(balanceDue, totalOrderValue)})
                        </span>
                      </div>
                    </div>

                    {(() => {
                      const refImg = getReferenceImage(selectedJob.order);
                      if (!refImg) return null;
                      return (
                        <button
                          type="button"
                          onClick={() => openOrderAttachment(selectedJob.order._id, refImg, false)}
                          className="group relative h-28 w-full flex-shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-50 sm:w-32"
                          title="Preview reference image"
                        >
                          <img
                            src={refImg.path}
                            alt="Furniture reference"
                            className="h-full w-full object-cover transition group-hover:scale-105"
                          />
                          <span className="absolute bottom-1 right-1 rounded-md bg-black/60 px-1.5 py-0.5 text-[9px] font-semibold text-white">
                            View
                          </span>
                        </button>
                      );
                    })()}
                  </div>

                  {/* QC Summary Strip */}
                  {(selectedJob.qcInspection?.inspectedAt ||
                    selectedJob.qcInspection?.photos?.length > 0) && (
                    <div className="rounded-xl border border-emerald-100 bg-emerald-50/40 p-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-emerald-800">
                          QC Inspection Report ({fmtDate(selectedJob.qcInspection?.inspectedAt)})
                        </span>
                        <span className="text-[11px] text-emerald-700">
                          By {selectedJob.qcInspection?.inspectedBy?.name || 'Sales Manager'}
                        </span>
                      </div>
                      {selectedJob.qcInspection?.defectDescription && (
                        <p className="mt-1 text-[11px] text-slate-700">
                          {selectedJob.qcInspection.defectDescription}
                        </p>
                      )}
                      {selectedJob.qcInspection?.photos?.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-2">
                          {selectedJob.qcInspection.photos.map((ph, i) => (
                            <button
                              key={ph._id || i}
                              type="button"
                              onClick={() => setLightboxUrl(ph.path)}
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50"
                            >
                              <ImageIcon className="h-3 w-3" />
                              QC Photo {i + 1}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Form + Payment Summary */}
                <form onSubmit={handleOpenConfirm} className="grid gap-5 md:grid-cols-12">
                  {/* Verification Form */}
                  <div className="card space-y-4 md:col-span-7">
                    <h3 className="text-sm font-extrabold text-woodcraft-navy">
                      Final Payment Verification Form
                    </h3>

                    {isZeroBalanceClose ? (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                        <p className="font-bold">Full order value already received in advance!</p>
                        <p className="mt-1">
                          Total Paid: {fmtCurrency(totalPaidBefore)} / {fmtCurrency(totalOrderValue)}.
                          Confirm below to generate Final Invoice &amp; Receipt and forward to
                          Dispatch Authorization (Module 11).
                        </p>
                      </div>
                    ) : (
                      <div className="grid gap-3.5 sm:grid-cols-2">
                        <div>
                          <label className="label-text">Payment Method *</label>
                          <select
                            className="input-field"
                            value={paymentMethod}
                            onChange={(e) => setPaymentMethod(e.target.value)}
                          >
                            {PAYMENT_METHODS.map((m) => (
                              <option key={m} value={m}>
                                {m}
                              </option>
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
                            Transaction / UTR No. {refRequired ? '*' : '(Optional)'}
                          </label>
                          <input
                            type="text"
                            required={refRequired}
                            maxLength={100}
                            placeholder={refRequired ? 'e.g. UTR9876543210' : 'Cash receipt ref'}
                            className="input-field"
                            value={transactionReference}
                            onChange={(e) => setTransactionReference(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="label-text">Final Payment Amount (₹) *</label>
                          <input
                            type="number"
                            step="0.01"
                            required
                            className="input-field font-bold text-woodcraft-navy"
                            value={amount}
                            onChange={(e) => setAmount(e.target.value)}
                          />
                          <p className="mt-1 text-[10px] text-slate-500">
                            Must match balance due: {fmtCurrency(balanceDue)}
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Upload Payment Proof */}
                    {!isZeroBalanceClose && (
                      <div className="space-y-2">
                        <label className="label-text">
                          Upload Payment Proof {proofRequired ? '*' : '(Optional)'}
                        </label>
                        {!proof ? (
                          <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-emerald-300 bg-emerald-50/30 px-4 py-4 text-center text-xs text-slate-600 transition hover:bg-emerald-50">
                            <Upload className="mb-1 h-5 w-5 text-woodcraft-green" />
                            <span className="font-semibold text-woodcraft-navy">
                              Click to upload Receipt / UTR Screenshot
                            </span>
                            <span className="mt-0.5 text-[10px] text-slate-400">
                              JPG, PNG, WEBP, or PDF • Max 10 MB (saved to Cloudinary)
                            </span>
                            <input
                              type="file"
                              accept=".jpg,.jpeg,.png,.webp,.pdf"
                              className="hidden"
                              onChange={handleFileChange}
                            />
                          </label>
                        ) : (
                          <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/50 px-3 py-2.5">
                            <div className="flex min-w-0 items-center gap-2.5">
                              <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-white text-woodcraft-green shadow-sm">
                                <FileText className="h-4 w-4" />
                              </div>
                              <div className="min-w-0">
                                <p className="truncate text-xs font-bold text-woodcraft-navy">
                                  {proof.name}
                                </p>
                                <p className="text-[10px] text-slate-500">
                                  {formatFileSize(proof.size)}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  if (proof.type?.startsWith('image/')) {
                                    setLightboxUrl(proofPreviewUrl);
                                  } else {
                                    window.open(proofPreviewUrl, '_blank', 'noopener,noreferrer');
                                  }
                                }}
                                className="rounded-lg p-1.5 text-emerald-700 hover:bg-emerald-100"
                                title="Preview proof"
                              >
                                <Eye className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={clearProofFile}
                                className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-100"
                                title="Remove proof"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Remarks */}
                    <div>
                      <div className="flex items-center justify-between">
                        <label className="label-text">Remarks</label>
                        <span className="text-[10px] text-slate-400">{remarks.length}/500</span>
                      </div>
                      <textarea
                        rows={2}
                        maxLength={500}
                        placeholder="e.g. Final payment received. Order ready for dispatch."
                        className="input-field"
                        value={remarks}
                        onChange={(e) => setRemarks(e.target.value)}
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="btn-primary w-full justify-center"
                    >
                      {submitting ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4" />
                      )}
                      {isZeroBalanceClose
                        ? 'Generate Invoice & Forward to Dispatch (M11)'
                        : 'Verify Final Payment & Generate Invoice'}
                    </button>
                  </div>

                  {/* Live Payment Summary & Document Preview */}
                  <div className="space-y-4 md:col-span-5">
                    <div className="card space-y-3 bg-woodcraft-surface">
                      <h3 className="text-sm font-extrabold text-woodcraft-navy">
                        Payment Summary
                      </h3>
                      <div className="space-y-2 text-xs">
                        <div className="flex justify-between">
                          <span className="text-slate-500">Total Order Value</span>
                          <span className="font-bold text-woodcraft-navy">
                            {fmtCurrency(totalOrderValue)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">
                            Advance Received ({fmtPct(advancePaid, totalOrderValue)})
                          </span>
                          <span className="font-bold text-emerald-700">
                            {fmtCurrency(advancePaid)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">
                            Final Payment ({fmtPct(isZeroBalanceClose ? 0 : amount, totalOrderValue)})
                          </span>
                          <span className="font-bold text-woodcraft-navy">
                            {fmtCurrency(isZeroBalanceClose ? 0 : amount)}
                          </span>
                        </div>
                        <div className="border-t border-slate-200 pt-2">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-slate-600">Payment Status</span>
                            <StatusBadge
                              status={
                                isZeroBalanceClose ||
                                (Number(amount) > 0 &&
                                  Math.abs(Number(amount) - balanceDue) <= 0.01)
                                  ? 'Ready to Clear'
                                  : 'Payment Verification'
                              }
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="card space-y-2.5">
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                        Documents to be Generated
                      </h3>
                      <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs">
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-100 text-rose-700">
                          <FileText className="h-4 w-4" />
                        </div>
                        <div>
                          <p className="font-bold text-woodcraft-navy">Final Invoice (PDF)</p>
                          <p className="text-[10px] text-slate-500">Auto-assigned INV-YYYY-NNN</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs">
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
                          <Receipt className="h-4 w-4" />
                        </div>
                        <div>
                          <p className="font-bold text-woodcraft-navy">Payment Receipt (PDF)</p>
                          <p className="text-[10px] text-slate-500">Auto-assigned RECP-YYYY-NNN</p>
                        </div>
                      </div>
                    </div>

                    {/* Prior Payment Ledger */}
                    <div className="card space-y-2">
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                        Prior Payments ({jobPayments.length})
                      </h3>
                      {jobPayments.length === 0 ? (
                        <p className="text-[11px] text-slate-400">No advance records found.</p>
                      ) : (
                        <div className="space-y-2">
                          {jobPayments.map((p) => (
                            <div
                              key={p._id}
                              className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 p-2 text-[11px]"
                            >
                              <div className="min-w-0">
                                <p className="font-bold text-woodcraft-navy">
                                  {p.paymentType} • {fmtCurrency(p.amount)}
                                </p>
                                <p className="truncate text-slate-500">
                                  {p.paymentMethod}
                                  {p.transactionReference ? ` • ${p.transactionReference}` : ''} •{' '}
                                  {fmtDate(p.paymentDate)}
                                </p>
                              </div>
                              {p.proofAttachment?.path && (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => openPaymentProof(p, false)}
                                    className="rounded p-1 text-emerald-700 hover:bg-emerald-100"
                                    title="View proof"
                                  >
                                    <Eye className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openPaymentProof(p, true)}
                                    className="rounded p-1 text-slate-600 hover:bg-slate-200"
                                    title="Download proof"
                                  >
                                    <Download className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </form>
              </>
            )
          ) : !selectedHistory ? (
            <div className="card py-16 text-center text-xs text-slate-400">
              Select a cleared final payment record to view invoice, receipt, and proof.
            </div>
          ) : (
            (() => {
              const docData = buildDocDataFromHistory(selectedHistory, historyJobDetail);
              const ledger = historyJobDetail?.payments || [selectedHistory];
              return (
                <div className="space-y-4">
                  <ProjectTrackingBar order={docData.orderId ? { ...(historyJobDetail?.order || selectedHistory.order), orderId: docData.orderId } : selectedHistory.order} job={historyJobDetail || selectedHistory.job} />
                  <div className="card space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                      <div>
                        <h2 className="text-base font-extrabold text-woodcraft-navy">
                          {docData.jobId} — {docData.invoiceNumber || 'Cleared Payment'}
                        </h2>
                        <p className="text-xs text-slate-500">
                          {docData.orderId} • {docData.customerName}
                        </p>
                      </div>
                      <StatusBadge status="Payment Cleared" />
                    </div>

                    <div className="grid gap-3 rounded-xl bg-woodcraft-surface p-4 text-xs sm:grid-cols-4">
                      <div>
                        <p className="text-[10px] text-slate-500">Total Order Value</p>
                        <p className="text-sm font-extrabold text-woodcraft-navy">
                          {fmtCurrency(docData.totalOrderValue)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-500">Advance Paid</p>
                        <p className="text-sm font-extrabold text-emerald-700">
                          {fmtCurrency(docData.advancePaid)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-500">Final Payment</p>
                        <p className="text-sm font-extrabold text-woodcraft-navy">
                          {fmtCurrency(docData.finalPayment)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-slate-500">Cleared Date</p>
                        <p className="text-sm font-bold text-slate-800">
                          {fmtDate(docData.clearedAt)}
                        </p>
                      </div>
                    </div>

                    {/* Generated Documents */}
                    <div className="grid gap-3 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => openPrintableDocument(docData, 'invoice')}
                        className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50/40 p-3 text-left transition hover:bg-rose-50"
                      >
                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-rose-600 text-white">
                            <FileText className="h-5 w-5" />
                          </div>
                          <div>
                            <p className="text-xs font-extrabold text-woodcraft-navy">
                              Final Invoice
                            </p>
                            <p className="text-[11px] font-semibold text-rose-700">
                              {docData.invoiceNumber || '—'}
                            </p>
                          </div>
                        </div>
                        <Printer className="h-4 w-4 text-rose-700" />
                      </button>

                      <button
                        type="button"
                        onClick={() => openPrintableDocument(docData, 'receipt')}
                        className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 text-left transition hover:bg-emerald-50"
                      >
                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-woodcraft-green text-white">
                            <Receipt className="h-5 w-5" />
                          </div>
                          <div>
                            <p className="text-xs font-extrabold text-woodcraft-navy">
                              Payment Receipt
                            </p>
                            <p className="text-[11px] font-semibold text-emerald-700">
                              {docData.receiptNumber || '—'}
                            </p>
                          </div>
                        </div>
                        <Printer className="h-4 w-4 text-emerald-700" />
                      </button>
                    </div>

                    {/* Proof Card */}
                    {selectedHistory.proofAttachment?.path && (
                      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <FileCheck2 className="h-5 w-5 flex-shrink-0 text-woodcraft-green" />
                          <div className="min-w-0">
                            <p className="truncate font-bold text-woodcraft-navy">
                              {selectedHistory.proofAttachment.originalName || 'Payment_Receipt'}
                            </p>
                            <p className="text-[10px] text-slate-500">
                              {formatFileSize(selectedHistory.proofAttachment.size)} •{' '}
                              {selectedHistory.transactionReference || selectedHistory.paymentMethod}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openPaymentProof(selectedHistory, false)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-emerald-700 hover:bg-emerald-50"
                          >
                            <Eye className="h-3.5 w-3.5" /> View
                          </button>
                          <button
                            type="button"
                            onClick={() => openPaymentProof(selectedHistory, true)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Full Payment Ledger */}
                  <div className="card space-y-2.5">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                      Complete Payment History
                    </h3>
                    <div className="space-y-2">
                      {ledger.map((p) => (
                        <div
                          key={p._id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs"
                        >
                          <div>
                            <p className="font-bold text-woodcraft-navy">
                              {p.paymentType} Payment • {fmtCurrency(p.amount)}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {p.paymentMethod}
                              {p.transactionReference ? ` • Ref: ${p.transactionReference}` : ''} •{' '}
                              {fmtDate(p.paymentDate)}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <StatusBadge status={p.status} />
                            {p.proofAttachment?.path && (
                              <button
                                type="button"
                                onClick={() => openPaymentProof(p, false)}
                                className="rounded-lg p-1.5 text-emerald-700 hover:bg-emerald-100"
                                title="Preview proof"
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()
          )}

          {/* 5-Step Status Flow Tracker */}
          <div className="card p-4">
            <p className="mb-3 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Payment Verification Status Flow (Module 10)
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              {STATUS_FLOW.map((step, idx) => {
                const done = step.id < currentFlowStep;
                const active = step.id === currentFlowStep;
                return (
                  <div key={step.id} className="flex flex-1 items-center gap-2 min-w-[110px]">
                    <div className="flex flex-col items-center text-center flex-1">
                      <div
                        className={`flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-bold ${
                          done || active
                            ? 'bg-woodcraft-green text-white'
                            : 'bg-slate-200 text-slate-500'
                        }`}
                      >
                        {done ? '✓' : step.id}
                      </div>
                      <p className="mt-1 text-[11px] font-bold text-woodcraft-navy leading-tight">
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
      {confirmOpen && selectedJob && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-extrabold text-woodcraft-navy">
                  Confirm Final Payment Clearance
                </h3>
                <p className="text-xs text-slate-500">
                  {selectedJob.jobId} • {selectedJob.order?.orderId}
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
            <div className="rounded-xl bg-emerald-50 p-3 text-xs space-y-1.5 text-emerald-900">
              <div className="flex justify-between">
                <span>Final Amount:</span>
                <strong>{fmtCurrency(isZeroBalanceClose ? 0 : amount)}</strong>
              </div>
              {!isZeroBalanceClose && (
                <>
                  <div className="flex justify-between">
                    <span>Method:</span>
                    <strong>{paymentMethod}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Reference:</span>
                    <strong>{transactionReference || 'N/A'}</strong>
                  </div>
                </>
              )}
              <p className="pt-1 text-[11px] text-emerald-800">
                This will mark Order &amp; Job as <strong>Payment Cleared</strong>, issue an atomic
                Invoice &amp; Receipt, and forward to Admin for Dispatch Authorization (Module 11).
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
                onClick={handleConfirmSubmit}
                className="btn-primary"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                Confirm &amp; Clear Payment
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Image Lightbox */}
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
            alt="Preview"
            className="max-h-[85vh] max-w-[90vw] rounded-xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

    </div>
  );
}
