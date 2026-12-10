import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { BookOpen, ChevronRight, FolderGit2, Github, LayoutDashboard, LogOut, Menu, Settings } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { healthApi } from '../api/client.js';
import { ThemeToggle } from './ThemeToggle.jsx';
import { Brand, Dialog } from './WorkspaceUI.jsx';

const NAVIGATION = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/repos', label: 'Repositories', icon: FolderGit2 },
  { to: '/how-to-use', label: 'Setup guide', icon: BookOpen },
  { to: '/settings', label: 'Settings', icon: Settings },
];

function SidebarLinks({ onNavigate }) {
  return (
    <nav className="sidebar-nav" aria-label="Workspace">
      {NAVIGATION.map(({ to, label, icon: Icon, end }) => (
        <NavLink key={to} to={to} end={end} className="nav-item" onClick={onNavigate}>
          <Icon size={17} aria-hidden="true" />{label}
        </NavLink>
      ))}
    </nav>
  );
}

export function Layout() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [health, setHealth] = useState(null);

  useEffect(() => {
    document.documentElement.scrollTop = 0;
  }, [pathname]);

  useEffect(() => {
    let active = true;
    const fetchHealth = async () => {
      try {
        const response = await healthApi.check();
        if (active) setHealth(response);
      } catch {
        if (active) setHealth({ status: 'unavailable' });
      }
    };
    fetchHealth();
    const timer = setInterval(fetchHealth, 30000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const isJob = pathname.startsWith('/jobs/');
  const title = isJob ? 'Sync job' : NAVIGATION.find((item) => item.to === pathname)?.label || 'Setup guide';
  const initials = user?.name?.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'DS';
  const serviceLabel = !health ? 'Checking services' : health.status === 'ok' ? 'Systems operational' : health.status === 'degraded' ? 'Service degraded' : 'Service unavailable';

  const account = (
    <div className="sidebar-account">
      <Link to="/settings" onClick={() => setMobileMenuOpen(false)} className="account-link">
        <span className="account-avatar" aria-hidden="true">{initials}</span>
        <span className="min-w-0">
          <strong className="block truncate">{user?.name}</strong>
          <small className="block truncate">{user?.githubUsername ? `@${user.githubUsername}` : user?.email}</small>
        </span>
      </Link>
      <button type="button" className="button button-icon button-plain" aria-label="Sign out" title="Sign out" onClick={() => { logout(); navigate('/login'); }}>
        <LogOut size={17} />
      </button>
    </div>
  );

  return (
    <div className="workspace">
      <a href="#main-content" className="skip-link">Skip to content</a>
      <aside className="sidebar">
        <Link to="/" className="sidebar-brand"><Brand subtitle="Documentation workspace" /></Link>
        <SidebarLinks />
        <div className="sidebar-footer">
          <Link to="/settings#github" className="sidebar-integration"><Github size={16} /><span>{user?.hasGithubToken ? 'GitHub connected' : 'Connect GitHub'}</span><ChevronRight size={14} /></Link>
          {account}
        </div>
      </aside>

      {mobileMenuOpen && (
        <Dialog title="Workspace menu" drawer onClose={() => setMobileMenuOpen(false)}>
          <SidebarLinks onNavigate={() => setMobileMenuOpen(false)} />
          <div className="sidebar-footer">
            <Link to="/settings#github" onClick={() => setMobileMenuOpen(false)} className="sidebar-integration"><Github size={16} />{user?.hasGithubToken ? 'GitHub connected' : 'Connect GitHub'}</Link>
            {account}
          </div>
        </Dialog>
      )}

      <div className="workspace-body">
        <header className="topbar">
          <div className="topbar-inner">
            <div className="breadcrumb min-w-0">
              <button type="button" className="button button-icon button-plain mobile-nav-toggle" aria-label="Open workspace menu" aria-haspopup="dialog" onClick={() => setMobileMenuOpen(true)}><Menu size={19} /></button>
              <span className="breadcrumb-root"><Link to="/">{isJob ? 'Overview' : 'Workspace'}</Link><ChevronRight size={14} aria-hidden="true" /></span>
              <span className="truncate" aria-current="page">{title}</span>
            </div>
            <div className="action-row topbar-actions">
              <details className="service-status">
                <summary><span className={`status-dot ${health?.status === 'ok' ? 'dot-online' : health ? 'dot-warning' : ''}`} /> <span>{serviceLabel}</span><span className="sr-only">, show details</span></summary>
                <div className="service-popover surface">
                  <strong>Service status</strong>
                  <dl>
                    <div><dt>Storage</dt><dd>{health?.services?.mongodb === 'connected' ? 'Connected' : health?.services?.mongodb === 'disconnected' ? 'Offline' : 'Unknown'}</dd></div>
                    <div><dt>Job queue</dt><dd>{health?.services?.redis === 'connected' ? 'Connected' : health?.services?.redis === 'disconnected' ? 'Offline' : 'Unknown'}</dd></div>
                  </dl>
                </div>
              </details>
              <ThemeToggle compact />
            </div>
          </div>
        </header>
        <main id="main-content" tabIndex={-1} className="workspace-main">
          <Outlet key={pathname} />
        </main>
      </div>
    </div>
  );
}
