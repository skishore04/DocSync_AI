import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Clock,
  Filter,
  GitCommitHorizontal,
  GitMerge,
  GitPullRequest,
  Loader2,
} from 'lucide-react';

const STATUS_META = {
  QUEUED: {
    label: 'QUEUED',
    classes:
      'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/25',
    Icon: Clock,
  },
  PROCESSING: {
    label: 'PROCESSING',
    classes:
      'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30',
    Icon: Loader2,
    spin: true,
  },
  PR_OPEN: {
    label: 'PR_OPEN',
    classes:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/25',
    Icon: GitPullRequest,
  },
  MERGED: {
    label: 'MERGED',
    classes:
      'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/30',
    Icon: GitMerge,
  },
  SKIPPED_NOISE: {
    label: 'SKIPPED_NOISE',
    classes:
      'bg-slate-100 text-slate-600 border-slate-200 dark:bg-zinc-800/80 dark:text-zinc-400 dark:border-zinc-700',
    Icon: Filter,
  },
  FAILED: {
    label: 'FAILED',
    classes:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/25',
    Icon: AlertTriangle,
  },
  COMPLETED: {
    label: 'COMPLETED',
    classes:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/25',
    Icon: CheckCircle2,
  },
  PR_CREATED: {
    label: 'PR_CREATED',
    classes:
      'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/30',
    Icon: GitPullRequest,
  },
};

export function StatusBadge({ status }) {
  const meta = STATUS_META[status] || STATUS_META.QUEUED;
  const { Icon } = meta;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-medium border ${meta.classes}`}
    >
      <Icon className={`w-3 h-3 ${meta.spin ? 'animate-spin' : ''}`} />
      {meta.label}
    </span>
  );
}

export function JobTypeBadge({ jobType = 'COMMIT_SYNC' }) {
  const isInit = jobType === 'INIT_DOCS';
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold border ${
        isInit
          ? 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/10 dark:text-violet-300 dark:border-violet-500/25'
          : 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/10 dark:text-sky-300 dark:border-sky-500/25'
      }`}
    >
      {isInit ? (
        <BookOpen className="w-2.5 h-2.5 text-violet-600 dark:text-violet-400" />
      ) : (
        <GitCommitHorizontal className="w-2.5 h-2.5 text-sky-600 dark:text-sky-400" />
      )}
      {isInit ? 'INIT_DOCS' : 'COMMIT_SYNC'}
    </span>
  );
}

export function DriftScoreBadge({ score = 0 }) {
  let palette =
    'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/25';
  let dot = 'bg-emerald-500 dark:bg-emerald-400';

  if (score >= 65) {
    palette =
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/25';
    dot = 'bg-rose-500 dark:bg-rose-400';
  } else if (score >= 30) {
    palette =
      'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/25';
    dot = 'bg-amber-500 dark:bg-amber-400';
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono font-semibold border tabular-nums ${palette}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
      <span>Drift</span>
      <span>{score}/100</span>
    </span>
  );
}
