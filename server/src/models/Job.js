import mongoose from 'mongoose';

const jobSchema = new mongoose.Schema(
  {
    jobId: { type: String, required: true, unique: true, maxlength: 30 },
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, unique: true },
    currentModule: { type: Number, default: 4, min: 4, max: 13 },
    overallStatus: {
      type: String,
      enum: [
        'Job Created',
        'Stock Verified',
        'Shortage Raised',
        'Production Ready',
        'On Hold',
        'Not Ready',
        'Project Approved',
        'Project Rejected',
        'In Production',
        'Production Completed',
        'QC Approved',
        'Rework Required',
        'QC Rejected',
        'Final Payment Cleared',
        'Dispatch Authorized',
        'Delivery Scheduled',
        'Out for Delivery',
        'Delivered',
        'Installed',
        'Completed',
      ],
      default: 'Job Created',
    },
    // M04
    orderVerification: {
      checklist: [
        {
          label: String,
          checked: { type: Boolean, default: false },
          notApplicable: { type: Boolean, default: false },
          reason: String,
        },
      ],
      remarks: { type: String, maxlength: 500 },
      verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      verifiedAt: Date,
    },
    // M05
    materialRequirements: [
      {
        materialName: { type: String, required: true },
        requiredQty: { type: Number, required: true, min: 0.001, max: 999999.999 },
        unit: { type: String, required: true },
        availableQty: { type: Number, default: 0 },
        shortageQty: { type: Number, default: 0 },
        status: { type: String, enum: ['Available', 'Partial', 'Shortage'], default: 'Available' },
      },
    ],
    stockVerificationStatus: {
      type: String,
      enum: ['Pending', 'Available', 'Partial', 'Shortage'],
      default: 'Pending',
    },
    stockVerificationRemarks: { type: String, maxlength: 500 },
    purchaseRequestNote: { type: String, maxlength: 500 },
    stockVerifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    stockVerifiedAt: Date,
    // M06
    readiness: {
      materialAvailability: { type: String, enum: ['Available', 'Shortage', 'N/A', ''], default: '' },
      designAndSpecReady: { type: Boolean, default: false },
      checklist: [
        {
          label: { type: String, trim: true },
          checked: { type: Boolean, default: false },
        },
      ],
      remarks: { type: String, maxlength: 500 },
      status: { type: String, enum: ['Pending', 'Production Ready', 'On Hold', 'Not Ready'], default: 'Pending' },
      updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      updatedAt: Date,
    },
    // M07
    projectReview: {
      checklist: [
        {
          label: { type: String, trim: true },
          checked: { type: Boolean, default: false },
        },
      ],
      notes: { type: String, maxlength: 1000 },
      assignedTeamLeader: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      plannedStartDate: Date,
      plannedCompletionDate: Date,
      decision: { type: String, enum: ['Approve', 'Return', 'Reject', ''], default: '' },
      reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      reviewedAt: Date,
    },
    // M08
    productionTasks: [
      {
        taskName: { type: String, required: true, minlength: 2, maxlength: 100 },
        assignedWorker: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        dueDate: Date,
        status: {
          type: String,
          enum: ['Not Started', 'In Progress', 'Blocked', 'Completed'],
          default: 'Not Started',
        },
        progressPercent: { type: Number, min: 0, max: 100, default: 0 },
        photos: [
          {
            originalName: String,
            filename: String,
            path: String,
            storageProvider: { type: String, enum: ['cloudinary', 'local'], default: 'local' },
            publicId: String,
            resourceType: String,
            mimeType: String,
            size: Number,
            uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
            uploadedAt: { type: Date, default: Date.now },
          },
        ],
        remarks: String,
        updatedAt: { type: Date, default: Date.now },
      },
    ],
    materialConsumption: [
      {
        materialName: { type: String, trim: true, required: true },
        usedQty: { type: Number, min: 0.001, required: true },
        unit: { type: String, trim: true, required: true },
        notes: { type: String, trim: true, maxlength: 300 },
        loggedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        loggedAt: { type: Date, default: Date.now },
      },
    ],
    productionCompletionRemarks: { type: String, maxlength: 1000 },
    productionCompletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    productionCompletedAt: Date,
    // M09
    qcInspection: {
      checklist: [
        {
          item: String,
          status: { type: String, enum: ['Pass', 'Fail', 'Not Applicable'], default: 'Pass' },
          remarks: { type: String, trim: true, maxlength: 300 },
        },
      ],
      result: { type: String, enum: ['Pending', 'Approved', 'Rework Required', 'Rejected'], default: 'Pending' },
      defectDescription: { type: String, maxlength: 1000 },
      photos: [
        {
          originalName: String,
          filename: String,
          path: String,
          storageProvider: { type: String, enum: ['cloudinary', 'local'], default: 'local' },
          publicId: String,
          resourceType: String,
          mimeType: String,
          size: Number,
          uploadedAt: { type: Date, default: Date.now },
        },
      ],
      inspectedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      inspectedAt: Date,
    },
    qcHistory: [
      {
        checklist: [
          {
            item: String,
            status: { type: String, enum: ['Pass', 'Fail', 'Not Applicable'], default: 'Pass' },
            remarks: { type: String, trim: true, maxlength: 300 },
          },
        ],
        result: { type: String, enum: ['Approved', 'Rework Required', 'Rejected'] },
        defectDescription: { type: String, maxlength: 1000 },
        photos: [
          {
            originalName: String,
            filename: String,
            path: String,
            storageProvider: { type: String, enum: ['cloudinary', 'local'], default: 'local' },
            publicId: String,
            resourceType: String,
            mimeType: String,
            size: Number,
            uploadedAt: { type: Date, default: Date.now },
          },
        ],
        inspectedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        inspectedAt: { type: Date, default: Date.now },
      },
    ],
    // M10
    finalBilling: {
      invoiceNumber: { type: String, trim: true, maxlength: 30 },
      receiptNumber: { type: String, trim: true, maxlength: 30 },
      totalOrderValue: { type: Number, min: 0 },
      advancePaid: { type: Number, min: 0 },
      finalPayment: { type: Number, min: 0 },
      paymentMethod: { type: String, trim: true },
      transactionReference: { type: String, trim: true },
      paymentDate: Date,
      remarks: { type: String, trim: true, maxlength: 500 },
      clearedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      clearedAt: Date,
    },
    // M11
    dispatchApproval: {
      qcStatusGate: { type: Boolean, default: false },
      paymentClearanceGate: { type: Boolean, default: false },
      deliveryAddressConfirmed: { type: Boolean, default: false },
      decision: { type: String, enum: ['Approve Dispatch', 'Hold', 'Return', ''], default: '' },
      remarks: { type: String, maxlength: 500 },
      authorizedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      authorizedAt: Date,
    },
    dispatchHistory: [
      {
        qcStatusGate: { type: Boolean, default: false },
        paymentClearanceGate: { type: Boolean, default: false },
        deliveryAddressConfirmed: { type: Boolean, default: false },
        decision: { type: String, enum: ['Approve Dispatch', 'Hold', 'Return'], required: true },
        remarks: { type: String, trim: true, maxlength: 500 },
        authorizedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        authorizedAt: { type: Date, default: Date.now },
      },
    ],
    // M12
    deliveryCoordination: {
      contactConfirmation: {
        type: String,
        enum: ['Confirmed', 'Not Reachable', 'Reschedule Requested', ''],
        default: '',
      },
      confirmedDeliveryDate: Date,
      installationDate: Date,
      deliveryTeam: { type: String, trim: true, maxlength: 80 },
      installationTeam: { type: String, trim: true, maxlength: 80 },
      timeSlot: String,
      installationRequired: { type: Boolean, default: true },
      notes: { type: String, maxlength: 500 },
      coordinatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      coordinatedAt: Date,
    },
    coordinationLogs: [
      {
        activity: { type: String, required: true, trim: true, maxlength: 500 },
        loggedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        loggedAt: { type: Date, default: Date.now },
      },
    ],
    customerFeedback: {
      deliveryConfirmed: { type: Boolean, default: false },
      installationConfirmed: { type: Boolean, default: false },
      feedback: { type: String, trim: true, maxlength: 1000 },
      rating: { type: Number, min: 1, max: 5 },
      finalRemarks: { type: String, trim: true, maxlength: 500 },
      submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      submittedAt: Date,
    },
    // M13
    deliveryManagement: {
      assignedMember: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      status: {
        type: String,
        enum: [
          'Pending',
          'Assigned',
          'Picked Up',
          'Out for Delivery',
          'Delivered',
          'Installation In Progress',
          'Installed',
          'Failed',
        ],
        default: 'Assigned',
      },
      checklist: [
        {
          task: { type: String, trim: true, required: true },
          done: { type: Boolean, default: false },
          updatedAt: Date,
        },
      ],
      deliveryPhotos: [
        {
          originalName: String,
          filename: String,
          path: String,
          storageProvider: { type: String, enum: ['cloudinary', 'local'], default: 'local' },
          publicId: String,
          resourceType: String,
          mimeType: String,
          size: Number,
          uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
          uploadedAt: { type: Date, default: Date.now },
        },
      ],
      installationNotes: { type: String, maxlength: 1000 },
      completionDate: Date,
      customerConfirmed: { type: Boolean, default: false },
      acknowledgementType: { type: String, enum: ['Signature', 'OTP', ''], default: '' },
      customerAcknowledgement: { type: String, maxlength: 200 },
      signatureDataUrl: { type: String, maxlength: 200000 },
      completionRemarks: { type: String, maxlength: 500 },
      completedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      completedAt: Date,
    },
    auditTrail: [
      {
        module: String,
        action: String,
        details: String,
        performedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        performedAt: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true }
);

jobSchema.index({ currentModule: 1, overallStatus: 1, updatedAt: -1 });

export default mongoose.model('Job', jobSchema);
