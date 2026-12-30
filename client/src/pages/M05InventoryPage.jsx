import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Download,
  Eye,
  FileSearch,
  FileText,
  Plus,
  Scale,
  Search,
  Send,
  Trash2,
  Warehouse,
  X,
} from 'lucide-react';
import api from '../api/client';
import StatusBadge from '../components/StatusBadge';
import ProjectTrackingBar from '../components/ProjectTrackingBar';
import {
  ATTACHMENT_CATEGORIES,
  formatFileSize,
  isCloudinaryUrl,
  isDwgAttachment,
  isImageAttachment,
  openOrderAttachment,
} from '../utils/attachments';

const INV_STEPS = [
  { id: 1, label: 'View Assigned Jobs', icon: ClipboardList },
  { id: 2, label: 'Check Design & Specs', icon: FileSearch },
  { id: 3, label: 'Verify Material Stock', icon: Boxes },
  { id: 4, label: 'Compare Req vs Avail', icon: Scale },
  { id: 5, label: 'Update Availability', icon: ClipboardCheck },
  { id: 6, label: 'Forward to PO Team', icon: Send },
];

const STOCK_LABEL = {
  Available: 'Available',
  Partial: 'Partially Available',
  Shortage: 'Unavailable',
};

const STOCK_BADGE = {
  Available: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  Partial: 'border-amber-200 bg-amber-50 text-amber-700',
  Shortage: 'border-rose-200 bg-rose-50 text-rose-700',
};

const CATEGORY_BOM_PRESETS = {
  Sofa: [
    { materialName: 'Teak Wood', requiredQty: 100 },
    { materialName: 'Plywood (18 mm)', requiredQty: 15 },
    { materialName: 'Screws & Fasteners', requiredQty: 500 },
    { materialName: 'High-Density Foam', requiredQty: 6 },
    { materialName: 'Upholstery Fabric (Beige)', requiredQty: 14 },
    { materialName: 'Wood Polish', requiredQty: 5 },
  ],
  Wardrobe: [
    { materialName: 'Marine Plywood (18mm)', requiredQty: 18 },
    { materialName: 'Laminate Sheet (Walnut)', requiredQty: 10 },
    { materialName: 'Soft-Close Hinges', requiredQty: 16 },
    { materialName: 'Telescopic Drawer Channels', requiredQty: 4 },
    { materialName: 'Edge Banding Tape', requiredQty: 3 },
    { materialName: 'Screws & Fasteners', requiredQty: 300 },
  ],
  Bed: [
    { materialName: 'Teak Wood', requiredQty: 90 },
    { materialName: 'Marine Plywood (18mm)', requiredQty: 10 },
    { materialName: 'Screws & Fasteners', requiredQty: 250 },
    { materialName: 'Wood Glue (Fevicol SH)', requiredQty: 3 },
    { materialName: 'Wood Polish', requiredQty: 4 },
  ],
  'Dining Table': [
    { materialName: 'Teak Wood', requiredQty: 110 },
    { materialName: 'Wood Glue (Fevicol SH)', requiredQty: 2 },
    { materialName: 'Sanding Paper Set', requiredQty: 2 },
    { materialName: 'Glossy PU Polish', requiredQty: 5 },
    { materialName: 'Screws & Fasteners', requiredQty: 180 },
  ],
};

function buildSuggestedRows(job, inventory) {
  if (!inventory.length) return [];
  const byName = new Map(inventory.map((i) => [i.materialName.toLowerCase(), i]));
  const result = [];
  const used = new Set();

  const pushUnique = (name, qty = '') => {
    const inv = byName.get((name || '').toLowerCase());
    if (!inv || used.has(inv.materialName)) return;
    used.add(inv.materialName);
    result.push({ materialName: inv.materialName, requiredQty: qty ? String(qty) : '', unit: inv.unit });
  };

  // Match actual order materials first
  for (const it of job?.order?.items || []) {
    pushUnique(it.material, '');
  }
  // Then suggest typical BOM preset for the primary furniture category
  const primaryCat = job?.order?.items?.[0]?.category;
  const preset = CATEGORY_BOM_PRESETS[primaryCat] || [
    { materialName: 'Teak Wood', requiredQty: '' },
    { materialName: 'Plywood (18 mm)', requiredQty: '' },
    { materialName: 'Screws & Fasteners', requiredQty: '' },
    { materialName: 'Wood Polish', requiredQty: '' },
  ];
  for (const p of preset) {
    pushUnique(p.materialName, p.requiredQty);
  }

  if (!result.length) {
    const first = inventory[0];
    return [{ materialName: first.materialName, requiredQty: '', unit: first.unit }];
  }
  return result;
}

