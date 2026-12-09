import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Compass,
  FolderGit2,
  GitBranch,
  KeyRound,
  LogOut,
  Menu,
  Plus,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { healthApi } from '../api/client.js';
import { ThemeToggle } from './ThemeToggle.jsx';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: Activity, end: true },
  { to: '/repos', label: 'Repositories', icon: FolderGit2 },
  { to: '/how-to-use', label: 'How to Use', icon: Compass },
  { to: '/settings', label: 'Settings', icon: Settings },
];

function getRouteTitle(pathname) {
  if (pathname.startsWith('/repos')) return 'Repositories';
  if (pathname.startsWith('/how-to-use') || pathname.startsWith('/how-it-works')) return 'How to Use';
  if (pathname.startsWith('/jobs/')) return 'Sync Job Inspector';
  if (pathname.startsWith('/settings')) return 'Settings';
  return 'Overview';
}

function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'DS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [health, setHealth] = useState(null);

  useEffect(() => {
    let active = true;
    const fetchHealth = () => {
      healthApi
        .check()
        .then((res) => {
          if (active) setHealth(res);
        })
        .catch(() => {
          if (active) {
            setHealth({ status: 'degraded', services: { mongodb: 'unknown', redis: 'unknown' } });
          }
        });
    };

    fetchHealth();
    const timer = setInterval(fetchHealth, 30000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const routeTitle = getRouteTitle(location.pathname);
  const isHealthy = health?.status === 'ok';
  const storageOnline = health?.services?.mongodb === 'connected';
  const workerOnline = health?.services?.redis === 'connected';

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white/95 dark:bg-[#0c0c11]/95 backdrop-blur-xl border-r border-slate-200/85 dark:border-zinc-800/80 transition-colors duration-200">
      <div className="px-5 py-4 border-b border-slate-200/80 dark:border-zinc-800/80 flex items-center justify-between">
        <Link to="/" onClick={() => setMobileMenuOpen(false)} className="flex items-center gap-2.5 group">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 via-indigo-600 to-violet-600 flex items-center justify-center shadow-md shadow-indigo-500/25 group-hover:scale-105 transition-transform duration-200">
            <Sparkles className="w-4 h-4 text-white" />
          </div>
          <div>
            <div className="text-sm font-semibold tracking-tight text-slate-900 dark:text-zinc-100">
              DocSync AI
            </div>
            <p className="text-[11px] text-slate-500 dark:text-zinc-500">GitHub Documentation Sync</p>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-zinc-200"
          aria-label="Close navigation menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4">
        <nav className="space-y-1.5">
          <div className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-zinc-500">
            Workspace
          </div>
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                `group btn-press flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 ${
                  isActive
                    ? 'bg-gradient-to-r from-indigo-50 to-violet-50/75 text-indigo-700 border border-indigo-200/85 shadow-sm dark:from-indigo-500/15 dark:to-violet-500/10 dark:text-white dark:border-indigo-500/35 translate-x-0.5'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80 border border-transparent dark:text-zinc-400 dark:hover:text-zinc-100 dark:hover:bg-zinc-900/70'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    className={`w-4 h-4 transition-transform duration-200 group-hover:scale-110 ${
                      isActive
                        ? 'text-indigo-600 dark:text-indigo-400'
                        : 'text-slate-400 group-hover:text-slate-600 dark:text-zinc-500 dark:group-hover:text-zinc-300'
                    }`}
                  />
                  <span>{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>
      </div>

      <div className="px-4 py-4 border-t border-slate-200/80 dark:border-zinc-800/80 space-y-3">
        {/* Single compact user-facing service status row */}
        <div
          title={isHealthy ? 'All workspace services are operational' : 'Some background services are degraded'}
          className="group relative rounded-xl bg-slate-50/90 dark:bg-zinc-900/70 border border-slate-200/80 dark:border-zinc-800/80 px-3 py-2.5 flex items-center justify-between text-xs cursor-default transition-colors hover:border-slate-300 dark:hover:border-zinc-700"
        >
          <span className="text-slate-600 dark:text-zinc-400 font-medium">Service Status</span>
          <span
            className={`inline-flex items-center gap-1.5 font-mono text-[11px] font-medium ${
              isHealthy
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            <span className="relative flex h-2 w-2">
              {isHealthy && (
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              )}
              <span
                className={`relative inline-flex rounded-full h-2 w-2 ${
                  isHealthy ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
            </span>
            {isHealthy ? 'Online' : 'Degraded'}
          </span>

          <div className="pointer-events-none opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-150 absolute left-0 right-0 bottom-full mb-2 rounded-xl bg-white dark:bg-[#14141b] border border-slate-200 dark:border-zinc-700 shadow-lg p-2.5 space-y-1 font-mono text-[11px] z-30">
            <div className="flex items-center justify-between">
              <span className="text-slate-500 dark:text-zinc-400">Workspace</span>
              <span
                className={
                  storageOnline
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }
              >
                {storageOnline ? 'Ready' : 'Offline'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500 dark:text-zinc-400">Auto Sync</span>
              <span
                className={
                  workerOnline
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }
              >
                {workerOnline ? 'Ready' : 'Offline'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2.5 pt-0.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500/15 to-violet-500/15 dark:from-indigo-500/20 dark:to-violet-500/20 border border-indigo-200/70 dark:border-indigo-500/30 flex items-center justify-center text-[11px] font-semibold text-indigo-700 dark:text-indigo-200 shrink-0">
              {getInitials(user?.name)}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-800 dark:text-zinc-200 truncate">
                {user?.name}
              </p>
              <div className="flex items-center gap-1 mt-0.5">
                <GitBranch className="w-3 h-3 text-slate-400 dark:text-zinc-500 shrink-0" />
                <span className="text-[11px] text-slate-500 dark:text-zinc-500 font-mono truncate">
                  {user?.githubUsername || user?.email}
                </span>
              </div>
              <div className="mt-1">
                <NavLink
                  to="/settings"
                  onClick={() => setMobileMenuOpen(false)}
                  className={`inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded-md border transition-colors ${
                    user?.hasGithubToken
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/20'
                      : 'bg-amber-50 text-amber-700 border-amber-200 hover:border-amber-300 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/25'
                  }`}
                >
                  <KeyRound className="w-2.5 h-2.5" />
                  {user?.hasGithubToken ? 'GitHub Connected' : 'Connect GitHub'}
                </NavLink>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            aria-label="Sign out"
            className="btn-press p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:text-zinc-400 dark:hover:text-rose-300 dark:hover:bg-rose-500/10 transition-colors shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#09090b] text-slate-900 dark:text-zinc-100 flex relative transition-colors duration-200">
      {/* Subtle top ambient accent */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-72 bg-gradient-to-b from-indigo-500/[0.06] via-sky-500/[0.025] to-transparent dark:from-indigo-500/[0.08] dark:via-violet-500/[0.03]"
      />

      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen z-20">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex animate-fade-in">
          <div
            className="fixed inset-0 bg-slate-900/40 dark:bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10 animate-slide-in-right">
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 flex flex-col relative z-10">
        {/* Top Sticky Utility Bar */}
        <header className="sticky top-0 z-30 border-b border-slate-200/80 dark:border-zinc-800/80 bg-white/85 dark:bg-[#09090b]/85 backdrop-blur-xl transition-colors duration-200">
          <div className="px-4 sm:px-6 lg:px-8 h-14 max-w-7xl w-full mx-auto flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-zinc-900"
                aria-label="Open navigation menu"
              >
                <Menu className="w-5 h-5" />
              </button>

              <span className="text-sm font-semibold text-slate-800 dark:text-zinc-100 truncate">
                {routeTitle}
              </span>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {!location.pathname.startsWith('/repos') && (
                <Link
                  to="/repos"
                  className="group btn-press hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-xs font-medium text-white shadow-sm shadow-indigo-500/20 transition-all"
                >
                  <Plus className="w-3.5 h-3.5 transition-transform duration-200 group-hover:rotate-90" />
                  Connect Repo
                </Link>
              )}

              <ThemeToggle className="hidden sm:inline-flex" />
              <ThemeToggle compact className="sm:hidden" />
            </div>
          </div>
        </header>

        <main
          key={location.pathname}
          className="flex-1 px-4 sm:px-6 lg:px-8 py-6 sm:py-8 max-w-7xl w-full mx-auto animate-fade-in-up"
        >
          <Outlet />
        </main>
      </div>
    </div>
  );
}
