import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import ReactDiffViewer, { DiffMethod } from 'react-diff-viewer-continued';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  Code2,
  Columns2,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  FileCode,
  FileSpreadsheet,
  FileText,
  Filter,
  GitBranch,
  GitCommitHorizontal,
  GitMerge,
  GitPullRequest,
  Globe,
  HelpCircle,
  KeyRound,
  Loader2,
  Printer,
  RefreshCw,
  RotateCcw,
  Rows2,
  Save,
  Shield,
  UserCheck,
} from 'lucide-react';
import { jobsApi } from '../api/client.js';
import { useTheme } from '../context/ThemeContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { DriftScoreBadge, JobTypeBadge, StatusBadge } from '../components/StatusBadge.jsx';
import { MarkdownPreview } from '../components/MarkdownPreview.jsx';
import { extractMarkdownHeadings } from '../utils/markdownHelper.js';

const DARK_DIFF_STYLES = {
  variables: {
    dark: {
      diffViewerBackground: '#09090b',
      diffViewerColor: '#e4e4e7',
      addedBackground: 'rgba(16, 185, 129, 0.12)',
      addedColor: '#d1fae5',
      removedBackground: 'rgba(244, 63, 94, 0.12)',
      removedColor: '#ffe4e6',
      wordAddedBackground: 'rgba(16, 185, 129, 0.28)',
      wordRemovedBackground: 'rgba(244, 63, 94, 0.28)',
      addedGutterBackground: 'rgba(16, 185, 129, 0.16)',
      removedGutterBackground: 'rgba(244, 63, 94, 0.16)',
      gutterBackground: '#111116',
      gutterBackgroundDark: '#0c0c10',
      highlightBackground: '#18181b',
      highlightGutterBackground: '#18181b',
      codeFoldGutterBackground: '#111116',
      codeFoldBackground: '#111116',
      emptyLineBackground: '#0c0c10',
      gutterColor: '#71717a',
      addedGutterColor: '#6ee7b7',
      removedGutterColor: '#fda4af',
      codeFoldContentColor: '#a1a1aa',
      diffViewerTitleBackground: '#111116',
      diffViewerTitleColor: '#d4d4d8',
      diffViewerTitleBorderColor: '#27272a',
    },
  },
};

const LIGHT_DIFF_STYLES = {
  variables: {
    light: {
      diffViewerBackground: '#ffffff',
      diffViewerColor: '#0f172a',
      addedBackground: '#ecfdf5',
      addedColor: '#065f46',
      removedBackground: '#fff1f2',
      removedColor: '#9f1239',
      wordAddedBackground: '#a7f3d0',
      wordRemovedBackground: '#fecdd3',
      addedGutterBackground: '#d1fae5',
      removedGutterBackground: '#ffe4e6',
      gutterBackground: '#f8fafc',
      gutterBackgroundDark: '#f1f5f9',
      highlightBackground: '#f1f5f9',
      highlightGutterBackground: '#e2e8f0',
      codeFoldGutterBackground: '#f8fafc',
      codeFoldBackground: '#f8fafc',
      emptyLineBackground: '#f8fafc',
      gutterColor: '#64748b',
      addedGutterColor: '#047857',
      removedGutterColor: '#be123c',
      codeFoldContentColor: '#475569',
      diffViewerTitleBackground: '#f8fafc',
      diffViewerTitleColor: '#1e293b',
      diffViewerTitleBorderColor: '#e2e8f0',
    },
  },
};

const PENDING_PROGRESS_STEPS = [
  'Scanning repository files',
  'Scrubbing secrets',
  'Generating documentation',
  'Opening GitHub PR',
];

