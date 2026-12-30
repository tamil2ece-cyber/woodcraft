import express from 'express';
import path from 'path';
import fs from 'fs';
import Customer from '../models/Customer.js';
import Order from '../models/Order.js';
import Job from '../models/Job.js';
import Payment from '../models/Payment.js';
import { authenticate, authorizeRoles } from '../middleware/auth.js';
import {
  ORDER_UPLOAD_FIELDS,
  UPLOADS_DIR,
  cleanupUploadedFiles,
  orderUploadMiddleware,
  removeStoredFile,
  saveBufferLocally,
  validateUploadedFiles,
} from '../middleware/upload.js';
import { generateOrderId, generateQuotationNumber } from '../utils/idGenerator.js';
import { createNotification } from '../utils/notify.js';
import {
  deleteFromCloudinary,
  isCloudinaryConfigured,
  uploadFileToCloudinary,
} from '../config/cloudinary.js';

const router = express.Router();

const FIELD_META = {
  referenceImages: { kind: 'reference_image', folder: 'woodcraft/orders/reference-images' },
  designPdf: { kind: 'design_pdf', folder: 'woodcraft/orders/design-pdfs' },
  measurementDrawings: { kind: 'measurement_drawing', folder: 'woodcraft/orders/measurement-drawings' },
  otherDocuments: { kind: 'other', folder: 'woodcraft/orders/other-documents' },
};

let warnedLocalFallback = false;

async function storeOrderFiles(filesByField = {}, userId, version = 1) {
  const useCloud = isCloudinaryConfigured();
  if (!useCloud && Object.values(filesByField).some((arr) => arr?.length) && !warnedLocalFallback) {
    console.warn(
      '[WoodCraft] Cloudinary credentials missing in server/.env — storing order documents locally in /uploads.'
    );
    warnedLocalFallback = true;
  }

  const stored = [];
  try {
    for (const [fieldName, meta] of Object.entries(FIELD_META)) {
      const files = filesByField[fieldName] || [];
      for (const f of files) {
        if (useCloud) {
          const uploaded = await uploadFileToCloudinary(f, meta.folder);
          stored.push({
            kind: meta.kind,
            originalName: f.originalname,
            filename: uploaded.publicId,
            path: uploaded.url,
            storageProvider: 'cloudinary',
            publicId: uploaded.publicId,
            resourceType: uploaded.resourceType,
            mimeType: f.mimetype,
            size: uploaded.bytes || f.size,
            version,
            uploadedBy: userId,
            uploadedAt: new Date(),
          });
        } else {
          const local = fileBufferOrLocal(f);
          stored.push({
            kind: meta.kind,
            originalName: f.originalname,
            filename: local.filename,
            path: local.path,
            storageProvider: 'local',
            mimeType: f.mimetype,
            size: f.size,
            version,
            uploadedBy: userId,
            uploadedAt: new Date(),
          });
        }
      }
    }
    return stored;
  } catch (err) {
    await rollbackStoredAttachments(stored);
    cleanupUploadedFiles(filesByField);
    throw err;
  }
}

function fileBufferOrLocal(f) {
  if (f.buffer) return saveBufferLocally(f);
  return { filename: f.filename, path: `/uploads/${f.filename}` };
}

async function rollbackStoredAttachments(attachments = []) {
  for (const att of attachments) {
    if (att.storageProvider === 'cloudinary' && att.publicId) {
      await deleteFromCloudinary(att.publicId, att.resourceType);
    } else if (att.filename) {
      removeStoredFile(att.filename);
    }
  }
}

function buildDeliveryAddress(sameAsCustomerAddress, custData, deliveryAddress) {
  if (!sameAsCustomerAddress) return (deliveryAddress || '').trim();
  const street = (custData?.address || '').trim();
  const city = (custData?.city || '').trim();
  const state = (custData?.state || '').trim();
  const pin = (custData?.pinCode || '').trim();
  const line = [street, city, state].filter(Boolean).join(', ');
  if (!line && !pin) return '';
  return pin ? `${line} - ${pin}` : line;
}

