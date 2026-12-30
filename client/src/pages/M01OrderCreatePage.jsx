import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Image as ImageIcon,
  MapPin,
  Plus,
  Printer,
  Ruler,
  Sofa,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import ProjectTrackingBar from '../components/ProjectTrackingBar';
import {
  computeQuotationTotals,
  DEFAULT_QUOTATION_TERMS,
  openQuotationPdf,
} from '../utils/quotationPdf';
import {
  ATTACHMENT_CATEGORIES,
  formatFileSize,
  isCloudinaryUrl,
  isImageAttachment,
  openOrderAttachment,
} from '../utils/attachments';

const WORKFLOW_STEPS = [
  { id: 1, label: 'Add Client Details', icon: UserPlus },
  { id: 2, label: 'Furniture Requirements', icon: Sofa },
  { id: 3, label: 'Measurements & Specs', icon: Ruler },
  { id: 4, label: 'Upload Design Files', icon: Upload },
  { id: 5, label: 'Delivery Address', icon: MapPin },
  { id: 6, label: 'Create Order ID', icon: FileText },
  { id: 7, label: 'Submit to Admin', icon: ClipboardCheck },
];

const emptyItem = () => ({
  category: '',
  name: '',
  quantity: 1,
  unitPrice: '',
  length: '',
  width: '',
  height: '',
  unit: 'feet',
  material: '',
  materialOther: '',
  colour: '',
  finishType: '',
  specifications: '',
});

const emptyCustomer = () => ({
  name: '',
  mobile: '',
  email: '',
  address: '',
  city: '',
  state: 'Tamil Nadu',
  pinCode: '',
});

