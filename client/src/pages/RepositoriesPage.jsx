import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  BookPlus,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  FolderGit2,
  GitBranch,
  Loader2,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  RefreshCw,
  Shield,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { reposApi } from '../api/client.js';
import { useToast } from '../context/ToastContext.jsx';

const DEFAULT_DOC_PATH = 'documentations/PROJECT_DOCS.md';

function isLocalWebhookUrl(url = '') {
  return /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?(\/|$)/i.test(String(url));
}

function isLocaltunnelUrl(url = '') {
  return /^https?:\/\/[^/]*\.loca\.lt(\/|$)/i.test(String(url));
}

export function RepositoriesPage() {
  const { pushToast } = useToast();

  const [repositories, setRepositories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [banner, setBanner] = useState(null);

  const [form, setForm] = useState({
    owner: '',
    repoName: '',
    defaultBranch: 'main',
    targetDocPath: DEFAULT_DOC_PATH,
  });
  const [creating, setCreating] = useState(false);

  const [revealedSecrets, setRevealedSecrets] = useState({});
  const [copiedKey, setCopiedKey] = useState('');
  const [bootstrappingRepoId, setBootstrappingRepoId] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState('');
  const [confirmRotateId, setConfirmRotateId] = useState('');
  const [editingRepoId, setEditingRepoId] = useState('');
  const [editDraft, setEditDraft] = useState({ defaultBranch: '', targetDocPath: '' });
  const [savingRepoId, setSavingRepoId] = useState('');

  const loadRepos = useCallback(async () => {
    try {
      const data = await reposApi.list();
      setRepositories(data.repositories || []);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRepos();
  }, [loadRepos]);

  const handleCopy = async (key, text, label = 'Copied to clipboard') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      pushToast({ variant: 'success', title: label });
      setTimeout(() => setCopiedKey(''), 1800);
    } catch {
      setError('Clipboard copy failed. Copy manually.');
    }
  };

  const handleConnect = async (e) => {
    e.preventDefault();
    setError('');
    setBanner(null);
    setCreating(true);
    try {
      const data = await reposApi.create(form);
      setForm({
        owner: '',
        repoName: '',
        defaultBranch: 'main',
        targetDocPath: DEFAULT_DOC_PATH,
      });
      const fullName = `${data.repository.owner}/${data.repository.repoName}`;

      if (data.bootstrapStatus === 'queued' && data.bootstrapJob?._id) {
        setBanner({
          type: 'bootstrap',
          text: `Connected ${fullName} and queued initial documentation bootstrap (${data.repository.targetDocPath}).`,
          jobId: data.bootstrapJob._id,
          ctaLabel: 'Inspect Bootstrap Job',
        });
        pushToast({
          variant: 'success',
          title: `Connected ${fullName}`,
          description: 'Initial documentation PR bootstrap queued.',
        });
      } else {
        setBanner({
          type: 'success',
          text: `Connected ${fullName}. Copy the Webhook URL & Secret into GitHub Settings → Webhooks, or click Generate Full Repo Docs below.`,
        });
        pushToast({
          variant: 'success',
          title: `Connected ${fullName}`,
          description: 'Webhook secret generated.',
        });
      }
      await loadRepos();
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  };

  const handleBootstrapDocs = async (repo) => {
    setError('');
    setBanner(null);
    setBootstrappingRepoId(repo._id);
    try {
      const res = await reposApi.bootstrap(repo._id);
      if (res.status === 'already_exists') {
        setBanner({
          type: 'info',
          text: res.message,
        });
        pushToast({
          variant: 'info',
          title: 'Documentation already exists',
          description: res.message,
        });
      } else {
        setBanner({
          type: 'bootstrap',
          text: res.message,
          jobId: res.job?._id,
          ctaLabel: 'Inspect Bootstrap Job',
        });
        pushToast({
          variant: 'success',
          title: 'Initial docs bootstrap queued',
          description: `${repo.owner}/${repo.repoName} → ${repo.targetDocPath}`,
        });
      }
      await loadRepos();
    } catch (err) {
      setError(err.message);
    } finally {
      setBootstrappingRepoId('');
    }
  };

  const handleToggleActive = async (repo) => {
    setSavingRepoId(repo._id);
    try {
      await reposApi.update(repo._id, { isActive: !repo.isActive });
      pushToast({
        variant: 'info',
        title: !repo.isActive
          ? `Webhook resumed for ${repo.owner}/${repo.repoName}`
          : `Webhook paused for ${repo.owner}/${repo.repoName}`,
      });
      await loadRepos();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingRepoId('');
    }
  };

  const startEditingRepo = (repo) => {
    setEditingRepoId(repo._id);
    setEditDraft({
      defaultBranch: repo.defaultBranch || 'main',
      targetDocPath: repo.targetDocPath || DEFAULT_DOC_PATH,
    });
  };

  const handleSaveRepoConfig = async (repoId) => {
    setSavingRepoId(repoId);
    try {
      await reposApi.update(repoId, editDraft);
      setEditingRepoId('');
      pushToast({ variant: 'success', title: 'Repository configuration saved' });
      await loadRepos();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingRepoId('');
    }
  };

  const handleRotateSecret = async (repoId) => {
    try {
      await reposApi.update(repoId, { regenerateSecret: true });
      setConfirmRotateId('');
      setRevealedSecrets((prev) => ({ ...prev, [repoId]: true }));
      pushToast({
        variant: 'info',
        title: 'Webhook secret rotated',
        description: 'Update the secret in your GitHub repository webhook settings.',
      });
      await loadRepos();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDelete = async (repoId) => {
    try {
      await reposApi.remove(repoId);
      setConfirmDeleteId('');
      pushToast({ variant: 'info', title: 'Repository disconnected' });
      await loadRepos();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in-up">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Repositories
          </h1>
          <p className="text-sm text-slate-500 dark:text-zinc-400 mt-1">
            Connect GitHub repositories, configure webhooks, and generate full project documentation.
          </p>
        </div>

        <span
          title="Your code stays private — documentation lives directly inside your GitHub repository"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/25 text-xs font-mono font-medium text-emerald-700 dark:text-emerald-300 self-start sm:self-auto"
        >
          <Shield className="w-3.5 h-3.5" />
          Docs Saved Directly in GitHub
        </span>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {banner && (
        <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/25 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <p className="text-sm text-emerald-800 dark:text-emerald-200">{banner.text}</p>
          </div>
          {banner.jobId && (
            <Link
              to={`/jobs/${banner.jobId}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white shrink-0 shadow-sm transition-all"
            >
              {banner.ctaLabel || 'Inspect Sync Job'}
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>
      )}

      {/* Connect Repo Zone — Distinct visual styling from connected repo cards */}
      <form
        onSubmit={handleConnect}
        className="relative overflow-hidden rounded-2xl border-2 border-dashed border-indigo-300/85 dark:border-indigo-500/40 bg-gradient-to-br from-indigo-50/90 via-white to-sky-50/75 dark:from-[#15172b] dark:via-[#111118] dark:to-[#121c29] p-5 sm:p-6 shadow-md shadow-indigo-500/[0.06] space-y-4 animate-fade-in-up"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-dot-matrix opacity-45"
        />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 via-indigo-600 to-violet-600 flex items-center justify-center shadow-md shadow-indigo-500/25 shrink-0">
              <Plus className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Add a GitHub Repository
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold uppercase tracking-wide bg-indigo-100 text-indigo-700 border border-indigo-200 dark:bg-indigo-500/20 dark:text-indigo-300 dark:border-indigo-500/35">
                  New Connection
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-zinc-400 mt-0.5">
                Generates a webhook secret and checks <span className="font-mono text-indigo-600 dark:text-indigo-400">{DEFAULT_DOC_PATH}</span> to set up initial documentation.
              </p>
            </div>
          </div>
        </div>

        <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
              GitHub Owner / Org
            </label>
            <input
              type="text"
              required
              value={form.owner}
              onChange={(e) => setForm((p) => ({ ...p, owner: e.target.value }))}
              placeholder="e.g. octocat"
              className="input-field font-mono bg-white/95 dark:bg-[#0b0b10]/90"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
              Repository Name or URL
            </label>
            <input
              type="text"
              required
              value={form.repoName}
              onChange={(e) => {
                const raw = e.target.value;
                const ghMatch = raw.match(/(?:github\.com\/|^)([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/i);
                if (ghMatch && (raw.includes('github.com/') || raw.includes('/'))) {
                  setForm((p) => ({
                    ...p,
                    owner: p.owner || ghMatch[1],
                    repoName: ghMatch[2],
                  }));
                } else {
                  setForm((p) => ({ ...p, repoName: raw }));
                }
              }}
              placeholder="billing-api or github.com/owner/repo"
              className="input-field font-mono bg-white/95 dark:bg-[#0b0b10]/90"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
              Default Branch
            </label>
            <input
              type="text"
              required
              value={form.defaultBranch}
              onChange={(e) => setForm((p) => ({ ...p, defaultBranch: e.target.value }))}
              placeholder="main"
              className="input-field font-mono bg-white/95 dark:bg-[#0b0b10]/90"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
              Target Doc Path
            </label>
            <input
              type="text"
              required
              value={form.targetDocPath}
              onChange={(e) => setForm((p) => ({ ...p, targetDocPath: e.target.value }))}
              placeholder={DEFAULT_DOC_PATH}
              className="input-field font-mono bg-white/95 dark:bg-[#0b0b10]/90"
            />
          </div>
        </div>

        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="text-[11px] text-slate-500 dark:text-zinc-400">
            Tip: Paste a full GitHub repo URL to auto-fill owner and repository name.
          </span>
          <button
            type="submit"
            disabled={creating}
            className="group btn-press inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:opacity-50 text-xs font-semibold text-white shadow-sm shadow-indigo-500/25 transition-all"
          >
            {creating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Plus className="w-3.5 h-3.5 transition-transform duration-200 group-hover:rotate-90" />
            )}
            Connect Repository
          </button>
        </div>
      </form>

      {/* Section Header separating Add Repo zone from Connected Repo cards */}
      <div className="flex items-center justify-between pt-1">
        <div className="flex items-center gap-2">
          <FolderGit2 className="w-4 h-4 text-slate-500 dark:text-zinc-400" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
            Connected Repositories
          </h2>
          <span className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-slate-200/70 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 tabular-nums">
            {repositories.length}
          </span>
        </div>
      </div>

      {/* Repository List */}
      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((idx) => (
            <div key={idx} className="surface-card rounded-2xl p-6 space-y-4 animate-pulse">
              <div className="h-5 w-48 rounded bg-slate-200 dark:bg-zinc-800" />
              <div className="h-16 w-full rounded-xl bg-slate-100 dark:bg-zinc-900" />
            </div>
          ))}
        </div>
      ) : repositories.length === 0 ? (
        <div className="surface-card rounded-2xl border-dashed p-12 text-center space-y-2.5 animate-fade-in-up">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200/80 dark:border-indigo-500/20 flex items-center justify-center mx-auto">
            <FolderGit2 className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
          </div>
          <p className="text-sm font-semibold text-slate-800 dark:text-zinc-200">
            No repositories connected yet
          </p>
          <p className="text-xs text-slate-500 dark:text-zinc-500 max-w-md mx-auto">
            Add your GitHub repository above (e.g.{' '}
            <span className="font-mono text-indigo-600 dark:text-indigo-400">owner/repo</span>) to generate a webhook secret and keep{' '}
            <span className="font-mono">{DEFAULT_DOC_PATH}</span> synchronized automatically.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {repositories.map((repo, idx) => {
            const isRevealed = Boolean(revealedSecrets[repo._id]);
            const maskedSecret = `${repo.webhookSecret.slice(0, 8)}${'•'.repeat(22)}${repo.webhookSecret.slice(-6)}`;
            const bootstrapping = bootstrappingRepoId === repo._id;
            const isEditing = editingRepoId === repo._id;
            const isSaving = savingRepoId === repo._id;

            return (
              <div
                key={repo._id}
                style={{ animationDelay: `${idx * 55}ms` }}
                className={`surface-card interactive-lift rounded-2xl p-5 sm:p-6 space-y-4 border-l-4 animate-fade-in-up ${
                  repo.isActive
                    ? 'border-l-emerald-500'
                    : 'border-l-slate-300 dark:border-l-zinc-700'
                }`}
              >
                <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold font-mono text-slate-900 dark:text-white">
                        {repo.owner}/{repo.repoName}
                      </h3>

                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => handleToggleActive(repo)}
                        title={repo.isActive ? 'Pause webhook listener' : 'Resume webhook listener'}
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-mono border transition-colors ${
                          repo.isActive
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/25'
                            : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200 dark:bg-zinc-800 dark:text-zinc-400 dark:border-zinc-700'
                        }`}
                      >
                        {repo.isActive ? (
                          <PlayCircle className="w-3 h-3" />
                        ) : (
                          <PauseCircle className="w-3 h-3" />
                        )}
                        {repo.isActive ? 'Active' : 'Paused'}
                      </button>

                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-sky-50 dark:bg-sky-500/10 border border-sky-200/80 dark:border-sky-500/20 text-[11px] font-mono text-sky-700 dark:text-sky-300">
                        <GitBranch className="w-3 h-3" />
                        {repo.defaultBranch}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200/80 dark:border-indigo-500/20 text-[11px] font-mono text-indigo-700 dark:text-indigo-300">
                        {repo.targetDocPath}
                      </span>
                    </div>

                    <p className="text-xs text-slate-500 dark:text-zinc-500">
                      {repo.stats?.totalJobs || 0} sync job(s) · {repo.stats?.prsCreated || 0} PR(s)
                      ({repo.stats?.prsMerged || 0} merged) · Avg drift{' '}
                      {repo.stats?.avgDriftScore || 0}/100 · Last synced:{' '}
                      {repo.lastSyncedAt ? new Date(repo.lastSyncedAt).toLocaleString() : 'Never'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={bootstrapping}
                      onClick={() => handleBootstrapDocs(repo)}
                      title="Scans repository files, scrubs secrets, and opens a PR with PROJECT_DOCS.md and .html"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-indigo-50 to-violet-50 dark:from-indigo-500/15 dark:to-violet-500/15 hover:from-indigo-100 hover:to-violet-100 dark:hover:from-indigo-500/25 dark:hover:to-violet-500/25 border border-indigo-200 dark:border-indigo-500/30 text-xs font-semibold text-indigo-700 dark:text-indigo-300 transition-colors disabled:opacity-50"
                    >
                      {bootstrapping ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <BookPlus className="w-3.5 h-3.5" />
                      )}
                      Generate Full Repo Docs
                    </button>

                    {!isEditing && (
                      <button
                        type="button"
                        onClick={() => startEditingRepo(repo)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-zinc-900 hover:bg-slate-200 dark:hover:bg-zinc-800 border border-slate-200 dark:border-zinc-800 text-xs font-medium text-slate-700 dark:text-zinc-300 transition-colors"
                      >
                        <Pencil className="w-3 h-3" />
                        Configure
                      </button>
                    )}

                    {confirmDeleteId === repo._id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDelete(repo._id)}
                          className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-medium text-white"
                        >
                          Confirm Disconnect
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId('')}
                          className="px-3 py-1.5 rounded-xl bg-slate-200 dark:bg-zinc-800 hover:bg-slate-300 dark:hover:bg-zinc-700 text-xs font-medium text-slate-700 dark:text-zinc-300"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(repo._id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 hover:bg-rose-50 dark:hover:bg-rose-500/10 border border-slate-200 dark:border-zinc-800 hover:border-rose-300 dark:hover:border-rose-500/30 text-xs text-slate-500 dark:text-zinc-400 hover:text-rose-600 dark:hover:text-rose-300 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Disconnect
                      </button>
                    )}
                  </div>
                </div>

                {/* Inline Configuration Editor */}
                {isEditing && (
                  <div className="surface-subcard rounded-xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end animate-scale-in">
                    <div className="space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-zinc-400">
                        Default Branch
                      </label>
                      <input
                        type="text"
                        value={editDraft.defaultBranch}
                        onChange={(e) =>
                          setEditDraft((d) => ({ ...d, defaultBranch: e.target.value }))
                        }
                        className="input-field py-1.5 text-xs font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-zinc-400">
                        Target Doc Path
                      </label>
                      <input
                        type="text"
                        value={editDraft.targetDocPath}
                        onChange={(e) =>
                          setEditDraft((d) => ({ ...d, targetDocPath: e.target.value }))
                        }
                        className="input-field py-1.5 text-xs font-mono"
                      />
                    </div>
                    <div className="flex items-center gap-2 justify-end">
                      <button
                        type="button"
                        onClick={() => setEditingRepoId('')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-xs text-slate-600 dark:text-zinc-400"
                      >
                        <X className="w-3.5 h-3.5" />
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => handleSaveRepoConfig(repo._id)}
                        className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white"
                      >
                        {isSaving ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Check className="w-3.5 h-3.5" />
                        )}
                        Save
                      </button>
                    </div>
                  </div>
                )}

                {/* Webhook URL & Secret */}
                <div className="surface-subcard rounded-xl p-4 space-y-3">
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-zinc-400">
                        <span className="font-medium">Payload Webhook URL (JSON or form-urlencoded)</span>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopy(`url-${repo._id}`, repo.webhookUrl, 'Webhook URL copied')
                          }
                          className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:underline font-medium"
                        >
                          {copiedKey === `url-${repo._id}` ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                              <span className="text-emerald-600 dark:text-emerald-400">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" /> Copy
                            </>
                          )}
                        </button>
                      </div>
                      <div className="px-3 py-2 rounded-lg bg-white dark:bg-[#111116] border border-slate-200 dark:border-zinc-800 font-mono text-xs text-slate-700 dark:text-zinc-300 truncate">
                        {repo.webhookUrl}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-zinc-400">
                        <span className="inline-flex items-center gap-1 font-medium">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          Webhook Secret
                        </span>
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedSecrets((prev) => ({
                                ...prev,
                                [repo._id]: !prev[repo._id],
                              }))
                            }
                            className="inline-flex items-center gap-1 text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200"
                          >
                            {isRevealed ? (
                              <EyeOff className="w-3 h-3" />
                            ) : (
                              <Eye className="w-3 h-3" />
                            )}
                            {isRevealed ? 'Hide' : 'Reveal'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopy(
                                `sec-${repo._id}`,
                                repo.webhookSecret,
                                'Webhook secret copied'
                              )
                            }
                            className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:underline font-medium"
                          >
                            {copiedKey === `sec-${repo._id}` ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                                <span className="text-emerald-600 dark:text-emerald-400">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" /> Copy
                              </>
                            )}
                          </button>
                          {confirmRotateId === repo._id ? (
                            <button
                              type="button"
                              onClick={() => handleRotateSecret(repo._id)}
                              className="text-amber-600 dark:text-amber-400 font-semibold hover:underline"
                            >
                              Confirm Rotate
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmRotateId(repo._id)}
                              title="Regenerate webhook secret"
                              className="inline-flex items-center gap-1 text-slate-400 dark:text-zinc-400 hover:text-amber-600 dark:hover:text-amber-300"
                            >
                              <RefreshCw className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="px-3 py-2 rounded-lg bg-white dark:bg-[#111116] border border-slate-200 dark:border-zinc-800 font-mono text-xs text-slate-700 dark:text-zinc-300 truncate">
                        {isRevealed ? repo.webhookSecret : maskedSecret}
                      </div>
                    </div>
                  </div>

                  {isLocalWebhookUrl(repo.webhookUrl) && (
                    <div className="rounded-xl bg-amber-50/90 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 p-3 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-200">
                      <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <p className="font-semibold">
                          Localhost URL detected — GitHub servers cannot deliver webhooks to localhost.
                        </p>
                        <p className="text-[11px] leading-relaxed text-amber-700 dark:text-amber-300/90">
                          Run an HTTPS tunnel such as{' '}
                          <code className="px-1 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 font-mono">
                            cloudflared tunnel --url http://localhost:5000
                          </code>{' '}
                          or{' '}
                          <code className="px-1 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 font-mono">
                            ngrok http 5000
                          </code>
                          , set <code className="font-mono">PUBLIC_WEBHOOK_BASE_URL</code> in{' '}
                          <code className="font-mono">server/.env</code> to that HTTPS URL, restart the server, and update GitHub&apos;s Payload URL.
                        </p>
                      </div>
                    </div>
                  )}

                  {isLocaltunnelUrl(repo.webhookUrl) && (
                    <div className="rounded-xl bg-amber-50/90 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 p-3 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-200">
                      <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <p className="font-semibold">
                          Localtunnel (.loca.lt) frequently drops GitHub webhooks with HTTP 408 / 504 or a password interstitial.
                        </p>
                        <p className="text-[11px] leading-relaxed text-amber-700 dark:text-amber-300/90">
                          For reliable GitHub webhook deliveries, use{' '}
                          <code className="px-1 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 font-mono">
                            cloudflared tunnel --url http://localhost:5000
                          </code>{' '}
                          or{' '}
                          <code className="px-1 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 font-mono">
                            ngrok http 5000
                          </code>{' '}
                          instead, then update <code className="font-mono">PUBLIC_WEBHOOK_BASE_URL</code> in{' '}
                          <code className="font-mono">server/.env</code>.
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
