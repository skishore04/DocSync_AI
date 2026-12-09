import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { ThemeToggle } from '../components/ThemeToggle.jsx';

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    githubUsername: '',
    githubAccessToken: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [showPat, setShowPat] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleChange = (field) => (e) => {
    setForm((prev) => ({ ...prev, [field]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await register(form);
      navigate('/');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#09090b] grid lg:grid-cols-2 transition-colors duration-200 relative">
      {/* Left Brand Column */}
      <div className="hidden lg:flex flex-col justify-between p-10 bg-slate-900 dark:bg-[#0c0c10] text-white relative overflow-hidden border-r border-slate-800/80">
        <div className="absolute inset-0 bg-dot-matrix opacity-35 pointer-events-none" />
        <div className="absolute -top-28 -right-24 w-96 h-96 rounded-full bg-violet-600/20 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-28 -left-24 w-96 h-96 rounded-full bg-indigo-600/20 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-lg shadow-indigo-500/30">
            <Sparkles className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="text-base font-semibold tracking-tight">DocSync AI</div>
            <div className="text-xs text-zinc-400">GitHub Documentation Sync</div>
          </div>
        </div>

        <div className="relative z-10 space-y-6 my-auto max-w-md">
          <h2 className="text-3xl font-semibold tracking-tight leading-tight text-white">
            Keep documentation accurate without manual rewrites.
          </h2>
          <p className="text-sm text-zinc-400 leading-relaxed">
            Connect any repository in seconds. DocSync AI tracks meaningful code changes and opens reviewable documentation Pull Requests automatically.
          </p>
          <div className="space-y-3 pt-1">
            {[
              'Automatic documentation PRs on code pushes',
              'Sensitive tokens and keys masked automatically',
              'Live preview & export in HTML, PDF, and Word',
            ].map((item) => (
              <div key={item} className="flex items-start gap-2.5 text-sm text-zinc-300">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 flex items-center gap-2 text-xs text-zinc-400">
          <Lock className="w-3.5 h-3.5 text-indigo-400" />
          <span>Access tokens are encrypted and never exposed.</span>
        </div>
      </div>

      {/* Right Form Column */}
      <div className="flex flex-col justify-center items-center px-4 py-10 relative">
        <div className="absolute top-5 right-5">
          <ThemeToggle />
        </div>

        <div className="w-full max-w-md space-y-6 animate-fade-in-up">
          <div className="text-center lg:text-left space-y-2">
            <div className="lg:hidden mx-auto w-11 h-11 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-lg shadow-indigo-500/25">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Create your DocSync account
            </h1>
            <p className="text-sm text-slate-500 dark:text-zinc-400">
              Connect repositories and automate GitHub documentation Pull Requests.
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
                Full name
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={handleChange('name')}
                placeholder="Alex Rivera"
                className="input-field py-2.5"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
                Email address
              </label>
              <input
                type="email"
                required
                value={form.email}
                onChange={handleChange('email')}
                placeholder="alex@company.dev"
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
                  minLength={6}
                  value={form.password}
                  onChange={handleChange('password')}
                  placeholder="At least 6 characters"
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

            <div className="pt-3 border-t border-slate-200/80 dark:border-zinc-800/80 space-y-3">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-zinc-400">
                <KeyRound className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>Optional GitHub credentials (can be updated later in Settings)</span>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
                  GitHub username
                </label>
                <input
                  type="text"
                  value={form.githubUsername}
                  onChange={handleChange('githubUsername')}
                  placeholder="alex-dev"
                  className="input-field py-2 font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
                  GitHub Personal Access Token (repo scope)
                </label>
                <div className="relative">
                  <input
                    type={showPat ? 'text' : 'password'}
                    value={form.githubAccessToken}
                    onChange={handleChange('githubAccessToken')}
                    placeholder="ghp_... (stored encrypted)"
                    className="input-field py-2 pr-10 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPat((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:text-zinc-500 dark:hover:text-zinc-300"
                    aria-label={showPat ? 'Hide token' : 'Show token'}
                  >
                    {showPat ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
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
                  <span>Create Account</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <p className="text-center text-xs text-slate-500 dark:text-zinc-500">
            Already have an account?{' '}
            <Link
              to="/login"
              className="text-indigo-600 hover:text-indigo-500 dark:text-indigo-400 dark:hover:text-indigo-300 font-medium"
            >
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
