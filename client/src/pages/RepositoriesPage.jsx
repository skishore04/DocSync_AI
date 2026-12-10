import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight, BookPlus, ChevronDown, Copy, ExternalLink, Eye, EyeOff, FolderGit2,
  GitBranch, Github, Loader2, Pause, Pencil, Play, Plus, RotateCw, Trash2, Webhook,
} from 'lucide-react';
import { reposApi } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { Dialog, EmptyState, LoadingState, Notice, PageHeader } from '../components/WorkspaceUI.jsx';

const DEFAULT_DOC_PATH = 'documentations/PROJECT_DOCS.md';

function RepoFields({ draft, update }) {
  return (
    <div className="field-grid" onInvalid={(event) => {
      const disclosure = event.currentTarget.closest('details');
      if (disclosure) disclosure.open = true;
    }}>
      <label className="field">
        <span>Default branch</span>
        <input className="input-field font-mono" required maxLength={100} value={draft.defaultBranch} onChange={(event) => update('defaultBranch', event.target.value)} />
      </label>
      <label className="field">
        <span>Documentation path</span>
        <input className="input-field font-mono" required maxLength={255} value={draft.targetDocPath} onChange={(event) => update('targetDocPath', event.target.value)} />
      </label>
    </div>
  );
}

function ConnectDialog({ onClose, onConnected }) {
  const { user } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [draft, setDraft] = useState({ defaultBranch: 'main', targetDocPath: DEFAULT_DOC_PATH });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function connect(event) {
    event.preventDefault();
    const match = identifier.trim().match(/^(?:(?:https?:\/\/)?(?:www\.)?github\.com\/)?@?([\w.-]+)\/([\w.-]+?)\/?(?:[?#].*)?$/i);
    if (!match || match[1].length > 100 || match[2].replace(/\.git$/i, '').length > 150) {
      setError('Enter a GitHub repository URL or owner/repository.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const data = await reposApi.create({ owner: match[1], repoName: match[2].replace(/\.git$/i, ''), ...draft });
      onConnected(data);
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog title="Connect repository" description="Add a GitHub repository to your workspace." onClose={onClose} busy={busy}>
      <form className="dialog-body field-stack" onSubmit={connect}>
        {!user?.hasGithubToken && <Notice tone="info">You can <Link className="text-link" to="/settings#github">add a GitHub token in Settings</Link> to give DocSync access to repository files and pull requests.</Notice>}
        {error && <Notice>{error}</Notice>}
        <label className="field">
          <span>GitHub repository</span>
          <input className="input-field" autoFocus required maxLength={320} value={identifier} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(event) => setIdentifier(event.target.value)} placeholder="https://github.com/owner/repository" />
          <small>Paste the repository URL or enter owner/repository.</small>
        </label>
        <details className="form-disclosure">
          <summary><ChevronDown size={16} /> Branch and documentation path</summary>
          <RepoFields draft={draft} update={(key, value) => setDraft((previous) => ({ ...previous, [key]: value }))} />
        </details>
        <div className="dialog-actions">
          <button className="button" type="button" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="button button-primary" type="submit" disabled={busy}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Github size={16} />}{busy ? 'Connecting…' : 'Connect repository'}</button>
        </div>
      </form>
    </Dialog>
  );
}

function RepoRow({ repo, expanded, onToggle, onAction, busy, onBootstrap, onPause }) {
  const { pushToast } = useToast();
  const [revealed, setRevealed] = useState(false);
  const name = `${repo.owner}/${repo.repoName}`;
  const githubUrl = `https://github.com/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repoName)}`;
  const localUrl = /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?(\/|$)/i.test(repo.webhookUrl);
  const localtunnel = /^https?:\/\/[^/]*\.loca\.lt(\/|$)/i.test(repo.webhookUrl);

  async function copy(value, label) {
    try {
      await navigator.clipboard.writeText(value);
      pushToast({ title: `${label} copied`, variant: 'success' });
    } catch {
      pushToast({ title: `Couldn’t copy ${label.toLowerCase()}`, description: 'Select the value and copy it manually.', variant: 'error' });
    }
  }

  return (
    <article className="repository-row">
      <div className="repository-heading">
        <div className="repository-name">
          <span className="row-icon"><FolderGit2 size={19} /></span>
          <div className="min-w-0">
            <div className="action-row">
              <h3><a className="repo-link" href={githubUrl} target="_blank" rel="noreferrer">{name}<ExternalLink size={13} /></a></h3>
              <span className={`badge tone-${repo.isActive ? 'accent' : 'neutral'}`}><span className="status-dot" />{repo.isActive ? 'Active' : 'Paused'}</span>
            </div>
            <div className="repository-meta"><span><GitBranch size={13} />{repo.defaultBranch}</span><span>{repo.targetDocPath}</span></div>
          </div>
        </div>
        <div className="action-row repository-actions">
          <button type="button" className="button" onClick={onBootstrap} disabled={Boolean(busy)}>{busy === 'bootstrap' ? <Loader2 size={15} className="animate-spin" /> : <BookPlus size={15} />}{busy === 'bootstrap' ? 'Queuing…' : 'Generate docs'}</button>
          <button type="button" className="button button-plain" aria-expanded={expanded} aria-controls={`repo-${repo._id}-details`} onClick={() => { if (expanded) setRevealed(false); onToggle(); }}>Manage <ChevronDown size={16} className={expanded ? 'rotate-180' : ''} /></button>
        </div>
      </div>
      <div className="repository-stats">
        <Link className="text-link" to={`/?status=ALL&repo=${repo._id}`}>{repo.stats?.totalJobs || 0} sync jobs <ArrowUpRight size={13} /></Link>
        <span>{repo.stats?.prsCreated || 0} PRs · {repo.stats?.prsMerged || 0} merged</span>
        <span>Average drift {repo.stats?.avgDriftScore || 0}/100</span>
        <span>Last sync {repo.lastSyncedAt ? new Date(repo.lastSyncedAt).toLocaleString() : 'never'}</span>
      </div>
      {expanded && (
        <div id={`repo-${repo._id}-details`} className="repository-details">
          <div className="repository-detail-heading">
            <div><h4><Webhook size={17} /> GitHub webhook</h4><p className="muted">In GitHub, open Settings → Webhooks and add these values to receive push events. Select application/json as the content type.</p></div>
            <a className="button" href={`${githubUrl}/settings/hooks/new`} target="_blank" rel="noreferrer">Open GitHub <ExternalLink size={14} /></a>
          </div>
          <div className="field-grid">
            <div className="field">
              <label htmlFor={`url-${repo._id}`}>Payload URL</label>
              <div className="inline-field">
                <input className="input-field font-mono" id={`url-${repo._id}`} readOnly value={repo.webhookUrl || ''} />
                <button className="button button-icon" type="button" aria-label="Copy webhook URL" title="Copy webhook URL" disabled={!repo.webhookUrl} onClick={() => copy(repo.webhookUrl, 'Webhook URL')}><Copy size={15} /></button>
              </div>
            </div>
            <div className="field">
              <label htmlFor={`secret-${repo._id}`}>Secret</label>
              <div className="inline-field">
                <input className="input-field font-mono" id={`secret-${repo._id}`} readOnly value={revealed ? repo.webhookSecret || '' : '••••••••••••••••'} />
                <button className="button button-icon" type="button" aria-label={revealed ? 'Hide webhook secret' : 'Reveal webhook secret'} title={revealed ? 'Hide secret' : 'Reveal secret'} onClick={() => setRevealed((previous) => !previous)}>{revealed ? <EyeOff size={16} /> : <Eye size={16} />}</button>
                <button className="button button-icon" type="button" aria-label="Copy webhook secret" title="Copy webhook secret" disabled={!repo.webhookSecret} onClick={() => copy(repo.webhookSecret, 'Webhook secret')}><Copy size={15} /></button>
              </div>
            </div>
          </div>
          {(localUrl || localtunnel) && <Notice tone="warning">{localUrl ? 'GitHub needs a public HTTPS URL to deliver webhooks.' : 'Localtunnel can interrupt GitHub webhook delivery.'} Set <code>PUBLIC_WEBHOOK_BASE_URL</code> to your public endpoint and update the payload URL in GitHub.</Notice>}
          <div className="action-row repository-controls">
            <button className="button" type="button" disabled={Boolean(busy)} onClick={() => onAction('edit')}><Pencil size={15} />Edit configuration</button>
            <button className="button" type="button" disabled={Boolean(busy)} onClick={onPause}>{repo.isActive ? <Pause size={15} /> : <Play size={15} />}{repo.isActive ? 'Pause sync' : 'Resume sync'}</button>
            <button className="button button-plain" type="button" disabled={Boolean(busy)} onClick={() => onAction('rotate')}><RotateCw size={15} />Rotate secret</button>
            <button className="button button-plain danger-text" type="button" disabled={Boolean(busy)} onClick={() => onAction('disconnect')}><Trash2 size={15} />Disconnect</button>
          </div>
        </div>
      )}
    </article>
  );
}

const REPO_ACTION_COPY = {
  edit: { title: 'Edit repository configuration', action: 'Save changes' },
  disconnect: {
    title: 'Disconnect repository?',
    action: 'Disconnect repository',
    description: 'This removes the connection and its sync history from DocSync. Your files and pull requests stay on GitHub.',
  },
  regenerate: {
    title: 'Regenerate project documentation?',
    action: 'Regenerate documentation',
    description: 'DocSync will scan this repository and open a pull request explaining the project’s concepts, architecture, and behavior. Review the proposed replacement before merging.',
  },
  rotate: {
    title: 'Rotate webhook secret?',
    action: 'Rotate secret',
    description: 'The old secret stops working immediately. Update the GitHub webhook with the new secret to resume deliveries.',
  },
};

function RepoActionDialog({ repo, type, onClose, onSave }) {
  const [draft, setDraft] = useState({ defaultBranch: repo.defaultBranch || 'main', targetDocPath: repo.targetDocPath || DEFAULT_DOC_PATH });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const disconnect = type === 'disconnect';
  const edit = type === 'edit';
  const { title, action, description } = REPO_ACTION_COPY[type];

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (type === 'regenerate') {
        onSave(type, repo._id, await reposApi.bootstrap(repo._id, { force: true }));
        return;
      }
      if (edit) await reposApi.update(repo._id, draft);
      else if (disconnect) await reposApi.remove(repo._id);
      else await reposApi.update(repo._id, { regenerateSecret: true });
      onSave(type, repo._id);
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog title={title} description={`${repo.owner}/${repo.repoName}`} onClose={onClose} busy={busy}>
      <form className="dialog-body field-stack" onSubmit={submit}>
        {error && <Notice>{error}</Notice>}
        {edit ? <RepoFields draft={draft} update={(key, value) => setDraft((previous) => ({ ...previous, [key]: value }))} /> :
          <p className="muted">{description}</p>}
        <div className="dialog-actions">
          <button type="button" className="button" autoFocus onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className={`button ${disconnect ? 'button-danger' : 'button-primary'}`} disabled={busy}>{busy && <Loader2 size={16} className="animate-spin" />}{action}</button>
        </div>
      </form>
    </Dialog>
  );
}

export function RepositoriesPage() {
  const { pushToast } = useToast();
  const [params, setParams] = useSearchParams();
  const [repositories, setRepositories] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [banner, setBanner] = useState(null);
  const [expandedId, setExpandedId] = useState('');
  const [busy, setBusy] = useState(null);
  const [dialog, setDialog] = useState(null);
  const request = useRef(0);

  const load = useCallback(async () => {
    const version = ++request.current;
    setLoadError('');
    try {
      const data = await reposApi.list();
      if (version === request.current) setRepositories(data.repositories || []);
    } catch (error) {
      if (version === request.current) setLoadError(error.message);
    }
  }, []);

  useEffect(() => {
    load();
    return () => { request.current += 1; };
  }, [load]);

  function setConnect(open) {
    setParams(open ? { connect: '1' } : {}, { replace: true });
  }

  async function runAction(repo, type) {
    setBusy({ id: repo._id, type });
    setActionError('');
    try {
      if (type === 'bootstrap') {
        const result = await reposApi.bootstrap(repo._id);
        setBanner({
          text: result.message,
          repoId: repo._id,
          id: result.job?._id,
          tone: result.status === 'accepted' ? 'success' : 'info',
          regenerateRepo: result.status === 'already_exists' ? repo : null,
        });
      } else {
        await reposApi.update(repo._id, { isActive: !repo.isActive });
        pushToast({ title: repo.isActive ? 'Sync paused' : 'Sync resumed', variant: 'success' });
      }
      await load();
    } catch (error) {
      setActionError(error.message);
      pushToast({ title: type === 'bootstrap' ? 'Couldn’t generate documentation' : 'Couldn’t change sync status', description: error.message, variant: 'error' });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="page-stack">
      <PageHeader title="Repositories" description="Connect GitHub projects and manage how their documentation stays in sync." actions={<button type="button" className="button button-primary" aria-haspopup="dialog" onClick={() => setConnect(true)}><Plus size={17} />Connect repository</button>} />
      {loadError && <Notice action={<button className="button" type="button" onClick={load}>Retry</button>}>{loadError}</Notice>}
      {actionError && <Notice>{actionError}</Notice>}
      {banner && <Notice tone={banner.tone || 'success'} action={banner.regenerateRepo ? (
        <button type="button" className="button" disabled={Boolean(busy)} onClick={() => setDialog({ type: 'regenerate', repo: banner.regenerateRepo })}>Regenerate documentation</button>
      ) : banner.id && <Link className="button" to={`/jobs/${banner.id}`}>Inspect job <ArrowUpRight size={15} /></Link>}>{banner.text}</Notice>}
      <section className="surface" aria-labelledby="connected-title">
        <div className="panel-heading"><div><h2 id="connected-title">Connected repositories {repositories && <span className="badge tone-neutral">{repositories.length}</span>}</h2><p>Manage documentation, webhooks, and sync settings for each project.</p></div></div>
        {!repositories ? (!loadError && <LoadingState>Loading repositories…</LoadingState>) : repositories.length ? repositories.map((repo) => (
          <RepoRow key={repo._id} repo={repo} expanded={expandedId === repo._id} onToggle={() => setExpandedId((id) => id === repo._id ? '' : repo._id)} busy={busy?.id === repo._id ? busy.type : busy ? 'other' : null} onBootstrap={() => runAction(repo, 'bootstrap')} onPause={() => runAction(repo, 'pause')} onAction={(type) => setDialog({ type, repo })} />
        )) : <EmptyState icon={FolderGit2} title="No repositories connected" description="Connect a GitHub project to generate documentation and track future updates."><button type="button" className="button" onClick={() => setConnect(true)}>Connect your first repository <ArrowUpRight size={16} /></button></EmptyState>}
      </section>
      {params.get('connect') === '1' && <ConnectDialog onClose={() => setConnect(false)} onConnected={(data) => {
        const repo = data.repository;
        setConnect(false);
        setExpandedId(repo._id);
        setBanner({ text: `Connected ${repo.owner}/${repo.repoName}.${data.bootstrapJob ? ' Project documentation is queued.' : ' Add its webhook in GitHub to enable automatic sync.'}`, repoId: repo._id, id: data.bootstrapJob?._id });
        load();
      }} />}
      {dialog && <RepoActionDialog {...dialog} onClose={() => setDialog(null)} onSave={(type, id, result) => {
        setDialog(null);
        if (type === 'regenerate') {
          setBanner({ text: result.message, repoId: id, id: result.job?._id, tone: result.status === 'accepted' ? 'success' : 'info' });
          load();
          return;
        }
        if (type === 'disconnect') {
          if (expandedId === id) setExpandedId('');
          setBanner((current) => current?.repoId === id ? null : current);
        }
        pushToast({ title: { disconnect: 'Repository disconnected', edit: 'Configuration saved', rotate: 'Webhook secret rotated' }[type], variant: 'success' });
        load();
      }} />}
    </div>
  );
}
