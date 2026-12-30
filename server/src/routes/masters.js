import express from 'express';
import MasterData from '../models/MasterData.js';
import InventoryItem from '../models/InventoryItem.js';
import { authenticate, authorizeRoles } from '../middleware/auth.js';
import { DEFAULT_INVENTORY_ITEMS } from '../utils/defaultInventory.js';

const router = express.Router();

router.get('/', authenticate, async (req, res) => {
  try {
    const master = await MasterData.findOne({ key: 'default' });
    const inventory = await InventoryItem.find().sort({ category: 1, materialName: 1 });
    res.json({ master, inventory });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Seed missing default raw materials (never overwrites existing stock levels)
router.post('/inventory/seed-defaults', authenticate, authorizeRoles('inventory'), async (req, res) => {
  try {
    let added = 0;
    for (const item of DEFAULT_INVENTORY_ITEMS) {
      const exists = await InventoryItem.findOne({ materialName: item.materialName }).lean();
      if (!exists) {
        await InventoryItem.create(item);
        added += 1;
      }
    }
    const inventory = await InventoryItem.find().sort({ category: 1, materialName: 1 });
    res.json({ added, total: inventory.length, inventory });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/inventory', authenticate, authorizeRoles('inventory'), async (req, res) => {
  try {
    const { materialName, sku, category, unit, availableQty, reorderLevel } = req.body;
    if (!materialName?.trim() || !unit?.trim()) {
      return res.status(400).json({ message: 'Material name and unit are required' });
    }
    const qty = Number(availableQty) || 0;
    const reorder = Number(reorderLevel) || 0;
    if (qty < 0 || reorder < 0) {
      return res.status(400).json({ message: 'Quantities cannot be negative' });
    }
    const item = await InventoryItem.create({
      materialName: materialName.trim(),
      sku: sku?.trim() || undefined,
      category: category?.trim() || undefined,
      unit: unit.trim(),
      availableQty: qty,
      reorderLevel: reorder || 10,
    });
    res.status(201).json(item);
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(400).json({ message: 'A material with this name already exists' });
    }
    res.status(400).json({ message: err.message });
  }
});

router.patch('/inventory/:id', authenticate, authorizeRoles('inventory'), async (req, res) => {
  try {
    const { availableQty, reorderLevel } = req.body;
    if (availableQty !== undefined && Number(availableQty) < 0) {
      return res.status(400).json({ message: 'Available quantity cannot be negative' });
    }
    if (reorderLevel !== undefined && Number(reorderLevel) < 0) {
      return res.status(400).json({ message: 'Reorder level cannot be negative' });
    }
    const item = await InventoryItem.findByIdAndUpdate(
      req.params.id,
      {
        ...(availableQty !== undefined ? { availableQty: Number(availableQty) } : {}),
        ...(reorderLevel !== undefined ? { reorderLevel: Number(reorderLevel) } : {}),
      },
      { new: true, runValidators: true }
    );
    if (!item) return res.status(404).json({ message: 'Inventory item not found' });
    res.json(item);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

router.delete('/inventory/:id', authenticate, authorizeRoles('inventory'), async (req, res) => {
  try {
    const item = await InventoryItem.findByIdAndDelete(req.params.id);
    if (!item) return res.status(404).json({ message: 'Inventory item not found' });
    res.json({ ok: true, message: `${item.materialName} removed` });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

export default router;