function PipelineStepper({ status, jobType }) {
  const isInit = jobType === 'INIT_DOCS';
  const steps = [
    { key: 'ingest', label: isInit ? 'Repo Scanned' : 'Webhook Ingested' },
    { key: 'filter', label: 'Noise & Secret Guard' },
    { key: 'ai', label: isInit ? 'Docs & PR Open' : 'Sync & PR Open' },
    { key: 'merge', label: 'Merged to Base' },
  ];

  const getStepState = (key) => {
    if (status === 'SKIPPED_NOISE') {
      if (key === 'ingest') return 'done';
      if (key === 'filter') return 'skipped';
      return 'idle';
    }
    if (status === 'FAILED') {
      if (key === 'ingest' || key === 'filter') return 'done';
      if (key === 'ai') return 'failed';
      return 'idle';
    }
    if (status === 'QUEUED' || status === 'PROCESSING') {
      if (key === 'ingest' || key === 'filter') return 'done';
      if (key === 'ai') return 'active';
      return 'idle';
    }
    if (status === 'PR_OPEN' || status === 'COMPLETED' || status === 'PR_CREATED') {
      if (key === 'merge') return 'ready';
      return 'done';
    }
    if (status === 'MERGED') {
      return 'done';
    }
    return 'idle';
  };

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
      {steps.map((step, idx) => {
        const state = getStepState(step.key);
        let pillStyle =
          'bg-slate-50 dark:bg-[#09090b] border-slate-200 dark:border-zinc-800 text-slate-400 dark:text-zinc-500';
        let dotStyle = 'bg-slate-300 dark:bg-zinc-700';

        if (state === 'done') {
          pillStyle =
            'bg-emerald-50/70 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/25 text-emerald-700 dark:text-emerald-300';
          dotStyle = 'bg-emerald-500';
        } else if (state === 'active') {
          pillStyle =
            'bg-indigo-50 dark:bg-indigo-500/15 border-indigo-200 dark:border-indigo-500/30 text-indigo-700 dark:text-indigo-300';
          dotStyle = 'bg-indigo-500 animate-ping';
        } else if (state === 'ready') {
          pillStyle =
            'bg-amber-50/80 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/25 text-amber-700 dark:text-amber-300';
          dotStyle = 'bg-amber-500';
        } else if (state === 'failed') {
          pillStyle =
            'bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300';
          dotStyle = 'bg-rose-500';
        } else if (state === 'skipped') {
          pillStyle =
            'bg-slate-100 dark:bg-zinc-800/80 border-slate-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-300';
          dotStyle = 'bg-slate-500';
        }

        return (
          <div
            key={step.key}
            className={`px-3 py-2 rounded-xl border flex items-center gap-2 text-xs font-medium transition-colors ${pillStyle}`}
          >
            <span className="relative flex h-2 w-2 shrink-0">
              <span className={`inline-flex rounded-full h-2 w-2 ${dotStyle}`} />
            </span>
            <span className="font-mono text-[10px] opacity-65">0{idx + 1}</span>
            <span className="truncate">{step.label}</span>
          </div>
        );
      })}
    </div>
  );
}

