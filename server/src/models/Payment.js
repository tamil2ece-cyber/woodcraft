import mongoose from 'mongoose';

const paymentSchema = new mongoose.Schema(
  {
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true },
    job: { type: mongoose.Schema.Types.ObjectId, ref: 'Job' },
    paymentType: { type: String, enum: ['Advance', 'Final'], required: true },
    amount: { type: Number, required: true, min: 0.01, max: 999999999.99 },
    paymentDate: { type: Date, required: true },
    paymentMethod: {
      type: String,
      enum: ['Cash', 'UPI', 'Bank Transfer', 'Card', 'Cheque', 'Other'],
      required: true,
    },
    transactionReference: { type: String, trim: true, maxlength: 100 },
    proofAttachment: {
      originalName: String,
      filename: String,
      path: String,
      storageProvider: { type: String, enum: ['cloudinary', 'local'], default: 'local' },
      publicId: String,
      resourceType: String,
      mimeType: String,
      size: Number,
    },
    remarks: { type: String, trim: true, maxlength: 500 },
    invoiceNumber: { type: String, unique: true, sparse: true, trim: true, maxlength: 30 },
    receiptNumber: { type: String, unique: true, sparse: true, trim: true, maxlength: 30 },
    balanceBeforePayment: { type: Number, min: 0 },
    balanceAfterPayment: { type: Number, min: 0 },
    status: {
      type: String,
      enum: ['Pending', 'Partially Paid', 'Verified', 'Cleared'],
      default: 'Verified',
    },
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    verifiedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

paymentSchema.index({ order: 1, paymentType: 1, createdAt: -1 });
paymentSchema.index({ transactionReference: 1 });

export default mongoose.model('Payment', paymentSchema);
