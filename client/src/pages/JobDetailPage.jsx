import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import ReactDiffViewer, { DiffMethod } from 'react-diff-viewer-continued';
import {
  ArrowLeft, Check, Code2, Columns2, Copy, Download, ExternalLink, FileText,
  GitBranch, GitMerge, GitPullRequest, Globe, Loader2, Printer, RefreshCw, Save,
} from 'lucide-react';
import { jobsApi } from '../api/client.js';
import { useTheme } from '../context/ThemeContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { DriftScoreBadge, JobTypeBadge, StatusBadge } from '../components/StatusBadge.jsx';
import { Dialog, EmptyState, LoadingState, Notice, PageHeader } from '../components/WorkspaceUI.jsx';
import { MarkdownPreview } from '../components/MarkdownPreview.jsx';

const FORMATS = [
  { key: 'diff', label: 'Diff', Icon: Columns2 },
  { key: 'edit', label: 'Markdown', Icon: Code2 },
  { key: 'html', label: 'HTML', Icon: Globe, exporter: 'exportAsHtml' },
  { key: 'pdf', label: 'PDF', Icon: Printer, exporter: 'exportAsPdf' },
  { key: 'docx', label: 'Word', Icon: FileText, exporter: 'exportAsDocx' },
];

const DIFF_STYLES = {
  variables: {
    dark: {
      diffViewerBackground: '#17201a',
      diffViewerColor: '#e2eae2',
      gutterBackground: '#202a22',
      gutterBackgroundDark: '#202a22',
      gutterColor: '#a5b1a6',
      codeFoldBackground: '#202a22',
      codeFoldGutterBackground: '#202a22',
      codeFoldContentColor: '#d0dbd0',
      diffViewerTitleBackground: '#202a22',
      diffViewerTitleColor: '#e2eae2',
      diffViewerTitleBorderColor: '#303c33',
    },
    light: {
      diffViewerBackground: '#ffffff',
      gutterBackground: '#f4f6f2',
      gutterBackgroundDark: '#eef1eb',
      diffViewerTitleBackground: '#f4f6f2',
      diffViewerTitleBorderColor: '#dce2d9',
    },
  },
};

function Analysis({ job }) {
  const summary = String(job.driftSummary || '').split('\n').map((line) => line.replace(/^\s*[-*]\s*/, '').trim()).filter(Boolean);
  const files = job.changedFiles || [];
  const ignored = job.ignoredFiles || [];

  return (
    <section className="surface analysis-panel" aria-labelledby="analysis-title">
      <div className="panel-heading"><div><h2 id="analysis-title">{job.status === 'SKIPPED_NOISE' ? 'Filtered as noise' : 'Change summary'}</h2><p>{job.status === 'SKIPPED_NOISE' ? 'No documentation update was needed.' : 'What the sync found in this change'}</p></div><FileText size={19} className="muted" /></div>
      <div className="analysis-body">
        {summary.length ? <ul>{summary.map((line, index) => <li key={`${index}-${line}`}>{line}</li>)}</ul> : <p className="muted">No summary is available for this run.</p>}
        {[
          { label: job.jobType === 'INIT_DOCS' ? 'Source files' : 'Analyzed files', entries: files },
          { label: 'Filtered files', entries: ignored },
        ].filter(({ entries }) => entries.length).map(({ label, entries }) => (
          <details className="analysis-files" key={label}>
            <summary>{label} <span className="badge tone-neutral">{entries.length}</span></summary>
            <ul>{entries.map((file, index) => <li key={`${index}-${file}`}><code>{file}</code></li>)}</ul>
          </details>
        ))}
      </div>
    </section>
  );
}

