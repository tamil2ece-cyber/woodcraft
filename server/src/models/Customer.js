import mongoose from 'mongoose';

const customerSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    mobile: {
      type: String,
      trim: true,
      default: '',
      validate: {
        validator: (v) => !v || /^\d{10}$/.test(v),
        message: 'Mobile number must be 10 digits',
      },
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 254,
      validate: {
        validator: (v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
        message: 'Please provide a valid email address',
      },
    },
    address: {
      type: String,
      trim: true,
      default: '',
      maxlength: 500,
    },
    city: {
      type: String,
      trim: true,
      default: '',
      maxlength: 80,
    },
    state: {
      type: String,
      trim: true,
      default: '',
    },
    pinCode: {
      type: String,
      trim: true,
      default: '',
      validate: {
        validator: (v) => !v || /^\d{6}$/.test(v),
        message: 'PIN Code must be 6 digits',
      },
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

customerSchema.index({ mobile: 1 });

export default mongoose.model('Customer', customerSchema);
