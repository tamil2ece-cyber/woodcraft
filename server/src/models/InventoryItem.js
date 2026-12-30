import mongoose from 'mongoose';

const inventoryItemSchema = new mongoose.Schema(
  {
    materialName: { type: String, required: true, unique: true, trim: true },
    sku: { type: String, trim: true },
    category: { type: String, trim: true },
    unit: { type: String, required: true, trim: true },
    availableQty: { type: Number, required: true, min: 0, default: 0 },
    reorderLevel: { type: Number, min: 0, default: 10 },
  },
  { timestamps: true }
);

export default mongoose.model('InventoryItem', inventoryItemSchema);
