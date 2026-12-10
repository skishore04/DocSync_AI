export const STATUS_LABELS = {
  QUEUED: 'Queued',
  PROCESSING: 'Processing',
  PR_OPEN: 'Needs review',
  PR_CREATED: 'Needs review',
  COMPLETED: 'Completed',
  MERGED: 'Merged',
  SKIPPED_NOISE: 'Filtered',
  FAILED: 'Failed',
};

export const STATUS_TONES = {
  QUEUED: 'warning',
  PROCESSING: 'info',
  PR_OPEN: 'accent',
  PR_CREATED: 'accent',
  COMPLETED: 'accent',
  MERGED: 'merged',
  SKIPPED_NOISE: 'neutral',
  FAILED: 'danger',
};

export function StatusBadge({ status }) {
  return <span className={`badge tone-${STATUS_TONES[status] || 'neutral'}`}><span className="status-dot" aria-hidden="true" />{STATUS_LABELS[status] || status || 'Unknown'}</span>;
}

export function JobTypeBadge({ jobType }) {
  return <span className="badge tone-neutral">{jobType === 'INIT_DOCS' ? 'Initial docs' : 'Commit sync'}</span>;
}

export function DriftScoreBadge({ score }) {
  if (score == null) return null;
  const tone = score >= 65 ? 'danger' : score >= 30 ? 'warning' : 'accent';
  return <span className={`badge tabular-nums tone-${tone}`}>Drift {score}/100</span>;
}
