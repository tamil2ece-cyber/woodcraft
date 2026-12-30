import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  Boxes,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  Hammer,
  Play,
  ShieldCheck,
  Truck,
  Users,
  Wrench,
  X,
  Zap,
} from 'lucide-react';

const MODULES = [
  {
    icon: ClipboardList,
    title: 'Order Management',
    desc: 'Capture customer details, measurements, design PDFs and create orders with unique Order IDs.',
  },
  {
    icon: CreditCard,
    title: 'Payment Management',
    desc: 'Track and verify advance & final payments with transaction references and receipt uploads.',
  },
  {
    icon: Boxes,
    title: 'Inventory Management',
    desc: 'Monitor raw material availability, compare required vs stock quantities, and flag shortages.',
  },
  {
    icon: Hammer,
    title: 'Production Management',
    desc: 'Generate Job IDs, assign Team Leaders & workers, and track stage-wise progress photos.',
  },
  {
    icon: ShieldCheck,
    title: 'Quality Control',
    desc: 'Inspect finished furniture against checklists, capture QC photos, and route rework if needed.',
  },
  {
    icon: Truck,
    title: 'Delivery & Installation',
    desc: 'Authorize dispatch, coordinate customer delivery slots, and capture on-site acknowledgement.',
  },
];

const WORKFLOW_STEPS = [
  { step: 1, title: 'Order Registration', role: 'Sales Executive' },
  { step: 2, title: 'Order Approval', role: 'Admin' },
  { step: 3, title: 'Payment Verification', role: 'Accounts Team' },
  { step: 4, title: 'Job ID & Planning', role: 'PO & Inventory' },
  { step: 5, title: 'Production', role: 'Team Leader & Workers' },
  { step: 6, title: 'Quality Control', role: 'Sales Manager' },
  { step: 7, title: 'Dispatch & Delivery', role: 'Admin & Sales Exec' },
  { step: 8, title: 'Installation & Closure', role: 'Delivery Team' },
];

