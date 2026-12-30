import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Bell,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  CreditCard,
  FileBarChart2,
  Hammer,
  KeyRound,
  LayoutDashboard,
  Loader2,
  LogOut,
  PackageCheck,
  PhoneCall,
  PlusCircle,
  Route as RouteIcon,
  ShieldCheck,
  Truck,
  UserCheck,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import api from '../api/client';

const NAV_ITEMS = [
  { to: '/app/dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['all'] },
  { to: '/app/orders/new', label: 'M01: New Order', icon: PlusCircle, roles: ['sales_executive', 'admin'] },
  { to: '/app/orders', label: 'All Orders', icon: ClipboardList, roles: ['all'] },
  { to: '/app/tracking', label: 'Order Tracking (M01–M13)', icon: RouteIcon, roles: ['all'] },
  { to: '/app/approvals', label: 'M02: Order Approval', icon: CheckCircle2, roles: ['admin'] },
  { to: '/app/payments/advance', label: 'M03: Advance Payment', icon: CreditCard, roles: ['accounts'] },
  { to: '/app/jobs/generate', label: 'M04: Job ID & Verify', icon: ClipboardCheck, roles: ['po_team'] },
  { to: '/app/inventory', label: 'M05: Stock Verification', icon: Boxes, roles: ['inventory'] },
  { to: '/app/readiness', label: 'M06: Prod. Readiness', icon: PackageCheck, roles: ['po_team'] },
  { to: '/app/project-review', label: 'M07: Project Review', icon: UserCheck, roles: ['sales_manager'] },
  { to: '/app/production', label: 'M08: Production Mgmt', icon: Hammer, roles: ['team_leader', 'worker'] },
  { to: '/app/qc', label: 'M09: Quality Control', icon: ShieldCheck, roles: ['sales_manager'] },
  { to: '/app/payments/final', label: 'M10: Final Payment', icon: CreditCard, roles: ['accounts'] },
  { to: '/app/dispatch-approval', label: 'M11: Dispatch Auth', icon: CheckCircle2, roles: ['admin'] },
  { to: '/app/delivery-coordination', label: 'M12: Delivery Coord.', icon: PhoneCall, roles: ['sales_executive'] },
  { to: '/app/delivery', label: 'M13: Delivery & Install', icon: Truck, roles: ['delivery_team'] },
  { to: '/app/reports', label: 'Reports & Analytics', icon: FileBarChart2, roles: ['all'] },
];

export default function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState([]);
  const [showNotif, setShowNotif] = useState(false);
  const [pwdOpen, setPwdOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdError, setPwdError] = useState('');
  const [pwdSuccess, setPwdSuccess] = useState('');
  const [pwdSaving, setPwdSaving] = useState(false);

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPwdError('');
    setPwdSuccess('');
    if (newPassword.length < 8) {
      setPwdError('New password must be at least 8 characters');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdError('New password and confirm password do not match');
      return;
    }
    setPwdSaving(true);
    try {
      const res = await api.post('/auth/change-password', { currentPassword, newPassword });
      setPwdSuccess(res.data?.message || 'Password updated successfully');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setPwdError(err.response?.data?.message || 'Failed to update password');
    } finally {
      setPwdSaving(false);
    }
  };

  const loadNotifications = () => {
    api
      .get('/dashboard/notifications')
      .then((res) => setNotifications(res.data))
      .catch(() => {});
  };

  useEffect(() => {
    loadNotifications();
    const timer = setInterval(loadNotifications, 15000);
    return () => clearInterval(timer);
  }, []);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const markRead = async (n) => {
    await api.patch(`/dashboard/notifications/${n._id}/read`);
    setNotifications((prev) => prev.map((x) => (x._id === n._id ? { ...x, isRead: true } : x)));
    setShowNotif(false);
    if (n.link) navigate(n.link);
  };

  const visibleNav = NAV_ITEMS.filter(
    (item) => item.roles.includes('all') || item.roles.includes(user?.role)
  );

  return (
    <div className="flex min-h-screen bg-woodcraft-cream">
      {/* Sidebar */}
      <aside className="flex w-64 flex-shrink-0 flex-col border-r border-slate-200 bg-woodcraft-navy text-white">
        <div className="flex items-center gap-3 border-b border-white/10 px-5 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-woodcraft-green text-white">
            <Wrench className="h-5 w-5" />
          </div>
          <div>
            <Link to="/" className="text-base font-bold tracking-tight text-white">
              WoodCraft
            </Link>
            <p className="text-[11px] text-slate-300">Order &amp; Production ERP</p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition ${
                    isActive
                      ? 'bg-woodcraft-green text-white shadow-sm'
                      : 'text-slate-200 hover:bg-white/10 hover:text-white'
                  }`
                }
              >
                <Icon className="h-4 w-4 flex-shrink-0" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-4">
          <div className="mb-3 rounded-lg bg-white/10 p-2.5">
            <p className="truncate text-xs font-semibold text-white">{user?.name}</p>
            <p className="truncate text-[11px] text-emerald-300">{user?.roleLabel}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setPwdError('');
              setPwdSuccess('');
              setCurrentPassword('');
              setNewPassword('');
              setConfirmPassword('');
              setPwdOpen(true);
            }}
            className="mb-2 flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:bg-white/15 hover:text-white"
          >
            <KeyRound className="h-3.5 w-3.5" />
            Change Password
          </button>
          <button
            onClick={() => {
              logout();
              navigate('/login');
            }}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-white/10 px-3 py-2 text-xs font-semibold text-white transition hover:bg-rose-600"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b border-slate-200 bg-white px-6">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="font-semibold text-woodcraft-navy">WoodCraft Furniture Manufacturing</span>
            <span>•</span>
            <span>13-Stage Integrated Workflow</span>
          </div>

          <div className="relative flex items-center gap-4">
            <button
              onClick={() => setShowNotif(!showNotif)}
              className="relative rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-rose-600 text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </button>

            {showNotif && (
              <div className="absolute right-0 top-12 z-50 w-80 rounded-xl border border-slate-200 bg-white shadow-xl">
                <div className="border-b border-slate-100 px-4 py-2.5 text-xs font-bold text-slate-700">
                  Notifications ({unreadCount} unread)
                </div>
                <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
                  {notifications.length === 0 ? (
                    <p className="p-4 text-center text-xs text-slate-400">No notifications</p>
                  ) : (
                    notifications.map((n) => (
                      <button
                        key={n._id}
                        onClick={() => markRead(n)}
                        className={`block w-full px-4 py-2.5 text-left hover:bg-slate-50 ${
                          !n.isRead ? 'bg-emerald-50/40' : ''
                        }`}
                      >
                        <p className="text-xs font-semibold text-slate-800">{n.title}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500">{n.message}</p>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-6">
          <Outlet />
        </main>
      </div>

      {/* Change Password Modal */}
      {pwdOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-extrabold text-woodcraft-navy">Change My Password</h3>
                <p className="text-[11px] text-slate-500">{user?.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setPwdOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {pwdError && (
              <div className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {pwdError}
              </div>
            )}
            {pwdSuccess && (
              <div className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
                {pwdSuccess}
              </div>
            )}

            <form onSubmit={handleChangePassword} className="mt-4 space-y-3">
              <div>
                <label className="label-text">Current Password *</label>
                <input
                  type="password"
                  required
                  className="input-field"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                />
              </div>
              <div>
                <label className="label-text">New Password (min 8 chars) *</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  className="input-field"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>
              <div>
                <label className="label-text">Confirm New Password *</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  className="input-field"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPwdOpen(false)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Close
                </button>
                <button type="submit" disabled={pwdSaving} className="btn-primary text-xs">
                  {pwdSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Update Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