function normalizeItems(items) {
  if (!Array.isArray(items)) return [];
  return items
    .filter((it) => it && typeof it === 'object')
    .map((it) => ({
      category: (it.category || '').trim(),
      name: (it.name || '').trim(),
      quantity: it.quantity !== '' && it.quantity !== undefined ? Number(it.quantity) : 1,
      unitPrice: it.unitPrice !== '' && it.unitPrice !== undefined && it.unitPrice !== null ? Math.max(Number(it.unitPrice) || 0, 0) : 0,
      length: it.length !== '' && it.length !== undefined && it.length !== null ? Number(it.length) : undefined,
      width: it.width !== '' && it.width !== undefined && it.width !== null ? Number(it.width) : undefined,
      height: it.height !== '' && it.height !== undefined && it.height !== null ? Number(it.height) : undefined,
      unit: (it.unit || '').trim(),
      material: (it.material || '').trim(),
      materialOther: (it.material === 'Other' ? it.materialOther || '' : '').trim() || undefined,
      colour: (it.colour || '').trim() || undefined,
      finishType: (it.finishType || '').trim() || undefined,
      specifications: (it.specifications || '').trim() || undefined,
    }));
}

async function buildQuotationData(rawQuotation, items, orderValue, existingQuotation) {
  const q = rawQuotation && typeof rawQuotation === 'object' ? rawQuotation : {};
  const itemSubtotal = items.reduce(
    (sum, it) => sum + Math.max(Number(it.quantity) || 0, 0) * Math.max(Number(it.unitPrice) || 0, 0),
    0
  );
  const subtotal =
    Math.round((itemSubtotal > 0 ? itemSubtotal : Number(orderValue) || 0) * 100) / 100;
  const discountPercent = Math.min(Math.max(Number(q.discountPercent ?? existingQuotation?.discountPercent ?? 0) || 0, 0), 100);
  const taxPercent = Math.min(Math.max(Number(q.taxPercent ?? existingQuotation?.taxPercent ?? 18) || 0, 0), 100);
  const deliveryCharges = Math.max(Number(q.deliveryCharges ?? existingQuotation?.deliveryCharges ?? 0) || 0, 0);
  const advancePercent = Math.min(Math.max(Number(q.advancePercent ?? existingQuotation?.advancePercent ?? 40) || 40, 1), 100);
  const discountAmount = Math.round(((subtotal * discountPercent) / 100) * 100) / 100;
  const taxable = Math.max(subtotal - discountAmount, 0);
  const taxAmount = Math.round(((taxable * taxPercent) / 100) * 100) / 100;
  const grandTotal = Math.round((taxable + taxAmount + deliveryCharges) * 100) / 100;
  const issuedAt = existingQuotation?.issuedAt || new Date();
  const validUntil = q.validUntil
    ? new Date(q.validUntil)
    : existingQuotation?.validUntil || new Date(issuedAt.getTime() + 15 * 86400000);
  const terms = typeof q.terms === 'string' ? q.terms.trim().slice(0, 1500) : existingQuotation?.terms || '';
  const quotationNumber =
    existingQuotation?.quotationNumber || (subtotal > 0 ? await generateQuotationNumber() : undefined);

  return {
    ...(quotationNumber ? { quotationNumber } : {}),
    issuedAt,
    validUntil,
    discountPercent,
    taxPercent,
    deliveryCharges,
    advancePercent,
    terms,
    subtotal,
    discountAmount,
    taxAmount,
    grandTotal,
  };
}