export default function M05InventoryPage() {
  const [allJobs, setAllJobs] = useState([]);
  const [inventory, setInventory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('PENDING');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState(null);

  const [rows, setRows] = useState([]);
  const [remarks, setRemarks] = useState('');
  const [purchaseRequestNote, setPurchaseRequestNote] = useState('');
  const [holdForPurchase, setHoldForPurchase] = useState(false);

  // Stock Master quick-edit / add
  const [newItem, setNewItem] = useState({
    materialName: '',
    sku: '',
    category: 'Timber',
    unit: 'kg',
    availableQty: '',
    reorderLevel: 10,
  });
  const [qtyEdits, setQtyEdits] = useState({});
  const [savingStock, setSavingStock] = useState(false);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [lightboxImage, setLightboxImage] = useState(null);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [jRes, mRes] = await Promise.all([api.get('/jobs'), api.get('/masters')]);
      const jList = jRes.data || [];
      const invList = mRes.data?.inventory || [];
      setAllJobs(jList);
      setInventory(invList);
      setQtyEdits(
        Object.fromEntries(invList.map((i) => [i._id, String(i.availableQty)]))
      );

      const pending = jList.filter((j) => j.currentModule === 5 && j.overallStatus === 'Job Created');
      const hold = jList.filter((j) => j.currentModule === 5 && j.overallStatus === 'Shortage Raised');
      const targetList = activeTab === 'HOLD' ? hold : pending;
      setSelectedId((prev) =>
        prev && jList.some((j) => j._id === prev) ? prev : targetList[0]?._id || null
      );
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load jobs and inventory');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pendingJobs = useMemo(
    () => allJobs.filter((j) => j.currentModule === 5 && j.overallStatus === 'Job Created'),
    [allJobs]
  );
  const holdJobs = useMemo(
    () => allJobs.filter((j) => j.currentModule === 5 && j.overallStatus === 'Shortage Raised'),
    [allJobs]
  );
  const verifiedJobs = useMemo(
    () => allJobs.filter((j) => j.stockVerificationStatus && j.stockVerificationStatus !== 'Pending' && j.currentModule >= 6),
    [allJobs]
  );

  const visibleJobs = useMemo(() => {
    const base =
      activeTab === 'PENDING' ? pendingJobs : activeTab === 'HOLD' ? holdJobs : verifiedJobs;
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (j) =>
        (j.jobId || '').toLowerCase().includes(q) ||
        (j.order?.orderId || '').toLowerCase().includes(q) ||
        (j.order?.customer?.name || '').toLowerCase().includes(q) ||
        (j.order?.items?.[0]?.material || '').toLowerCase().includes(q)
    );
  }, [activeTab, pendingJobs, holdJobs, verifiedJobs, search]);

  const selected = useMemo(
    () => allJobs.find((j) => j._id === selectedId) || visibleJobs[0] || null,
    [allJobs, selectedId, visibleJobs]
  );

  // Reset form cleanly when switching job or tab (re-runs when inventory finishes loading!)
  useEffect(() => {
    if (!selected) {
      setRows([]);
      setRemarks('');
      setPurchaseRequestNote('');
      setHoldForPurchase(false);
      return;
    }
    if (selected.materialRequirements?.length && selected.currentModule === 5) {
      setRows(
        selected.materialRequirements.map((m) => ({
          materialName: m.materialName,
          requiredQty: String(m.requiredQty),
          unit: m.unit,
        }))
      );
    } else if (inventory.length > 0) {
      setRows(buildSuggestedRows(selected, inventory));
    }
    setRemarks(selected.stockVerificationRemarks || '');
    setPurchaseRequestNote(selected.purchaseRequestNote || '');
    setHoldForPurchase(false);
    setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?._id, activeTab, inventory.length]);

  const getStockItem = (name) => inventory.find((i) => i.materialName === name);

  const evaluatedRows = useMemo(() => {
    return rows.map((r) => {
      const inv = getStockItem(r.materialName);
      const avail = inv ? inv.availableQty : 0;
      const req = Number(r.requiredQty) || 0;
      const shortage = req > 0 ? Math.max(Math.round((req - avail) * 1000) / 1000, 0) : 0;
      const status = avail <= 0 ? 'Shortage' : shortage > 0 ? 'Partial' : 'Available';
      return { ...r, unit: inv?.unit || r.unit, avail, req, shortage, status };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, inventory]);

  const summary = useMemo(() => {
    const activeRows =
      activeTab === 'VERIFIED' && selected?.materialRequirements?.length
        ? selected.materialRequirements
        : evaluatedRows;
    return {
      total: activeRows.length,
      available: activeRows.filter((r) => r.status === 'Available').length,
      partial: activeRows.filter((r) => r.status === 'Partial').length,
      unavailable: activeRows.filter((r) => r.status === 'Shortage').length,
    };
  }, [activeTab, selected, evaluatedRows]);

  const hasIssues = summary.partial > 0 || summary.unavailable > 0;
  const isEditable = selected && selected.currentModule === 5 && activeTab !== 'VERIFIED';

  const activeStep = useMemo(() => {
    if (activeTab === 'VERIFIED') return 6;
    if (!selected) return 1;
    if (evaluatedRows.some((r) => r.req > 0)) return 4;
    return 2;
  }, [activeTab, selected, evaluatedRows]);

  const handleMaterialChange = (idx, name) => {
    const inv = getStockItem(name);
    setRows((prev) =>
      prev.map((r, i) => (i === idx ? { ...r, materialName: name, unit: inv?.unit || r.unit } : r))
    );
  };

  const addRow = () => {
    const used = new Set(rows.map((r) => r.materialName));
    const nextItem = inventory.find((i) => !used.has(i.materialName)) || inventory[0];
    setRows([
      ...rows,
      {
        materialName: nextItem?.materialName || '',
        requiredQty: '',
        unit: nextItem?.unit || 'kg',
      },
    ]);
  };

  const handlePreSubmit = (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    if (!selected) return;

    if (!rows.length) {
      setError('Add at least one raw material requirement.');
      return;
    }
    const seen = new Set();
    for (const r of rows) {
      if (!r.materialName) {
        setError('Please select a material for every row.');
        return;
      }
      if (seen.has(r.materialName.toLowerCase())) {
        setError(`Duplicate material "${r.materialName}". Combine quantities into one row.`);
        return;
      }
      seen.add(r.materialName.toLowerCase());
      if (!Number(r.requiredQty) || Number(r.requiredQty) <= 0) {
        setError(`Enter a positive required quantity for "${r.materialName}".`);
        return;
      }
    }
    if (remarks.length > 500 || purchaseRequestNote.length > 500) {
      setError('Remarks and Purchase Request Note cannot exceed 500 characters.');
      return;
    }
    setConfirmOpen(true);
  };

  const handleConfirmSubmit = async () => {
    if (!selected) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await api.post(`/jobs/${selected._id}/stock-verification`, {
        materials: evaluatedRows.map((r) => ({
          materialName: r.materialName,
          requiredQty: Number(r.requiredQty),
          unit: r.unit,
        })),
        remarks: remarks.trim(),
        purchaseRequestNote: purchaseRequestNote.trim(),
        holdForPurchase: hasIssues && holdForPurchase,
      });
      setConfirmOpen(false);
      setSuccessMsg(
        res.data.heldForPurchase
          ? `Job ${selected.jobId} placed on Shortage Hold with purchase note.`
          : `Stock verification report submitted for ${selected.jobId} and forwarded to PO Team (Module 06)!`
      );
      await loadData();
    } catch (err) {
      setConfirmOpen(false);
      setError(err.response?.data?.message || 'Failed to submit stock verification');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddInventoryItem = async (e) => {
    e.preventDefault();
    setSavingStock(true);
    setError('');
    setSuccessMsg('');
    try {
      await api.post('/masters/inventory', {
        ...newItem,
        availableQty: Number(newItem.availableQty) || 0,
        reorderLevel: Number(newItem.reorderLevel) || 10,
      });
      setNewItem({ materialName: '', sku: '', category: 'Timber', unit: 'kg', availableQty: '', reorderLevel: 10 });
      setSuccessMsg('New material added to Stock Master.');
      await loadData();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to add material');
    } finally {
      setSavingStock(false);
    }
  };

  const handleUpdateStockQty = async (item) => {
    const val = Number(qtyEdits[item._id]);
    if (!Number.isFinite(val) || val < 0) {
      setError('Available stock quantity must be 0 or greater.');
      return;
    }
    setSavingStock(true);
    setError('');
    setSuccessMsg('');
    try {
      await api.patch(`/masters/inventory/${item._id}`, { availableQty: val });
      setSuccessMsg(`Updated stock for ${item.materialName} to ${val} ${item.unit}.`);
      await loadData();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update stock quantity');
    } finally {
      setSavingStock(false);
    }
  };

  const handleSeedDefaults = async () => {
    setSavingStock(true);
    setError('');
    setSuccessMsg('');
    try {
      const res = await api.post('/masters/inventory/seed-defaults');
      setSuccessMsg(`Loaded ${res.data.added} new default material(s). Total in Stock Master: ${res.data.total}.`);
      await loadData();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load default materials');
    } finally {
      setSavingStock(false);
    }
  };

  const handleDeleteStockItem = async (item) => {
    if (!window.confirm(`Remove "${item.materialName}" from Stock Master?`)) return;
    setSavingStock(true);
    setError('');
    setSuccessMsg('');
    try {
      await api.delete(`/masters/inventory/${item._id}`);
      setSuccessMsg(`Removed ${item.materialName} from Stock Master.`);
      await loadData();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to remove material');
    } finally {
      setSavingStock(false);
    }
  };

  const previewDoc = (att) => {
    if (isImageAttachment(att) && isCloudinaryUrl(att)) {
      setLightboxImage(att);
      return;
    }
    openOrderAttachment(selected.order._id, att, false);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-woodcraft-green">
            Module 05 • Inventory Team
          </span>
          <h1 className="text-xl font-extrabold text-woodcraft-navy">
            Raw Material &amp; Stock Verification
          </h1>
        </div>
        <button type="button" onClick={loadData} className="btn-secondary text-xs">
          Refresh Data
        </button>
      </div>

      {/* 6-Step Inventory Workflow Bar */}
      <div className="card overflow-x-auto p-4">
        <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">
          Inventory Workflow (6 Steps)
        </p>
        <div className="flex min-w-[660px] items-center justify-between gap-1">
          {INV_STEPS.map((step, i) => {
            const Icon = step.icon;
            const done = step.id < activeStep;
            const current = step.id === activeStep;
            return (
              <div key={step.id} className="flex flex-1 items-center">
                <div className="flex flex-col items-center text-center">
                  <div
                    className={`flex h-9 w-9 items-center justify-center rounded-full border-2 transition ${
                      done
                        ? 'border-woodcraft-green bg-woodcraft-green text-white'
                        : current
                          ? 'border-woodcraft-green bg-emerald-50 text-woodcraft-green ring-4 ring-emerald-100'
                          : 'border-slate-200 bg-woodcraft-surface text-slate-400'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <span className="mt-1.5 text-[10px] font-semibold leading-tight text-slate-700">
                    {step.id}. {step.label}
                  </span>
                </div>
                {i < INV_STEPS.length - 1 && (
                  <div
                    className={`mx-1 mb-5 h-0.5 flex-1 ${
                      done ? 'bg-woodcraft-green' : 'bg-slate-200'
                    }`}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Feedback Banners */}
      {successMsg && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
            {successMsg}
          </span>
          <button type="button" onClick={() => setSuccessMsg('')}><X className="h-4 w-4" /></button>
        </div>
      )}
      {error && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 flex-shrink-0" />
            {error}
          </span>
          <button type="button" onClick={() => setError('')}><X className="h-4 w-4" /></button>
        </div>
      )}

      {/* Tabs + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            { key: 'PENDING', label: `Pending Check (${pendingJobs.length})` },
            { key: 'HOLD', label: `Shortage / Hold (${holdJobs.length})` },
            { key: 'VERIFIED', label: `Verified Reports (${verifiedJobs.length})` },
            { key: 'STOCK', label: `Stock Master (${inventory.length})` },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setActiveTab(tab.key);
                setSelectedId(null);
                setSuccessMsg('');
                setError('');
              }}
              className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                activeTab === tab.key
                  ? 'border-woodcraft-green bg-woodcraft-green text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-woodcraft-green'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab !== 'STOCK' && (
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Job ID, Order ID, Customer..."
              className="input-field w-72 pl-8"
            />
          </div>
        )}
      </div>

      {/* Stock Master Tab */}
      {activeTab === 'STOCK' ? (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-500">
              Manage raw material stock levels used during Module 05 job verification.
            </p>
            <button
              type="button"
              disabled={savingStock}
              onClick={handleSeedDefaults}
              className="btn-secondary text-xs"
            >
              <Boxes className="h-3.5 w-3.5" /> Load Default Furniture Materials
            </button>
          </div>
          <div className="card overflow-x-auto p-0">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-woodcraft-surface text-[11px] uppercase text-slate-600">
                <tr>
                  <th className="px-4 py-3">SKU</th>
                  <th className="px-4 py-3">Raw Material</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Unit</th>
                  <th className="px-4 py-3">Reorder Level</th>
                  <th className="px-4 py-3">Available Stock</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Update</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {inventory.map((item) => {
                  const low = item.availableQty <= item.reorderLevel;
                  const empty = item.availableQty <= 0;
                  return (
                    <tr key={item._id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">{item.sku || '—'}</td>
                      <td className="px-4 py-2.5 font-semibold text-woodcraft-navy">{item.materialName}</td>
                      <td className="px-4 py-2.5 text-slate-600">{item.category || '—'}</td>
                      <td className="px-4 py-2.5 text-slate-600">{item.unit}</td>
                      <td className="px-4 py-2.5 text-slate-500">{item.reorderLevel}</td>
                      <td className="px-4 py-2.5">
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={qtyEdits[item._id] ?? item.availableQty}
                          onChange={(e) => setQtyEdits((p) => ({ ...p, [item._id]: e.target.value }))}
                          className="input-field w-24 py-1 text-xs"
                        />
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                            empty
                              ? STOCK_BADGE.Shortage
                              : low
                                ? STOCK_BADGE.Partial
                                : STOCK_BADGE.Available
                          }`}
                        >
                          {empty ? 'Out of Stock' : low ? 'Low Stock' : 'In Stock'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={savingStock}
                            onClick={() => handleUpdateStockQty(item)}
                            className="btn-secondary py-1 text-[11px]"
                          >
                            Save Qty
                          </button>
                          <button
                            type="button"
                            disabled={savingStock}
                            onClick={() => handleDeleteStockItem(item)}
                            className="rounded p-1.5 text-rose-500 hover:bg-rose-50"
                            title="Delete material"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <form onSubmit={handleAddInventoryItem} className="card space-y-4">
            <h2 className="flex items-center gap-2 text-sm font-bold text-woodcraft-navy">
              <Warehouse className="h-4 w-4 text-woodcraft-green" /> Add New Raw Material
            </h2>
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <input
                required
                placeholder="Material Name *"
                value={newItem.materialName}
                onChange={(e) => setNewItem({ ...newItem, materialName: e.target.value })}
                className="input-field"
              />
              <input
                placeholder="SKU"
                value={newItem.sku}
                onChange={(e) => setNewItem({ ...newItem, sku: e.target.value })}
                className="input-field"
              />
              <input
                placeholder="Category"
                value={newItem.category}
                onChange={(e) => setNewItem({ ...newItem, category: e.target.value })}
                className="input-field"
              />
              <input
                required
                placeholder="Unit (kg/sheets/nos)"
                value={newItem.unit}
                onChange={(e) => setNewItem({ ...newItem, unit: e.target.value })}
                className="input-field"
              />
              <input
                type="number"
                min={0}
                step="0.01"
                placeholder="Available Qty"
                value={newItem.availableQty}
                onChange={(e) => setNewItem({ ...newItem, availableQty: e.target.value })}
                className="input-field"
              />
              <button type="submit" disabled={savingStock} className="btn-primary text-xs">
                <Plus className="h-3.5 w-3.5" /> Add Material
              </button>
            </div>
          </form>
        </div>
      ) : (
        /* Job Verification View */
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Job Queue */}
          <div className="card space-y-2 lg:col-span-1">
            <h2 className="text-sm font-bold text-woodcraft-navy">
              {activeTab === 'PENDING'
                ? `Jobs Pending Check (${visibleJobs.length})`
                : activeTab === 'HOLD'
                  ? `Shortage Hold (${visibleJobs.length})`
                  : `Verified Reports (${visibleJobs.length})`}
            </h2>
            {loading ? (
              <p className="py-8 text-center text-xs text-slate-400">Loading...</p>
            ) : visibleJobs.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400">No jobs in this queue</p>
            ) : (
              <div className="max-h-[680px] space-y-2 overflow-y-auto pr-1">
                {visibleJobs.map((j) => (
                  <button
                    key={j._id}
                    type="button"
                    onClick={() => {
                      setSelectedId(j._id);
                      setSuccessMsg('');
                    }}
                    className={`block w-full rounded-xl border p-3 text-left transition ${
                      selected?._id === j._id
                        ? 'border-woodcraft-green bg-emerald-50/50'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-woodcraft-navy">{j.jobId}</span>
                      <StatusBadge status={j.overallStatus} />
                    </div>
                    <p className="mt-1 text-xs font-semibold text-slate-800">
                      {j.order?.customer?.name} ({j.order?.orderId})
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {j.order?.items?.[0]?.name} • {j.order?.items?.[0]?.material}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Detail & Material Table */}
          <div className="card space-y-5 lg:col-span-2">
            {!selected ? (
              <p className="py-16 text-center text-xs text-slate-400">
                Select a job to inspect requirements and verify raw materials.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <h2 className="text-base font-extrabold text-woodcraft-navy">
                      {selected.jobId} <span className="text-xs font-normal text-slate-500">({selected.order?.orderId})</span>
                    </h2>
                    <p className="text-xs text-slate-500">
                      Created {new Date(selected.createdAt).toLocaleDateString()}
                      {selected.stockVerifiedBy?.name
                        ? ` • Verified by ${selected.stockVerifiedBy.name}`
                        : ''}
                    </p>
                  </div>
                  <StatusBadge status={selected.overallStatus} />
                </div>

                {/* Live 13-Stage Project Tracking */}
                <ProjectTrackingBar order={selected.order} job={selected} />

                {/* Job Info + Design Files */}
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-1.5 rounded-xl bg-woodcraft-surface p-4 text-xs">
                    <p className="font-bold text-woodcraft-navy">Job Information</p>
                    <p><span className="font-semibold text-slate-600">Job ID:</span> {selected.jobId}</p>
                    <p><span className="font-semibold text-slate-600">Order ID:</span> {selected.order?.orderId}</p>
                    <p><span className="font-semibold text-slate-600">Customer:</span> {selected.order?.customer?.name}</p>
                    <p>
                      <span className="font-semibold text-slate-600">Furniture:</span>{' '}
                      {selected.order?.items?.map((i) => `${i.name} (${i.quantity} Qty)`).join(', ')}
                    </p>
                    <p>
                      <span className="font-semibold text-slate-600">Material:</span>{' '}
                      {selected.order?.items
                        ?.map((i) => (i.material === 'Other' && i.materialOther ? i.materialOther : i.material))
                        .join(', ')}
                    </p>
                    <p>
                      <span className="font-semibold text-slate-600">Created Date:</span>{' '}
                      {new Date(selected.createdAt).toLocaleDateString()}
                    </p>
                  </div>

                  {/* Material Verification Summary */}
                  <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 text-xs">
                    <p className="font-bold text-woodcraft-navy">Material Verification Summary</p>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded-lg bg-white p-2 text-center shadow-sm">
                        <p className="text-[10px] font-semibold uppercase text-slate-400">Total Materials</p>
                        <p className="text-lg font-extrabold text-woodcraft-navy">{summary.total}</p>
                      </div>
                      <div className="rounded-lg bg-white p-2 text-center shadow-sm">
                        <p className="text-[10px] font-semibold uppercase text-emerald-600">Available</p>
                        <p className="text-lg font-extrabold text-emerald-700">{summary.available}</p>
                      </div>
                      <div className="rounded-lg bg-white p-2 text-center shadow-sm">
                        <p className="text-[10px] font-semibold uppercase text-amber-600">Partially Avail.</p>
                        <p className="text-lg font-extrabold text-amber-700">{summary.partial}</p>
                      </div>
                      <div className="rounded-lg bg-white p-2 text-center shadow-sm">
                        <p className="text-[10px] font-semibold uppercase text-rose-600">Unavailable</p>
                        <p className="text-lg font-extrabold text-rose-700">{summary.unavailable}</p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Design & Reference Files */}
                {selected.order?.attachments?.length > 0 && (
                  <div className="space-y-2">
                    <p className="label-text">Design &amp; Reference Files ({selected.order.attachments.length})</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {ATTACHMENT_CATEGORIES.flatMap((cat) =>
                        selected.order.attachments
                          .filter((a) => a.kind === cat.kind)
                          .map((a) => (
                            <div
                              key={a._id}
                              className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs"
                            >
                              <div className="flex min-w-0 items-center gap-2 truncate">
                                {isImageAttachment(a) && isCloudinaryUrl(a) ? (
                                  <img
                                    src={a.path}
                                    alt={a.originalName}
                                    className="h-9 w-9 flex-shrink-0 rounded object-cover"
                                  />
                                ) : (
                                  <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded bg-slate-100 text-woodcraft-navy">
                                    <FileText className="h-4 w-4" />
                                  </div>
                                )}
                                <div className="min-w-0 truncate">
                                  <p className="truncate font-semibold text-slate-800">{a.originalName}</p>
                                  <p className="text-[10px] text-slate-400">
                                    {cat.label} • {formatFileSize(a.size)}
                                  </p>
                                </div>
                              </div>
                              <div className="flex flex-shrink-0 items-center gap-1">
                                {!isDwgAttachment(a) && (
                                  <button
                                    type="button"
                                    onClick={() => previewDoc(a)}
                                    className="rounded p-1 text-slate-600 hover:bg-slate-100 hover:text-woodcraft-green"
                                    title="Preview"
                                  >
                                    <Eye className="h-3.5 w-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openOrderAttachment(selected.order._id, a, true)}
                                  className="rounded p-1 text-slate-600 hover:bg-slate-100 hover:text-woodcraft-green"
                                  title="Download"
                                >
                                  <Download className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          ))
                      )}
                    </div>
                  </div>
                )}

                {/* Material Verification Table (Editable or Read-only Report) */}
                {isEditable ? (
                  <form onSubmit={handlePreSubmit} className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-bold text-woodcraft-navy">Raw Material Verification</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setRows(buildSuggestedRows(selected, inventory))}
                          className="btn-secondary py-1 text-xs"
                        >
                          Auto-Fill Job BOM
                        </button>
                        <button type="button" onClick={addRow} className="btn-secondary py-1 text-xs">
                          <Plus className="h-3.5 w-3.5" /> Add Material
                        </button>
                      </div>
                    </div>

                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-200 bg-woodcraft-surface text-[11px] uppercase text-slate-600">
                          <tr>
                            <th className="px-3 py-2">S.No</th>
                            <th className="px-3 py-2">Raw Material</th>
                            <th className="px-3 py-2">Required Qty</th>
                            <th className="px-3 py-2">Available Stock</th>
                            <th className="px-3 py-2">Shortage</th>
                            <th className="px-3 py-2">Status</th>
                            <th className="px-2 py-2"></th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {evaluatedRows.map((r, idx) => (
                            <tr key={idx}>
                              <td className="px-3 py-2 text-slate-500">{idx + 1}</td>
                              <td className="px-3 py-2">
                                <select
                                  className="input-field"
                                  value={r.materialName}
                                  onChange={(e) => handleMaterialChange(idx, e.target.value)}
                                >
                                  <option value="">Select material</option>
                                  {inventory.map((i) => (
                                    <option key={i._id} value={i.materialName}>{i.materialName}</option>
                                  ))}
                                </select>
                              </td>
                              <td className="px-3 py-2">
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="number"
                                    step="0.001"
                                    min="0.001"
                                    className="input-field w-24"
                                    value={r.requiredQty}
                                    onChange={(e) =>
                                      setRows((prev) =>
                                        prev.map((x, i) => (i === idx ? { ...x, requiredQty: e.target.value } : x))
                                      )
                                    }
                                    placeholder="Qty"
                                  />
                                  <span className="text-[11px] text-slate-500">{r.unit}</span>
                                </div>
                              </td>
                              <td className="px-3 py-2 font-semibold">{r.avail} {r.unit}</td>
                              <td className="px-3 py-2 font-semibold text-rose-600">{r.shortage} {r.unit}</td>
                              <td className="px-3 py-2">
                                <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${STOCK_BADGE[r.status]}`}>
                                  {STOCK_LABEL[r.status]}
                                </span>
                              </td>
                              <td className="px-2 py-2">
                                {rows.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => setRows(rows.filter((_, i) => i !== idx))}
                                    className="text-rose-500 hover:text-rose-700"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Remarks & Shortage Hold */}
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <div className="flex items-center justify-between">
                          <label className="label-text">Verification Remarks (Optional)</label>
                          <span className="text-[10px] text-slate-400">{remarks.length}/500</span>
                        </div>
                        <textarea
                          rows={2}
                          maxLength={500}
                          className="input-field"
                          value={remarks}
                          onChange={(e) => setRemarks(e.target.value)}
                          placeholder="Notes on material condition or stock verification..."
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between">
                          <label className="label-text">Purchase Request Note (If Shortage)</label>
                          <span className="text-[10px] text-slate-400">{purchaseRequestNote.length}/500</span>
                        </div>
                        <textarea
                          rows={2}
                          maxLength={500}
                          className="input-field"
                          value={purchaseRequestNote}
                          onChange={(e) => setPurchaseRequestNote(e.target.value)}
                          placeholder="Supplier / urgent purchase details..."
                        />
                      </div>
                    </div>

                    {hasIssues && (
                      <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                        <p className="flex items-center gap-1.5 font-semibold">
                          <AlertTriangle className="h-4 w-4" />
                          Partial availability or material shortage detected.
                        </p>
                        <label className="flex cursor-pointer items-center gap-2 font-medium">
                          <input
                            type="checkbox"
                            checked={holdForPurchase}
                            onChange={(e) => setHoldForPurchase(e.target.checked)}
                            className="rounded border-amber-400 text-woodcraft-green"
                          />
                          Keep job pending in Inventory (Shortage Hold) until stock is replenished
                        </label>
                      </div>
                    )}

                    <button type="submit" disabled={submitting} className="btn-primary disabled:opacity-60">
                      <Boxes className="h-4 w-4" />
                      {hasIssues && holdForPurchase
                        ? 'Save Shortage Hold & Purchase Request'
                        : 'Submit Material Verification Report to PO Team'}
                    </button>
                  </form>
                ) : (
                  <div className="space-y-3">
                    <p className="text-xs font-bold text-woodcraft-navy">Material Verification Report</p>
                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-200 bg-woodcraft-surface text-[11px] uppercase text-slate-600">
                          <tr>
                            <th className="px-3 py-2">S.No</th>
                            <th className="px-3 py-2">Raw Material</th>
                            <th className="px-3 py-2">Required Qty</th>
                            <th className="px-3 py-2">Available Stock</th>
                            <th className="px-3 py-2">Shortage</th>
                            <th className="px-3 py-2">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {(selected.materialRequirements || []).map((m, idx) => (
                            <tr key={idx}>
                              <td className="px-3 py-2 text-slate-500">{idx + 1}</td>
                              <td className="px-3 py-2 font-semibold">{m.materialName}</td>
                              <td className="px-3 py-2">{m.requiredQty} {m.unit}</td>
                              <td className="px-3 py-2">{m.availableQty} {m.unit}</td>
                              <td className="px-3 py-2 text-rose-600">{m.shortageQty} {m.unit}</td>
                              <td className="px-3 py-2">
                                <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${STOCK_BADGE[m.status]}`}>
                                  {STOCK_LABEL[m.status] || m.status}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {selected.stockVerificationRemarks && (
                      <p className="rounded-lg bg-slate-50 p-2.5 text-xs text-slate-700">
                        <strong>Remarks:</strong> {selected.stockVerificationRemarks}
                      </p>
                    )}
                    {selected.purchaseRequestNote && (
                      <p className="rounded-lg bg-amber-50 p-2.5 text-xs text-amber-900">
                        <strong>Purchase Request Note:</strong> {selected.purchaseRequestNote}
                      </p>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Confirmation Modal */}
      {confirmOpen && selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="text-base font-extrabold text-woodcraft-navy">
              Confirm Material Verification
            </h3>
            <div className="space-y-1.5 rounded-xl bg-woodcraft-surface p-3 text-xs text-slate-700">
              <p><span className="font-semibold">Job ID:</span> {selected.jobId} ({selected.order?.orderId})</p>
              <p>
                <span className="font-semibold">Materials:</span> {summary.total} total •{' '}
                {summary.available} Available • {summary.partial} Partially Available • {summary.unavailable} Unavailable
              </p>
              <p>
                <span className="font-semibold">Next Action:</span>{' '}
                {hasIssues && holdForPurchase
                  ? 'Keep job pending in Inventory (Shortage Hold)'
                  : 'Forward Material Verification Report to PO Team (Module 06)'}
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" disabled={submitting} onClick={() => setConfirmOpen(false)} className="btn-secondary text-xs">
                Cancel
              </button>
              <button type="button" disabled={submitting} onClick={handleConfirmSubmit} className="btn-primary text-xs disabled:opacity-60">
                {submitting ? 'Submitting...' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox Preview */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="relative max-h-[90vh] max-w-4xl overflow-hidden rounded-2xl bg-white p-2 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-3 py-2">
              <p className="truncate text-xs font-bold text-woodcraft-navy">{lightboxImage.originalName}</p>
              <button type="button" onClick={() => setLightboxImage(null)} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <img src={lightboxImage.path} alt={lightboxImage.originalName} className="max-h-[78vh] w-auto rounded-lg object-contain" />
          </div>
        </div>
      )}
    </div>
  );
}
