import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, KeyRound, Lock, Mail, ShieldCheck, Wrench } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(email.trim(), password);
      navigate('/app/dashboard');
    } catch (err) {
      setError(err.response?.data?.message || 'Invalid email or password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-gradient-to-br from-emerald-50 via-woodcraft-cream to-slate-100 px-4 py-10">
      <div className="mx-auto w-full max-w-4xl">
        <Link
          to="/"
          className="mb-6 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-woodcraft-green"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to WoodCraft Home
        </Link>

        <div className="grid overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl md:grid-cols-5">
          {/* Private Sign-In Form */}
          <div className="p-8 md:col-span-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-woodcraft-green text-white">
                <Wrench className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-lg font-extrabold text-woodcraft-navy">WoodCraft Sign In</h1>
                <p className="text-[11px] text-slate-500">Private Role-Based ERP Access</p>
              </div>
            </div>

            {error && (
              <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} autoComplete="off" className="mt-6 space-y-4">
              <div>
                <label className="label-text">Work Email Address</label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type="email"
                    required
                    autoComplete="username"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="input-field pl-9"
                    placeholder="Enter your assigned work email"
                  />
                </div>
              </div>

              <div>
                <label className="label-text">Password</label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="input-field pl-9 pr-10"
                    placeholder="Enter your private password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-2 rounded p-0.5 text-slate-400 hover:text-slate-600"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button type="submit" disabled={loading} className="btn-primary w-full py-2.5">
                {loading ? 'Verifying credentials...' : 'Sign In to System'}
              </button>
            </form>

            <p className="mt-5 text-[11px] text-slate-400">
              Each user account has a unique password. Forgotten your password? Contact your WoodCraft Administrator for a reset.
            </p>
          </div>

          {/* Privacy & Security Panel (no leaked emails or passwords) */}
          <div className="flex flex-col justify-between border-t border-slate-200 bg-woodcraft-navy p-8 text-white md:col-span-2 md:border-l md:border-t-0">
            <div className="space-y-4">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-3 py-1 text-[11px] font-semibold text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                Strict Role Privacy
              </div>
              <h2 className="text-base font-extrabold leading-snug">
                Individual Credentials &amp; Isolated Workspaces
              </h2>
              <p className="text-xs leading-relaxed text-slate-300">
                Every department member signs in with their own private email and unique password. Access is strictly limited to assigned workflow modules only.
              </p>
              <ul className="space-y-2.5 pt-2 text-xs text-slate-200">
                <li className="flex items-start gap-2">
                  <KeyRound className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-emerald-400" />
                  <span>Unique bcrypt-hashed password per account</span>
                </li>
                <li className="flex items-start gap-2">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-emerald-400" />
                  <span>Server-verified JWT &amp; module-level role guards</span>
                </li>
                <li className="flex items-start gap-2">
                  <Lock className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-emerald-400" />
                  <span>Change your own password anytime after signing in</span>
                </li>
              </ul>
            </div>

            <div className="mt-8 border-t border-white/10 pt-4 text-[10px] text-slate-400">
              WoodCraft Furniture Manufacturing ERP • 13-Stage Workflow
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
