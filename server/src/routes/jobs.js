import express from 'express';
import Order from '../models/Order.js';
import Job from '../models/Job.js';
import Payment from '../models/Payment.js';
import InventoryItem from '../models/InventoryItem.js';
import User from '../models/User.js';
import { authenticate, authorizeRoles } from '../middleware/auth.js';
import {
  orderUploadMiddleware,
  removeStoredFile,
  saveBufferLocally,
  uploadMiddleware,
} from '../middleware/upload.js';
import {
  deleteFromCloudinary,
  isCloudinaryConfigured,
  uploadFileToCloudinary,
} from '../config/cloudinary.js';
import { generateJobId } from '../utils/idGenerator.js';
import { createNotification } from '../utils/notify.js';

const router = express.Router();

// List jobs
router.get('/', authenticate, async (req, res) => {
  try {
    const { module, status } = req.query;
    const filter = {};
    if (module) filter.currentModule = Number(module);
    if (status) filter.overallStatus = { $in: status.split(',') };

    const jobs = await Job.find(filter)
      .populate({ path: 'order', populate: { path: 'customer' } })
      .populate('orderVerification.verifiedBy', 'name role')
      .populate('stockVerifiedBy', 'name role')
      .populate('readiness.updatedBy', 'name role')
      .populate('projectReview.assignedTeamLeader', 'name email')
      .populate('projectReview.reviewedBy', 'name role')
      .populate('productionTasks.assignedWorker', 'name email')
      .populate('productionCompletedBy', 'name role')
      .populate('qcInspection.inspectedBy', 'name role')
      .populate('qcHistory.inspectedBy', 'name role')
      .populate('finalBilling.clearedBy', 'name role')
      .populate('dispatchApproval.authorizedBy', 'name role')
      .populate('dispatchHistory.authorizedBy', 'name role')
      .populate('coordinationLogs.loggedBy', 'name role')
      .populate('customerFeedback.submittedBy', 'name role')
      .populate('materialConsumption.loggedBy', 'name role')
      .populate('deliveryManagement.assignedMember', 'name email')
      .sort({ updatedAt: -1 })
      .lean();

    res.json(jobs);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Get single job with full details + payments
router.get('/:id', authenticate, async (req, res) => {
  try {
    const job = await Job.findById(req.params.id)
      .populate({
        path: 'order',
        populate: [{ path: 'customer' }, { path: 'createdBy', select: 'name role' }],
      })
      .populate('orderVerification.verifiedBy', 'name')
      .populate('stockVerifiedBy', 'name')
      .populate('readiness.updatedBy', 'name')
      .populate('projectReview.assignedTeamLeader', 'name email')
      .populate('projectReview.reviewedBy', 'name')
      .populate('productionTasks.assignedWorker', 'name email')
      .populate('productionCompletedBy', 'name')
      .populate('qcInspection.inspectedBy', 'name')
      .populate('finalBilling.clearedBy', 'name role')
      .populate('dispatchApproval.authorizedBy', 'name role')
      .populate('dispatchHistory.authorizedBy', 'name role')
      .populate('deliveryCoordination.coordinatedBy', 'name role')
      .populate('coordinationLogs.loggedBy', 'name role')
      .populate('customerFeedback.submittedBy', 'name role')
      .populate('deliveryManagement.assignedMember', 'name email')
      .populate('deliveryManagement.completedBy', 'name')
      .populate('auditTrail.performedBy', 'name role')
      .lean();

    if (!job) return res.status(404).json({ message: 'Job not found' });
    const payments = await Payment.find({ order: job.order._id }).populate('verifiedBy', 'name').lean();
    res.json({ ...job, payments });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// M04: Generate Job ID & Verify Order (PO Team only)
router.post('/generate', authenticate, authorizeRoles('po_team'), async (req, res) => {
  let createdJob;
  try {
    const { orderId, checklist, remarks } = req.body;
    const cleanRemarks = typeof remarks === 'string' ? remarks.trim() : '';
    if (cleanRemarks.length > 500) {
      return res.status(400).json({ message: 'Verification Remarks cannot exceed 500 characters' });
    }

    const order = await Order.findById(orderId).populate('customer');
    if (!order) return res.status(404).json({ message: 'Order not found' });
    if (order.status !== 'Advance Verified') {
      return res.status(400).json({ message: 'Order must have Advance Verified before generating Job ID' });
    }
    const existing = await Job.findOne({ order: order._id });
    if (existing) {
      return res.status(400).json({ message: `Job ${existing.jobId} already exists for this order` });
    }

    if (!Array.isArray(checklist) || checklist.length === 0) {
      return res.status(400).json({ message: 'Order Document Checklist is required' });
    }
    const cleanChecklist = [];
    for (const item of checklist) {
      const label = (item?.label || '').trim();
      const checked = Boolean(item?.checked);
      const notApplicable = Boolean(item?.notApplicable);
      const reason = typeof item?.reason === 'string' ? item.reason.trim() : '';
      if (!checked && !notApplicable) {
        return res.status(400).json({ message: `Checklist item "${label}" must be checked or marked N/A` });
      }
      if (notApplicable && !reason) {
        return res.status(400).json({ message: `Reason is required for N/A item "${label}"` });
      }
      cleanChecklist.push({ label, checked, notApplicable, reason });
    }

    const jobId = await generateJobId();
    createdJob = await Job.create({
      jobId,
      order: order._id,
      currentModule: 5,
      overallStatus: 'Job Created',
      orderVerification: {
        checklist: cleanChecklist,
        remarks: cleanRemarks,
        verifiedBy: req.user._id,
        verifiedAt: new Date(),
      },
      auditTrail: [
        {
          module: 'M04',
          action: 'Job Created & Order Verified',
          details: `Generated ${jobId} for ${order.orderId}`,
          performedBy: req.user._id,
        },
      ],
    });

    order.status = 'Job Created';
    await order.save();

    await createNotification({
      recipientRole: 'inventory',
      title: `New Job for Stock Check (${jobId})`,
      message: `PO Team generated ${jobId}. Please verify raw material availability.`,
      module: 'M05',
      orderId: order.orderId,
      jobId,
      link: '/app/inventory',
    });

    const populated = await Job.findById(createdJob._id)
      .populate({ path: 'order', populate: { path: 'customer' } })
      .populate('orderVerification.verifiedBy', 'name role')
      .lean();

    res.status(201).json(populated);
  } catch (err) {
    if (createdJob?._id) {
      await Job.deleteOne({ _id: createdJob._id }).catch(() => {});
    }
    if (err?.code === 11000) {
      return res.status(400).json({ message: 'A Job ID has already been generated for this order.' });
    }
    res.status(400).json({ message: err.message });
  }
});

// M05: Raw Material & Stock Verification (Inventory Team only)
router.post('/:id/stock-verification', authenticate, authorizeRoles('inventory'), async (req, res) => {
  try {
    const { materials, remarks, purchaseRequestNote, holdForPurchase } = req.body;
    const job = await Job.findById(req.params.id).populate('order');
    if (!job) return res.status(404).json({ message: 'Job not found' });
    if (job.currentModule !== 5) {
      return res.status(400).json({ message: 'This job is not currently awaiting stock verification (Module 05)' });
    }
    if (!Array.isArray(materials) || materials.length === 0) {
      return res.status(400).json({ message: 'At least one material requirement is required' });
    }

    const cleanRemarks = typeof remarks === 'string' ? remarks.trim() : '';
    const cleanPurchaseNote = typeof purchaseRequestNote === 'string' ? purchaseRequestNote.trim() : '';
    if (cleanRemarks.length > 500 || cleanPurchaseNote.length > 500) {
      return res.status(400).json({ message: 'Remarks and Purchase Request Note cannot exceed 500 characters' });
    }

    const seenMaterials = new Set();
    const evaluated = [];
    let hasShortage = false;
    let hasPartial = false;

    for (const m of materials) {
      const matName = (m?.materialName || '').trim();
      const reqQty = Number(m?.requiredQty);
      if (!matName || !Number.isFinite(reqQty) || reqQty <= 0) {
        return res.status(400).json({ message: 'Material name and positive required quantity are required for every row' });
      }
      const normName = matName.toLowerCase();
      if (seenMaterials.has(normName)) {
        return res.status(400).json({ message: `Duplicate material "${matName}". Combine quantities into a single row.` });
      }
      seenMaterials.add(normName);

      const inv = await InventoryItem.findOne({ materialName: matName });
      const unit = inv?.unit || (m.unit || '').trim();
      if (!unit) {
        return res.status(400).json({ message: `Unit is required for "${matName}"` });
      }
      const availableQty = inv ? inv.availableQty : 0;
      const shortageQty = Math.max(Math.round((reqQty - availableQty) * 1000) / 1000, 0);
      let status = 'Available';
      if (availableQty <= 0) {
        status = 'Shortage';
        hasShortage = true;
      } else if (shortageQty > 0) {
        status = 'Partial';
        hasPartial = true;
      }
      evaluated.push({
        materialName: matName,
        requiredQty: reqQty,
        unit,
        availableQty,
        shortageQty,
        status,
      });
    }

    const overallStock = hasShortage ? 'Shortage' : hasPartial ? 'Partial' : 'Available';
    const keepPending = Boolean(holdForPurchase) && overallStock !== 'Available';

    job.materialRequirements = evaluated;
    job.stockVerificationStatus = overallStock;
    job.stockVerificationRemarks = cleanRemarks;
    job.purchaseRequestNote = cleanPurchaseNote;
    job.stockVerifiedBy = req.user._id;
    job.stockVerifiedAt = new Date();
    job.overallStatus = overallStock === 'Available' ? 'Stock Verified' : 'Shortage Raised';
    job.currentModule = keepPending ? 5 : 6;
    job.auditTrail.push({
      module: 'M05',
      action: keepPending
        ? `Stock Shortage Hold (${overallStock})`
        : `Stock Verification (${overallStock})`,
      details: `${evaluated.length} materials checked; status: ${overallStock}${keepPending ? ' — held for purchase request' : ' — forwarded to PO Team (M06)'}`,
      performedBy: req.user._id,
    });

    await job.save();

    if (keepPending) {
      await createNotification({
        recipientRole: 'po_team',
        title: `Material Shortage Hold (${job.jobId})`,
        message: `Inventory placed ${job.jobId} on shortage hold (${overallStock}).${cleanPurchaseNote ? ` Note: ${cleanPurchaseNote}` : ''}`,
        module: 'M05',
        orderId: job.order.orderId,
        jobId: job.jobId,
        link: '/app/orders',
      });
    } else {
      await createNotification({
        recipientRole: 'po_team',
        title: `Stock Report Submitted (${job.jobId})`,
        message: `Inventory status: ${overallStock}. Ready for Production Readiness confirmation.`,
        module: 'M06',
        orderId: job.order.orderId,
        jobId: job.jobId,
        link: '/app/readiness',
      });
    }

    const populated = await Job.findById(job._id)
      .populate({ path: 'order', populate: { path: 'customer' } })
      .populate('stockVerifiedBy', 'name role')
      .lean();

    res.json({ job: populated, heldForPurchase: keepPending });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// M06: Production Readiness Confirmation (PO Team only)
router.post('/:id/readiness', authenticate, authorizeRoles('po_team'), async (req, res) => {
  try {
    const { materialAvailability, designAndSpecReady, checklist, remarks, status } = req.body;
    const job = await Job.findById(req.params.id).populate('order');
    if (!job) return res.status(404).json({ message: 'Job not found' });
    if (job.currentModule !== 6) {
      return res.status(400).json({ message: 'This job is not currently awaiting Production Readiness (Module 06)' });
    }

    if (!['Production Ready', 'On Hold', 'Not Ready'].includes(status)) {
      return res.status(400).json({ message: 'Readiness Status must be Production Ready, On Hold, or Not Ready' });
    }
    const cleanRemarks = typeof remarks === 'string' ? remarks.trim() : '';
    if (cleanRemarks.length > 500) {
      return res.status(400).json({ message: 'Readiness Remarks cannot exceed 500 characters' });
    }
    if (['On Hold', 'Not Ready'].includes(status) && !cleanRemarks) {
      return res.status(400).json({ message: `Readiness Remarks are required when marking a job as ${status}` });
    }

    const cleanChecklist = Array.isArray(checklist)
      ? checklist
          .filter((c) => c && typeof c.label === 'string')
          .map((c) => ({ label: c.label.trim(), checked: Boolean(c.checked) }))
      : [];

    if (status === 'Production Ready') {
      if (cleanChecklist.length > 0 && cleanChecklist.some((c) => !c.checked)) {
        return res.status(400).json({ message: 'All Production Readiness checklist items must be verified before marking Production Ready' });
      }
      if (!designAndSpecReady && cleanChecklist.length === 0) {
        return res.status(400).json({ message: 'Design & Specification Ready must be checked before Production Ready' });
      }
      if (job.stockVerificationStatus !== 'Available') {
        return res.status(400).json({ message: 'Jobs with material shortages cannot be marked Production Ready' });
      }
    }

    job.readiness = {
      materialAvailability: materialAvailability || (job.stockVerificationStatus === 'Available' ? 'Available' : 'Shortage'),
      designAndSpecReady: status === 'Production Ready' ? true : Boolean(designAndSpecReady),
      checklist: cleanChecklist,
      remarks: cleanRemarks,
      status,
      updatedBy: req.user._id,
      updatedAt: new Date(),
    };

    if (status === 'Production Ready') {
      job.overallStatus = 'Production Ready';
      job.currentModule = 7;
    } else if (status === 'On Hold') {
      job.overallStatus = 'On Hold';
      job.currentModule = 6;
    } else {
      // Return to Inventory (M05 Shortage / Hold tab) for clarification / replenishment
      job.overallStatus = 'Shortage Raised';
      job.currentModule = 5;
    }

    job.auditTrail.push({
      module: 'M06',
      action: `Readiness: ${status}`,
      details: cleanRemarks || `Marked as ${status}`,
      performedBy: req.user._id,
    });
    await job.save();

    if (status === 'Production Ready') {
      await createNotification({
        recipientRole: 'sales_manager',
        title: `Job Production Ready (${job.jobId})`,
        message: `${job.jobId} is Production Ready for Project Review & Team Leader assignment.`,
        module: 'M07',
        orderId: job.order.orderId,
        jobId: job.jobId,
        link: '/app/project-review',
      });
    } else if (status === 'On Hold') {
      await createNotification({
        recipientRole: 'inventory',
        title: `Job Placed On Hold (${job.jobId})`,
        message: `PO Team placed ${job.jobId} On Hold at M06: ${cleanRemarks}`,
        module: 'M06',
        orderId: job.order.orderId,
        jobId: job.jobId,
        link: '/app/inventory',
      });
    } else {
      await createNotification({
        recipientRole: 'inventory',
        title: `Job Returned — Not Ready (${job.jobId})`,
        message: `PO Team returned ${job.jobId} to Inventory for clarification: ${cleanRemarks}`,
        module: 'M05',
        orderId: job.order.orderId,
        jobId: job.jobId,
        link: '/app/inventory',
      });
    }

    const populated = await Job.findById(job._id)
      .populate({ path: 'order', populate: { path: 'customer' } })
      .populate('stockVerifiedBy', 'name role')
      .populate('readiness.updatedBy', 'name role')
      .lean();

    res.json(populated);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// M07: Project Review & Approval (Sales Manager only)
router.post('/:id/project-review', authenticate, authorizeRoles('sales_manager'), async (req, res) => {
  try {
    const { notes, checklist, assignedTeamLeader, plannedStartDate, plannedCompletionDate, decision } = req.body;
    const job = await Job.findById(req.params.id).populate('order');
    if (!job) return res.status(404).json({ message: 'Job not found' });
    if (job.currentModule !== 7) {
      return res.status(400).json({ message: 'This job is not currently awaiting Project Review (Module 07)' });
    }

    if (!['Approve', 'Return', 'Reject'].includes(decision)) {
      return res.status(400).json({ message: 'Project Decision must be Approve, Return, or Reject' });
    }
    const cleanNotes = typeof notes === 'string' ? notes.trim() : '';
    if (cleanNotes.length > 1000) {
      return res.status(400).json({ message: 'Review Remarks cannot exceed 1000 characters' });
    }
    if (['Return', 'Reject'].includes(decision) && !cleanNotes) {
      return res.status(400).json({ message: `Review Remarks are required when choosing "${decision}"` });
    }

    const cleanChecklist = Array.isArray(checklist)
      ? checklist
          .filter((c) => c && typeof c.label === 'string')
          .map((c) => ({ label: c.label.trim(), checked: Boolean(c.checked) }))
      : [];

    if (decision === 'Approve') {
      if (cleanChecklist.length > 0 && cleanChecklist.some((c) => !c.checked)) {
        return res.status(400).json({ message: 'All Project Review checklist items must be verified before approving' });
      }
      if (!assignedTeamLeader || !plannedStartDate || !plannedCompletionDate) {
        return res.status(400).json({ message: 'Team Leader, Target Start Date, and Expected Completion Date are required for approval' });
      }
      if (new Date(plannedStartDate) > new Date(plannedCompletionDate)) {
        return res.status(400).json({ message: 'Target Start Date must be on or before Expected Completion Date' });
      }
    }

    job.projectReview = {
      checklist: cleanChecklist,
      notes: cleanNotes,
      assignedTeamLeader: decision === 'Approve' ? assignedTeamLeader : undefined,
      plannedStartDate: decision === 'Approve' && plannedStartDate ? new Date(plannedStartDate) : undefined,
      plannedCompletionDate: decision === 'Approve' && plannedCompletionDate ? new Date(plannedCompletionDate) : undefined,
      decision,
      reviewedBy: req.user._id,
      reviewedAt: new Date(),
    };

    if (decision === 'Approve') {
      job.overallStatus = 'Project Approved';
      job.currentModule = 8;

      // Auto-populate the 5 default production stages if none exist yet
      if (!job.productionTasks?.length) {
        const defaultWorker = await User.findOne({ role: 'worker', isActive: true }).lean();
        const stageNames = ['Cutting', 'Assembly', 'Finishing', 'Polishing', 'Pre-QC'];
        const startMs = job.projectReview.plannedStartDate
          ? new Date(job.projectReview.plannedStartDate).getTime()
          : Date.now();
        const endMs = job.projectReview.plannedCompletionDate
          ? new Date(job.projectReview.plannedCompletionDate).getTime()
          : startMs + 5 * 86400000;
        const spanMs = Math.max(endMs - startMs, 86400000);

        job.productionTasks = stageNames.map((stageName, idx) => ({
          taskName: stageName,
          assignedWorker:
            stageName === 'Pre-QC'
              ? assignedTeamLeader
              : defaultWorker?._id || assignedTeamLeader,
          dueDate: new Date(startMs + Math.round(((idx + 1) / stageNames.length) * spanMs)),
          status: 'Not Started',
          progressPercent: 0,
          remarks: '',
        }));
      }
    } else if (decision === 'Return') {
      job.overallStatus = 'On Hold';
      job.currentModule = 6;
    } else {
      job.overallStatus = 'Project Rejected';
    }

    job.auditTrail.push({
      module: 'M07',
      action: `Project ${decision}`,
      details: cleanNotes || `Project ${decision}`,
      performedBy: req.user._id,
    });

    // Save FIRST before mutating Order or sending notifications
    await job.save();

    if (decision === 'Approve') {
      await Order.findByIdAndUpdate(job.order._id, { status: 'In Production' });
      await createNotification({
        recipientUser: assignedTeamLeader,
        title: `New Project Assigned (${job.jobId})`,
        message: `Sales Manager approved ${job.jobId} and assigned it to you for production.`,
        module: 'M08',
        orderId: job.order.orderId,
        jobId: job.jobId,
        link: '/app/production',
      });
    } else if (decision === 'Return') {
      await createNotification({
        recipientRole: 'po_team',
        title: `Project Returned for Rework (${job.jobId})`,
        message: `Sales Manager returned ${job.jobId} to PO Team: ${cleanNotes}`,
        module: 'M06',
        orderId: job.order.orderId,
        jobId: job.jobId,
        link: '/app/readiness',
      });
    } else {
      await createNotification({
        recipientRole: 'po_team',
        title: `Project Rejected (${job.jobId})`,
        message: `Sales Manager rejected ${job.jobId}: ${cleanNotes}`,
        module: 'M07',
        orderId: job.order.orderId,
        jobId: job.jobId,
        link: '/app/orders',
      });
    }

    const populated = await Job.findById(job._id)
      .populate({ path: 'order', populate: { path: 'customer' } })
      .populate('projectReview.assignedTeamLeader', 'name email')
      .populate('projectReview.reviewedBy', 'name role')
      .lean();

    res.json(populated);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Helper to store production progress photos on Cloudinary (or local fallback)
async function storeProductionPhotos(files = [], folder, userId) {
  const saved = [];
  const useCloud = isCloudinaryConfigured();
  try {
    for (const f of files) {
      if (useCloud) {
        const up = await uploadFileToCloudinary(f, folder);
        saved.push({
          originalName: f.originalname,
          filename: up.publicId,
          path: up.url,
          storageProvider: 'cloudinary',
          publicId: up.publicId,
          resourceType: up.resourceType,
          mimeType: f.mimetype,
          size: up.bytes || f.size,
          uploadedBy: userId,
          uploadedAt: new Date(),
        });
      } else {
        const local = f.buffer ? saveBufferLocally(f) : { filename: f.filename, path: `/uploads/${f.filename}` };
        saved.push({
          originalName: f.originalname,
          filename: local.filename,
          path: local.path,
          storageProvider: 'local',
          mimeType: f.mimetype,
          size: f.size,
          uploadedBy: userId,
          uploadedAt: new Date(),
        });
      }
    }
    return saved;
  } catch (err) {
    for (const p of saved) {
      if (p.storageProvider === 'cloudinary' && p.publicId) {
        await deleteFromCloudinary(p.publicId, p.resourceType);
      } else if (p.filename) {
        removeStoredFile(p.filename);
      }
    }
    throw err;
  }
}

async function populateJobForM08(jobId) {
  return Job.findById(jobId)
    .populate({ path: 'order', populate: { path: 'customer' } })
    .populate('projectReview.assignedTeamLeader', 'name email')
    .populate('projectReview.reviewedBy', 'name role')
    .populate('productionTasks.assignedWorker', 'name email')
    .populate('productionCompletedBy', 'name role')
    .populate('materialConsumption.loggedBy', 'name role')
    .lean();
}

// M08: Create Production Task
router.post('/:id/tasks', authenticate, authorizeRoles('team_leader'), async (req, res) => {
  try {
    const { taskName, assignedWorker, dueDate, remarks } = req.body;
    const job = await Job.findById(req.params.id);
    if (!job) return res.status(404).json({ message: 'Job not found' });
    if (job.currentModule !== 8) {
      return res.status(400).json({ message: 'Tasks can only be assigned while job is in Production (Module 08)' });
    }

    if (!taskName || taskName.trim().length < 2 || !assignedWorker || !dueDate) {
      return res.status(400).json({ message: 'Task Name, Assigned Worker, and Due Date are required' });
    }

    job.productionTasks.push({
      taskName: taskName.trim(),
      assignedWorker,
      dueDate: new Date(dueDate),
      status: 'Not Started',
      progressPercent: 0,
      remarks: remarks?.trim() || '',
    });
    if (job.overallStatus === 'Project Approved') {
      job.overallStatus = 'In Production';
    }
    job.auditTrail.push({
      module: 'M08',
      action: 'Task Assigned',
      details: `Assigned "${taskName}"`,
      performedBy: req.user._id,
    });
    await job.save();

    await createNotification({
      recipientUser: assignedWorker,
      title: `New Production Task (${job.jobId})`,
      message: `You were assigned "${taskName}" for ${job.jobId}.`,
      module: 'M08',
      jobId: job.jobId,
      link: '/app/production',
    });

    res.status(201).json(await populateJobForM08(job._id));
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// M08: Update Production Task Progress + Photos (Cloudinary-backed)
router.patch(
  '/:id/tasks/:taskId',
  authenticate,
  authorizeRoles('team_leader', 'worker'),
  orderUploadMiddleware.array('progressPhotos', 5),
  async (req, res) => {
    let uploadedPhotos = [];
    try {
      const { status, progressPercent, remarks } = req.body;
      const job = await Job.findById(req.params.id);
      if (!job) return res.status(404).json({ message: 'Job not found' });
      if (job.currentModule !== 8) {
        return res.status(400).json({ message: 'Only active Production (Module 08) tasks can be updated' });
      }

      const task = job.productionTasks.id(req.params.taskId);
      if (!task) return res.status(404).json({ message: 'Production task not found' });

      if (status) {
        if (!['Not Started', 'In Progress', 'Blocked', 'Completed'].includes(status)) {
          return res.status(400).json({ message: 'Invalid task status' });
        }
        task.status = status;
      }
      if (progressPercent !== undefined) {
        const pct = Number(progressPercent);
        if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
          return res.status(400).json({ message: 'Progress Percentage must be 0–100' });
        }
        task.progressPercent = pct;
        if (pct === 100) {
          task.status = 'Completed';
        } else if (pct > 0 && task.status === 'Not Started') {
          task.status = 'In Progress';
        }
      }
      if (task.status === 'Completed') task.progressPercent = 100;
      if (remarks !== undefined) task.remarks = remarks.trim();

      if (req.files?.length) {
        uploadedPhotos = await storeProductionPhotos(
          req.files,
          `woodcraft/production/${job.jobId}`,
          req.user._id
        );
        task.photos.push(...uploadedPhotos);
      }

      task.updatedAt = new Date();
      job.overallStatus = 'In Production';
      await job.save();
      res.json(await populateJobForM08(job._id));
    } catch (err) {
      for (const p of uploadedPhotos) {
        if (p.storageProvider === 'cloudinary' && p.publicId) {
          await deleteFromCloudinary(p.publicId, p.resourceType);
        } else if (p.filename) {
          removeStoredFile(p.filename);
        }
      }
      res.status(400).json({ message: err?.message || 'Failed to update task' });
    }
  }
);

// M08: Optional Material Consumption Log
router.post('/:id/consumption', authenticate, authorizeRoles('team_leader', 'worker'), async (req, res) => {
  try {
    const { materialName, usedQty, unit, notes } = req.body;
    const job = await Job.findById(req.params.id);
    if (!job) return res.status(404).json({ message: 'Job not found' });
    if (job.currentModule !== 8) {
      return res.status(400).json({ message: 'Material consumption can only be logged during Production (Module 08)' });
    }
    const qty = Number(usedQty);
    if (!materialName?.trim() || !Number.isFinite(qty) || qty <= 0 || !unit?.trim()) {
      return res.status(400).json({ message: 'Material name, positive quantity, and unit are required' });
    }
    job.materialConsumption.push({
      materialName: materialName.trim(),
      usedQty: qty,
      unit: unit.trim(),
      notes: (notes || '').trim(),
      loggedBy: req.user._id,
      loggedAt: new Date(),
    });
    await job.save();
    res.status(201).json(await populateJobForM08(job._id));
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// M08: Submit Production Completion for QC
router.post('/:id/submit-qc', authenticate, authorizeRoles('team_leader', 'worker'), async (req, res) => {
  try {
    const { completionRemarks } = req.body;
    const job = await Job.findById(req.params.id).populate('order');
    if (!job) return res.status(404).json({ message: 'Job not found' });
    if (job.currentModule !== 8) {
      return res.status(400).json({ message: 'Job is not currently in Production (Module 08)' });
    }

    if (!job.productionTasks.length) {
      return res.status(400).json({ message: 'Add at least one production task before submitting for QC' });
    }
    for (const t of job.productionTasks) {
      if (t.progressPercent >= 100 && t.status !== 'Completed') {
        t.status = 'Completed';
      }
    }
    const incomplete = job.productionTasks.filter((t) => t.status !== 'Completed');
    if (incomplete.length > 0) {
      return res.status(400).json({ message: 'All production tasks must be Completed before submitting for QC' });
    }
    const cleanRemarks =
      typeof completionRemarks === 'string' && completionRemarks.trim()
        ? completionRemarks.trim()
        : 'All production stages completed. Ready for Quality Control.';

    job.productionCompletionRemarks = cleanRemarks;
    job.productionCompletedBy = req.user._id;
    job.productionCompletedAt = new Date();
    job.overallStatus = 'Production Completed';
    job.currentModule = 9;
    job.auditTrail.push({
      module: 'M08',
      action: 'Submitted for QC',
      details: cleanRemarks,
      performedBy: req.user._id,
    });
    await job.save();

    await createNotification({
      recipientRole: 'sales_manager',
      title: `Production Completed — QC Pending (${job.jobId})`,
      message: `${job.jobId} is ready for Quality Control inspection.`,
      module: 'M09',
      orderId: job.order.orderId,
      jobId: job.jobId,
      link: '/app/qc',
    });

    res.json(await populateJobForM08(job._id));
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// M09: Quality Control (QC) Inspection (Sales Manager only, Cloudinary photos)
router.post(
  '/:id/qc',
  authenticate,
  authorizeRoles('sales_manager'),
  orderUploadMiddleware.array('qcPhotos', 5),
  async (req, res) => {
    let uploadedPhotos = [];
    try {
      const payload = typeof req.body.data === 'string' ? JSON.parse(req.body.data) : req.body;
      const { checklist, result, defectDescription } = payload;
      const job = await Job.findById(req.params.id).populate('order');
      if (!job) return res.status(404).json({ message: 'Job not found' });
      if (job.currentModule !== 9) {
        return res.status(400).json({ message: 'This job is not currently awaiting Quality Control (Module 09)' });
      }

      if (!['Approved', 'Rework Required', 'Rejected'].includes(result)) {
        return res.status(400).json({ message: 'QC Result must be Approved, Rework Required, or Rejected' });
      }

      const cleanChecklist = Array.isArray(checklist)
        ? checklist
            .filter((c) => c && typeof c.item === 'string')
            .map((c) => ({
              item: c.item.trim(),
              status: ['Pass', 'Fail', 'Not Applicable'].includes(c.status) ? c.status : 'Pass',
              remarks: typeof c.remarks === 'string' ? c.remarks.trim().slice(0, 300) : '',
            }))
        : [];

      const hasFailedItem = cleanChecklist.some((c) => c.status === 'Fail');
      if (result === 'Approved' && hasFailedItem) {
        return res.status(400).json({
          message: 'Cannot mark QC Passed while one or more checklist parameters are marked Fail.',
        });
      }

      const cleanDefect = typeof defectDescription === 'string' ? defectDescription.trim() : '';
      if (cleanDefect.length > 1000) {
        return res.status(400).json({ message: 'Defect Description cannot exceed 1000 characters' });
      }
      if (['Rework Required', 'Rejected'].includes(result) && !cleanDefect) {
        return res.status(400).json({ message: 'Defect Description is required for Rework Required or Rejected' });
      }

      if (req.files?.length) {
        uploadedPhotos = await storeProductionPhotos(
          req.files,
          `woodcraft/qc/${job.jobId}`,
          req.user._id
        );
      }

      const inspectedAt = new Date();
      const snapshot = {
        checklist: cleanChecklist,
        result,
        defectDescription: cleanDefect,
        photos: uploadedPhotos,
        inspectedBy: req.user._id,
        inspectedAt,
      };

      job.qcInspection = snapshot;
      job.qcHistory.push(snapshot);

      if (result === 'Approved') {
        job.overallStatus = 'QC Approved';
        job.currentModule = 10;
      } else if (result === 'Rework Required') {
        job.overallStatus = 'Rework Required';
        job.currentModule = 8;
      } else {
        job.overallStatus = 'QC Rejected';
      }

      job.auditTrail.push({
        module: 'M09',
        action: `QC ${result}`,
        details: cleanDefect || 'Passed all quality checks',
        performedBy: req.user._id,
      });

      // Save FIRST before sending notifications
      await job.save();

      if (result === 'Approved') {
        await createNotification({
          recipientRole: 'accounts',
          title: `QC Approved — Final Payment (${job.jobId})`,
          message: `${job.jobId} passed QC. Ready for Final Payment verification.`,
          module: 'M10',
          orderId: job.order.orderId,
          jobId: job.jobId,
          link: '/app/payments/final',
        });
      } else if (result === 'Rework Required') {
        await createNotification({
          recipientUser: job.projectReview?.assignedTeamLeader || undefined,
          recipientRole: job.projectReview?.assignedTeamLeader ? undefined : 'team_leader',
          title: `QC Rework Required (${job.jobId})`,
          message: `QC requested rework for ${job.jobId}: ${cleanDefect}`,
          module: 'M08',
          orderId: job.order.orderId,
          jobId: job.jobId,
          link: '/app/production',
        });
      } else {
        await createNotification({
          recipientRole: 'admin',
          title: `QC Rejected (${job.jobId})`,
          message: `Sales Manager rejected ${job.jobId} during QC: ${cleanDefect}`,
          module: 'M09',
          orderId: job.order.orderId,
          jobId: job.jobId,
          link: `/app/jobs/${job._id}`,
        });
      }

      const populated = await Job.findById(job._id)
        .populate({ path: 'order', populate: { path: 'customer' } })
        .populate('productionCompletedBy', 'name role')
        .populate('qcInspection.inspectedBy', 'name role')
        .populate('qcHistory.inspectedBy', 'name role')
        .lean();

      res.json(populated);
    } catch (err) {
      for (const p of uploadedPhotos) {
        if (p.storageProvider === 'cloudinary' && p.publicId) {
          await deleteFromCloudinary(p.publicId, p.resourceType);
        } else if (p.filename) {
          removeStoredFile(p.filename);
        }
      }
      res.status(400).json({ message: err?.message || 'Failed to submit QC result' });
    }
  }
);

// M11: Final Approval & Dispatch Authorization (Admin only)
router.post('/:id/dispatch-approval', authenticate, authorizeRoles('admin'), async (req, res) => {
  try {
    const { deliveryAddressConfirmed, decision, remarks } = req.body;
    const job = await Job.findById(req.params.id).populate({
      path: 'order',
      populate: { path: 'customer' },
    });
    if (!job) return res.status(404).json({ message: 'Job not found' });
    if (job.currentModule !== 11) {
      return res.status(400).json({
        message: 'This job is not currently awaiting Final Dispatch Authorization (Module 11)',
      });
    }

    if (!['Approve Dispatch', 'Hold', 'Return'].includes(decision)) {
      return res.status(400).json({ message: 'Dispatch Decision must be Approve Dispatch, Hold, or Return' });
    }

    const cleanRemarks = typeof remarks === 'string' ? remarks.trim() : '';
    if (cleanRemarks.length > 500) {
      return res.status(400).json({ message: 'Final Approval Remarks cannot exceed 500 characters' });
    }
    if (['Hold', 'Return'].includes(decision) && cleanRemarks.length < 3) {
      return res.status(400).json({
        message: `Remarks (min 3 characters) are required when selecting "${decision}".`,
      });
    }

    const payments = await Payment.find({
      order: job.order._id,
      status: { $in: ['Partially Paid', 'Verified', 'Cleared'] },
    }).lean();
    const totalPaid = Math.round(payments.reduce((sum, p) => sum + p.amount, 0) * 100) / 100;
    const orderValue = Number(job.order.orderValue || 0);
    const hasClearedStatus =
      job.order.status === 'Payment Cleared' ||
      job.overallStatus === 'Final Payment Cleared' ||
      Boolean(job.finalBilling?.invoiceNumber);
    const hasFullBalanceCoverage = orderValue <= 0 || totalPaid + 0.01 >= orderValue;

    const qcGate = job.qcInspection?.result === 'Approved';
    const paymentGate = hasClearedStatus && hasFullBalanceCoverage;
    const addrConfirmed = Boolean(deliveryAddressConfirmed);

    if (decision === 'Approve Dispatch') {
      if (!qcGate) {
        return res.status(400).json({ message: 'QC must be Approved before dispatch authorization' });
      }
      if (!hasClearedStatus) {
        return res.status(400).json({ message: 'Final Payment must be marked Cleared in Module 10 before dispatch' });
      }
      if (!hasFullBalanceCoverage) {
        const remaining = Math.max(Math.round((orderValue - totalPaid) * 100) / 100, 0);
        return res.status(400).json({
          message: `Cannot authorize dispatch while ₹${remaining.toLocaleString('en-IN')} balance remains unpaid.`,
        });
      }
      if (!addrConfirmed) {
        return res.status(400).json({ message: 'Delivery Address Confirmation is required' });
      }
    }

    const authorizedAt = new Date();
    const snapshot = {
      qcStatusGate: qcGate,
      paymentClearanceGate: paymentGate,
      deliveryAddressConfirmed: addrConfirmed,
      decision,
      remarks: cleanRemarks,
      authorizedBy: req.user._id,
      authorizedAt,
    };

    job.dispatchApproval = snapshot;
    job.dispatchHistory.push(snapshot);

    if (decision === 'Approve Dispatch') {
      job.overallStatus = 'Dispatch Authorized';
      job.currentModule = 12;
    } else if (decision === 'Hold') {
      job.overallStatus = 'On Hold';
    } else {
      job.currentModule = 10;
      job.overallStatus = 'QC Approved';
    }

    job.auditTrail.push({
      module: 'M11',
      action: `Dispatch: ${decision}`,
      details: cleanRemarks || decision,
      performedBy: req.user._id,
    });

    // Save FIRST before emitting notifications
    await job.save();

    if (decision === 'Approve Dispatch') {
      await createNotification({
        recipientRole: 'sales_executive',
        title: `Dispatch Authorized (${job.jobId})`,
        message: `Admin authorized dispatch for ${job.jobId}. Please coordinate delivery with customer.`,
        module: 'M12',
        orderId: job.order.orderId,
        jobId: job.jobId,
        link: '/app/delivery-coordination',
      });
    } else if (decision === 'Return') {
      await createNotification({
        recipientRole: 'accounts',
        title: `Dispatch Returned to Accounts (${job.jobId})`,
        message: `Admin returned ${job.jobId} from Module 11: ${cleanRemarks}`,
        module: 'M10',
        orderId: job.order.orderId,
        jobId: job.jobId,
        link: '/app/payments/final',
      });
    } else {
      await createNotification({
        recipientRole: 'sales_manager',
        title: `Dispatch Put On Hold (${job.jobId})`,
        message: `Admin placed ${job.jobId} on hold at Module 11: ${cleanRemarks}`,
        module: 'M11',
        orderId: job.order.orderId,
        jobId: job.jobId,
        link: `/app/jobs/${job._id}`,
      });
    }

    const populated = await Job.findById(job._id)
      .populate({
        path: 'order',
        populate: [{ path: 'customer' }, { path: 'createdBy', select: 'name role' }],
      })
      .populate('qcInspection.inspectedBy', 'name role')
      .populate('finalBilling.clearedBy', 'name role')
      .populate('dispatchApproval.authorizedBy', 'name role')
      .populate('dispatchHistory.authorizedBy', 'name role')
      .populate('auditTrail.performedBy', 'name role')
      .lean();

    const updatedPayments = await Payment.find({ order: job.order._id })
      .populate('verifiedBy', 'name role')
      .lean();

    res.json({ ...populated, payments: updatedPayments });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

async function populateJobForM12(id) {
  return Job.findById(id)
    .populate({
      path: 'order',
      populate: [{ path: 'customer' }, { path: 'createdBy', select: 'name role' }],
    })
    .populate('dispatchApproval.authorizedBy', 'name role')
    .populate('deliveryCoordination.coordinatedBy', 'name role')
    .populate('coordinationLogs.loggedBy', 'name role')
    .populate('customerFeedback.submittedBy', 'name role')
    .populate('deliveryManagement.assignedMember', 'name email')
    .populate('deliveryManagement.completedBy', 'name role')
    .populate('auditTrail.performedBy', 'name role')
    .lean();
}

function isPastDateOnly(dateStr) {
  if (!dateStr) return false;
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return true;
  const inputDay = String(dateStr).slice(0, 10);
  const now = new Date();
  const todayDay = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return inputDay < todayDay;
}

// M12: Customer Delivery Coordination (Sales Executive only)
router.post('/:id/delivery-coordination', authenticate, authorizeRoles('sales_executive'), async (req, res) => {
  try {
    const {
      contactConfirmation,
      confirmedDeliveryDate,
      installationDate,
      deliveryTeam,
      installationTeam,
      timeSlot,
      installationRequired,
      notes,
    } = req.body;
    const job = await Job.findById(req.params.id).populate('order');
    if (!job) return res.status(404).json({ message: 'Job not found' });
    if (job.currentModule !== 12) {
      return res.status(400).json({
        message: 'This job is not currently awaiting Delivery Coordination (Module 12)',
      });
    }

    if (!['Confirmed', 'Not Reachable', 'Reschedule Requested'].includes(contactConfirmation)) {
      return res.status(400).json({ message: 'Customer Contact Confirmation is required' });
    }
    const cleanNotes = typeof notes === 'string' ? notes.trim() : '';
    if (cleanNotes.length > 500) {
      return res.status(400).json({ message: 'Coordination Notes cannot exceed 500 characters' });
    }
    const cleanDeliveryTeam = typeof deliveryTeam === 'string' ? deliveryTeam.trim().slice(0, 80) : '';
    const cleanInstallTeam = typeof installationTeam === 'string' ? installationTeam.trim().slice(0, 80) : '';
    const installReq = Boolean(installationRequired);

    if (contactConfirmation === 'Confirmed') {
      if (!confirmedDeliveryDate || !timeSlot) {
        return res.status(400).json({
          message: 'Confirmed Delivery Date and Time Slot are required when confirmed',
        });
      }
      if (isPastDateOnly(confirmedDeliveryDate)) {
        return res.status(400).json({ message: 'Confirmed Delivery Date cannot be in the past' });
      }
      if (installReq && installationDate && isPastDateOnly(installationDate)) {
        return res.status(400).json({ message: 'Installation Date cannot be in the past' });
      }
      if (
        installReq &&
        installationDate &&
        String(installationDate).slice(0, 10) < String(confirmedDeliveryDate).slice(0, 10)
      ) {
        return res.status(400).json({
          message: 'Installation Date cannot be earlier than the Delivery Date',
        });
      }
    }

    job.deliveryCoordination = {
      contactConfirmation,
      confirmedDeliveryDate: confirmedDeliveryDate ? new Date(confirmedDeliveryDate) : undefined,
      installationDate: installReq && installationDate ? new Date(installationDate) : undefined,
      deliveryTeam: cleanDeliveryTeam,
      installationTeam: installReq ? cleanInstallTeam : '',
      timeSlot: timeSlot || '',
      installationRequired: installReq,
      notes: cleanNotes,
      coordinatedBy: req.user._id,
      coordinatedAt: new Date(),
    };

    const autoLogText =
      contactConfirmation === 'Confirmed'
        ? `Contacted customer & confirmed delivery for ${String(confirmedDeliveryDate).slice(0, 10)} (${timeSlot})${cleanDeliveryTeam ? ` • Team: ${cleanDeliveryTeam}` : ''}${installReq && cleanInstallTeam ? ` / ${cleanInstallTeam}` : ''}. Shared schedule with delivery team.`
        : `Customer status: ${contactConfirmation}${cleanNotes ? ` — ${cleanNotes}` : ''}`;

    job.coordinationLogs.push({
      activity: autoLogText.slice(0, 500),
      loggedBy: req.user._id,
      loggedAt: new Date(),
    });

    if (contactConfirmation === 'Confirmed') {
      job.overallStatus = 'Delivery Scheduled';
      job.currentModule = 13;
      if (!job.deliveryManagement?.checklist?.length) {
        job.deliveryManagement = {
          ...(job.deliveryManagement?.toObject ? job.deliveryManagement.toObject() : job.deliveryManagement || {}),
          status: 'Assigned',
          checklist: DEFAULT_DELIVERY_CHECKLIST.map((task) => ({ task, done: false })),
        };
      }
    }

    job.auditTrail.push({
      module: 'M12',
      action: `Delivery Coordination: ${contactConfirmation}`,
      details: cleanNotes || `Slot: ${timeSlot || 'N/A'}`,
      performedBy: req.user._id,
    });

    // Save FIRST before emitting notification
    await job.save();

    if (contactConfirmation === 'Confirmed') {
      await createNotification({
        recipientRole: 'delivery_team',
        title: `Delivery Scheduled (${job.jobId})`,
        message: `Delivery confirmed for ${new Date(confirmedDeliveryDate).toLocaleDateString('en-IN')} (${timeSlot})${cleanDeliveryTeam ? ` • ${cleanDeliveryTeam}` : ''}.`,
        module: 'M13',
        orderId: job.order.orderId,
        jobId: job.jobId,
        link: '/app/delivery',
      });
    }

    res.json(await populateJobForM12(job._id));
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// M12: Append Customer Coordination Log Entry
router.post('/:id/coordination-log', authenticate, authorizeRoles('sales_executive'), async (req, res) => {
  try {
    const cleanActivity = typeof req.body?.activity === 'string' ? req.body.activity.trim() : '';
    if (cleanActivity.length < 3 || cleanActivity.length > 500) {
      return res.status(400).json({ message: 'Log activity must be between 3 and 500 characters' });
    }
    const job = await Job.findById(req.params.id);
    if (!job) return res.status(404).json({ message: 'Job not found' });
    if (job.currentModule < 12) {
      return res.status(400).json({ message: 'Coordination logs are available from Module 12 onward' });
    }

    job.coordinationLogs.push({
      activity: cleanActivity,
      loggedBy: req.user._id,
      loggedAt: new Date(),
    });
    job.auditTrail.push({
      module: 'M12',
      action: 'Coordination Log Added',
      details: cleanActivity,
      performedBy: req.user._id,
    });
    await job.save();
    res.status(201).json(await populateJobForM12(job._id));
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// M12: Customer Confirmation, Feedback & Rating (with optional Order Closure)
router.post('/:id/customer-feedback', authenticate, authorizeRoles('sales_executive'), async (req, res) => {
  try {
    const {
      deliveryConfirmed,
      installationConfirmed,
      feedback,
      rating,
      finalRemarks,
      closeOrder,
    } = req.body;
    const job = await Job.findById(req.params.id).populate('order');
    if (!job) return res.status(404).json({ message: 'Job not found' });
    if (job.currentModule < 12) {
      return res.status(400).json({ message: 'Customer feedback is available from Module 12 onward' });
    }

    const delConf = Boolean(deliveryConfirmed);
    const instConf = Boolean(installationConfirmed);
    const instReq = Boolean(job.deliveryCoordination?.installationRequired);
    const cleanFeedback = typeof feedback === 'string' ? feedback.trim() : '';
    const cleanRemarks = typeof finalRemarks === 'string' ? finalRemarks.trim() : '';
    const numRating = rating !== undefined && rating !== '' && rating !== null ? Number(rating) : undefined;

    if (numRating !== undefined && (!Number.isInteger(numRating) || numRating < 1 || numRating > 5)) {
      return res.status(400).json({ message: 'Rating must be an integer between 1 and 5' });
    }
    if (cleanFeedback.length > 1000) {
      return res.status(400).json({ message: 'Customer Feedback cannot exceed 1000 characters' });
    }
    if (cleanRemarks.length > 500) {
      return res.status(400).json({ message: 'Final Remarks cannot exceed 500 characters' });
    }
    if (closeOrder) {
      const m13Finished =
        Boolean(job.deliveryManagement?.completedAt) ||
        ['Delivered', 'Installed'].includes(job.deliveryManagement?.status);
      if (!m13Finished) {
        return res.status(400).json({
          message:
            'Module 13 (Delivery & Installation Team) must complete delivery before closing the order. You can still save feedback now.',
        });
      }
      if (!delConf) {
        return res.status(400).json({ message: 'Delivery Confirmation (Yes) is required to close the order' });
      }
      if (instReq && !instConf) {
        return res.status(400).json({
          message: 'Installation Confirmation (Yes) is required before closing this order',
        });
      }
    }

    const submittedAt = new Date();
    job.customerFeedback = {
      deliveryConfirmed: delConf,
      installationConfirmed: instConf,
      feedback: cleanFeedback,
      rating: numRating,
      finalRemarks: cleanRemarks,
      submittedBy: req.user._id,
      submittedAt,
    };

    const logNote = closeOrder
      ? `Order closed after customer confirmation${numRating ? ` (${numRating}/5 stars)` : ''}.${cleanFeedback ? ` "${cleanFeedback.slice(0, 120)}"` : ''}`
      : `Customer confirmation & feedback updated${numRating ? ` (${numRating}/5 stars)` : ''}.`;
    job.coordinationLogs.push({
      activity: logNote.slice(0, 500),
      loggedBy: req.user._id,
      loggedAt: submittedAt,
    });

    if (closeOrder) {
      job.overallStatus = 'Completed';
      job.currentModule = 13;
      await Order.findByIdAndUpdate(job.order._id, { status: 'Completed' });
    }

    job.auditTrail.push({
      module: 'M12',
      action: closeOrder ? 'Order Closed with Customer Feedback' : 'Customer Feedback Recorded',
      details: logNote,
      performedBy: req.user._id,
    });

    await job.save();

    if (closeOrder) {
      await createNotification({
        recipientRole: 'admin',
        title: `Order Completed & Closed (${job.jobId})`,
        message: `${job.jobId} closed by Sales Executive with customer confirmation${numRating ? ` (${numRating}/5 ★)` : ''}.`,
        module: 'M12',
        orderId: job.order.orderId,
        jobId: job.jobId,
        link: `/app/jobs/${job._id}`,
      });
    }

    res.json(await populateJobForM12(job._id));
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

const DEFAULT_DELIVERY_CHECKLIST = [
  'Picked up furniture (from production/store)',
  'Verified item, quantity & condition',
  'Delivered to customer location',
  'Unloading and safe handling',
  'Installation / assembly (as per design)',
  'Quality check (stability, finish, fit)',
  'Customer verification & confirmation',
];

const VALID_DELIVERY_STATUSES = new Set([
  'Assigned',
  'Picked Up',
  'Out for Delivery',
  'Delivered',
  'Installation In Progress',
  'Installed',
  'Failed',
]);

function isFutureDateOnly(dateStr) {
  if (!dateStr) return false;
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return true;
  const inputDay = String(dateStr).slice(0, 10);
  const now = new Date();
  const todayDay = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return inputDay > todayDay;
}

async function populateJobForM13(id) {
  return Job.findById(id)
    .populate({
      path: 'order',
      populate: [{ path: 'customer' }, { path: 'createdBy', select: 'name role' }],
    })
    .populate('deliveryCoordination.coordinatedBy', 'name role')
    .populate('deliveryManagement.assignedMember', 'name email')
    .populate('deliveryManagement.completedBy', 'name role')
    .populate('customerFeedback.submittedBy', 'name role')
    .populate('auditTrail.performedBy', 'name role')
    .lean();
}

// M13: Delivery & Installation Management (Cloudinary-backed, strict guards)
router.post(
  '/:id/delivery',
  authenticate,
  authorizeRoles('delivery_team'),
  orderUploadMiddleware.array('deliveryPhotos', 5),
  async (req, res) => {
    let uploadedPhotos = [];
    try {
      const payload = typeof req.body.data === 'string' ? JSON.parse(req.body.data) : req.body;
      const {
        assignedMember,
        status,
        checklist,
        installationNotes,
        completionDate,
        customerConfirmed,
        acknowledgementType,
        customerAcknowledgement,
        signatureDataUrl,
        completionRemarks,
        completeJob,
      } = payload;

      const job = await Job.findById(req.params.id).populate('order');
      if (!job) return res.status(404).json({ message: 'Job not found' });
      if (job.currentModule !== 13) {
        return res.status(400).json({
          message: 'This job is not currently assigned to Delivery & Installation (Module 13)',
        });
      }
      if (job.overallStatus === 'Completed') {
        return res.status(400).json({ message: 'This job is already completed and locked' });
      }

      const nextStatus = status || job.deliveryManagement?.status || 'Assigned';
      if (!VALID_DELIVERY_STATUSES.has(nextStatus)) {
        return res.status(400).json({ message: 'Invalid delivery status' });
      }

      const cleanNotes =
        typeof installationNotes === 'string'
          ? installationNotes.trim()
          : job.deliveryManagement?.installationNotes || '';
      if (cleanNotes.length > 1000) {
        return res.status(400).json({ message: 'Installation Notes cannot exceed 1000 characters' });
      }
      const cleanRemarks =
        typeof completionRemarks === 'string'
          ? completionRemarks.trim()
          : job.deliveryManagement?.completionRemarks || '';
      if (cleanRemarks.length > 500) {
        return res.status(400).json({ message: 'Completion Remarks cannot exceed 500 characters' });
      }

      if (completionDate && isFutureDateOnly(completionDate)) {
        return res.status(400).json({ message: 'Completion Date cannot be in the future' });
      }

      const existingChecklist = job.deliveryManagement?.checklist?.length
        ? job.deliveryManagement.checklist.map((c) => ({
            task: c.task,
            done: Boolean(c.done),
            updatedAt: c.updatedAt,
          }))
        : DEFAULT_DELIVERY_CHECKLIST.map((task) => ({ task, done: false }));

      const cleanChecklist = Array.isArray(checklist)
        ? checklist
            .filter((c) => c && typeof c.task === 'string' && c.task.trim())
            .map((c) => ({
              task: c.task.trim(),
              done: Boolean(c.done),
              updatedAt: new Date(),
            }))
        : existingChecklist;

      const cleanAckType = acknowledgementType || job.deliveryManagement?.acknowledgementType || '';
      const cleanAckValue =
        typeof customerAcknowledgement === 'string'
          ? customerAcknowledgement.trim()
          : job.deliveryManagement?.customerAcknowledgement || '';
      const cleanSigUrl =
        typeof signatureDataUrl === 'string' && signatureDataUrl.startsWith('data:image/png;base64,')
          ? signatureDataUrl.slice(0, 200000)
          : signatureDataUrl === ''
            ? ''
            : job.deliveryManagement?.signatureDataUrl || '';
      const custConf = Boolean(customerConfirmed);

      if (completeJob) {
        if (!['Delivered', 'Installed'].includes(nextStatus)) {
          return res.status(400).json({
            message: 'Delivery Status must be Delivered or Installed to complete job',
          });
        }
        if (job.deliveryCoordination?.installationRequired && nextStatus !== 'Installed') {
          return res.status(400).json({
            message: 'Installation is required for this order; status must be Installed',
          });
        }
        const pendingTasks = cleanChecklist.filter((t) => !t.done);
        if (pendingTasks.length > 0) {
          return res.status(400).json({
            message: `Complete all 7 delivery & installation checklist tasks before closing (${pendingTasks.length} remaining).`,
          });
        }
        if (!custConf) {
          return res.status(400).json({
            message: 'Customer Confirmation (Yes) is required to complete the job',
          });
        }
        if (cleanAckType === 'OTP') {
          if (!/^\d{4,6}$/.test(cleanAckValue)) {
            return res.status(400).json({
              message: 'Valid 4–6 digit Customer OTP is required to complete the job',
            });
          }
        } else if (cleanAckType === 'Signature') {
          if (!cleanSigUrl && cleanAckValue.length < 2) {
            return res.status(400).json({
              message: 'Customer signature (drawn or signed name) is required to complete the job',
            });
          }
        } else {
          return res.status(400).json({
            message: 'Select Signature or OTP confirmation method before completing',
          });
        }
      }

      if (req.files?.length) {
        uploadedPhotos = await storeProductionPhotos(
          req.files,
          `woodcraft/delivery/${job.jobId}`,
          req.user._id
        );
      }

      const existingPhotos = job.deliveryManagement?.deliveryPhotos || [];
      const finalPhotos = [...existingPhotos, ...uploadedPhotos];

      job.deliveryManagement = {
        assignedMember: assignedMember || job.deliveryManagement?.assignedMember,
        status: nextStatus,
        checklist: cleanChecklist,
        deliveryPhotos: finalPhotos,
        installationNotes: cleanNotes,
        completionDate: completionDate
          ? new Date(completionDate)
          : job.deliveryManagement?.completionDate || (completeJob ? new Date() : undefined),
        customerConfirmed: custConf,
        acknowledgementType: cleanAckType,
        customerAcknowledgement: cleanAckValue,
        signatureDataUrl: cleanAckType === 'Signature' ? cleanSigUrl : '',
        completionRemarks: cleanRemarks,
        ...(completeJob ? { completedBy: req.user._id, completedAt: new Date() } : {}),
      };

      if (completeJob) {
        job.overallStatus = 'Completed';
      } else if (nextStatus === 'Out for Delivery') {
        job.overallStatus = 'Out for Delivery';
      } else if (nextStatus === 'Delivered') {
        job.overallStatus = 'Delivered';
      } else if (nextStatus === 'Installed') {
        job.overallStatus = 'Installed';
      } else if (nextStatus === 'Assigned' || nextStatus === 'Picked Up' || nextStatus === 'Installation In Progress') {
        job.overallStatus = 'Delivery Scheduled';
      }

      job.auditTrail.push({
        module: 'M13',
        action: completeJob ? 'Job Completed' : `Delivery Status: ${nextStatus}`,
        details: cleanRemarks || cleanNotes || `Updated to ${nextStatus}`,
        performedBy: req.user._id,
      });

      // Save FIRST before updating Order or sending notifications
      await job.save();

      if (completeJob) {
        await Order.findByIdAndUpdate(job.order._id, { status: 'Completed' });
        await createNotification({
          recipientRole: 'sales_executive',
          title: `Job Completed & Delivered (${job.jobId})`,
          message: `${job.jobId} delivered & confirmed on-site. Ready for customer feedback & rating.`,
          module: 'M12',
          orderId: job.order.orderId,
          jobId: job.jobId,
          link: '/app/delivery-coordination',
        });
      }

      res.json(await populateJobForM13(job._id));
    } catch (err) {
      for (const p of uploadedPhotos) {
        if (p.storageProvider === 'cloudinary' && p.publicId) {
          await deleteFromCloudinary(p.publicId, p.resourceType);
        } else if (p.filename) {
          removeStoredFile(p.filename);
        }
      }
      res.status(400).json({ message: err?.message || 'Failed to update delivery' });
    }
  }
);

// M13: Delete an on-site delivery photo before job completion
router.delete(
  '/:id/delivery/photos/:photoId',
  authenticate,
  authorizeRoles('delivery_team'),
  async (req, res) => {
    try {
      const job = await Job.findById(req.params.id);
      if (!job) return res.status(404).json({ message: 'Job not found' });
      if (job.currentModule !== 13 || job.overallStatus === 'Completed') {
        return res.status(400).json({ message: 'Photos can only be removed while delivery is active' });
      }
      const photo = job.deliveryManagement?.deliveryPhotos?.id(req.params.photoId);
      if (!photo) return res.status(404).json({ message: 'Photo not found' });

      if (photo.storageProvider === 'cloudinary' && photo.publicId) {
        await deleteFromCloudinary(photo.publicId, photo.resourceType);
      } else if (photo.filename) {
        removeStoredFile(photo.filename);
      }
      photo.deleteOne();
      await job.save();
      res.json(await populateJobForM13(job._id));
    } catch (err) {
      res.status(400).json({ message: err?.message || 'Failed to remove photo' });
    }
  }
);

export default router;