export default function M01OrderCreatePage() {
  const { id: editOrderId } = useParams();
  const isEditMode = Boolean(editOrderId);
  const navigate = useNavigate();
  const { user } = useAuth();

  const [master, setMaster] = useState(null);
  const [loadingOrder, setLoadingOrder] = useState(isEditMode);
  const [orderMeta, setOrderMeta] = useState(null);

  const [selectedCustomerId, setSelectedCustomerId] = useState(null);
  const [customer, setCustomer] = useState(emptyCustomer());
  const [matchedCustomers, setMatchedCustomers] = useState([]);
  const checkTimerRef = useRef(null);

  const [items, setItems] = useState([emptyItem()]);
  const [sameAsCustomerAddress, setSameAsCustomerAddress] = useState(true);
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryInstructions, setDeliveryInstructions] = useState('');
  const [requiredDeliveryDate, setRequiredDeliveryDate] = useState('');
  const [orderValue, setOrderValue] = useState('');
  const [quotation, setQuotation] = useState(() => ({
    discountPercent: 0,
    taxPercent: 18,
    deliveryCharges: 0,
    advancePercent: 40,
    validUntil: new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10),
    terms: DEFAULT_QUOTATION_TERMS,
  }));

  // Attachments grouped by field name
  const [newFiles, setNewFiles] = useState({
    referenceImages: [],
    designPdf: [],
    measurementDrawings: [],
    otherDocuments: [],
  });
  const [existingAttachments, setExistingAttachments] = useState([]);
  const [removeAttachmentIds, setRemoveAttachmentIds] = useState([]);

  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [successModal, setSuccessModal] = useState(null);

  // Load master dropdowns
  useEffect(() => {
    api
      .get('/masters')
      .then((res) => setMaster(res.data.master))
      .catch(() => setError('Failed to load master dropdown options'));
  }, []);

  // Load existing order when editing Draft or Returned for Correction
  useEffect(() => {
    if (!isEditMode) return;
    setLoadingOrder(true);
    api
      .get(`/orders/${editOrderId}`)
      .then((res) => {
        const o = res.data;
        if (!['Draft', 'Returned for Correction'].includes(o.status)) {
          setError(`Orders in "${o.status}" status cannot be edited.`);
        }
        setOrderMeta(o);
        if (o.customer) {
          setSelectedCustomerId(o.customer._id);
          setCustomer({
            name: o.customer.name || '',
            mobile: o.customer.mobile || '',
            email: o.customer.email || '',
            address: o.customer.address || '',
            city: o.customer.city || '',
            state: o.customer.state || 'Tamil Nadu',
            pinCode: o.customer.pinCode || '',
          });
        }
        if (o.items?.length) {
          setItems(
            o.items.map((it) => ({
              category: it.category || '',
              name: it.name || '',
              quantity: it.quantity ?? 1,
              unitPrice: it.unitPrice ?? '',
              length: it.length ?? '',
              width: it.width ?? '',
              height: it.height ?? '',
              unit: it.unit || 'feet',
              material: it.material || '',
              materialOther: it.materialOther || '',
              colour: it.colour || '',
              finishType: it.finishType || '',
              specifications: it.specifications || '',
            }))
          );
        }
        setSameAsCustomerAddress(Boolean(o.sameAsCustomerAddress));
        setDeliveryAddress(o.deliveryAddress || '');
        setDeliveryInstructions(o.deliveryInstructions || '');
        setRequiredDeliveryDate(
          o.requiredDeliveryDate ? new Date(o.requiredDeliveryDate).toISOString().slice(0, 10) : ''
        );
        setOrderValue(o.orderValue || '');
        if (o.quotation) {
          setQuotation({
            discountPercent: o.quotation.discountPercent ?? 0,
            taxPercent: o.quotation.taxPercent ?? 18,
            deliveryCharges: o.quotation.deliveryCharges ?? 0,
            advancePercent: o.quotation.advancePercent ?? 40,
            validUntil: o.quotation.validUntil
              ? new Date(o.quotation.validUntil).toISOString().slice(0, 10)
              : new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10),
            terms: o.quotation.terms || DEFAULT_QUOTATION_TERMS,
          });
        }
        setExistingAttachments(o.attachments || []);
      })
      .catch((err) => {
        setError(err.response?.data?.message || 'Failed to load order details');
      })
      .finally(() => setLoadingOrder(false));
  }, [editOrderId, isEditMode]);

  useEffect(() => {
    return () => {
      if (checkTimerRef.current) clearTimeout(checkTimerRef.current);
    };
  }, []);

  const scheduleCheckMobile = (mobile) => {
    if (checkTimerRef.current) clearTimeout(checkTimerRef.current);
    if (isEditMode || !/^\d{10}$/.test(mobile)) {
      setMatchedCustomers([]);
      return;
    }
    checkTimerRef.current = setTimeout(async () => {
      try {
        const res = await api.get(`/orders/check-mobile/${mobile}`);
        setMatchedCustomers(res.data.exists ? res.data.customers : []);
      } catch {
        setMatchedCustomers([]);
      }
    }, 350);
  };

  const applyExistingCustomer = (c) => {
    setSelectedCustomerId(c._id);
    setCustomer({
      name: c.name || '',
      mobile: c.mobile || '',
      email: c.email || '',
      address: c.address || '',
      city: c.city || '',
      state: c.state || 'Tamil Nadu',
      pinCode: c.pinCode || '',
    });
    setMatchedCustomers([]);
    setFieldErrors((prev) => {
      const next = { ...prev };
      ['name', 'mobile', 'email', 'address', 'city', 'state', 'pinCode'].forEach((k) => delete next[k]);
      return next;
    });
  };

  const clearExistingCustomer = () => {
    setSelectedCustomerId(null);
  };

  const updateItem = (idx, field, val) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, [field]: val } : it)));
    setFieldErrors((prev) => {
      const key = `item_${idx}_${field}`;
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const addFilesForField = (fieldName, fileList, maxFiles) => {
    const incoming = Array.from(fileList || []);
    if (!incoming.length) return;
    const cat = ATTACHMENT_CATEGORIES.find((c) => c.fieldName === fieldName);
    const valid = [];
    const rejected = [];

    for (const f of incoming) {
      const ext = `.${(f.name.split('.').pop() || '').toLowerCase()}`;
      if (cat?.allowedExt && !cat.allowedExt.includes(ext)) {
        rejected.push(`"${f.name}" has an unsupported format for ${cat.label}`);
      } else if (cat?.maxBytes && f.size > cat.maxBytes) {
        rejected.push(
          `"${f.name}" exceeds the ${Math.round(cat.maxBytes / (1024 * 1024))} MB limit`
        );
      } else {
        valid.push(f);
      }
    }

    if (rejected.length) {
      setError(rejected.join('. '));
    } else {
      setError('');
    }
    if (!valid.length) return;
    setNewFiles((prev) => {
      const merged = [...prev[fieldName], ...valid].slice(0, maxFiles);
      return { ...prev, [fieldName]: merged };
    });
  };

  const removeNewFile = (fieldName, index) => {
    setNewFiles((prev) => ({
      ...prev,
      [fieldName]: prev[fieldName].filter((_, i) => i !== index),
    }));
  };

  const markExistingRemoved = (attId) => {
    setRemoveAttachmentIds((prev) => [...prev, attId]);
  };

  const undoRemoveExisting = (attId) => {
    setRemoveAttachmentIds((prev) => prev.filter((id) => id !== attId));
  };

  const composedCustomerAddress = useMemo(() => {
    const line = [customer.address.trim(), customer.city.trim(), customer.state.trim()]
      .filter(Boolean)
      .join(', ');
    const pin = customer.pinCode.trim();
    if (!line && !pin) return '';
    return pin ? `${line} - ${pin}` : line;
  }, [customer.address, customer.city, customer.state, customer.pinCode]);

  const validateClient = (action) => {
    const isSubmit = action === 'submit';
    const errs = {};

    if (!customer.name.trim() || customer.name.trim().length < 2) {
      errs.name = 'Customer Name must be 2–100 characters';
    }
    if (customer.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email.trim())) {
      errs.email = 'Enter a valid email address';
    }
    if (customer.mobile.trim() && !/^\d{10}$/.test(customer.mobile.trim())) {
      errs.mobile = 'Mobile Number must be 10 digits';
    }
    if (customer.pinCode.trim() && !/^\d{6}$/.test(customer.pinCode.trim())) {
      errs.pinCode = 'PIN Code must be 6 digits';
    }

    if (isSubmit) {
      if (!/^\d{10}$/.test(customer.mobile.trim())) errs.mobile = '10-digit mobile number is required';
      if (customer.address.trim().length < 10) errs.address = 'Address must be at least 10 characters';
      if (customer.city.trim().length < 2) errs.city = 'City is required';
      if (!customer.state.trim()) errs.state = 'State is required';
      if (!/^\d{6}$/.test(customer.pinCode.trim())) errs.pinCode = '6-digit PIN Code is required';

      if (!items.length) {
        errs.items = 'Add at least one furniture item';
      }
      items.forEach((it, idx) => {
        if (!it.category) errs[`item_${idx}_category`] = 'Required';
        if (!it.name.trim() || it.name.trim().length < 2) errs[`item_${idx}_name`] = 'Required (min 2 chars)';
        if (!it.material) errs[`item_${idx}_material`] = 'Required';
        if (it.material === 'Other' && !it.materialOther.trim()) {
          errs[`item_${idx}_materialOther`] = 'Specify material name';
        }
        const qty = Number(it.quantity);
        if (!Number.isFinite(qty) || qty < 1 || qty > 9999) {
          errs[`item_${idx}_quantity`] = '1–9999';
        }
        ['length', 'width', 'height'].forEach((dim) => {
          if (it[dim] !== '' && (Number(it[dim]) <= 0 || Number.isNaN(Number(it[dim])))) {
            errs[`item_${idx}_${dim}`] = 'Must be > 0';
          }
        });
        if ((it.length !== '' || it.width !== '' || it.height !== '') && !it.unit) {
          errs[`item_${idx}_unit`] = 'Select unit';
        }
      });

      const finalAddr = sameAsCustomerAddress ? composedCustomerAddress : deliveryAddress.trim();
      if (finalAddr.length < 10) {
        errs.deliveryAddress = 'Delivery Address must be at least 10 characters';
      }

      if (requiredDeliveryDate) {
        const reqDate = new Date(requiredDeliveryDate);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        if (reqDate < today) {
          errs.requiredDeliveryDate = 'Must be today or later';
        }
      }
    }

    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const completedSteps = useMemo(() => {
    const done = new Set();
    if (customer.name.trim().length >= 2 && /^\d{10}$/.test(customer.mobile) && customer.address.trim().length >= 10) {
      done.add(1);
    }
    if (items.length > 0 && items.every((i) => i.category && i.name.trim().length >= 2 && i.material)) {
      done.add(2);
    }
    if (items.some((i) => i.length || i.width || i.height || i.colour || i.finishType || i.specifications)) {
      done.add(3);
    }
    const activeExisting = existingAttachments.filter((a) => !removeAttachmentIds.includes(a._id));
    const totalNew = Object.values(newFiles).reduce((sum, arr) => sum + arr.length, 0);
    if (activeExisting.length + totalNew > 0) done.add(4);
    const addr = sameAsCustomerAddress ? composedCustomerAddress : deliveryAddress.trim();
    if (addr.length >= 10) done.add(5);
    return done;
  }, [
    customer,
    items,
    existingAttachments,
    removeAttachmentIds,
    newFiles,
    sameAsCustomerAddress,
    composedCustomerAddress,
    deliveryAddress,
  ]);

  const handleSubmit = async (action) => {
    setError('');
    if (!validateClient(action)) {
      setError('Please fix the highlighted fields before continuing.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      const payload = {
        ...(!isEditMode && selectedCustomerId ? { customerId: selectedCustomerId } : {}),
        customer,
        items: items.map((it) => ({
          ...it,
          quantity: Number(it.quantity) || 1,
          unitPrice: it.unitPrice !== '' ? Number(it.unitPrice) || 0 : 0,
          length: it.length !== '' ? Number(it.length) : undefined,
          width: it.width !== '' ? Number(it.width) : undefined,
          height: it.height !== '' ? Number(it.height) : undefined,
        })),
        sameAsCustomerAddress,
        deliveryAddress: sameAsCustomerAddress ? composedCustomerAddress : deliveryAddress.trim(),
        deliveryInstructions: deliveryInstructions.trim(),
        requiredDeliveryDate: requiredDeliveryDate || undefined,
        orderValue: Number(orderValue) || 0,
        quotation: {
          discountPercent: Number(quotation.discountPercent) || 0,
          taxPercent: Number(quotation.taxPercent) || 0,
          deliveryCharges: Number(quotation.deliveryCharges) || 0,
          advancePercent: Number(quotation.advancePercent) || 40,
          validUntil: quotation.validUntil || undefined,
          terms: quotation.terms,
        },
        ...(isEditMode && removeAttachmentIds.length ? { removeAttachmentIds } : {}),
        action,
      };
      formData.append('data', JSON.stringify(payload));
      ATTACHMENT_CATEGORIES.forEach(({ fieldName }) => {
        for (const f of newFiles[fieldName]) {
          formData.append(fieldName, f);
        }
      });

      const res = isEditMode
        ? await api.put(`/orders/${editOrderId}`, formData)
        : await api.post('/orders', formData);

      setSuccessModal({
        action,
        order: res.data,
      });
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to save order');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSubmitting(false);
    }
  };

  const latestReturnNote = useMemo(() => {
    if (!orderMeta?.approvalHistory?.length) return null;
    const returns = orderMeta.approvalHistory.filter((h) => h.decision === 'Return for Correction');
    return returns.length ? returns[returns.length - 1] : null;
  }, [orderMeta]);

  const inputClass = (errKey) =>
    `input-field ${fieldErrors[errKey] ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-200' : ''}`;

  const resetForm = () => {
    setSuccessModal(null);
    setSelectedCustomerId(null);
    setCustomer(emptyCustomer());
    setMatchedCustomers([]);
    setItems([emptyItem()]);
    setSameAsCustomerAddress(true);
    setDeliveryAddress('');
    setDeliveryInstructions('');
    setRequiredDeliveryDate('');
    setOrderValue('');
    setNewFiles({
      referenceImages: [],
      designPdf: [],
      measurementDrawings: [],
      otherDocuments: [],
    });
    setFieldErrors({});
    setError('');
  };

  if (loadingOrder) {
    return <div className="p-8 text-center text-sm text-slate-500">Loading order...</div>;
  }

  const readOnlyBlocked = isEditMode && orderMeta && !['Draft', 'Returned for Correction'].includes(orderMeta.status);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-woodcraft-green">
            Module 01 • Sales Executive
          </span>
          <h1 className="text-xl font-extrabold text-woodcraft-navy">
            {isEditMode
              ? `Edit Order ${orderMeta?.orderId || '(Draft)'}`
              : 'Client & Order Registration'}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          {orderMeta && <StatusBadge status={orderMeta.status} />}
          <Link to="/app/orders" className="btn-secondary text-xs">
            Back to Orders
          </Link>
        </div>
      </div>

      {orderMeta && (
        <ProjectTrackingBar order={orderMeta} job={orderMeta.jobSummary} />
      )}

      {/* 7-Step Workflow Progress Bar (matches Reference Diagram) */}
      <div className="card overflow-x-auto p-4">
        <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">
          Order Creation Workflow (7 Steps)
        </p>
        <div className="flex min-w-[680px] items-center justify-between gap-1">
          {WORKFLOW_STEPS.map((step, i) => {
            const Icon = step.icon;
            const isDone = completedSteps.has(step.id);
            return (
              <div key={step.id} className="flex flex-1 items-center">
                <div className="flex flex-col items-center text-center">
                  <div
                    className={`flex h-9 w-9 items-center justify-center rounded-full border-2 transition ${
                      isDone
                        ? 'border-woodcraft-green bg-woodcraft-green text-white'
                        : 'border-slate-200 bg-woodcraft-surface text-woodcraft-navy'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <span className="mt-1.5 text-[10px] font-semibold leading-tight text-slate-700">
                    {step.id}. {step.label}
                  </span>
                </div>
                {i < WORKFLOW_STEPS.length - 1 && (
                  <div
                    className={`mx-1 mb-5 h-0.5 flex-1 ${
                      isDone ? 'bg-woodcraft-green' : 'bg-slate-200'
                    }`}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Admin Return Remarks Banner */}
      {isEditMode && orderMeta?.status === 'Returned for Correction' && latestReturnNote && (
        <div className="flex items-start gap-3 rounded-xl border border-purple-200 bg-purple-50 p-4 text-xs text-purple-900">
          <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-purple-700" />
          <div>
            <p className="font-bold">Admin Returned This Order for Correction</p>
            <p className="mt-1">{latestReturnNote.remarks}</p>
            <p className="mt-1 text-[11px] text-purple-700">
              Returned by {latestReturnNote.decidedBy?.name || 'Admin'} on{' '}
              {new Date(latestReturnNote.decidedAt).toLocaleString()}
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          <AlertCircle className="h-4 w-4 flex-shrink-0" />
          {error}
        </div>
      )}

      {/* Section 1: Client Information */}
      <div className="card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
          <h2 className="text-sm font-bold text-woodcraft-navy">1. Client Information</h2>
          {selectedCustomerId && !isEditMode && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-0.5 text-[11px] font-semibold text-emerald-800">
              <UserCheck className="h-3.5 w-3.5" />
              Linked to existing customer record
              <button
                type="button"
                onClick={clearExistingCustomer}
                className="ml-1 text-emerald-700 hover:text-rose-600"
                title="Create a new customer record instead"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="label-text">Customer Name *</label>
            <input
              type="text"
              disabled={readOnlyBlocked}
              className={inputClass('name')}
              value={customer.name}
              onChange={(e) => {
                setCustomer({ ...customer, name: e.target.value });
                setFieldErrors((p) => ({ ...p, name: undefined }));
              }}
              placeholder="2–100 characters"
            />
            {fieldErrors.name && <p className="mt-1 text-[11px] text-rose-600">{fieldErrors.name}</p>}
          </div>
          <div>
            <label className="label-text">Mobile Number (10 digits) *</label>
            <input
              type="tel"
              maxLength={10}
              disabled={readOnlyBlocked}
              className={inputClass('mobile')}
              value={customer.mobile}
              onChange={(e) => {
                const v = e.target.value.replace(/\D/g, '');
                setCustomer({ ...customer, mobile: v });
                setFieldErrors((p) => ({ ...p, mobile: undefined }));
                scheduleCheckMobile(v);
              }}
              placeholder="9876543210"
            />
            {fieldErrors.mobile && <p className="mt-1 text-[11px] text-rose-600">{fieldErrors.mobile}</p>}
          </div>
          <div>
            <label className="label-text">Email Address</label>
            <input
              type="email"
              disabled={readOnlyBlocked}
              className={inputClass('email')}
              value={customer.email}
              onChange={(e) => {
                setCustomer({ ...customer, email: e.target.value });
                setFieldErrors((p) => ({ ...p, email: undefined }));
              }}
              placeholder="customer@example.com"
            />
            {fieldErrors.email && <p className="mt-1 text-[11px] text-rose-600">{fieldErrors.email}</p>}
          </div>
        </div>

        {/* Duplicate Customer Reuse Banner */}
        {matchedCustomers.length > 0 && !selectedCustomerId && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs">
            <p className="font-semibold text-amber-900">
              Existing customer(s) found with mobile {customer.mobile}:
            </p>
            <div className="mt-2 space-y-1.5">
              {matchedCustomers.map((c) => (
                <div
                  key={c._id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 shadow-sm"
                >
                  <div>
                    <span className="font-bold text-slate-800">{c.name}</span>
                    <span className="ml-2 text-[11px] text-slate-500">
                      {[c.address, c.city, c.state].filter(Boolean).join(', ')}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => applyExistingCustomer(c)}
                    className="rounded-md bg-woodcraft-green px-2.5 py-1 text-[11px] font-semibold text-white hover:opacity-90"
                  >
                    Use Existing Customer
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div>
          <label className="label-text">Customer Address *</label>
          <textarea
            rows={2}
            disabled={readOnlyBlocked}
            className={inputClass('address')}
            value={customer.address}
            onChange={(e) => {
              setCustomer({ ...customer, address: e.target.value });
              setFieldErrors((p) => ({ ...p, address: undefined }));
            }}
            placeholder="Door/Building, Street, Area, Landmark (10–500 chars)"
          />
          {fieldErrors.address && <p className="mt-1 text-[11px] text-rose-600">{fieldErrors.address}</p>}
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="label-text">City *</label>
            <input
              type="text"
              disabled={readOnlyBlocked}
              className={inputClass('city')}
              value={customer.city}
              onChange={(e) => {
                setCustomer({ ...customer, city: e.target.value });
                setFieldErrors((p) => ({ ...p, city: undefined }));
              }}
            />
            {fieldErrors.city && <p className="mt-1 text-[11px] text-rose-600">{fieldErrors.city}</p>}
          </div>
          <div>
            <label className="label-text">State *</label>
            <select
              disabled={readOnlyBlocked}
              className={inputClass('state')}
              value={customer.state}
              onChange={(e) => {
                setCustomer({ ...customer, state: e.target.value });
                setFieldErrors((p) => ({ ...p, state: undefined }));
              }}
            >
              {(master?.states || ['Tamil Nadu']).map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            {fieldErrors.state && <p className="mt-1 text-[11px] text-rose-600">{fieldErrors.state}</p>}
          </div>
          <div>
            <label className="label-text">PIN Code (6 digits) *</label>
            <input
              type="text"
              maxLength={6}
              disabled={readOnlyBlocked}
              className={inputClass('pinCode')}
              value={customer.pinCode}
              onChange={(e) => {
                setCustomer({ ...customer, pinCode: e.target.value.replace(/\D/g, '') });
                setFieldErrors((p) => ({ ...p, pinCode: undefined }));
              }}
              placeholder="600001"
            />
            {fieldErrors.pinCode && <p className="mt-1 text-[11px] text-rose-600">{fieldErrors.pinCode}</p>}
          </div>
        </div>
      </div>

      {/* Section 2: Furniture Requirements & Measurements */}
      <div className="card space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <h2 className="text-sm font-bold text-woodcraft-navy">
            2. Furniture Requirements, Measurements &amp; Specifications
          </h2>
          {!readOnlyBlocked && (
            <button
              type="button"
              onClick={() => setItems([...items, emptyItem()])}
              className="btn-secondary py-1 text-xs"
            >
              <Plus className="h-3.5 w-3.5" /> Add Item
            </button>
          )}
        </div>

        {fieldErrors.items && <p className="text-xs text-rose-600">{fieldErrors.items}</p>}

        {items.map((item, idx) => (
          <div key={idx} className="space-y-3 rounded-xl border border-slate-200 bg-woodcraft-surface p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-woodcraft-navy">Furniture Item #{idx + 1}</span>
              {!readOnlyBlocked && items.length > 1 && (
                <button
                  type="button"
                  onClick={() => setItems(items.filter((_, i) => i !== idx))}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-600 hover:text-rose-800"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Remove
                </button>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-5">
              <div>
                <label className="label-text">Furniture Category *</label>
                <select
                  disabled={readOnlyBlocked}
                  className={inputClass(`item_${idx}_category`)}
                  value={item.category}
                  onChange={(e) => updateItem(idx, 'category', e.target.value)}
                >
                  <option value="">Select category</option>
                  {(master?.furnitureCategories || []).map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                {fieldErrors[`item_${idx}_category`] && (
                  <p className="mt-1 text-[11px] text-rose-600">{fieldErrors[`item_${idx}_category`]}</p>
                )}
              </div>
              <div className="sm:col-span-2">
                <label className="label-text">Furniture Name / Type *</label>
                <input
                  type="text"
                  disabled={readOnlyBlocked}
                  className={inputClass(`item_${idx}_name`)}
                  value={item.name}
                  onChange={(e) => updateItem(idx, 'name', e.target.value)}
                  placeholder="e.g., L-Shape Teak Sofa"
                />
                {fieldErrors[`item_${idx}_name`] && (
                  <p className="mt-1 text-[11px] text-rose-600">{fieldErrors[`item_${idx}_name`]}</p>
                )}
              </div>
              <div>
                <label className="label-text">Quantity *</label>
                <input
                  type="number"
                  min={1}
                  max={9999}
                  disabled={readOnlyBlocked}
                  className={inputClass(`item_${idx}_quantity`)}
                  value={item.quantity}
                  onChange={(e) => updateItem(idx, 'quantity', e.target.value)}
                />
                {fieldErrors[`item_${idx}_quantity`] && (
                  <p className="mt-1 text-[11px] text-rose-600">{fieldErrors[`item_${idx}_quantity`]}</p>
                )}
              </div>
              <div>
                <label className="label-text">Unit Price (₹)</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  disabled={readOnlyBlocked}
                  className="input-field"
                  value={item.unitPrice}
                  onChange={(e) => updateItem(idx, 'unitPrice', e.target.value)}
                  placeholder="e.g., 45000"
                />
                {Number(item.unitPrice) > 0 && (
                  <p className="mt-1 text-[10px] font-semibold text-emerald-700">
                    Line: ₹{((Number(item.quantity) || 1) * (Number(item.unitPrice) || 0)).toLocaleString('en-IN')}
                  </p>
                )}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-4">
              <div>
                <label className="label-text">Length</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  disabled={readOnlyBlocked}
                  className={inputClass(`item_${idx}_length`)}
                  value={item.length}
                  onChange={(e) => updateItem(idx, 'length', e.target.value)}
                  placeholder="L"
                />
                {fieldErrors[`item_${idx}_length`] && (
                  <p className="mt-1 text-[11px] text-rose-600">{fieldErrors[`item_${idx}_length`]}</p>
                )}
              </div>
              <div>
                <label className="label-text">Width</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  disabled={readOnlyBlocked}
                  className={inputClass(`item_${idx}_width`)}
                  value={item.width}
                  onChange={(e) => updateItem(idx, 'width', e.target.value)}
                  placeholder="W"
                />
                {fieldErrors[`item_${idx}_width`] && (
                  <p className="mt-1 text-[11px] text-rose-600">{fieldErrors[`item_${idx}_width`]}</p>
                )}
              </div>
              <div>
                <label className="label-text">Height</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  disabled={readOnlyBlocked}
                  className={inputClass(`item_${idx}_height`)}
                  value={item.height}
                  onChange={(e) => updateItem(idx, 'height', e.target.value)}
                  placeholder="H"
                />
                {fieldErrors[`item_${idx}_height`] && (
                  <p className="mt-1 text-[11px] text-rose-600">{fieldErrors[`item_${idx}_height`]}</p>
                )}
              </div>
              <div>
                <label className="label-text">Measurement Unit</label>
                <select
                  disabled={readOnlyBlocked}
                  className={inputClass(`item_${idx}_unit`)}
                  value={item.unit}
                  onChange={(e) => updateItem(idx, 'unit', e.target.value)}
                >
                  {(master?.units || ['mm', 'cm', 'inch', 'feet']).map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
                {fieldErrors[`item_${idx}_unit`] && (
                  <p className="mt-1 text-[11px] text-rose-600">{fieldErrors[`item_${idx}_unit`]}</p>
                )}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="label-text">Material *</label>
                <select
                  disabled={readOnlyBlocked}
                  className={inputClass(`item_${idx}_material`)}
                  value={item.material}
                  onChange={(e) => updateItem(idx, 'material', e.target.value)}
                >
                  <option value="">Select material</option>
                  {(master?.materials || []).map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
                {fieldErrors[`item_${idx}_material`] && (
                  <p className="mt-1 text-[11px] text-rose-600">{fieldErrors[`item_${idx}_material`]}</p>
                )}
              </div>
              <div>
                <label className="label-text">Colour</label>
                <input
                  type="text"
                  disabled={readOnlyBlocked}
                  className="input-field"
                  value={item.colour}
                  onChange={(e) => updateItem(idx, 'colour', e.target.value)}
                  placeholder="e.g., Warm Walnut Brown"
                />
              </div>
              <div>
                <label className="label-text">Finishing</label>
                <select
                  disabled={readOnlyBlocked}
                  className="input-field"
                  value={item.finishType}
                  onChange={(e) => updateItem(idx, 'finishType', e.target.value)}
                >
                  <option value="">Select finish</option>
                  {(master?.finishes || []).map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
              </div>
            </div>

            {item.material === 'Other' && (
              <div>
                <label className="label-text">Specify Other Material *</label>
                <input
                  type="text"
                  disabled={readOnlyBlocked}
                  className={inputClass(`item_${idx}_materialOther`)}
                  value={item.materialOther}
                  onChange={(e) => updateItem(idx, 'materialOther', e.target.value)}
                  placeholder="Enter exact wood / material name"
                />
                {fieldErrors[`item_${idx}_materialOther`] && (
                  <p className="mt-1 text-[11px] text-rose-600">{fieldErrors[`item_${idx}_materialOther`]}</p>
                )}
              </div>
            )}

            <div>
              <label className="label-text">Additional Specifications</label>
              <textarea
                rows={2}
                maxLength={1000}
                disabled={readOnlyBlocked}
                className="input-field"
                value={item.specifications}
                onChange={(e) => updateItem(idx, 'specifications', e.target.value)}
                placeholder="Cushion type, hinges, drawer compartments, carving details, special instructions..."
              />
            </div>
          </div>
        ))}
      </div>

      {/* Section 3: Input Documents & Section 4: Delivery Information */}
      <div className="grid gap-6 md:grid-cols-2">
        <div className="card space-y-4">
          <h2 className="border-b border-slate-100 pb-2 text-sm font-bold text-woodcraft-navy">
            3. Reference Images <span className="font-normal text-slate-400">(Optional)</span>
          </h2>

          {ATTACHMENT_CATEGORIES.filter((cat) => cat.kind === 'reference_image').map((cat) => {
            const existingForCat = existingAttachments.filter((a) => a.kind === cat.kind);
            const pendingFiles = newFiles[cat.fieldName] || [];
            return (
              <div key={cat.kind} className="space-y-1.5">
                <label className="label-text">
                  {cat.label}{' '}
                  <span className="font-normal text-slate-400">(Optional — {cat.hint})</span>
                </label>
                {!readOnlyBlocked && (
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-xs text-slate-600 transition hover:border-woodcraft-green hover:bg-emerald-50/40">
                    <Upload className="h-4 w-4 text-woodcraft-green" />
                    <span>
                      {pendingFiles.length
                        ? `${pendingFiles.length} new file(s) selected — click to add more`
                        : `Upload ${cat.label}`}
                    </span>
                    <input
                      type="file"
                      accept={cat.accept}
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        addFilesForField(cat.fieldName, e.target.files, cat.maxFiles);
                        e.target.value = '';
                      }}
                    />
                  </label>
                )}

                {/* Existing uploaded files (edit mode) */}
                {existingForCat.map((att) => {
                  const marked = removeAttachmentIds.includes(att._id);
                  return (
                    <div
                      key={att._id}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                        marked
                          ? 'border-rose-200 bg-rose-50 text-rose-500 line-through'
                          : 'border-slate-200 bg-white text-slate-700'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => openOrderAttachment(editOrderId, att)}
                        className="flex min-w-0 items-center gap-2 truncate text-left font-medium hover:text-woodcraft-green"
                      >
                        {isImageAttachment(att) && isCloudinaryUrl(att) ? (
                          <img
                            src={att.path}
                            alt={att.originalName}
                            className="h-8 w-8 flex-shrink-0 rounded object-cover"
                          />
                        ) : (
                          <FileText className="h-3.5 w-3.5 flex-shrink-0 text-woodcraft-green" />
                        )}
                        <span className="truncate">{att.originalName}</span>
                        <span className="text-slate-400">
                          (v{att.version || 1} • {formatFileSize(att.size)}
                          {isCloudinaryUrl(att) ? ' • Cloud' : ''})
                        </span>
                      </button>
                      {!readOnlyBlocked && (
                        <button
                          type="button"
                          onClick={() =>
                            marked ? undoRemoveExisting(att._id) : markExistingRemoved(att._id)
                          }
                          className="flex-shrink-0 font-semibold text-rose-600 hover:underline"
                        >
                          {marked ? 'Undo' : 'Remove'}
                        </button>
                      )}
                    </div>
                  );
                })}

                {/* Newly selected files */}
                {pendingFiles.map((f, idx) => (
                  <div
                    key={`${f.name}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/50 px-2.5 py-1.5 text-[11px] text-slate-700"
                  >
                    <div className="flex min-w-0 items-center gap-1.5 truncate">
                      {f.type?.startsWith('image/') ? (
                        <ImageIcon className="h-3.5 w-3.5 flex-shrink-0 text-woodcraft-green" />
                      ) : (
                        <FileText className="h-3.5 w-3.5 flex-shrink-0 text-woodcraft-green" />
                      )}
                      <span className="truncate font-medium">{f.name}</span>
                      <span className="text-slate-400">({formatFileSize(f.size)})</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeNewFile(cat.fieldName, idx)}
                      className="flex-shrink-0 text-rose-600 hover:text-rose-800"
                      title="Remove file"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            );
          })}
          <p className="text-[11px] text-slate-400">
            Uploading a reference image is optional — you can save or submit the order without any image.
          </p>
        </div>

        <div className="card space-y-4">
          <h2 className="border-b border-slate-100 pb-2 text-sm font-bold text-woodcraft-navy">
            4. Delivery Information &amp; Quotation
          </h2>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              disabled={readOnlyBlocked}
              checked={sameAsCustomerAddress}
              onChange={(e) => {
                setSameAsCustomerAddress(e.target.checked);
                setFieldErrors((p) => ({ ...p, deliveryAddress: undefined }));
              }}
              className="rounded border-slate-300 text-woodcraft-green"
            />
            Delivery Address same as Customer Address
          </label>

          {sameAsCustomerAddress ? (
            <div className="rounded-lg border border-slate-200 bg-woodcraft-surface p-3 text-xs text-slate-600">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Delivery Address Preview
              </p>
              <p className="mt-1">
                {composedCustomerAddress || 'Enter customer address, city, state, and PIN above.'}
              </p>
              {fieldErrors.deliveryAddress && (
                <p className="mt-1 text-[11px] text-rose-600">{fieldErrors.deliveryAddress}</p>
              )}
            </div>
          ) : (
            <div>
              <label className="label-text">Delivery Address *</label>
              <textarea
                rows={2}
                disabled={readOnlyBlocked}
                className={inputClass('deliveryAddress')}
                value={deliveryAddress}
                onChange={(e) => {
                  setDeliveryAddress(e.target.value);
                  setFieldErrors((p) => ({ ...p, deliveryAddress: undefined }));
                }}
                placeholder="Complete delivery site address (10–500 chars)"
              />
              {fieldErrors.deliveryAddress && (
                <p className="mt-1 text-[11px] text-rose-600">{fieldErrors.deliveryAddress}</p>
              )}
            </div>
          )}

          <div>
            <label className="label-text">Delivery Instructions</label>
            <textarea
              rows={2}
              maxLength={500}
              disabled={readOnlyBlocked}
              className="input-field"
              value={deliveryInstructions}
              onChange={(e) => setDeliveryInstructions(e.target.value)}
              placeholder="Floor number, elevator availability, gate pass, contact person, preferred timing..."
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label-text">Required Delivery Date</label>
              <input
                type="date"
                disabled={readOnlyBlocked}
                className={inputClass('requiredDeliveryDate')}
                value={requiredDeliveryDate}
                onChange={(e) => {
                  setRequiredDeliveryDate(e.target.value);
                  setFieldErrors((p) => ({ ...p, requiredDeliveryDate: undefined }));
                }}
              />
              {fieldErrors.requiredDeliveryDate && (
                <p className="mt-1 text-[11px] text-rose-600">{fieldErrors.requiredDeliveryDate}</p>
              )}
            </div>
            <div>
              <label className="label-text">Estimated Order Value (₹)</label>
              <input
                type="number"
                min={0}
                disabled={readOnlyBlocked}
                className="input-field"
                value={orderValue}
                onChange={(e) => setOrderValue(e.target.value)}
                placeholder="e.g., 125000"
              />
            </div>
          </div>

          {/* Client Product Price Quotation Builder & PDF */}
          {(() => {
            const qTotals = computeQuotationTotals({
              items,
              discountPercent: quotation.discountPercent,
              taxPercent: quotation.taxPercent,
              deliveryCharges: quotation.deliveryCharges,
              advancePercent: quotation.advancePercent,
              fallbackOrderValue: orderValue,
            });
            const handleOpenQuotation = () => {
              openQuotationPdf({
                quotationNumber: orderMeta?.quotation?.quotationNumber,
                orderId: orderMeta?.orderId,
                issuedAt: orderMeta?.quotation?.issuedAt || new Date(),
                validUntil: quotation.validUntil,
                customer,
                deliveryAddress: sameAsCustomerAddress ? composedCustomerAddress : deliveryAddress.trim(),
                requiredDeliveryDate,
                items,
                discountPercent: quotation.discountPercent,
                taxPercent: quotation.taxPercent,
                deliveryCharges: quotation.deliveryCharges,
                advancePercent: quotation.advancePercent,
                fallbackOrderValue: orderValue,
                terms: quotation.terms,
                preparedBy: user?.name || 'Sales Executive',
              });
            };
            return (
              <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-extrabold text-woodcraft-navy">
                      Client Price Quotation (PDF)
                    </h3>
                    <p className="text-[10px] text-slate-500">
                      {orderMeta?.quotation?.quotationNumber
                        ? `Quotation No: ${orderMeta.quotation.quotationNumber}`
                        : 'Set optional Discount / GST / Delivery charges & print PDF anytime'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleOpenQuotation}
                    className="btn-navy py-1.5 px-3 text-xs"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Generate Quotation PDF
                  </button>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-5">
                  <div>
                    <label className="label-text text-[10px]">Discount %</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.5"
                      disabled={readOnlyBlocked}
                      className="input-field py-1.5 text-xs"
                      value={quotation.discountPercent}
                      onChange={(e) =>
                        setQuotation((p) => ({ ...p, discountPercent: e.target.value }))
                      }
                    />
                  </div>
                  <div>
                    <label className="label-text text-[10px]">GST / Tax %</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.5"
                      disabled={readOnlyBlocked}
                      className="input-field py-1.5 text-xs"
                      value={quotation.taxPercent}
                      onChange={(e) =>
                        setQuotation((p) => ({ ...p, taxPercent: e.target.value }))
                      }
                    />
                  </div>
                  <div>
                    <label className="label-text text-[10px]">Delivery (₹)</label>
                    <input
                      type="number"
                      min={0}
                      disabled={readOnlyBlocked}
                      className="input-field py-1.5 text-xs"
                      value={quotation.deliveryCharges}
                      onChange={(e) =>
                        setQuotation((p) => ({ ...p, deliveryCharges: e.target.value }))
                      }
                    />
                  </div>
                  <div>
                    <label className="label-text text-[10px]">Advance %</label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      disabled={readOnlyBlocked}
                      className="input-field py-1.5 text-xs"
                      value={quotation.advancePercent}
                      onChange={(e) =>
                        setQuotation((p) => ({ ...p, advancePercent: e.target.value }))
                      }
                    />
                  </div>
                  <div>
                    <label className="label-text text-[10px]">Valid Until</label>
                    <input
                      type="date"
                      disabled={readOnlyBlocked}
                      className="input-field py-1.5 text-xs"
                      value={quotation.validUntil}
                      onChange={(e) =>
                        setQuotation((p) => ({ ...p, validUntil: e.target.value }))
                      }
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-100 bg-white px-3 py-2 text-xs">
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-600">
                    <span>
                      Subtotal:{' '}
                      <strong className="text-woodcraft-navy">
                        ₹{qTotals.subtotal.toLocaleString('en-IN')}
                      </strong>
                    </span>
                    {qTotals.discountAmount > 0 && (
                      <span>
                        Discount:{' '}
                        <strong className="text-rose-600">
                          -₹{qTotals.discountAmount.toLocaleString('en-IN')}
                        </strong>
                      </span>
                    )}
                    <span>
                      GST ({qTotals.taxPercent}%):{' '}
                      <strong>₹{qTotals.taxAmount.toLocaleString('en-IN')}</strong>
                    </span>
                    <span>
                      Grand Total:{' '}
                      <strong className="text-emerald-700">
                        ₹{qTotals.grandTotal.toLocaleString('en-IN')}
                      </strong>
                    </span>
                  </div>
                  {!readOnlyBlocked && qTotals.grandTotal > 0 && (
                    <button
                      type="button"
                      onClick={() => setOrderValue(String(qTotals.grandTotal))}
                      className="text-[11px] font-bold text-woodcraft-green hover:underline"
                    >
                      Apply Total to Order Value
                    </button>
                  )}
                </div>

                <div>
                  <label className="label-text text-[10px]">Quotation Terms &amp; Conditions</label>
                  <textarea
                    rows={2}
                    maxLength={1500}
                    disabled={readOnlyBlocked}
                    className="input-field py-1.5 text-xs"
                    value={quotation.terms}
                    onChange={(e) => setQuotation((p) => ({ ...p, terms: e.target.value }))}
                  />
                </div>
              </div>
            );
          })()}
        </div>
      </div>

      {/* Actions */}
      {!readOnlyBlocked && (
        <div className="flex flex-wrap justify-end gap-3">
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleSubmit('draft')}
            className="btn-secondary"
          >
            {submitting ? 'Saving...' : 'Save as Draft'}
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => handleSubmit('submit')}
            className="btn-primary px-6"
          >
            <CheckCircle2 className="h-4 w-4" />
            {submitting
              ? 'Submitting...'
              : orderMeta?.status === 'Returned for Correction'
                ? 'Resubmit to Admin for Approval'
                : 'Submit Order to Admin'}
          </button>
        </div>
      )}

      {/* Confirmation Modal */}
      {successModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-100 text-woodcraft-green">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-woodcraft-navy">
                  {successModal.action === 'submit'
                    ? 'Order Submitted to Admin!'
                    : 'Order Saved as Draft!'}
                </h3>
                <p className="text-xs text-slate-500">
                  {successModal.order.orderId
                    ? `Order ID: ${successModal.order.orderId}`
                    : 'You can complete and submit this draft anytime.'}
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-woodcraft-surface p-3 text-xs text-slate-700">
              <p>
                <span className="font-semibold">Customer:</span>{' '}
                {successModal.order.customer?.name}
              </p>
              <p className="mt-1 flex items-center gap-2">
                <span className="font-semibold">Status:</span>
                <StatusBadge status={successModal.order.status} />
              </p>
              <p className="mt-1">
                <span className="font-semibold">Items:</span> {successModal.order.items?.length || 0} |{' '}
                <span className="font-semibold">Documents:</span>{' '}
                {successModal.order.attachments?.length || 0}
              </p>
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const o = successModal.order;
                  openQuotationPdf({
                    quotationNumber: o.quotation?.quotationNumber,
                    orderId: o.orderId,
                    issuedAt: o.quotation?.issuedAt || o.createdAt,
                    validUntil: o.quotation?.validUntil,
                    customer: o.customer || {},
                    deliveryAddress: o.deliveryAddress,
                    requiredDeliveryDate: o.requiredDeliveryDate,
                    items: o.items || [],
                    discountPercent: o.quotation?.discountPercent ?? 0,
                    taxPercent: o.quotation?.taxPercent ?? 18,
                    deliveryCharges: o.quotation?.deliveryCharges ?? 0,
                    advancePercent: o.quotation?.advancePercent ?? o.requiredAdvancePercent ?? 40,
                    fallbackOrderValue: o.orderValue || 0,
                    terms: o.quotation?.terms || undefined,
                    preparedBy: o.createdBy?.name || user?.name || 'Sales Executive',
                  });
                }}
                className="btn-navy text-xs"
              >
                <Printer className="h-3.5 w-3.5" />
                Quotation PDF
              </button>
              {!isEditMode && (
                <button type="button" onClick={resetForm} className="btn-secondary text-xs">
                  Create Another Order
                </button>
              )}
              <button
                type="button"
                onClick={() => navigate(`/app/orders/${successModal.order._id}`)}
                className="btn-secondary text-xs"
              >
                View Order Details
              </button>
              <button
                type="button"
                onClick={() => navigate('/app/orders')}
                className="btn-primary text-xs"
              >
                Go to All Orders
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
