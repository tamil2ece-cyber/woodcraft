import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema(
  {
    recipientRole: { type: String },
    recipientUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    title: { type: String, required: true },
    message: { type: String, required: true },
    module: { type: String },
    orderId: { type: String },
    jobId: { type: String },
    link: { type: String },
    isRead: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export default mongoose.model('Notification', notificationSchema);
