import mongoose from 'mongoose';

const masterDataSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    states: [{ type: String }],
    furnitureCategories: [{ type: String }],
    materials: [{ type: String }],
    finishes: [{ type: String }],
    units: [{ type: String }],
    paymentMethods: [{ type: String }],
    timeSlots: [{ type: String }],
    productionStages: [{ type: String }],
    qcChecklistTemplates: [
      {
        category: String,
        items: [{ type: String }],
      },
    ],
  },
  { timestamps: true }
);

export default mongoose.model('MasterData', masterDataSchema);
