import express from 'express';
import path from 'path';
import fs from 'fs';
import Order from '../models/Order.js';
import Job from '../models/Job.js';
import Payment from '../models/Payment.js';
import { authenticate, authorizeRoles } from '../middleware/auth.js';
import {
  UPLOADS_DIR,
  orderUploadMiddleware,
  removeStoredFile,
  saveBufferLocally,
} from '../middleware/upload.js';
import {
  deleteFromCloudinary,
  isCloudinaryConfigured,
  uploadFileToCloudinary,
} from '../config/cloudinary.js';
import { createNotification } from '../utils/notify.js';
import { generateInvoiceNumber, generateReceiptNumber } from '../utils/idGenerator.js';

const router = express.Router();

const REF_REQUIRED_METHODS = new Set(['UPI', 'Bank Transfer', 'Card', 'Cheque']);
const PROOF_REQUIRED_METHODS = new Set(['UPI', 'Bank Transfer', 'Card', 'Cheque']);
const MAX_PROOF_BYTES = 10 * 1024 * 1024;

function isFutureDate(dateStr) {
  const input = new Date(dateStr);
  if (Number.isNaN(input.getTime())) return true;
  const inputDay = dateStr.slice(0, 10);
  const now = new Date();
  const todayDay = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return inputDay > todayDay;
}

async function storePaymentProof(file, folder) {
  if (!file) return undefined;
  if (file.size > MAX_PROOF_BYTES) {
    const err = new Error('Payment proof exceeds the 10 MB limit');
    err.status = 400;
    throw err;
  }

  if (isCloudinaryConfigured()) {
    const uploaded = await uploadFileToCloudinary(file, folder);
    return {
      originalName: file.originalname,
      filename: uploaded.publicId,
      path: uploaded.url,
      storageProvider: 'cloudinary',
      publicId: uploaded.publicId,
      resourceType: uploaded.resourceType,
      mimeType: file.mimetype,
      size: uploaded.bytes || file.size,
    };
  }

  const local = file.buffer ? saveBufferLocally(file) : { filename: file.filename, path: `/uploads/${file.filename}` };
  return {
    originalName: file.originalname,
    filename: local.filename,
    path: local.path,
    storageProvider: 'local',
    mimeType: file.mimetype,
    size: file.size,
  };
}

async function rollbackProof(proof) {
  if (!proof) return;
  if (proof.storageProvider === 'cloudinary' && proof.publicId) {
    await deleteFromCloudinary(proof.publicId, proof.resourceType);
  } else if (proof.filename) {
    removeStoredFile(proof.filename);
  }
}

function canViewPayment(user, payment) {
  if (['accounts', 'admin', 'sales_manager'].includes(user.role)) return true;
  if (user.role === 'sales_executive') {
    const owner = payment.order?.createdBy?._id || payment.order?.createdBy;
    return owner?.toString() === user._id.toString();
  }
  return false;
}

// Get payments (Accounts role access; scoped read for order owners/management)
router.get(
  '/',
  authenticate,
  authorizeRoles('accounts', 'admin', 'sales_manager', 'sales_executive'),
  async (req, res) => {
    try {
      const { orderId, paymentType, status } = req.query;
      const filter = {};
      if (orderId) filter.order = orderId;
      if (paymentType) filter.paymentType = paymentType;
      if (status) filter.status = { $in: status.split(',') };

      let payments = await Payment.find(filter)
        .populate({
          path: 'order',
          populate: { path: 'customer' },
        })
        .populate('job', 'jobId overallStatus')
        .populate('verifiedBy', 'name role')
        .sort({ createdAt: -1 })
        .lean();

      if (req.user.role === 'sales_executive') {
        payments = payments.filter((p) => canViewPayment(req.user, p));
      }

      res.json(payments);
    } catch (err) {
      res.status(500).json({ message: err.message });
    }
  }
);