function validateOrderPayload({ custData, items, finalDeliveryAddress, requiredDeliveryDate, isSubmit }) {
  // Always require at least a customer name (even for Draft) so the record is identifiable
  if (!custData?.name || custData.name.trim().length < 2 || custData.name.trim().length > 100) {
    return 'Customer Name must be 2–100 characters';
  }
  if (custData.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(custData.email.trim())) {
    return 'Please provide a valid Email Address';
  }
  if (custData.mobile && !/^\d{10}$/.test(custData.mobile.trim())) {
    return 'Mobile Number must be 10 digits';
  }
  if (custData.pinCode && !/^\d{6}$/.test(custData.pinCode.trim())) {
    return 'PIN Code must be 6 digits';
  }

  // Strict required checks only apply when submitting to Admin
  if (isSubmit) {
    if (!custData.mobile || !/^\d{10}$/.test(custData.mobile.trim())) {
      return 'Mobile Number (10 digits) is required';
    }
    if (!custData.address || custData.address.trim().length < 10) {
      return 'Customer Address must be 10–500 characters';
    }
    if (!custData.city || custData.city.trim().length < 2) {
      return 'City must be 2–80 characters';
    }
    if (!custData.state || !custData.state.trim()) {
      return 'State is required';
    }
    if (!custData.pinCode || !/^\d{6}$/.test(custData.pinCode.trim())) {
      return 'PIN Code (6 digits) is required';
    }
    if (!items.length) {
      return 'At least one furniture requirement is required';
    }
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      const idxLabel = `Item #${i + 1}`;
      if (!item.category || !item.name || !item.material) {
        return `${idxLabel}: Category, Furniture Name, and Material are required`;
      }
      if (item.name.length < 2) {
        return `${idxLabel}: Furniture Name must be at least 2 characters`;
      }
      if (item.material === 'Other' && !item.materialOther) {
        return `${idxLabel}: Please specify the custom material name`;
      }
      if (!Number.isFinite(item.quantity) || item.quantity < 1 || item.quantity > 9999) {
        return `${idxLabel}: Quantity must be between 1 and 9999`;
      }
      for (const dim of ['length', 'width', 'height']) {
        if (item[dim] !== undefined && (!Number.isFinite(item[dim]) || item[dim] <= 0)) {
          return `${idxLabel}: ${dim} must be a positive number`;
        }
      }
      const hasDims = item.length !== undefined || item.width !== undefined || item.height !== undefined;
      if (hasDims && !item.unit) {
        return `${idxLabel}: Measurement Unit is required when dimensions are entered`;
      }
    }
    if (!finalDeliveryAddress || finalDeliveryAddress.length < 10) {
      return 'Delivery Address must be 10–500 characters';
    }
    if (requiredDeliveryDate) {
      const reqDate = new Date(requiredDeliveryDate);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      if (Number.isNaN(reqDate.getTime()) || reqDate < today) {
        return 'Required Delivery Date must be today or later';
      }
    }
  } else {
    // Draft format sanity checks for provided measurements
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (!Number.isFinite(item.quantity) || item.quantity < 1 || item.quantity > 9999) {
        return `Item #${i + 1}: Quantity must be between 1 and 9999`;
      }
      for (const dim of ['length', 'width', 'height']) {
        if (item[dim] !== undefined && (!Number.isFinite(item[dim]) || item[dim] <= 0)) {
          return `Item #${i + 1}: ${dim} must be a positive number`;
        }
      }
    }
  }

  return null;
}

function canViewOrder(user, order) {
  if (user.role === 'sales_executive') {
    const ownerId = order.createdBy?._id || order.createdBy;
    return ownerId?.toString() === user._id.toString();
  }
  return true;
}

function canEditOrder(user, order) {
  if (user.role === 'admin') return true;
  if (user.role === 'sales_executive') {
    const ownerId = order.createdBy?._id || order.createdBy;
    return ownerId?.toString() === user._id.toString();
  }
  return false;
}