export function JobDetailPage() {
  const { id } = useParams();
  const { isDark } = useTheme();
  const { pushToast } = useToast();

  const [job, setJob] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Studio tabs: 'diff_edit' | 'html' | 'pdf' | 'docx'
  const [studioTab, setStudioTab] = useState('diff_edit');
  const [editorSubMode, setEditorSubMode] = useState('diff');
  const [splitView, setSplitView] = useState(true);
  const [draftDoc, setDraftDoc] = useState('');
  const [draftInitialized, setDraftInitialized] = useState(false);

  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState('');
  const [mergingPr, setMergingPr] = useState(false);
  const [retrying, setRetrying] = useState(false);

  const [exportOpen, setExportOpen] = useState(false);
  const [exportingFormat, setExportingFormat] = useState('');
  const [pendingStepIndex, setPendingStepIndex] = useState(0);
  const exportMenuRef = useRef(null);

  const loadJob = useCallback(async () => {
    try {
      const data = await jobsApi.get(id);
      setJob(data.job);
      if (!draftInitialized || data.job.status === 'QUEUED' || data.job.status === 'PROCESSING') {
        setDraftDoc(data.job.suggestedDoc || '');
        if (data.job.suggestedDoc) setDraftInitialized(true);
      }
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id, draftInitialized]);

  useEffect(() => {
    setDraftInitialized(false);
  }, [id]);

  useEffect(() => {
    loadJob();
  }, [loadJob]);

  useEffect(() => {
    if (!job || (job.status !== 'QUEUED' && job.status !== 'PROCESSING')) return undefined;
    const pollTimer = setInterval(loadJob, 1500);
    const stepTimer = setInterval(() => {
      setPendingStepIndex((prev) => (prev + 1) % PENDING_PROGRESS_STEPS.length);
    }, 1800);
    return () => {
      clearInterval(pollTimer);
      clearInterval(stepTimer);
    };
  }, [job, loadJob]);

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target)) {
        setExportOpen(false);
      }
    };
    const handleEscape = (e) => {
      if (e.key === 'Escape') setExportOpen(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const isDirty = job && draftDoc !== (job.suggestedDoc || '');
  const headings = useMemo(() => extractMarkdownHeadings(draftDoc), [draftDoc]);

  const handleCopySha = async () => {
    if (!job?.commitSha) return;
    try {
      await navigator.clipboard.writeText(job.commitSha);
      pushToast({ variant: 'success', title: 'Commit SHA copied', description: job.commitSha });
    } catch {
      pushToast({ variant: 'error', title: 'Failed to copy SHA' });
    }
  };

  const handleSaveDraft = async () => {
    setSaving(true);
    setError('');
    setSaveFeedback('');
    try {
      const res = await jobsApi.updateSuggestedDoc(id, draftDoc);
      setJob(res.job);
      setDraftDoc(res.job.suggestedDoc || '');
      setSaveFeedback(res.job.streamedFromGitHub ? 'Saved to GitHub branch' : 'Draft saved');
      pushToast({
        variant: 'success',
        title: res.job.streamedFromGitHub
          ? 'Updated docs committed to GitHub PR branch'
          : 'Markdown draft saved',
      });
      setTimeout(() => setSaveFeedback(''), 2500);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDiscardEdits = () => {
    setDraftDoc(job?.suggestedDoc || '');
    pushToast({ variant: 'info', title: 'Reverted unsaved Markdown edits' });
  };

  const handleMergePr = async () => {
    setMergingPr(true);
    setError('');
    try {
      if (isDirty) {
        await jobsApi.updateSuggestedDoc(id, draftDoc);
      }
      const res = await jobsApi.mergePr(id);
      setJob(res.job);
      pushToast({
        variant: 'success',
        title: res.dryRun
          ? 'Demo PR marked as Merged'
          : `PR #${res.prNumber || ''} squash-merged into ${job?.repoId?.defaultBranch || 'main'}`,
        description: res.prUrl,
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setMergingPr(false);
    }
  };

  const handleRetryJob = async () => {
    setRetrying(true);
    setError('');
    try {
      const res = await jobsApi.retry(id);
      setJob(res.job);
      pushToast({
        variant: 'info',
        title: 'Sync job re-queued',
        description: 'Re-running documentation sync in the background.',
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setRetrying(false);
    }
  };

  const handleExport = async (format) => {
    if (!draftDoc.trim()) {
      pushToast({ variant: 'error', title: 'No documentation content available to export' });
      return;
    }

    setExportOpen(false);
    setExportingFormat(format);
    try {
      const exporter = await import('../utils/docExporter.js');
      const repo = job?.repoId || {};
      const repoLabel = repo.owner ? `${repo.owner}/${repo.repoName}` : 'repository';
      const payload = {
        markdown: draftDoc,
        repoName: repoLabel,
        commitSha: job?.commitSha || '',
        branchName: job?.branchName || repo.defaultBranch || 'main',
        targetDocPath: repo.targetDocPath || 'documentations/PROJECT_DOCS.md',
      };

      let filename = '';
      if (format === 'html') filename = await exporter.exportAsHtml(payload);
      else if (format === 'pdf') filename = await exporter.exportAsPdf(payload);
      else if (format === 'docx') filename = await exporter.exportAsDocx(payload);

      pushToast({
        variant: 'success',
        title: `Exported ${format.toUpperCase()} documentation`,
        description: filename,
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: `Failed to export ${format.toUpperCase()}`,
        description: err.message,
      });
    } finally {
      setExportingFormat('');
    }
  };

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-4 w-32 rounded bg-slate-200 dark:bg-zinc-800" />
        <div className="surface-card rounded-2xl p-6 space-y-4">
          <div className="h-6 w-1/2 rounded bg-slate-200 dark:bg-zinc-800" />
          <div className="h-4 w-1/3 rounded bg-slate-100 dark:bg-zinc-900" />
        </div>
        <div className="surface-card rounded-2xl h-96" />
      </div>
    );
  }

  if (!job) {
    return (
      <div className="space-y-4">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Overview
        </Link>
        <div className="p-6 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-sm text-rose-700 dark:text-rose-300">
          {error || 'Sync job not found.'}
        </div>
      </div>
    );
  }

  const repo = job.repoId || {};
  const repoLabel = repo.owner ? `${repo.owner}/${repo.repoName}` : 'Repository';
  const defaultBranch = repo.defaultBranch || 'main';
  const targetDocPath = repo.targetDocPath || 'documentations/PROJECT_DOCS.md';
  const htmlDocPath = targetDocPath.replace(/\.mdx?$/i, '.html');
  const isPending = job.status === 'QUEUED' || job.status === 'PROCESSING';
  const isReviewable = ['PR_OPEN', 'MERGED', 'COMPLETED', 'PR_CREATED'].includes(job.status);
  const shortSha = String(job.commitSha || '').slice(0, 7);

  const summaryLines = String(job.driftSummary || '')
    .split('\n')
    .map((line) => line.replace(/^\s*[-*]\s*/, '').trim())
    .filter(Boolean);

  return (
    <div className="space-y-6 animate-fade-in-up">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Overview
        </Link>

        {job.streamedFromGitHub ? (
          <span
            title="Your code stays private — documentation lives in your GitHub repository"
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/25 text-[11px] font-mono text-emerald-700 dark:text-emerald-300"
          >
            <Shield className="w-3 h-3" />
            Synced Directly with GitHub ({defaultBranch} ↔ {job.branchName || defaultBranch})
          </span>
        ) : job.isSimulation ? (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/25 text-[11px] font-mono text-sky-700 dark:text-sky-300">
            <Cpu className="w-3 h-3" />
            Sample Preview Session
          </span>
        ) : null}
      </div>

      {/* Commit Header & Stepper */}
      <div className="surface-card rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="space-y-2.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={job.status} />
              <JobTypeBadge jobType={job.jobType} />
              {isReviewable && (
                <div
                  className="inline-flex items-center gap-1.5"
                  title="Drift Score: How much your code changed compared to your docs (0–100)"
                >
                  <DriftScoreBadge score={job.driftScore} />
                </div>
              )}
              {job.aiProvider && (
                <span className="inline-flex items-center gap-1 text-[11px] font-mono px-2.5 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200/80 dark:border-indigo-500/25 text-indigo-700 dark:text-indigo-300">
                  <Cpu className="w-3 h-3" />
                  {String(job.aiProvider).startsWith('demo-') ? 'Preview Mode' : 'AI Generated'}
                </span>
              )}
            </div>

            <h1 className="text-xl font-semibold text-slate-900 dark:text-white break-words">
              {job.commitMessage || 'Documentation Sync'}
            </h1>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500 dark:text-zinc-400 font-mono">
              <span className="text-slate-800 dark:text-zinc-200 font-semibold">{repoLabel}</span>
              <span className="inline-flex items-center gap-1">
                <GitBranch className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500" />
                {job.branchName || job.branch || defaultBranch}
              </span>
              <button
                type="button"
                onClick={handleCopySha}
                title="Copy full commit SHA"
                className="inline-flex items-center gap-1 hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors"
              >
                <GitCommitHorizontal className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500" />
                {job.commitSha.slice(0, 10)}
                <Copy className="w-2.5 h-2.5 opacity-60" />
              </button>
              <span className="inline-flex items-center gap-1">
                <FileText className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500" />
                {targetDocPath}
              </span>
              <span className="font-sans text-slate-500 dark:text-zinc-500">
                Author: <span className="text-slate-700 dark:text-zinc-300 font-medium">{job.author}</span>
              </span>
              {Array.isArray(job.assignedReviewers) &&
                job.assignedReviewers.map((reviewer) => (
                  <span
                    key={reviewer}
                    title="Assigned GitHub PR reviewer"
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200/80 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30 text-[11px]"
                  >
                    <UserCheck className="w-3 h-3" />@{reviewer}
                  </span>
                ))}
            </div>
          </div>

          {/* Primary PR & Export Actions */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {isReviewable && (
              <div className="relative" ref={exportMenuRef}>
                <button
                  type="button"
                  disabled={Boolean(exportingFormat)}
                  onClick={() => setExportOpen((o) => !o)}
                  className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-xs font-semibold text-slate-700 dark:text-zinc-200 shadow-sm transition-all disabled:opacity-50"
                >
                  {exportingFormat ? (
                    <Loader2 className="w-4 h-4 animate-spin text-indigo-500" />
                  ) : (
                    <Download className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  )}
                  {exportingFormat ? `Exporting ${exportingFormat.toUpperCase()}...` : 'Export Docs'}
                  <ChevronDown className="w-3.5 h-3.5 opacity-70" />
                </button>

                {exportOpen && (
                  <div className="absolute right-0 mt-2 w-52 rounded-xl bg-white dark:bg-[#14141a] border border-slate-200 dark:border-zinc-800 shadow-xl py-1.5 z-40 animate-fade-in-up">
                    <button
                      type="button"
                      onClick={() => handleExport('html')}
                      className="w-full px-3.5 py-2 text-left text-xs hover:bg-slate-50 dark:hover:bg-zinc-800/80 flex items-center gap-2.5 text-slate-700 dark:text-zinc-200"
                    >
                      <FileCode className="w-4 h-4 text-indigo-500" />
                      <div>
                        <div className="font-semibold">Standalone HTML</div>
                        <div className="text-[10px] text-slate-400 dark:text-zinc-500">.html webpage</div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExport('pdf')}
                      className="w-full px-3.5 py-2 text-left text-xs hover:bg-slate-50 dark:hover:bg-zinc-800/80 flex items-center gap-2.5 text-slate-700 dark:text-zinc-200"
                    >
                      <FileText className="w-4 h-4 text-rose-500" />
                      <div>
                        <div className="font-semibold">Print-Ready PDF</div>
                        <div className="text-[10px] text-slate-400 dark:text-zinc-500">.pdf document</div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExport('docx')}
                      className="w-full px-3.5 py-2 text-left text-xs hover:bg-slate-50 dark:hover:bg-zinc-800/80 flex items-center gap-2.5 text-slate-700 dark:text-zinc-200"
                    >
                      <FileSpreadsheet className="w-4 h-4 text-sky-500" />
                      <div>
                        <div className="font-semibold">Microsoft Word</div>
                        <div className="text-[10px] text-slate-400 dark:text-zinc-500">.docx document</div>
                      </div>
                    </button>
                  </div>
                )}
              </div>
            )}

            {job.prUrl && (
              <a
                href={job.prUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-violet-50 dark:bg-violet-500/15 hover:bg-violet-100 dark:hover:bg-violet-500/25 border border-violet-200 dark:border-violet-500/30 text-xs font-semibold text-violet-700 dark:text-violet-300 transition-all"
              >
                <GitPullRequest className="w-4 h-4" />
                PR #{job.prNumber || ''}
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}

            {job.status === 'PR_OPEN' && (
              <button
                type="button"
                disabled={mergingPr}
                onClick={handleMergePr}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white shadow-lg shadow-emerald-600/20 transition-all"
              >
                {mergingPr ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <GitMerge className="w-4 h-4" />
                )}
                Approve &amp; Merge PR to {defaultBranch}
              </button>
            )}

            {job.status === 'MERGED' && (
              <span className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-violet-600 text-xs font-semibold text-white shadow-md shadow-violet-600/20">
                <CheckCircle2 className="w-4 h-4" />
                Merged into {defaultBranch}
              </span>
            )}
          </div>
        </div>

        <PipelineStepper status={job.status} jobType={job.jobType} />

        {job.streamError && (
          <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 text-xs text-amber-800 dark:text-amber-200">
            Live GitHub stream warning: {job.streamError}
          </div>
        )}

        {error && (
          <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}
      </div>

      {/* Processing / Failed / Skipped States */}
      {isPending && (
        <div className="surface-card border-indigo-200 dark:border-indigo-500/30 rounded-2xl p-8 sm:p-10 text-center space-y-5">
          <Loader2 className="w-8 h-8 animate-spin text-indigo-600 dark:text-indigo-400 mx-auto" />
          <div className="space-y-1.5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {PENDING_PROGRESS_STEPS[pendingStepIndex]}...
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Scanning repository files → Scrubbing secrets → Generating documentation → Opening GitHub PR
            </p>
          </div>

          <div className="max-w-xl mx-auto grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
            {PENDING_PROGRESS_STEPS.map((label, idx) => (
              <div
                key={label}
                className={`px-2.5 py-2 rounded-xl border text-[11px] font-medium transition-all ${
                  idx === pendingStepIndex
                    ? 'bg-indigo-50 dark:bg-indigo-500/15 border-indigo-300 dark:border-indigo-500/40 text-indigo-700 dark:text-indigo-300'
                    : idx < pendingStepIndex
                      ? 'bg-emerald-50/70 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
                      : 'bg-slate-50 dark:bg-zinc-900 border-slate-200 dark:border-zinc-800 text-slate-400 dark:text-zinc-500'
                }`}
              >
                {label}
              </div>
            ))}
          </div>
        </div>
      )}

      {job.status === 'FAILED' && (
        <div className="bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-2xl p-5 space-y-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-1 min-w-0">
              <h2 className="text-sm font-semibold text-rose-900 dark:text-rose-200">
                Worker Analysis Failed
              </h2>
              <p className="text-xs text-rose-700 dark:text-rose-300/90 font-mono break-words">
                {job.errorMessage || 'An unexpected error occurred while processing this update.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pl-8">
            <Link
              to="/settings"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors"
            >
              <KeyRound className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              Update AI Model &amp; Key in Settings
            </Link>
            {!job.isSimulation && (
              <button
                type="button"
                disabled={retrying}
                onClick={handleRetryJob}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-semibold text-white shadow-sm transition-all"
              >
                {retrying ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                Retry Analysis
              </button>
            )}
          </div>
        </div>
      )}

      {job.status === 'SKIPPED_NOISE' && (
        <div className="surface-card rounded-2xl p-6 space-y-3">
          <div className="flex items-center gap-2 text-slate-800 dark:text-zinc-200">
            <Filter className="w-4 h-4 text-slate-500 dark:text-zinc-400" />
            <h2 className="text-sm font-semibold">Filtered as Non-Functional Noise</h2>
          </div>
          <p className="text-sm text-slate-600 dark:text-zinc-400">{job.driftSummary}</p>
          {job.ignoredFiles?.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {job.ignoredFiles.map((f) => (
                <span
                  key={f}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-[11px] font-mono text-slate-600 dark:text-zinc-400"
                >
                  {f}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Drift Summary & Files */}
      {isReviewable && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 surface-card rounded-2xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {job.jobType === 'INIT_DOCS' ? 'Initial Bootstrap Summary' : 'Documentation Change Summary'}
                  </h2>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-mono text-slate-500 dark:text-zinc-400">
                  <HelpCircle className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500" />
                  Drift {job.driftScore}/100 — how much your code changed vs. docs
                </span>
              </div>

              {summaryLines.length > 0 ? (
                <ul className="space-y-2">
                  {summaryLines.map((line, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-zinc-300 leading-relaxed"
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-500 dark:text-zinc-400">No summary provided.</p>
              )}
            </div>

            <div className="surface-card rounded-2xl p-5 space-y-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                {job.jobType === 'INIT_DOCS' ? 'Bootstrapped Source Files' : 'Analyzed Files'}
              </h2>
              <div className="flex flex-wrap gap-1.5">
                {(job.changedFiles || []).map((file) => (
                  <span
                    key={file}
                    className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 text-[11px] font-mono text-emerald-700 dark:text-emerald-300"
                  >
                    {file}
                  </span>
                ))}
              </div>
              {job.ignoredFiles?.length > 0 && (
                <div className="pt-3 border-t border-slate-200/80 dark:border-zinc-800/70 space-y-1.5">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-zinc-500">
                    Ignored Noise Files ({job.ignoredFiles.length})
                  </span>
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                    {job.ignoredFiles.slice(0, 24).map((file) => (
                      <span
                        key={file}
                        className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-[11px] font-mono text-slate-500 dark:text-zinc-500"
                      >
                        {file}
                      </span>
                    ))}
                    {job.ignoredFiles.length > 24 && (
                      <span className="text-[11px] font-mono text-slate-400 dark:text-zinc-500 px-1">
                        +{job.ignoredFiles.length - 24} more
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 4-Format Live Documentation Studio */}
          <div className="surface-card rounded-2xl overflow-hidden">
            {/* Studio Header Tabs */}
            <div className="px-4 py-3 border-b border-slate-200/80 dark:border-zinc-800/80 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex flex-wrap items-center rounded-xl bg-slate-100 dark:bg-[#09090b] border border-slate-200 dark:border-zinc-800 p-1">
                  <button
                    type="button"
                    onClick={() => setStudioTab('diff_edit')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                      studioTab === 'diff_edit'
                        ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
                    }`}
                  >
                    <Columns2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    Diff / Edit
                    {isDirty && <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => setStudioTab('html')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                      studioTab === 'html'
                        ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
                    }`}
                  >
                    <Globe className="w-3.5 h-3.5 text-indigo-500" />
                    HTML View
                  </button>

                  <button
                    type="button"
                    onClick={() => setStudioTab('pdf')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                      studioTab === 'pdf'
                        ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
                    }`}
                  >
                    <Printer className="w-3.5 h-3.5 text-rose-500" />
                    PDF View
                  </button>

                  <button
                    type="button"
                    onClick={() => setStudioTab('docx')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                      studioTab === 'docx'
                        ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
                    }`}
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-sky-500" />
                    Word .docx View
                  </button>
                </div>

                {/* Sub-toggle inside Tab 1: Git Diff vs Edit Markdown */}
                {studioTab === 'diff_edit' && (
                  <div className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-[#09090b] border border-slate-200 dark:border-zinc-800 p-1">
                    <button
                      type="button"
                      onClick={() => setEditorSubMode('diff')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all ${
                        editorSubMode === 'diff'
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : 'text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
                      }`}
                    >
                      Git Diff
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditorSubMode('edit')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all ${
                        editorSubMode === 'edit'
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : 'text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
                      }`}
                    >
                      <Code2 className="w-3 h-3" />
                      Edit Markdown
                    </button>
                  </div>
                )}
              </div>

              {/* Right Toolbar Controls */}
              <div className="flex flex-wrap items-center gap-2">
                {studioTab === 'diff_edit' && editorSubMode === 'diff' && (
                  <button
                    type="button"
                    onClick={() => setSplitView((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-[#09090b] border border-slate-200 dark:border-zinc-800 hover:border-slate-300 dark:hover:border-zinc-700 text-xs font-medium text-slate-700 dark:text-zinc-300 transition-colors"
                  >
                    {splitView ? <Rows2 className="w-3.5 h-3.5" /> : <Columns2 className="w-3.5 h-3.5" />}
                    {splitView ? 'Unified View' : 'Split View'}
                  </button>
                )}

                {studioTab === 'html' && (
                  <button
                    type="button"
                    disabled={Boolean(exportingFormat)}
                    onClick={() => handleExport('html')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white shadow-sm transition-all disabled:opacity-50"
                  >
                    {exportingFormat === 'html' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    Download .html
                  </button>
                )}

                {studioTab === 'pdf' && (
                  <button
                    type="button"
                    disabled={Boolean(exportingFormat)}
                    onClick={() => handleExport('pdf')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white shadow-sm transition-all disabled:opacity-50"
                  >
                    {exportingFormat === 'pdf' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    Download .pdf
                  </button>
                )}

                {studioTab === 'docx' && (
                  <button
                    type="button"
                    disabled={Boolean(exportingFormat)}
                    onClick={() => handleExport('docx')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-xs font-semibold text-white shadow-sm transition-all disabled:opacity-50"
                  >
                    {exportingFormat === 'docx' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    Download .docx
                  </button>
                )}

                {isDirty && (
                  <>
                    <button
                      type="button"
                      onClick={handleDiscardEdits}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-xs font-medium text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Discard
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleSaveDraft}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-semibold text-white shadow-sm"
                    >
                      {saving ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      {job.streamedFromGitHub ? 'Save to GitHub Branch' : 'Save Draft'}
                    </button>
                  </>
                )}

                {saveFeedback && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    <Check className="w-3.5 h-3.5" />
                    {saveFeedback}
                  </span>
                )}
              </div>
            </div>

            {/* Tab 1: Diff / Edit */}
            {studioTab === 'diff_edit' && editorSubMode === 'diff' && (
              <div className="diff-viewer-shell overflow-x-auto animate-fade-in">
                <ReactDiffViewer
                  oldValue={job.originalDoc || ''}
                  newValue={draftDoc}
                  splitView={splitView}
                  useDarkTheme={isDark}
                  compareMethod={DiffMethod.WORDS}
                  leftTitle={
                    job.jobType === 'INIT_DOCS'
                      ? `Base (${defaultBranch}: not created yet)`
                      : `Base (${defaultBranch}: ${targetDocPath})`
                  }
                  rightTitle={`PR Branch (${job.branchName || 'draft'}: ${targetDocPath})${isDirty ? ' · Unsaved Edits' : ''}`}
                  styles={isDark ? DARK_DIFF_STYLES : LIGHT_DIFF_STYLES}
                />
              </div>
            )}

            {studioTab === 'diff_edit' && editorSubMode === 'edit' && (
              <div className="p-4 sm:p-5 space-y-3 animate-fade-in">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-zinc-400">
                  <span className="font-mono">
                    Editing {targetDocPath} {job.branchName ? `→ ${job.branchName}` : ''} (updates all 4 previews live)
                  </span>
                  <span className="font-mono tabular-nums">
                    {draftDoc.split('\n').length} lines · {draftDoc.length} chars
                  </span>
                </div>
                <textarea
                  value={draftDoc}
                  onChange={(e) => setDraftDoc(e.target.value)}
                  rows={22}
                  spellCheck={false}
                  className="input-field p-4 font-mono text-xs leading-relaxed resize-y"
                />
              </div>
            )}

            {/* Tab 2: HTML Web Preview */}
            {studioTab === 'html' && (
              <div className="bg-slate-50/70 dark:bg-[#09090b] p-4 sm:p-6 animate-fade-in">
                <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#111116] overflow-hidden shadow-sm">
                  <div className="px-4 py-2.5 border-b border-slate-200 dark:border-zinc-800 bg-slate-100/80 dark:bg-[#0c0c10] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-rose-400" />
                        <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                      </span>
                      <span className="ml-2 px-2.5 py-0.5 rounded-md bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-[11px] font-mono text-slate-600 dark:text-zinc-400">
                        {htmlDocPath}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-slate-400 dark:text-zinc-500">
                      Sanitized HTML Web Documentation Preview
                    </span>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-4">
                    <aside className="lg:col-span-1 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-zinc-800 p-4 bg-slate-50/60 dark:bg-[#0d0d12]">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-zinc-500 mb-2.5">
                        Page Outline
                      </div>
                      {headings.length === 0 ? (
                        <p className="text-xs text-slate-400 dark:text-zinc-600">No headings</p>
                      ) : (
                        <ul className="space-y-1.5 text-xs">
                          {headings.map((h, idx) => (
                            <li
                              key={`${h.id}-${idx}`}
                              className={`truncate ${
                                h.depth === 1
                                  ? 'font-semibold text-slate-800 dark:text-zinc-100'
                                  : h.depth === 2
                                    ? 'pl-2.5 text-slate-600 dark:text-zinc-300'
                                    : 'pl-5 text-slate-500 dark:text-zinc-400 text-[11px]'
                              }`}
                            >
                              {h.text}
                            </li>
                          ))}
                        </ul>
                      )}
                    </aside>

                    <div className="lg:col-span-3">
                      <MarkdownPreview
                        content={draftDoc}
                        className="doc-prose p-6 sm:p-8 max-w-none"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Tab 3: PDF Print Preview (A4 Sheet Frame) */}
            {studioTab === 'pdf' && (
              <div className="bg-slate-200/75 dark:bg-[#070709] p-5 sm:p-10 overflow-x-auto animate-fade-in">
                <div className="max-w-[794px] mx-auto bg-white rounded-md shadow-2xl border border-slate-300/80 p-8 sm:p-12 space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-200 text-[11px] font-mono text-slate-500">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 font-semibold">
                        DocSync AI · A4 Print Preview
                      </span>
                      <span className="font-semibold text-slate-800">{repoLabel}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span>Branch: {job.branchName || defaultBranch}</span>
                      {shortSha && <span>SHA: {shortSha}</span>}
                      <span>Page 1</span>
                    </div>
                  </div>

                  <MarkdownPreview
                    content={draftDoc}
                    className="doc-studio-paper"
                  />
                </div>
              </div>
            )}

            {/* Tab 4: Word Document Preview (.docx Canvas) */}
            {studioTab === 'docx' && (
              <div className="bg-slate-200/75 dark:bg-[#070709] p-5 sm:p-10 overflow-x-auto space-y-4 animate-fade-in">
                <div className="max-w-[816px] mx-auto rounded-lg overflow-hidden shadow-2xl border border-slate-300/90 bg-white">
                  <div className="bg-[#1e3a8a] text-white px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <FileSpreadsheet className="w-4 h-4 text-sky-200" />
                      <span className="font-semibold">
                        {repoLabel.replace('/', '-')}-docs-{shortSha || 'latest'}.docx
                      </span>
                    </div>
                    <span className="text-[11px] text-blue-100 font-mono">
                      Microsoft Word (.docx) Layout Preview
                    </span>
                  </div>

                  <div className="p-8 sm:p-12 space-y-5">
                    <div className="pb-4 border-b border-slate-200 space-y-1">
                      <div className="text-xl font-bold text-slate-900">
                        {repoLabel} — Project Documentation
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">
                        Generated by DocSync AI | Branch: {job.branchName || defaultBranch}
                        {shortSha ? ` | Commit: ${shortSha}` : ''} | Source: {targetDocPath}
                      </div>
                    </div>

                    <MarkdownPreview
                      content={draftDoc}
                      className="doc-studio-word"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