function Studio({ job, draft, setDraft, onSave, onExport, busy, exporting, error, canEdit }) {
  const { isDark } = useTheme();
  const [format, setFormat] = useState('diff');
  const [split, setSplit] = useState(() => window.matchMedia('(min-width: 760px)').matches);
  const isDirty = draft !== (job.suggestedDoc || '');
  const branch = job.repoId?.defaultBranch || 'main';
  const path = job.repoId?.targetDocPath || 'documentations/PROJECT_DOCS.md';
  const selected = FORMATS.find(({ key }) => key === format);
  const hasContent = Boolean(draft.trim());
  const isDocument = Boolean(selected.exporter);

  return (
    <section className="surface studio" aria-labelledby="studio-title">
      <div className="panel-heading">
        <div><h2 id="studio-title">Document review</h2><p className="font-mono break-words">{path}</p></div>
        {isDirty && <span className="badge tone-warning" role="status">Unsaved edits</span>}
      </div>
      <div className="studio-controls">
        <div className="studio-formats" role="group" aria-label="Document view">
          {FORMATS.map(({ key, label, Icon }) => (
            <button className="studio-format" type="button" key={key} aria-pressed={format === key} onClick={() => setFormat(key)}><Icon size={15} />{label}</button>
          ))}
        </div>
        {format === 'diff' && (hasContent || job.originalDoc) && (
          <div className="segments" role="group" aria-label="Diff layout">
            <button type="button" aria-pressed={!split} onClick={() => setSplit(false)}>Unified</button>
            <button type="button" aria-pressed={split} onClick={() => setSplit(true)}>Split</button>
          </div>
        )}
        {isDocument && <button type="button" className="button" disabled={!hasContent || Boolean(exporting)} onClick={() => onExport(selected)}>
          {exporting === format ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}{exporting === format ? 'Preparing…' : `Download ${selected.label}`}
        </button>}
      </div>
      {error && <div className="studio-feedback"><Notice>{error}</Notice></div>}
      {format === 'diff' && (
        job.originalDoc || hasContent ? (
          <div className={`diff-viewer-shell ${split ? 'diff-split' : ''}`} tabIndex={0} role="region" aria-label="Documentation diff">
            <ReactDiffViewer oldValue={job.originalDoc || ''} newValue={draft} splitView={split} useDarkTheme={isDark} compareMethod={DiffMethod.WORDS}
              leftTitle={`Base · ${branch}`} rightTitle={isDirty ? 'Proposed · unsaved edits' : 'Proposed documentation'} styles={DIFF_STYLES} />
          </div>
        ) : <EmptyState title="No documentation to compare" description="Retry loading from GitHub if the document is unavailable." />
      )}
      {format === 'edit' && (
        <div className="studio-editor">
          <div className="editor-meta">
            <label htmlFor="job-markdown">{canEdit ? 'Proposed Markdown' : 'Markdown source'}</label>
            <span>{draft ? draft.split('\n').length : 0} lines · {draft.length} characters</span>
          </div>
          <textarea id="job-markdown" className="input-field" value={draft} onChange={(event) => setDraft(event.target.value)}
            readOnly={!canEdit || Boolean(busy)} rows={19} spellCheck={false} />
          <p className="muted text-xs">{canEdit ? job.isSimulation ? 'Edits are saved to this demo.' : 'Saving commits your edits to the pull request branch.' : 'Markdown is read-only for this job.'}</p>
        </div>
      )}
      {format === 'html' && <MarkdownPreview content={draft} outline />}
      {(format === 'pdf' || format === 'docx') && (
        <div className="studio-paper-stage">
          <div className={`surface studio-paper studio-paper-${format}`}>
            <header><span>{format === 'pdf' ? 'A4 print preview' : 'Word layout preview'}</span><FileText size={16} /></header>
            <MarkdownPreview content={draft} className={format === 'pdf' ? 'doc-studio-paper' : 'doc-studio-word'} />
          </div>
        </div>
      )}
      {isDirty && canEdit && (
        <div className="studio-footer">
          <button type="button" className="button" disabled={Boolean(busy)} onClick={() => setDraft(job.suggestedDoc || '')}>Discard edits</button>
          <button type="button" className="button button-primary" disabled={Boolean(busy)} onClick={onSave}>
            {busy === 'save' ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}{busy === 'save' ? 'Saving…' : job.isSimulation ? 'Save draft' : 'Save to GitHub'}
          </button>
        </div>
      )}
    </section>
  );
}

