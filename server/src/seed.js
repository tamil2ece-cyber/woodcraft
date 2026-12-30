import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import User from './models/User.js';
import MasterData from './models/MasterData.js';
import InventoryItem from './models/InventoryItem.js';
import { DEFAULT_INVENTORY_ITEMS } from './utils/defaultInventory.js';

function makeInitialPassword(envKey) {
  return process.env[envKey] || 'password123';
}

export async function seedIfEmpty() {
  const userCount = await User.countDocuments();
  if (userCount === 0) {
    console.log('Seeding WoodCraft initial accounts...');
    const seedDefs = [
      { name: 'Priya Sharma', email: 'sales@woodcraft.com', role: 'sales_executive', department: 'Sales', phone: '9876543210', envKey: 'SEED_PWD_SALES' },
      { name: 'Rajesh Kumar', email: 'admin@woodcraft.com', role: 'admin', department: 'Administration', phone: '9876543200', envKey: 'SEED_PWD_ADMIN' },
      { name: 'Anita Menon', email: 'accounts@woodcraft.com', role: 'accounts', department: 'Accounts', phone: '9876543201', envKey: 'SEED_PWD_ACCOUNTS' },
      { name: 'Vikram Singh', email: 'po@woodcraft.com', role: 'po_team', department: 'Production Office', phone: '9876543202', envKey: 'SEED_PWD_PO' },
      { name: 'Suresh Nair', email: 'inventory@woodcraft.com', role: 'inventory', department: 'Inventory', phone: '9876543203', envKey: 'SEED_PWD_INVENTORY' },
      { name: 'Deepak Verma', email: 'manager@woodcraft.com', role: 'sales_manager', department: 'Management', phone: '9876543204', envKey: 'SEED_PWD_MANAGER' },
      { name: 'Murali Krishnan', email: 'leader@woodcraft.com', role: 'team_leader', department: 'Production', phone: '9876543205', envKey: 'SEED_PWD_LEADER' },
      { name: 'Karthik Raj', email: 'worker@woodcraft.com', role: 'worker', department: 'Production', phone: '9876543206', envKey: 'SEED_PWD_WORKER' },
      { name: 'Manoj Das', email: 'delivery@woodcraft.com', role: 'delivery_team', department: 'Delivery & Installation', phone: '9876543209', envKey: 'SEED_PWD_DELIVERY' },
    ];
    const docs = [];
    for (const def of seedDefs) {
      const plain = makeInitialPassword(def.envKey);
      const passwordHash = await bcrypt.hash(plain, 10);
      docs.push({
        name: def.name,
        email: def.email,
        passwordHash,
        role: def.role,
        department: def.department,
        phone: def.phone,
      });
    }
    await User.insertMany(docs);
  }

  const masterExists = await MasterData.findOne({ key: 'default' }).lean();
  if (!masterExists) {
    console.log('Seeding WoodCraft master dropdown data...');
    await MasterData.create({
      key: 'default',
      states: [
        'Tamil Nadu',
        'Karnataka',
        'Kerala',
        'Maharashtra',
        'Telangana',
        'Andhra Pradesh',
        'Delhi',
        'Gujarat',
        'Rajasthan',
        'Uttar Pradesh',
        'West Bengal',
      ],
      furnitureCategories: ['Sofa', 'Bed', 'Dining Table', 'Wardrobe', 'Study Desk', 'TV Unit', 'Coffee Table', 'Bookshelf', 'Custom'],
      materials: ['Teak Wood', 'Sheesham Wood', 'Oak Wood', 'Marine Plywood (18mm)', 'Commercial Plywood', 'MDF', 'Engineered Wood', 'Other'],
      finishes: ['Natural Matte Polish', 'Glossy PU Polish', 'Melamine Polish', 'Teak Oil Finish', 'Laminate Finish', 'Veneer Finish', 'Duco Paint'],
      units: ['mm', 'cm', 'inch', 'feet'],
      paymentMethods: ['Cash', 'UPI', 'Bank Transfer', 'Card', 'Cheque', 'Other'],
      timeSlots: ['09:00 AM - 12:00 PM', '10:00 AM - 02:00 PM', '02:00 PM - 06:00 PM', '04:00 PM - 07:00 PM'],
      productionStages: [
        'Cutting',
        'Assembly',
        'Finishing',
        'Polishing',
        'Pre-QC',
      ],
      qcChecklistTemplates: [
        {
          category: 'Default',
          items: [
            'Dimensions match approved specifications (L x W x H)',
            'Design & model matches approved drawing',
            'Material quality is acceptable with no defects',
            'Assembly & joinery is sturdy and properly fitted',
            'Finishing, sanding and polishing are satisfactory',
            'Hardware, hinges & fittings are properly installed',
            'Overall product appearance & cleanliness verified',
          ],
        },
      ],
    });
  }

  // Ensure Inventory Stock Master is independently populated if empty
  const invCount = await InventoryItem.countDocuments();
  if (invCount === 0) {
    console.log('Seeding WoodCraft default raw material inventory...');
    await InventoryItem.insertMany(DEFAULT_INVENTORY_ITEMS);
  }

  console.log('WoodCraft seed check complete.');
}
