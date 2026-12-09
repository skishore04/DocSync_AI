import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Filter,
  GitPullRequest,
  Loader2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { ThemeToggle } from '../components/ThemeToggle.jsx';

function AuthShowcasePanel() {
  return (
    <div className="hidden lg:flex flex-col justify-between p-10 bg-slate-900 dark:bg-[#0c0c10] text-white relative overflow-hidden border-r border-slate-800/80">
      <div className="absolute inset-0 bg-dot-matrix opacity-35 pointer-events-none" />
      <div className="absolute -top-32 -left-32 w-96 h-96 rounded-full bg-indigo-600/20 blur-3xl pointer-events-none" />
      <div className="absolute -bottom-32 -right-24 w-96 h-96 rounded-full bg-violet-600/15 blur-3xl pointer-events-none" />

      <div className="relative z-10 flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-lg shadow-indigo-500/30">
          <Sparkles className="w-5 h-5 text-white" />
        </div>
        <div>
          <div className="text-base font-semibold tracking-tight">DocSync AI</div>
          <div className="text-xs text-zinc-400">GitHub Documentation Sync</div>
        </div>
      </div>

      <div className="relative z-10 space-y-6 my-auto max-w-lg">
        <div className="space-y-3">
          <h2 className="text-3xl font-semibold tracking-tight leading-tight text-white">
            Keep project docs updated with every push.
          </h2>
          <p className="text-sm text-zinc-400 leading-relaxed">
            Review automatic documentation Pull Requests, export polished HTML, PDF, or Word copies, and merge changes in one click.
          </p>
        </div>

        <div className="rounded-2xl bg-[#111116]/90 border border-zinc-800/90 p-5 space-y-3.5 shadow-2xl backdrop-blur-md">
          <div className="flex items-center justify-between text-xs">
            <span className="font-mono text-zinc-300">acme/billing-api · 8f4c21a</span>
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-mono bg-amber-500/15 text-amber-300 border border-amber-500/30">
              Drift 82/100
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2 text-[11px] font-mono">
            <div className="p-2.5 rounded-xl bg-zinc-900/90 border border-zinc-800 flex items-center gap-1.5 text-emerald-300">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Push Verified</span>
            </div>
            <div className="p-2.5 rounded-xl bg-zinc-900/90 border border-zinc-800 flex items-center gap-1.5 text-zinc-300">
              <Filter className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="truncate">Noise Filtered</span>
            </div>
            <div className="p-2.5 rounded-xl bg-zinc-900/90 border border-zinc-800 flex items-center gap-1.5 text-violet-300">
              <GitPullRequest className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">PR #14 Open</span>
            </div>
          </div>
          <div className="rounded-xl bg-[#09090b] border border-zinc-800/80 p-3 font-mono text-[11px] space-y-1">
            <div className="text-zinc-500">documentations/PROJECT_DOCS.md</div>
            <div className="text-rose-300/90">- POST /api/v1/events</div>
            <div className="text-emerald-300">+ GET /api/v1/analytics/usage — Usage reports</div>
            <div className="text-emerald-300">+ POST /api/v1/webhooks/verify — Signed deliveries</div>
          </div>
        </div>
      </div>

      <div className="relative z-10 flex items-center gap-5 text-xs text-zinc-400">
        <span className="inline-flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
          GitHub Pull Requests
        </span>
        <span className="inline-flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
          Encrypted Tokens
        </span>
        <span className="inline-flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
          HTML · PDF · Word
        </span>
      </div>
    </div>
  );
}

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login({ email, password });
      navigate('/');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#09090b] grid lg:grid-cols-2 transition-colors duration-200 relative">
      <AuthShowcasePanel />

      <div className="flex flex-col justify-center items-center px-4 py-12 relative">
        <div className="absolute top-5 right-5">
          <ThemeToggle />
        </div>

        <div className="w-full max-w-md space-y-6 animate-fade-in-up">
          <div className="text-center lg:text-left space-y-2">
            <div className="lg:hidden mx-auto w-11 h-11 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-lg shadow-indigo-500/25">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Sign in to DocSync AI
            </h1>
            <p className="text-sm text-slate-500 dark:text-zinc-400">
              Review documentation updates, preview exports, and merge Pull Requests.
            </p>
          </div>

          <form
            onSubmit={handleSubmit}
            className="surface-card rounded-2xl p-6 sm:p-7 space-y-4"
          >
            {error && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
                Email address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.dev"
                className="input-field py-2.5"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
                Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="input-field py-2.5 pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:text-zinc-500 dark:hover:text-zinc-300"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="btn-press w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:opacity-50 text-white text-sm font-medium flex items-center justify-center gap-2 shadow-sm shadow-indigo-500/25 transition-all"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  <span>Sign In</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <p className="text-center text-xs text-slate-500 dark:text-zinc-500">
            New to DocSync AI?{' '}
            <Link
              to="/register"
              className="text-indigo-600 hover:text-indigo-500 dark:text-indigo-400 dark:hover:text-indigo-300 font-medium"
            >
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