export function JobDetailPage() {
  const { id } = useParams();
  const { state } = useLocation();
  const { pushToast } = useToast();
  const [job, setJob] = useState(null);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [loadAttempts, setLoadAttempts] = useState(0);
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState('');
  const [mergeOpen, setMergeOpen] = useState(false);
  const [exporting, setExporting] = useState('');
  const request = useRef(0);
  const isPending = job?.status === 'QUEUED' || job?.status === 'PROCESSING';
  const isDirty = Boolean(job && draft !== (job.suggestedDoc || ''));
  const returnTo = state?.overview || '/#sync-activity';

  const loadJob = useCallback(async () => {
    const version = ++request.current;
    try {
      const result = await jobsApi.get(id);
      if (request.current !== version) return;
      setJob(result.job);
      setDraft(result.job.suggestedDoc || '');
      setLoadError('');
    } catch (error) {
      if (request.current === version) setLoadError(error.message);
    } finally {
      if (request.current === version) {
        setLoadAttempts((previous) => previous + 1);
        setLoading(false);
      }
    }
  }, [id]);

  useEffect(() => {
    loadJob();
    return () => { request.current += 1; };
  }, [loadJob]);

  useEffect(() => {
    if (!isPending) return;
    const timer = setTimeout(loadJob, loadError ? 4500 : 1800);
    return () => clearTimeout(timer);
  }, [isPending, job, loadError, loadAttempts, loadJob]);

  useEffect(() => {
    if (!isDirty) return;
    const warn = (event) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isDirty]);

  function apply(result) {
    setJob(result.job);
    setDraft(result.job.suggestedDoc || '');
  }

  async function run(type) {
    setBusy(type);
    setActionError('');
    try {
      if (type === 'retry') {
        apply(await jobsApi.retry(id));
        pushToast({ title: 'Sync job queued', variant: 'success' });
      } else if (type === 'save') {
        apply(await jobsApi.updateSuggestedDoc(id, draft));
        pushToast({ title: job.isSimulation ? 'Draft saved' : 'Edits committed to GitHub', variant: 'success' });
      } else {
        if (isDirty) apply(await jobsApi.updateSuggestedDoc(id, draft));
        const result = await jobsApi.mergePr(id);
        apply(result);
        setMergeOpen(false);
        pushToast({ title: result.dryRun ? 'Demo pull request marked as merged' : 'Pull request merged', variant: 'success' });
      }
    } catch (error) {
      setActionError(error.message);
    } finally {
      setBusy('');
    }
  }

  async function exportDocument(format) {
    setExporting(format.key);
    try {
      const exporter = await import('../utils/docExporter.js');
      const filename = await exporter[format.exporter]({
        markdown: draft, repoName, commitSha: job.commitSha || '',
        branchName: job.branchName || defaultBranch, targetDocPath: repo.targetDocPath || 'documentations/PROJECT_DOCS.md',
      });
      pushToast({ title: `${format.label} exported`, description: filename, variant: 'success' });
    } catch (error) {
      pushToast({ title: `Couldn’t export ${format.label}`, description: error.message, variant: 'error' });
    } finally {
      setExporting('');
    }
  }

  if (loading) return <LoadingState>Loading sync job…</LoadingState>;
  const back = <Link to={returnTo} className="text-link job-back" onClick={(event) => {
    if (isDirty && !window.confirm('Leave this job and discard your unsaved edits?')) event.preventDefault();
  }}><ArrowLeft size={15} />Back to activity</Link>;

  if (!job) return <div className="page-stack">{back}<Notice action={<button className="button" type="button" onClick={() => { setLoading(true); loadJob(); }}>Retry</button>}>{loadError || 'Sync job is unavailable.'}</Notice></div>;

  const repo = job.repoId || {};
  const repoName = repo.owner ? `${repo.owner}/${repo.repoName}` : 'Repository';
  const defaultBranch = repo.defaultBranch || 'main';
  const reviewable = ['PR_OPEN', 'MERGED', 'COMPLETED', 'PR_CREATED'].includes(job.status);
  const canEdit = reviewable && (job.isSimulation || (job.status !== 'MERGED' && Boolean(job.branchName) && !job.streamError));

  return (
    <div className="page-stack">
      {back}
      <PageHeader title={job.commitMessage || 'Documentation sync'} description={repoName} actions={
        <>
          {job.prUrl && <a className="button" href={job.prUrl} target="_blank" rel="noreferrer"><GitPullRequest size={16} />GitHub PR {job.prNumber ? `#${job.prNumber}` : ''}<ExternalLink size={14} /></a>}
          {job.status === 'PR_OPEN' && <button className="button button-primary" type="button" disabled={Boolean(busy) || Boolean(job.streamError && isDirty)} onClick={() => { setActionError(''); setMergeOpen(true); }}><GitMerge size={16} />Merge pull request</button>}
        </>
      }>
        <div className="action-row job-badges">
          <StatusBadge status={job.status} /><JobTypeBadge jobType={job.jobType} />
          {reviewable && <DriftScoreBadge score={job.driftScore} />}
          {job.isSimulation && <span className="badge tone-info">Demo</span>}
        </div>
      </PageHeader>

      <div className="surface job-meta">
        <span><GitBranch size={15} />{job.branchName || job.branch || defaultBranch}</span>
        {job.commitSha && <button type="button" className="copy-sha" title="Copy commit SHA" aria-label="Copy commit SHA" onClick={async () => {
          try { await navigator.clipboard.writeText(job.commitSha); pushToast({ title: 'Commit SHA copied', variant: 'success' }); }
          catch { pushToast({ title: 'Couldn’t copy commit SHA', variant: 'error' }); }
        }}>{job.commitSha.slice(0, 10)} <Copy size={13} /></button>}
        {job.author && <span>By {job.author}</span>}
        {job.assignedReviewers?.length > 0 && <span>Reviewers {job.assignedReviewers.map((reviewer) => `@${reviewer}`).join(', ')}</span>}
        {job.status === 'MERGED' && <span><Check size={15} />Merged into {defaultBranch}</span>}
      </div>

      {loadError && <Notice>{loadError}</Notice>}
      {job.streamError && <Notice tone="warning" action={<button className="button" type="button" disabled={Boolean(busy) || isDirty} onClick={loadJob}><RefreshCw size={15} />Reload</button>}>Couldn’t load the GitHub document. {job.streamError}</Notice>}
      {isPending && <div className="surface"><LoadingState>{job.status === 'QUEUED' ? 'Waiting for the sync worker…' : 'Analyzing repository changes…'}</LoadingState></div>}
      {job.status === 'FAILED' && (
        <section className="surface">
          <div className="panel-heading"><div><h2>Sync job failed</h2><p>{job.errorMessage || 'An error interrupted documentation generation.'}</p></div></div>
          <div className="job-retry">
            {actionError && <Notice>{actionError}</Notice>}
            <div className="action-row">
              <Link to="/settings#ai" className="button">AI settings</Link>
              {!job.isSimulation && <button className="button button-primary" type="button" disabled={Boolean(busy)} onClick={() => run('retry')}><RefreshCw size={15} className={busy === 'retry' ? 'animate-spin' : ''} />{busy === 'retry' ? 'Queuing…' : 'Retry sync'}</button>}
            </div>
          </div>
        </section>
      )}
      {job.status === 'SKIPPED_NOISE' && <Analysis job={job} />}
      {reviewable && (
        <div className="review-layout">
          <Studio job={job} draft={draft} setDraft={setDraft} onSave={() => run('save')} onExport={exportDocument} busy={busy} exporting={exporting} error={mergeOpen ? '' : actionError} canEdit={canEdit} />
          <Analysis job={job} />
        </div>
      )}

      {mergeOpen && (
        <Dialog title="Merge documentation pull request?" description={repoName} busy={busy === 'merge'} onClose={() => { setMergeOpen(false); setActionError(''); }}>
          <div className="dialog-body field-stack">
            <p className="muted">{isDirty ? 'Your edits will be saved before merging. ' : ''}{job.isSimulation ? 'This marks the demo pull request as merged.' : <>The pull request will be squash-merged into <code>{defaultBranch}</code>.</>}</p>
            {actionError && <Notice>{actionError}</Notice>}
            <div className="dialog-actions">
              <button className="button" type="button" autoFocus disabled={Boolean(busy)} onClick={() => { setMergeOpen(false); setActionError(''); }}>Cancel</button>
              <button className="button button-primary" type="button" disabled={Boolean(busy)} onClick={() => run('merge')}>{busy ? <Loader2 size={16} className="animate-spin" /> : <GitMerge size={16} />}{busy ? 'Merging…' : 'Confirm merge'}</button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}