// Check duplicate customer mobile (M01 CWB rule)
router.get('/check-mobile/:mobile', authenticate, authorizeRoles('sales_executive', 'admin'), async (req, res) => {
  try {
    const mobile = req.params.mobile.trim();
    if (!/^\d{10}$/.test(mobile)) {
      return res.json({ exists: false, customers: [] });
    }
    const existing = await Customer.find({ mobile })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean();
    res.json({ exists: existing.length > 0, customers: existing });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Search existing customers for reuse
router.get('/customers', authenticate, authorizeRoles('sales_executive', 'admin'), async (req, res) => {
  try {
    const q = (req.query.search || '').trim();
    const filter = q
      ? {
          $or: [
            { name: new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') },
            { mobile: new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) },
          ],
        }
      : {};
    const customers = await Customer.find(filter).sort({ updatedAt: -1 }).limit(20).lean();
    res.json(customers);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// List orders (scoped for sales_executive to own orders)
router.get('/', authenticate, async (req, res) => {
  try {
    const { status, search } = req.query;
    const filter = {};
    if (req.user.role === 'sales_executive') {
      filter.createdBy = req.user._id;
    }
    if (status) {
      filter.status = { $in: status.split(',') };
    }
    let orders = await Order.find(filter)
      .populate('customer')
      .populate('createdBy', 'name role')
      .populate('reviewedBy', 'name role')
      .populate('approvalHistory.decidedBy', 'name role')
      .sort({ updatedAt: -1 })
      .lean();

    if (orders.length > 0) {
      const orderIds = orders.map((o) => o._id);
      const jobs = await Job.find({ order: { $in: orderIds } })
        .select('order jobId currentModule overallStatus qcInspection.result deliveryManagement.status deliveryManagement.completedAt finalBilling.invoiceNumber updatedAt')
        .lean();
      const jobMap = new Map(
        jobs.map((j) => [
          String(j.order),
          {
            _id: j._id,
            jobId: j.jobId,
            currentModule: j.currentModule,
            overallStatus: j.overallStatus,
            qcResult: j.qcInspection?.result || '',
            deliveryStatus: j.deliveryManagement?.status || '',
            completedAt: j.deliveryManagement?.completedAt || null,
            invoiceNumber: j.finalBilling?.invoiceNumber || '',
            updatedAt: j.updatedAt,
          },
        ])
      );
      orders = orders.map((o) => ({ ...o, jobSummary: jobMap.get(String(o._id)) || null }));
    }

    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      orders = orders.filter(
        (o) =>
          (o.orderId || 'draft').toLowerCase().includes(q) ||
          (o.jobSummary?.jobId || '').toLowerCase().includes(q) ||
          (o.customer?.name || '').toLowerCase().includes(q) ||
          (o.customer?.mobile || '').toLowerCase().includes(q)
      );
    }

    res.json(orders);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Authenticated attachment download / preview
router.get('/:id/attachments/:attId', authenticate, async (req, res) => {
  try {
    const order = await Order.findById(req.params.id).lean();
    if (!order) return res.status(404).json({ message: 'Order not found' });
    if (!canViewOrder(req.user, order)) {
      return res.status(403).json({ message: 'Access denied' });
    }
    const att = (order.attachments || []).find((a) => a._id.toString() === req.params.attId);
    if (!att) return res.status(404).json({ message: 'Attachment not found' });

    const safeOrig = att.originalName.replace(/["\r\n]/g, '_');

    // Cloudinary-backed attachment
    if (att.storageProvider === 'cloudinary' || /^https?:\/\/res\.cloudinary\.com\//i.test(att.path || '')) {
      if (req.query.download === '1') {
        const upstream = await fetch(att.path);
        if (!upstream.ok) {
          return res.status(502).json({ message: 'Failed to retrieve file from Cloudinary' });
        }
        const buffer = Buffer.from(await upstream.arrayBuffer());
        res.setHeader('Content-Type', att.mimeType || upstream.headers.get('content-type') || 'application/octet-stream');
        res.setHeader('Content-Disposition', `attachment; filename="${safeOrig}"`);
        return res.send(buffer);
      }
      return res.redirect(att.path);
    }

    const fullPath = path.resolve(UPLOADS_DIR, path.basename(att.filename));
    if (!fullPath.startsWith(UPLOADS_DIR) || !fs.existsSync(fullPath)) {
      return res.status(404).json({ message: 'File not found on server' });
    }

    if (att.mimeType) res.setHeader('Content-Type', att.mimeType);
    const disposition = req.query.download === '1' ? 'attachment' : 'inline';
    res.setHeader('Content-Disposition', `${disposition}; filename="${safeOrig}"`);
    return res.sendFile(fullPath);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Get single order with payments
router.get('/:id', authenticate, async (req, res) => {
  try {
    const order = await Order.findById(req.params.id)
      .populate('customer')
      .populate('createdBy', 'name role')
      .populate('reviewedBy', 'name role')
      .populate('approvalHistory.decidedBy', 'name role')
      .lean();
    if (!order) return res.status(404).json({ message: 'Order not found' });
    if (!canViewOrder(req.user, order)) {
      return res.status(403).json({ message: 'Access denied' });
    }
    const [payments, jobDoc] = await Promise.all([
      Payment.find({ order: order._id }).populate('verifiedBy', 'name').lean(),
      Job.findOne({ order: order._id })
        .select('order jobId currentModule overallStatus qcInspection.result deliveryManagement.status deliveryManagement.completedAt finalBilling.invoiceNumber updatedAt')
        .lean(),
    ]);
    const jobSummary = jobDoc
      ? {
          _id: jobDoc._id,
          jobId: jobDoc.jobId,
          currentModule: jobDoc.currentModule,
          overallStatus: jobDoc.overallStatus,
          qcResult: jobDoc.qcInspection?.result || '',
          deliveryStatus: jobDoc.deliveryManagement?.status || '',
          completedAt: jobDoc.deliveryManagement?.completedAt || null,
          invoiceNumber: jobDoc.finalBilling?.invoiceNumber || '',
          updatedAt: jobDoc.updatedAt,
        }
      : null;
    res.json({ ...order, payments, jobSummary });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// M01: Create Draft or Submit Order (with optional 4-category file uploads)
router.post(
  '/',
  authenticate,
  authorizeRoles('sales_executive', 'admin'),
  orderUploadMiddleware.fields(ORDER_UPLOAD_FIELDS),
  async (req, res) => {
    let uploadedAttachments = [];
    try {
      const payload = typeof req.body.data === 'string' ? JSON.parse(req.body.data) : req.body;
      const {
        customerId,
        customer: custData = {},
        items: rawItems,
        sameAsCustomerAddress,
        deliveryAddress,
        deliveryInstructions,
        requiredDeliveryDate,
        orderValue,
        action,
      } = payload;

      const isSubmit = action === 'submit';
      const items = normalizeItems(rawItems);
      const finalDeliveryAddress = buildDeliveryAddress(sameAsCustomerAddress, custData, deliveryAddress);

      // 1. Validate files BEFORE any DB writes
      const fileError = validateUploadedFiles(req.files);
      if (fileError) {
        cleanupUploadedFiles(req.files);
        return res.status(400).json({ message: fileError });
      }

      // 2. Validate payload BEFORE any DB writes
      const payloadError = validateOrderPayload({
        custData,
        items,
        finalDeliveryAddress,
        requiredDeliveryDate,
        isSubmit,
      });
      if (payloadError) {
        cleanupUploadedFiles(req.files);
        return res.status(400).json({ message: payloadError });
      }

      // 3. Reuse existing customer if selected, otherwise create new customer record
      let customer;
      if (customerId) {
        customer = await Customer.findById(customerId);
        if (!customer) {
          cleanupUploadedFiles(req.files);
          return res.status(404).json({ message: 'Selected existing customer was not found' });
        }
        // Keep customer record updated with latest contact info when provided
        customer.name = custData.name.trim();
        if (custData.mobile !== undefined) customer.mobile = custData.mobile.trim();
        if (custData.email !== undefined) customer.email = custData.email.trim() || undefined;
        if (custData.address !== undefined) customer.address = custData.address.trim();
        if (custData.city !== undefined) customer.city = custData.city.trim();
        if (custData.state !== undefined) customer.state = custData.state.trim();
        if (custData.pinCode !== undefined) customer.pinCode = custData.pinCode.trim();
        await customer.save();
      } else {
        customer = await Customer.create({
          name: custData.name.trim(),
          mobile: (custData.mobile || '').trim(),
          email: custData.email?.trim() || undefined,
          address: (custData.address || '').trim(),
          city: (custData.city || '').trim(),
          state: (custData.state || '').trim(),
          pinCode: (custData.pinCode || '').trim(),
          createdBy: req.user._id,
        });
      }

      uploadedAttachments = await storeOrderFiles(req.files, req.user._id, 1);
      const orderId = isSubmit ? await generateOrderId() : undefined;

      const quotation = await buildQuotationData(
        payload.quotation,
        items,
        Number(orderValue) || 0,
        null
      );

      const order = await Order.create({
        ...(orderId ? { orderId } : {}),
        customer: customer._id,
        items,
        attachments: uploadedAttachments,
        sameAsCustomerAddress: Boolean(sameAsCustomerAddress),
        deliveryAddress: finalDeliveryAddress,
        deliveryInstructions: (deliveryInstructions || '').trim() || undefined,
        requiredDeliveryDate: requiredDeliveryDate || undefined,
        orderValue: Number(orderValue) || quotation.grandTotal || 0,
        requiredAdvancePercent: quotation.advancePercent || 40,
        quotation,
        status: isSubmit ? 'Submitted' : 'Draft',
        submittedAt: isSubmit ? new Date() : undefined,
        createdBy: req.user._id,
      });

      if (isSubmit) {
        await createNotification({
          recipientRole: 'admin',
          title: `New Order Submitted (${order.orderId})`,
          message: `${req.user.name} submitted order for ${customer.name}.`,
          module: 'M02',
          orderId: order.orderId,
          link: '/app/approvals',
        });
      }

      const populated = await Order.findById(order._id).populate('customer').populate('createdBy', 'name role');
      res.status(201).json(populated);
    } catch (err) {
      await rollbackStoredAttachments(uploadedAttachments);
      cleanupUploadedFiles(req.files);
      res.status(400).json({ message: err?.message || err?.error?.message || 'Failed to save order' });
    }
  }
);

// M01: Update & Submit/Resubmit Draft or Returned Order (supports multipart uploads)
router.put(
  '/:id',
  authenticate,
  authorizeRoles('sales_executive', 'admin'),
  orderUploadMiddleware.fields(ORDER_UPLOAD_FIELDS),
  async (req, res) => {
    let newlyUploaded = [];
    try {
      const order = await Order.findById(req.params.id).populate('customer');
      if (!order) {
        cleanupUploadedFiles(req.files);
        return res.status(404).json({ message: 'Order not found' });
      }
      if (!canEditOrder(req.user, order)) {
        cleanupUploadedFiles(req.files);
        return res.status(403).json({ message: 'You can only edit your own orders' });
      }
      if (!['Draft', 'Returned for Correction'].includes(order.status)) {
        cleanupUploadedFiles(req.files);
        return res.status(400).json({ message: 'Only Draft or Returned for Correction orders can be edited' });
      }

      const fileError = validateUploadedFiles(req.files);
      if (fileError) {
        cleanupUploadedFiles(req.files);
        return res.status(400).json({ message: fileError });
      }

      const payload = typeof req.body.data === 'string' ? JSON.parse(req.body.data) : req.body;
      const {
        customer: custData,
        items: rawItems,
        sameAsCustomerAddress,
        deliveryAddress,
        deliveryInstructions,
        requiredDeliveryDate,
        orderValue,
        removeAttachmentIds,
        action,
      } = payload;

      const isSubmit = action === 'submit';
      const mergedCustomer = custData
        ? {
            name: custData.name ?? order.customer?.name ?? '',
            mobile: custData.mobile ?? order.customer?.mobile ?? '',
            email: custData.email ?? order.customer?.email ?? '',
            address: custData.address ?? order.customer?.address ?? '',
            city: custData.city ?? order.customer?.city ?? '',
            state: custData.state ?? order.customer?.state ?? '',
            pinCode: custData.pinCode ?? order.customer?.pinCode ?? '',
          }
        : order.customer;

      const items = rawItems !== undefined ? normalizeItems(rawItems) : order.items;
      const nextSameAs =
        sameAsCustomerAddress !== undefined ? Boolean(sameAsCustomerAddress) : order.sameAsCustomerAddress;
      const finalDeliveryAddress = buildDeliveryAddress(
        nextSameAs,
        mergedCustomer,
        deliveryAddress !== undefined ? deliveryAddress : order.deliveryAddress
      );
      const nextDeliveryDate =
        requiredDeliveryDate !== undefined ? requiredDeliveryDate || undefined : order.requiredDeliveryDate;

      const payloadError = validateOrderPayload({
        custData: mergedCustomer,
        items,
        finalDeliveryAddress,
        requiredDeliveryDate: nextDeliveryDate,
        isSubmit,
      });
      if (payloadError) {
        cleanupUploadedFiles(req.files);
        return res.status(400).json({ message: payloadError });
      }

      // Update customer details
      if (custData && order.customer) {
        order.customer.name = mergedCustomer.name.trim();
        order.customer.mobile = (mergedCustomer.mobile || '').trim();
        order.customer.email = mergedCustomer.email?.trim() || undefined;
        order.customer.address = (mergedCustomer.address || '').trim();
        order.customer.city = (mergedCustomer.city || '').trim();
        order.customer.state = (mergedCustomer.state || '').trim();
        order.customer.pinCode = (mergedCustomer.pinCode || '').trim();
        await order.customer.save();
      }

      // Remove requested attachments
      const toDeleteAfterSave = [];
      if (Array.isArray(removeAttachmentIds) && removeAttachmentIds.length > 0) {
        const removeSet = new Set(removeAttachmentIds.map(String));
        const kept = [];
        for (const att of order.attachments) {
          if (removeSet.has(att._id.toString())) {
            toDeleteAfterSave.push(att);
          } else {
            kept.push(att);
          }
        }
        order.attachments = kept;
      }

      // Append newly uploaded files with incremented version if order was returned
      const maxExistingVersion = order.attachments.reduce((m, a) => Math.max(m, a.version || 1), 1);
      const nextVersion = order.status === 'Returned for Correction' ? maxExistingVersion + 1 : 1;
      newlyUploaded = await storeOrderFiles(req.files, req.user._id, nextVersion);
      if (newlyUploaded.length > 0) {
        order.attachments.push(...newlyUploaded);
      }

      order.items = items;
      order.sameAsCustomerAddress = nextSameAs;
      order.deliveryAddress = finalDeliveryAddress;
      if (deliveryInstructions !== undefined) {
        order.deliveryInstructions = (deliveryInstructions || '').trim() || undefined;
      }
      order.requiredDeliveryDate = nextDeliveryDate;
      const nextOrderValue = orderValue !== undefined ? Number(orderValue) || 0 : order.orderValue;
      order.quotation = await buildQuotationData(
        payload.quotation,
        items,
        nextOrderValue,
        order.quotation
      );
      if (orderValue !== undefined) {
        order.orderValue = nextOrderValue || order.quotation.grandTotal || 0;
      }
      if (order.quotation?.advancePercent) {
        order.requiredAdvancePercent = order.quotation.advancePercent;
      }

      if (isSubmit) {
        const wasReturned = order.status === 'Returned for Correction';
        if (!order.orderId) {
          order.orderId = await generateOrderId();
        }
        order.status = 'Submitted';
        order.submittedAt = new Date();
        await createNotification({
          recipientRole: 'admin',
          title: wasReturned
            ? `Order Resubmitted (${order.orderId})`
            : `Order Submitted (${order.orderId})`,
          message: `${req.user.name} ${wasReturned ? 'corrected and resubmitted' : 'submitted'} order for ${order.customer?.name}.`,
          module: 'M02',
          orderId: order.orderId,
          link: '/app/approvals',
        });
      }

      await order.save();
      if (toDeleteAfterSave.length > 0) {
        await rollbackStoredAttachments(toDeleteAfterSave);
      }
      const populated = await Order.findById(order._id).populate('customer').populate('createdBy', 'name role');
      res.json(populated);
    } catch (err) {
      await rollbackStoredAttachments(newlyUploaded);
      cleanupUploadedFiles(req.files);
      res.status(400).json({ message: err?.message || err?.error?.message || 'Failed to update order' });
    }
  }
);

// M01: Delete own Draft order (and its stored files)
router.delete('/:id', authenticate, authorizeRoles('sales_executive', 'admin'), async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: 'Order not found' });
    if (!canEditOrder(req.user, order)) {
      return res.status(403).json({ message: 'You can only delete your own drafts' });
    }
    if (order.status !== 'Draft') {
      return res.status(400).json({ message: 'Only Draft orders can be deleted' });
    }
    await rollbackStoredAttachments(order.attachments || []);
    await order.deleteOne();
    res.json({ ok: true, message: 'Draft deleted' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// M02: Mark Submitted Order as Under Review
router.patch('/:id/start-review', authenticate, authorizeRoles('admin'), async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: 'Order not found' });
    if (!['Submitted', 'Under Review'].includes(order.status)) {
      return res.status(400).json({ message: 'Only Submitted orders can be moved to Under Review' });
    }
    if (order.status === 'Submitted') {
      order.status = 'Under Review';
      order.reviewedBy = req.user._id;
      order.reviewStartedAt = new Date();
      await order.save();
    }
    const populated = await Order.findById(order._id)
      .populate('customer')
      .populate('createdBy', 'name role')
      .populate('reviewedBy', 'name role')
      .populate('approvalHistory.decidedBy', 'name role')
      .lean();
    res.json(populated);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// M02: Admin Order Approval
router.post('/:id/approve', authenticate, authorizeRoles('admin'), async (req, res) => {
  try {
    const { decision, remarks, orderValue, verificationChecklist } = req.body;
    const cleanRemarks = typeof remarks === 'string' ? remarks.trim() : '';

    if (!['Approve', 'Return for Correction', 'Reject'].includes(decision)) {
      return res.status(400).json({ message: 'Valid decision is required (Approve, Return for Correction, Reject)' });
    }
    if (cleanRemarks.length > 500) {
      return res.status(400).json({ message: 'Approval Remarks cannot exceed 500 characters' });
    }
    if (['Return for Correction', 'Reject'].includes(decision) && !cleanRemarks) {
      return res.status(400).json({ message: 'Approval Remarks are required when returning or rejecting an order' });
    }

    const order = await Order.findById(req.params.id).populate('customer');
    if (!order) return res.status(404).json({ message: 'Order not found' });
    if (!['Submitted', 'Under Review'].includes(order.status)) {
      return res.status(400).json({ message: 'Order is not pending approval' });
    }

    const previousStatus = order.status;
    const previousOrderValue = Number(order.orderValue) || 0;
    let confirmedOrderValue = previousOrderValue;

    if (orderValue !== undefined && orderValue !== '' && orderValue !== null) {
      const parsedVal = Number(orderValue);
      if (!Number.isFinite(parsedVal) || parsedVal < 0) {
        return res.status(400).json({ message: 'Order Value must be a valid non-negative number' });
      }
      confirmedOrderValue = parsedVal;
    }

    if (decision === 'Approve' && confirmedOrderValue <= 0) {
      return res.status(400).json({
        message: 'Confirmed Order Value must be greater than ₹0 before approving for Accounts (Module 03)',
      });
    }

    order.orderValue = confirmedOrderValue;
    if (!order.reviewedBy) {
      order.reviewedBy = req.user._id;
      order.reviewStartedAt = order.reviewStartedAt || new Date();
    }

    const newStatus =
      decision === 'Approve'
        ? 'Approved'
        : decision === 'Return for Correction'
          ? 'Returned for Correction'
          : 'Rejected';

    const cleanChecklist = Array.isArray(verificationChecklist)
      ? verificationChecklist
          .filter((c) => c && typeof c.label === 'string')
          .map((c) => ({ label: c.label.trim(), checked: Boolean(c.checked) }))
      : [];

    order.status = newStatus;
    order.approvalHistory.push({
      decision,
      previousStatus,
      newStatus,
      previousOrderValue,
      confirmedOrderValue,
      verificationChecklist: cleanChecklist,
      remarks: cleanRemarks,
      decidedBy: req.user._id,
      decidedAt: new Date(),
    });

    // Save FIRST before emitting notifications so failed writes never create false alerts
    await order.save();

    if (decision === 'Approve') {
      await createNotification({
        recipientRole: 'accounts',
        title: `Order Approved (${order.orderId})`,
        message: `Order ${order.orderId} approved by Admin (₹${confirmedOrderValue.toLocaleString('en-IN')}). Ready for advance payment verification.`,
        module: 'M03',
        orderId: order.orderId,
        link: '/app/payments/advance',
      });
      await createNotification({
        recipientUser: order.createdBy,
        title: `Order Approved (${order.orderId})`,
        message: `Admin approved your order for ${order.customer?.name}.`,
        module: 'M01',
        orderId: order.orderId,
        link: `/app/orders/${order._id}`,
      });
    } else if (decision === 'Return for Correction') {
      await createNotification({
        recipientUser: order.createdBy,
        title: `Order Returned (${order.orderId})`,
        message: `Order ${order.orderId} returned for correction: ${cleanRemarks}`,
        module: 'M01',
        orderId: order.orderId,
        link: `/app/orders/${order._id}/edit`,
      });
    } else {
      await createNotification({
        recipientUser: order.createdBy,
        title: `Order Rejected (${order.orderId})`,
        message: `Order ${order.orderId} rejected: ${cleanRemarks}`,
        module: 'M02',
        orderId: order.orderId,
        link: `/app/orders/${order._id}`,
      });
    }

    const populated = await Order.findById(order._id)
      .populate('customer')
      .populate('createdBy', 'name role')
      .populate('reviewedBy', 'name role')
      .populate('approvalHistory.decidedBy', 'name role')
      .lean();
    res.json(populated);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

export default router;