export default function LandingPage() {
  const [showWorkflowModal, setShowWorkflowModal] = useState(false);

  return (
    <div className="min-h-screen bg-woodcraft-cream text-slate-800">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-woodcraft-green text-white">
              <Wrench className="h-5 w-5" />
            </div>
            <div>
              <span className="text-lg font-extrabold text-woodcraft-navy">WoodCraft</span>
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-woodcraft-green">
                Furniture Management
              </span>
            </div>
          </div>

          <nav className="hidden items-center gap-8 text-sm font-medium text-slate-600 md:flex">
            <a href="#home" className="hover:text-woodcraft-green">Home</a>
            <a href="#modules" className="hover:text-woodcraft-green">Features</a>
            <a href="#workflow" className="hover:text-woodcraft-green">Workflow</a>
            <a href="#modules" className="hover:text-woodcraft-green">Modules</a>
            <a href="#benefits" className="hover:text-woodcraft-green">Benefits</a>
          </nav>

          <Link to="/login" className="btn-primary">
            Login to System
          </Link>
        </div>
      </header>

      {/* Hero Section */}
      <section id="home" className="bg-gradient-to-br from-emerald-50/80 via-white to-woodcraft-cream py-16">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-6 lg:grid-cols-2">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-woodcraft-green">
              <CheckCircle2 className="h-3.5 w-3.5" />
              End-to-End Operations Platform
            </span>
            <h1 className="mt-4 text-4xl font-extrabold leading-tight text-woodcraft-navy sm:text-5xl">
              Furniture Order &amp;{' '}
              <span className="text-woodcraft-green">Production Management</span> System
            </h1>
            <p className="mt-4 text-base leading-relaxed text-slate-600">
              Digitize and streamline your entire furniture manufacturing process — from customer
              order registration and advance payment to raw material checks, production, quality
              control, final delivery &amp; installation.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link to="/login" className="btn-primary px-6 py-3 text-sm">
                Get Started
                <ArrowRight className="h-4 w-4" />
              </Link>
              <button
                onClick={() => setShowWorkflowModal(true)}
                className="btn-secondary px-6 py-3 text-sm"
              >
                <Play className="h-4 w-4 text-woodcraft-green" />
                Watch Workflow
              </button>
            </div>
          </div>

          {/* Live Dashboard Preview Card (matching UI mockup) */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <p className="text-sm font-bold text-woodcraft-navy">WoodCraft Live Operations</p>
                <p className="text-xs text-slate-500">Real-time overview of orders, production &amp; delivery</p>
              </div>
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-woodcraft-green">
                13 Modules Active
              </span>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl bg-woodcraft-surface p-3">
                <p className="text-[11px] text-slate-500">Total Orders</p>
                <p className="mt-1 text-xl font-bold text-woodcraft-navy">128</p>
              </div>
              <div className="rounded-xl bg-emerald-50 p-3">
                <p className="text-[11px] text-slate-500">In Production</p>
                <p className="mt-1 text-xl font-bold text-woodcraft-green">36</p>
              </div>
              <div className="rounded-xl bg-amber-50 p-3">
                <p className="text-[11px] text-slate-500">QC Pending</p>
                <p className="mt-1 text-xl font-bold text-amber-700">8</p>
              </div>
              <div className="rounded-xl bg-blue-50 p-3">
                <p className="text-[11px] text-slate-500">Ready for Delivery</p>
                <p className="mt-1 text-xl font-bold text-blue-700">24</p>
              </div>
            </div>
            <div className="mt-4 rounded-xl border border-slate-100 bg-slate-50/70 p-4">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                <span>Production Completion Rate</span>
                <span className="text-woodcraft-green">72% On-Schedule</span>
              </div>
              <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                <div className="h-full w-[72%] rounded-full bg-woodcraft-green" />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Stats Strip */}
      <section className="border-y border-slate-200 bg-white py-8">
        <div className="mx-auto grid max-w-7xl grid-cols-2 gap-6 px-6 md:grid-cols-4">
          {[
            { val: '1,250+', label: 'Orders Processed' },
            { val: '980+', label: 'Jobs Completed' },
            { val: '950+', label: 'Deliveries Done' },
            { val: '98%', label: 'Customer Satisfaction' },
          ].map((stat) => (
            <div key={stat.label} className="flex items-center gap-3 rounded-xl bg-woodcraft-surface p-4">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-100 text-woodcraft-green">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xl font-extrabold text-woodcraft-navy">{stat.val}</p>
                <p className="text-xs text-slate-500">{stat.label}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Comprehensive Modules */}
      <section id="modules" className="py-16">
        <div className="mx-auto max-w-7xl px-6">
          <div className="text-center">
            <h2 className="text-2xl font-extrabold text-woodcraft-navy sm:text-3xl">
              Comprehensive Modules for Your Business
            </h2>
            <p className="mt-2 text-sm text-slate-500">
              A role-based, end-to-end solution to manage every stage of furniture manufacturing.
            </p>
          </div>
          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {MODULES.map((m) => {
              const Icon = m.icon;
              return (
                <div key={m.title} className="card transition hover:-translate-y-0.5 hover:shadow-md">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-woodcraft-green">
                    <Icon className="h-6 w-6" />
                  </div>
                  <h3 className="mt-4 text-base font-bold text-woodcraft-navy">{m.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{m.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* End-to-End Workflow */}
      <section id="workflow" className="border-y border-slate-200 bg-white py-16">
        <div className="mx-auto max-w-7xl px-6">
          <div className="text-center">
            <h2 className="text-2xl font-extrabold text-woodcraft-navy sm:text-3xl">
              End-to-End Workflow
            </h2>
            <p className="mt-2 text-sm text-slate-500">
              A seamless 13-stage process from customer enquiry to final delivery &amp; installation
            </p>
          </div>
          <div className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-8">
            {WORKFLOW_STEPS.map((w) => (
              <div key={w.step} className="flex flex-col items-center rounded-xl border border-slate-200 bg-woodcraft-cream p-3 text-center">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-woodcraft-green text-xs font-bold text-white">
                  {w.step}
                </div>
                <p className="mt-2.5 text-xs font-bold text-woodcraft-navy">{w.title}</p>
                <p className="mt-1 text-[11px] text-slate-500">{w.role}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Why Choose WoodCraft */}
      <section id="benefits" className="py-16">
        <div className="mx-auto max-w-7xl px-6">
          <div className="rounded-2xl bg-gradient-to-r from-woodcraft-navy to-woodcraft-green-dark p-8 text-white shadow-lg sm:p-12">
            <div className="grid items-center gap-8 lg:grid-cols-2">
              <div>
                <h2 className="text-2xl font-extrabold sm:text-3xl">Why Choose WoodCraft?</h2>
                <p className="mt-2 text-sm text-emerald-100">
                  Built specifically for custom furniture manufacturing teams — enforcing every
                  approval gate, stock check, and quality control step automatically.
                </p>
                <Link
                  to="/login"
                  className="mt-6 inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-sm font-bold text-woodcraft-navy transition hover:bg-emerald-50"
                >
                  Access the System
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
              <div className="grid grid-cols-2 gap-4">
                {[
                  { icon: Zap, title: 'Faster Order Processing' },
                  { icon: Hammer, title: 'Better Production Control' },
                  { icon: BarChart3, title: 'Real-time Tracking' },
                  { icon: Users, title: 'Improved Customer Experience' },
                ].map((b) => {
                  const Icon = b.icon;
                  return (
                    <div key={b.title} className="rounded-xl bg-white/10 p-4 backdrop-blur-sm">
                      <Icon className="h-5 w-5 text-emerald-300" />
                      <p className="mt-2 text-sm font-semibold">{b.title}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-woodcraft-navy py-6 text-center text-xs text-slate-300">
        WoodCraft Furniture Order &amp; Production Management System &copy; 2026. All Rights Reserved.
      </footer>

      {/* Watch Workflow Modal */}
      {showWorkflowModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-lg font-bold text-woodcraft-navy">
                13-Module WoodCraft Workflow Overview
              </h3>
              <button onClick={() => setShowWorkflowModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 max-h-96 space-y-2 overflow-y-auto pr-1 text-xs">
              {[
                'M01: Client & Order Registration (Sales Executive) → Submit Order to Admin',
                'M02: Order Approval (Admin) → Approve / Return / Reject',
                'M03: Advance Payment Verification (Accounts Team) → Verify Advance & Proof',
                'M04: Job ID Generation & Verification (PO Team) → Generate JOB-YYYY-NNN',
                'M05: Raw Material & Stock Verification (Inventory Team) → Check Stock & Shortages',
                'M06: Production Readiness Confirmation (PO Team) → Production Ready / On Hold',
                'M07: Project Review & Approval (Sales Manager) → Assign Team Leader & Dates',
                'M08: Furniture Production Management (Team Leader & Workers) → Tasks & Photos',
                'M09: Quality Control (Sales Manager) → Checklist & QC Approval / Rework',
                'M10: Final Payment Verification (Accounts Team) → Clear Final Balance',
                'M11: Final Approval & Dispatch Auth (Admin) → QC + Payment + Address Gates',
                'M12: Customer Delivery Coordination (Sales Executive) → Slot & Installation',
                'M13: Delivery & Installation Management (Delivery Team) → Proof, Signature/OTP & Close',
              ].map((line) => (
                <div key={line} className="rounded-lg bg-woodcraft-surface px-3 py-2 font-medium text-slate-700">
                  {line}
                </div>
              ))}
            </div>
            <div className="mt-5 flex justify-end gap-3">
              <button onClick={() => setShowWorkflowModal(false)} className="btn-secondary">Close</button>
              <Link to="/login" className="btn-primary">Try Live System</Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