// Authenticated payment proof preview / download
router.get('/:id/proof', authenticate, async (req, res) => {
  try {
    const payment = await Payment.findById(req.params.id).populate('order', 'createdBy').lean();
    if (!payment) return res.status(404).json({ message: 'Payment record not found' });
    if (!canViewPayment(req.user, payment)) {
      return res.status(403).json({ message: 'Access denied' });
    }
    const proof = payment.proofAttachment;
    if (!proof?.path) return res.status(404).json({ message: 'No payment proof attached' });

    const safeOrig = (proof.originalName || 'payment_proof').replace(/["\r\n]/g, '_');

    if (proof.storageProvider === 'cloudinary' || /^https?:\/\/res\.cloudinary\.com\//i.test(proof.path)) {
      if (req.query.download === '1') {
        const upstream = await fetch(proof.path);
        if (!upstream.ok) {
          return res.status(502).json({ message: 'Failed to retrieve proof from Cloudinary' });
        }
        const buffer = Buffer.from(await upstream.arrayBuffer());
        res.setHeader('Content-Type', proof.mimeType || upstream.headers.get('content-type') || 'application/octet-stream');
        res.setHeader('Content-Disposition', `attachment; filename="${safeOrig}"`);
        return res.send(buffer);
      }
      return res.redirect(proof.path);
    }

    const fullPath = path.resolve(UPLOADS_DIR, path.basename(proof.filename));
    if (!fullPath.startsWith(UPLOADS_DIR) || !fs.existsSync(fullPath)) {
      return res.status(404).json({ message: 'Proof file not found on server' });
    }

    if (proof.mimeType) res.setHeader('Content-Type', proof.mimeType);
    const disposition = req.query.download === '1' ? 'attachment' : 'inline';
    res.setHeader('Content-Disposition', `${disposition}; filename="${safeOrig}"`);
    return res.sendFile(fullPath);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// M03: Verify Advance Payment (Accounts role only; supports partial installments & Cloudinary upload)
router.post(
  '/advance',
  authenticate,
  authorizeRoles('accounts'),
  orderUploadMiddleware.single('paymentProof'),
  async (req, res) => {
    let proofAttachment;
    let createdPayment;
    try {
      const {
        orderId,
        amount,
        paymentDate,
        paymentMethod,
        transactionReference,
        remarks,
        requiredAdvancePercent,
        forwardAnyway,
      } = req.body;

      const order = await Order.findById(orderId).populate('customer');
      if (!order) return res.status(404).json({ message: 'Order not found' });
      if (!['Approved', 'Partially Paid'].includes(order.status)) {
        return res.status(400).json({
          message: 'Order must be Admin-Approved or Partially Paid before recording advance payment',
        });
      }

      const numAmount = Number(amount);
      if (!Number.isFinite(numAmount) || numAmount <= 0) {
        return res.status(400).json({ message: 'Advance Amount Received must be greater than zero' });
      }

      const priorPayments = await Payment.find({
        order: order._id,
        paymentType: 'Advance',
        status: { $in: ['Partially Paid', 'Verified', 'Cleared'] },
      }).lean();
      const priorReceived = priorPayments.reduce((sum, p) => sum + p.amount, 0);
      const remainingOrderBalance = Math.max((order.orderValue || 0) - priorReceived, 0);

      if (order.orderValue > 0 && numAmount > remainingOrderBalance + 0.01) {
        return res.status(400).json({
          message: `Amount exceeds remaining order balance (₹${remainingOrderBalance.toLocaleString('en-IN')})`,
        });
      }
      if (!paymentDate) {
        return res.status(400).json({ message: 'Payment Date is required' });
      }
      if (isFutureDate(paymentDate)) {
        return res.status(400).json({ message: 'Payment Date cannot be a future date' });
      }
      if (!paymentMethod) {
        return res.status(400).json({ message: 'Payment Method is required' });
      }

      const cleanRef = (transactionReference || '').trim();
      if (REF_REQUIRED_METHODS.has(paymentMethod) && cleanRef.length < 3) {
        return res.status(400).json({
          message: `Transaction / Reference No. (min 3 chars) is required for ${paymentMethod}`,
        });
      }
      if (cleanRef) {
        const dup = await Payment.findOne({
          transactionReference: cleanRef,
          status: { $in: ['Partially Paid', 'Verified', 'Cleared'] },
        }).lean();
        if (dup) {
          return res.status(400).json({
            message: `Transaction reference "${cleanRef}" has already been recorded on another payment.`,
          });
        }
      }

      if (PROOF_REQUIRED_METHODS.has(paymentMethod) && !req.file) {
        return res.status(400).json({
          message: `Payment proof receipt/screenshot is required for ${paymentMethod}`,
        });
      }

      const cleanRemarks = (remarks || '').trim();
      if (cleanRemarks.length > 500) {
        return res.status(400).json({ message: 'Remarks cannot exceed 500 characters' });
      }

      let advancePct = order.requiredAdvancePercent || 40;
      if (requiredAdvancePercent !== undefined && requiredAdvancePercent !== '') {
        const parsedPct = Number(requiredAdvancePercent);
        if (Number.isFinite(parsedPct) && parsedPct >= 1 && parsedPct <= 100) {
          advancePct = parsedPct;
          order.requiredAdvancePercent = parsedPct;
        }
      }

      const expectedAdvance =
        order.orderValue > 0 ? Math.round(((order.orderValue * advancePct) / 100) * 100) / 100 : 0;
      const cumulativeReceived = Math.round((priorReceived + numAmount) * 100) / 100;
      const forceForward = forwardAnyway === true || forwardAnyway === 'true';
      const advanceMet = expectedAdvance <= 0 || cumulativeReceived + 0.01 >= expectedAdvance;
      const shouldForward = advanceMet || forceForward;

      proofAttachment = await storePaymentProof(req.file, 'woodcraft/payments/advance');

      createdPayment = await Payment.create({
        order: order._id,
        paymentType: 'Advance',
        amount: numAmount,
        paymentDate: new Date(paymentDate),
        paymentMethod,
        transactionReference: cleanRef || undefined,
        proofAttachment,
        remarks: cleanRemarks || undefined,
        status: shouldForward ? 'Verified' : 'Partially Paid',
        verifiedBy: req.user._id,
        verifiedAt: new Date(),
      });

      order.status = shouldForward ? 'Advance Verified' : 'Partially Paid';
      await order.save();

      if (shouldForward) {
        await createNotification({
          recipientRole: 'po_team',
          title: `Advance Payment Verified (${order.orderId})`,
          message: `₹${cumulativeReceived.toLocaleString('en-IN')} advance verified (${advancePct}% target). Ready for Job ID generation.`,
          module: 'M04',
          orderId: order.orderId,
          link: '/app/jobs/generate',
        });
      }

      const populated = await Payment.findById(createdPayment._id)
        .populate({ path: 'order', populate: { path: 'customer' } })
        .populate('verifiedBy', 'name role')
        .lean();

      res.status(201).json({
        payment: populated,
        orderStatus: order.status,
        summary: {
          orderValue: order.orderValue,
          requiredAdvancePercent: advancePct,
          expectedAdvance,
          totalReceived: cumulativeReceived,
          remainingAmount: Math.max((order.orderValue || 0) - cumulativeReceived, 0),
          forwardedToPO: shouldForward,
        },
      });
    } catch (err) {
      if (createdPayment?._id) {
        await Payment.deleteOne({ _id: createdPayment._id }).catch(() => {});
      }
      await rollbackProof(proofAttachment);
      res.status(err.status || 400).json({ message: err?.message || 'Failed to record payment' });
    }
  }
);

const VALID_METHODS = new Set(['Cash', 'UPI', 'Bank Transfer', 'Card', 'Cheque', 'Other']);

// M03: Explicitly submit / forward a Partially Paid order to PO Team (Accounts only)
router.post(
  '/advance/:orderId/forward-po',
  authenticate,
  authorizeRoles('accounts'),
  async (req, res) => {
    try {
      const order = await Order.findById(req.params.orderId).populate('customer');
      if (!order) return res.status(404).json({ message: 'Order not found' });
      if (!['Partially Paid', 'Approved'].includes(order.status)) {
        return res.status(400).json({
          message: 'Only Approved or Partially Paid orders can be forwarded to PO Team',
        });
      }

      const priorPayments = await Payment.find({
        order: order._id,
        paymentType: 'Advance',
        status: { $in: ['Partially Paid', 'Verified', 'Cleared'] },
      });
      if (!priorPayments.length) {
        return res.status(400).json({
          message: 'Record at least one advance payment before submitting to PO Team (Module 04).',
        });
      }

      const totalReceived =
        Math.round(priorPayments.reduce((sum, p) => sum + p.amount, 0) * 100) / 100;

      await Payment.updateMany(
        { order: order._id, paymentType: 'Advance', status: 'Partially Paid' },
        { $set: { status: 'Verified', verifiedBy: req.user._id, verifiedAt: new Date() } }
      );

      order.status = 'Advance Verified';
      await order.save();

      await createNotification({
        recipientRole: 'po_team',
        title: `Advance Payment Verified (${order.orderId})`,
        message: `₹${totalReceived.toLocaleString('en-IN')} advance submitted by Accounts. Ready for Job ID generation.`,
        module: 'M04',
        orderId: order.orderId,
        link: '/app/jobs/generate',
      });

      res.json({
        orderId: order.orderId,
        orderStatus: order.status,
        totalReceived,
        forwardedToPO: true,
      });
    } catch (err) {
      res.status(400).json({ message: err?.message || 'Failed to forward order to PO Team' });
    }
  }
);

// M10: Clear Final Payment (Accounts role only; Cloudinary-enabled; generates Invoice & Receipt)
router.post(
  '/final',
  authenticate,
  authorizeRoles('accounts'),
  orderUploadMiddleware.single('paymentProof'),
  async (req, res) => {
    let proofAttachment;
    let createdPayment;
    try {
      const { jobId, amount, paymentDate, paymentMethod, transactionReference, remarks } = req.body;
      const job = await Job.findById(jobId).populate({ path: 'order', populate: { path: 'customer' } });
      if (!job) return res.status(404).json({ message: 'Job not found' });
      if (job.currentModule !== 10) {
        return res.status(400).json({
          message: 'This job is not currently awaiting Final Payment Verification (Module 10)',
        });
      }
      if (job.qcInspection?.result !== 'Approved') {
        return res.status(400).json({ message: 'Job must be QC Approved before final payment clearance' });
      }

      const order = await Order.findById(job.order._id);
      if (!order) return res.status(404).json({ message: 'Linked order not found' });

      const priorPayments = await Payment.find({
        order: order._id,
        status: { $in: ['Partially Paid', 'Verified', 'Cleared'] },
      }).lean();
      const totalOrderValue = Number(order.orderValue) || 0;
      const advancePaid = Math.round(
        priorPayments
          .filter((p) => p.paymentType === 'Advance')
          .reduce((sum, p) => sum + p.amount, 0) * 100
      ) / 100;
      const totalPaid = Math.round(priorPayments.reduce((sum, p) => sum + p.amount, 0) * 100) / 100;
      const balanceDue = Math.round(Math.max(totalOrderValue - totalPaid, 0) * 100) / 100;

      const cleanRemarks = typeof remarks === 'string' ? remarks.trim() : '';
      if (cleanRemarks.length > 500) {
        return res.status(400).json({ message: 'Remarks cannot exceed 500 characters' });
      }

      // Special case: order already 100% paid in advance (zero remaining balance)
      const isZeroBalanceClose = balanceDue <= 0.01 && totalOrderValue > 0;

      let numAmount = 0;
      let cleanMethod = paymentMethod;
      let cleanRef = (transactionReference || '').trim();
      let cleanDate = paymentDate;

      if (!isZeroBalanceClose) {
        if (!cleanMethod || !VALID_METHODS.has(cleanMethod)) {
          return res.status(400).json({ message: 'Valid Payment Method is required' });
        }
        if (!cleanDate) {
          return res.status(400).json({ message: 'Payment Date is required' });
        }
        if (isFutureDate(cleanDate)) {
          return res.status(400).json({ message: 'Payment Date cannot be a future date' });
        }

        numAmount = Math.round(Number(amount) * 100) / 100;
        if (!Number.isFinite(numAmount) || numAmount <= 0) {
          return res.status(400).json({ message: 'Final Payment Amount must be greater than zero' });
        }
        if (totalOrderValue > 0 && numAmount > balanceDue + 0.01) {
          return res.status(400).json({
            message: `Final amount cannot exceed balance due (₹${balanceDue.toLocaleString('en-IN')})`,
          });
        }
        if (totalOrderValue > 0 && Math.abs(numAmount - balanceDue) > 0.01) {
          return res.status(400).json({
            message: `Final Payment Amount must equal the exact remaining balance (₹${balanceDue.toLocaleString('en-IN')}) to mark Payment Cleared.`,
          });
        }

        if (REF_REQUIRED_METHODS.has(cleanMethod) && cleanRef.length < 3) {
          return res.status(400).json({
            message: `Transaction / UTR No. (min 3 chars) is required for ${cleanMethod}`,
          });
        }
        if (cleanRef) {
          const dup = await Payment.findOne({
            transactionReference: cleanRef,
            status: { $in: ['Partially Paid', 'Verified', 'Cleared'] },
          }).lean();
          if (dup) {
            return res.status(400).json({
              message: `Transaction / UTR reference "${cleanRef}" has already been recorded on another payment.`,
            });
          }
        }
        if (PROOF_REQUIRED_METHODS.has(cleanMethod) && !req.file) {
          return res.status(400).json({
            message: `Payment proof receipt / screenshot is required for ${cleanMethod}`,
          });
        }

        proofAttachment = await storePaymentProof(req.file, 'woodcraft/payments/final');
      } else {
        cleanMethod = VALID_METHODS.has(cleanMethod) ? cleanMethod : 'Other';
        cleanDate = cleanDate && !isFutureDate(cleanDate) ? cleanDate : new Date().toISOString().slice(0, 10);
      }

      const invoiceNumber =
        job.finalBilling?.invoiceNumber || (await generateInvoiceNumber());
      const receiptNumber =
        job.finalBilling?.receiptNumber || (await generateReceiptNumber());
      const clearedAt = new Date();

      if (!isZeroBalanceClose) {
        createdPayment = await Payment.create({
          order: order._id,
          job: job._id,
          paymentType: 'Final',
          amount: numAmount,
          paymentDate: new Date(cleanDate),
          paymentMethod: cleanMethod,
          transactionReference: cleanRef || undefined,
          proofAttachment,
          remarks: cleanRemarks || undefined,
          invoiceNumber,
          receiptNumber,
          balanceBeforePayment: balanceDue,
          balanceAfterPayment: 0,
          status: 'Cleared',
          verifiedBy: req.user._id,
          verifiedAt: clearedAt,
        });
      }

      order.status = 'Payment Cleared';
      await order.save();

      job.finalBilling = {
        invoiceNumber,
        receiptNumber,
        totalOrderValue,
        advancePaid,
        finalPayment: numAmount,
        paymentMethod: cleanMethod,
        transactionReference: cleanRef || undefined,
        paymentDate: new Date(cleanDate),
        remarks: cleanRemarks || (isZeroBalanceClose ? 'Full order value received in advance.' : undefined),
        clearedBy: req.user._id,
        clearedAt,
      };
      job.overallStatus = 'Final Payment Cleared';
      job.currentModule = 11;
      job.auditTrail.push({
        module: 'M10',
        action: 'Final Payment Cleared',
        details: [
          isZeroBalanceClose
            ? `Zero balance closed (₹${totalOrderValue.toLocaleString('en-IN')} paid in advance)`
            : `₹${numAmount.toLocaleString('en-IN')} cleared via ${cleanMethod}`,
          cleanRef ? `Ref: ${cleanRef}` : null,
          `Invoice: ${invoiceNumber}`,
          `Receipt: ${receiptNumber}`,
          cleanRemarks ? `Remarks: ${cleanRemarks}` : null,
        ]
          .filter(Boolean)
          .join(' • '),
        performedBy: req.user._id,
      });
      await job.save();

      await createNotification({
        recipientRole: 'admin',
        title: `Final Payment Cleared (${job.jobId})`,
        message: `Final payment cleared (${invoiceNumber} / ${receiptNumber}) for ${job.jobId}. Ready for Dispatch Authorization.`,
        module: 'M11',
        orderId: order.orderId,
        jobId: job.jobId,
        link: '/app/dispatch-approval',
      });

      const populatedPayment = createdPayment
        ? await Payment.findById(createdPayment._id)
            .populate({ path: 'order', populate: { path: 'customer' } })
            .populate('job', 'jobId overallStatus finalBilling')
            .populate('verifiedBy', 'name role')
            .lean()
        : null;

      res.status(201).json({
        payment: populatedPayment,
        orderStatus: order.status,
        jobStatus: job.overallStatus,
        finalBilling: job.finalBilling,
        summary: {
          orderId: order.orderId,
          jobId: job.jobId,
          customerName: job.order?.customer?.name || '',
          totalOrderValue,
          advancePaid,
          finalPayment: numAmount,
          totalPaid: Math.round((totalPaid + numAmount) * 100) / 100,
          balanceRemaining: 0,
          invoiceNumber,
          receiptNumber,
          paymentMethod: cleanMethod,
          transactionReference: cleanRef || '',
          paymentDate: cleanDate,
          clearedAt,
          clearedBy: req.user.name,
        },
      });
    } catch (err) {
      if (createdPayment?._id) {
        await Payment.deleteOne({ _id: createdPayment._id }).catch(() => {});
      }
      await rollbackProof(proofAttachment);
      res.status(err.status || 400).json({ message: err?.message || 'Failed to clear final payment' });
    }
  }
);

export default router;
