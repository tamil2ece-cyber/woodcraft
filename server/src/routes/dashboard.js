import express from 'express';
import Order from '../models/Order.js';
import Job from '../models/Job.js';
import Payment from '../models/Payment.js';
import InventoryItem from '../models/InventoryItem.js';
import Notification from '../models/Notification.js';
import { authenticate } from '../middleware/auth.js';

const router = express.Router();

router.get('/summary', authenticate, async (req, res) => {
  try {
    const [
      totalOrders,
      pendingApprovals,
      approvedAwaitingAdvance,
      pendingFinalPaymentJobs,
      totalJobs,
      inProductionJobs,
      qcPendingJobs,
      readyForDeliveryJobs,
      completedJobs,
      lowStockItems,
      recentOrdersRaw,
      recentJobs,
    ] = await Promise.all([
      Order.countDocuments(),
      Order.countDocuments({ status: { $in: ['Submitted', 'Under Review'] } }),
      Order.countDocuments({ status: { $in: ['Approved', 'Partially Paid'] } }),
      Job.countDocuments({ currentModule: 10 }),
      Job.countDocuments(),
      Job.countDocuments({ currentModule: { $in: [7, 8] } }),
      Job.countDocuments({ currentModule: 9 }),
      Job.countDocuments({ currentModule: { $in: [11, 12, 13] }, overallStatus: { $ne: 'Completed' } }),
      Job.countDocuments({ overallStatus: 'Completed' }),
      InventoryItem.countDocuments({ $expr: { $lte: ['$availableQty', '$reorderLevel'] } }),
      Order.find().populate('customer').sort({ updatedAt: -1 }).limit(5).lean(),
      Job.find().populate({ path: 'order', populate: { path: 'customer' } }).sort({ updatedAt: -1 }).limit(5).lean(),
    ]);

    const orderIds = recentOrdersRaw.map((o) => o._id);
    const linkedJobs = orderIds.length
      ? await Job.find({ order: { $in: orderIds } })
          .select('order jobId currentModule overallStatus qcInspection.result deliveryManagement.status updatedAt')
          .lean()
      : [];
    const jobMap = new Map(
      linkedJobs.map((j) => [
        String(j.order),
        {
          _id: j._id,
          jobId: j.jobId,
          currentModule: j.currentModule,
          overallStatus: j.overallStatus,
          qcResult: j.qcInspection?.result || '',
          deliveryStatus: j.deliveryManagement?.status || '',
          updatedAt: j.updatedAt,
        },
      ])
    );
    const recentOrders = recentOrdersRaw.map((o) => ({
      ...o,
      jobSummary: jobMap.get(String(o._id)) || null,
    }));

    const payments = await Payment.find({
      status: { $in: ['Partially Paid', 'Verified', 'Cleared'] },
    }).lean();
    const totalCollected = payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

    res.json({
      kpis: {
        totalOrders,
        pendingApprovals,
        approvedAwaitingAdvance,
        pendingFinalPaymentJobs,
        totalJobs,
        inProductionJobs,
        qcPendingJobs,
        readyForDeliveryJobs,
        completedJobs,
        lowStockItems,
        totalCollected,
      },
      recentOrders,
      recentJobs,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/reports', authenticate, async (req, res) => {
  try {
    const [orders, jobs, payments, inventory] = await Promise.all([
      Order.find().populate('customer').populate('createdBy', 'name').sort({ createdAt: -1 }).lean(),
      Job.find()
        .populate({ path: 'order', populate: { path: 'customer' } })
        .populate('projectReview.assignedTeamLeader', 'name')
        .sort({ createdAt: -1 })
        .lean(),
      Payment.find().populate({ path: 'order', populate: { path: 'customer' } }).sort({ createdAt: -1 }).lean(),
      InventoryItem.find().sort({ materialName: 1 }).lean(),
    ]);

    res.json({ orders, jobs, payments, inventory });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/notifications', authenticate, async (req, res) => {
  try {
    const filter =
      req.user.role === 'admin'
        ? {}
        : {
            $or: [{ recipientRole: req.user.role }, { recipientUser: req.user._id }],
          };
    const items = await Notification.find(filter).sort({ createdAt: -1 }).limit(25).lean();
    res.json(items);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.patch('/notifications/:id/read', authenticate, async (req, res) => {
  try {
    await Notification.findByIdAndUpdate(req.params.id, { isRead: true });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

export default router;
