import mongoose from 'mongoose';

const orderItemSchema = new mongoose.Schema(
  {
    category: { type: String, trim: true, default: '' },
    name: { type: String, trim: true, default: '', maxlength: 150 },
    quantity: { type: Number, min: 1, max: 9999, default: 1 },
    unitPrice: { type: Number, min: 0, default: 0 },
    length: { type: Number, min: 0.01, max: 99999.99 },
    width: { type: Number, min: 0.01, max: 99999.99 },
    height: { type: Number, min: 0.01, max: 99999.99 },
    unit: { type: String, enum: ['mm', 'cm', 'inch', 'feet', ''], default: '' },
    material: { type: String, trim: true, default: '' },
    materialOther: { type: String, trim: true, maxlength: 150 },
    colour: { type: String, trim: true, maxlength: 50 },
    finishType: { type: String, trim: true },
    specifications: { type: String, trim: true, maxlength: 1000 },
  },
  { _id: true }
);

const attachmentSchema = new mongoose.Schema(
  {
    kind: {
      type: String,
      enum: ['reference_image', 'design_pdf', 'measurement_drawing', 'other'],
      default: 'other',
    },
    originalName: { type: String, required: true },
    filename: { type: String, required: true },
    path: { type: String, required: true },
    storageProvider: { type: String, enum: ['cloudinary', 'local'], default: 'local' },
    publicId: { type: String },
    resourceType: { type: String },
    mimeType: { type: String },
    size: { type: Number },
    version: { type: Number, default: 1 },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const approvalHistorySchema = new mongoose.Schema(
  {
    decision: { type: String, enum: ['Approve', 'Return for Correction', 'Reject'], required: true },
    previousStatus: { type: String },
    newStatus: { type: String },
    previousOrderValue: { type: Number },
    confirmedOrderValue: { type: Number },
    verificationChecklist: [
      {
        label: { type: String, trim: true },
        checked: { type: Boolean, default: false },
      },
    ],
    remarks: { type: String, trim: true, maxlength: 500 },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    decidedAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const orderSchema = new mongoose.Schema(
  {
    orderId: { type: String, unique: true, sparse: true, maxlength: 30 },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer', required: true },
    items: { type: [orderItemSchema], default: [] },
    attachments: [attachmentSchema],
    sameAsCustomerAddress: { type: Boolean, default: false },
    deliveryAddress: { type: String, trim: true, default: '', maxlength: 500 },
    deliveryInstructions: { type: String, trim: true, maxlength: 500 },
    requiredDeliveryDate: { type: Date },
    orderValue: { type: Number, min: 0, default: 0 },
    requiredAdvancePercent: { type: Number, min: 1, max: 100, default: 40 },
    quotation: {
      quotationNumber: { type: String, trim: true, maxlength: 30 },
      issuedAt: Date,
      validUntil: Date,
      discountPercent: { type: Number, min: 0, max: 100, default: 0 },
      taxPercent: { type: Number, min: 0, max: 100, default: 18 },
      deliveryCharges: { type: Number, min: 0, default: 0 },
      advancePercent: { type: Number, min: 1, max: 100, default: 40 },
      terms: { type: String, trim: true, maxlength: 1500 },
      subtotal: { type: Number, min: 0, default: 0 },
      discountAmount: { type: Number, min: 0, default: 0 },
      taxAmount: { type: Number, min: 0, default: 0 },
      grandTotal: { type: Number, min: 0, default: 0 },
    },
    status: {
      type: String,
      enum: [
        'Draft',
        'Submitted',
        'Under Review',
        'Approved',
        'Returned for Correction',
        'Rejected',
        'Partially Paid',
        'Advance Verified',
        'Job Created',
        'In Production',
        'Payment Cleared',
        'Completed',
      ],
      default: 'Draft',
    },
    approvalHistory: [approvalHistorySchema],
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reviewStartedAt: { type: Date },
    submittedAt: { type: Date },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

orderSchema.index({ status: 1, createdBy: 1, updatedAt: -1 });

export default mongoose.model('Order', orderSchema);
