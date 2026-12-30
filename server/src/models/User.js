import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

export const USER_ROLES = [
  'sales_executive',
  'admin',
  'accounts',
  'po_team',
  'inventory',
  'sales_manager',
  'team_leader',
  'worker',
  'delivery_team',
];

export const ROLE_LABELS = {
  sales_executive: 'Sales Executive',
  admin: 'Admin',
  accounts: 'Accounts Team',
  po_team: 'PO Team',
  inventory: 'Inventory Team',
  sales_manager: 'Sales Manager',
  team_leader: 'Team Leader',
  worker: 'Production Worker',
  delivery_team: 'Delivery / Installation Team',
};

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: USER_ROLES, required: true },
    department: { type: String, trim: true },
    phone: { type: String, trim: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

userSchema.methods.comparePassword = function (password) {
  return bcrypt.compare(password, this.passwordHash);
};

export default mongoose.model('User', userSchema);
