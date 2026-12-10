import { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import {
  Activity, ArrowDownRight, ArrowLeft, ArrowRight, ArrowUpRight, Copy, ExternalLink,
  FileStack, FolderGit2, GitCommitHorizontal, GitPullRequest, Plus, RefreshCw, Search, X,
} from 'lucide-react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { jobsApi, reposApi } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { DriftScoreBadge, JobTypeBadge, StatusBadge, STATUS_LABELS, STATUS_TONES } from '../components/StatusBadge.jsx';
import { EmptyState, LoadingState, Notice, PageHeader } from '../components/WorkspaceUI.jsx';
import { OnboardingGuide } from '../components/OnboardingGuide.jsx';

const CONNECT_PATH = '/repos?connect=1';
const STATUSES = ['PR_OPEN', 'MERGED', 'SKIPPED_NOISE', 'QUEUED', 'PROCESSING', 'FAILED'];
const PAGE_SIZE = 10;

function jobTime(value) {
  if (!value) return 'Unknown date';
  return new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function DriftTrend({ trend, loading }) {
  const { isDark } = useTheme();
  const [mode, setMode] = useState('area');
  const Chart = mode === 'area' ? AreaChart : BarChart;
  const color = isDark ? '#9fcb8a' : '#3c6e49';
  const muted = isDark ? '#a5b1a6' : '#58655b';

  return (
    <section className="surface min-w-0" aria-labelledby="drift-title">
      <div className="panel-heading">
        <div>
          <h2 id="drift-title">Documentation drift</h2>
          <p>How far the docs diverged from the code, scored from 0 to 100.</p>
        </div>
        <div className="segments" role="group" aria-label="Chart display">
          <button type="button" aria-pressed={mode === 'area'} onClick={() => setMode('area')}>Area</button>
          <button type="button" aria-pressed={mode === 'bar'} onClick={() => setMode('bar')}>Bar</button>
        </div>
      </div>
      {loading ? <div className="chart-body chart-placeholder"><LoadingState>Loading drift data…</LoadingState></div> : !trend.length ? (
        <div className="chart-body chart-placeholder">
          <div className="chart-empty-grid" aria-hidden="true"><span /><span /><span /><span /></div>
          <EmptyState icon={Activity} title="No drift scores yet" description="Scores appear here after a sync checks your documentation." />
        </div>
      ) : (
        <div className="chart-body" aria-label="Documentation drift scores for recent sync jobs">
          <ResponsiveContainer width="100%" height="100%">
            <Chart data={trend} margin={{ top: 12, right: 14, bottom: 4, left: -12 }} accessibilityLayer>
              <CartesianGrid vertical={false} stroke={isDark ? '#303c33' : '#e4e9e0'} strokeDasharray="4 4" />
              <XAxis dataKey="shortSha" tick={{ fill: muted, fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={18} tickMargin={10} />
              <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tick={{ fill: muted, fontSize: 11 }} tickLine={false} axisLine={false} />
              <Tooltip content={({ active, payload }) => {
                const entry = payload?.[0]?.payload;
                return active && entry ? (
                  <div className="surface chart-tooltip">
                    <strong>{entry.repoName} · {entry.shortSha}</strong>
                    <p>Drift score {entry.driftScore}/100</p>
                    <p className="muted">{STATUS_LABELS[entry.status] || entry.status}</p>
                  </div>
                ) : null;
              }} />
              {mode === 'area' ? (
                <Area type="monotone" dataKey="driftScore" stroke={color} strokeWidth={2} fill={color} fillOpacity={0.13} dot={{ r: 3, fill: color }} isAnimationActive={false} />
              ) : <Bar dataKey="driftScore" fill={color} radius={[3, 3, 0, 0]} maxBarSize={30} isAnimationActive={false} />}
            </Chart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}

function JobRow({ job, onCopy, overview }) {
  const repo = job.repoId ? `${job.repoId.owner}/${job.repoId.repoName}` : 'Repository';
  const title = job.commitMessage || 'Documentation check';
  return (
    <tr role="row">
      <td role="cell">
        <div className="job-table-title">
          <span className="row-icon"><GitCommitHorizontal size={17} /></span>
          <div className="min-w-0">
            <Link className="job-title-link" to={`/jobs/${job._id}`} state={{ overview }}>{title}</Link>
            <div className="job-table-meta">
              <span>{repo}</span>
              {job.commitSha && <button type="button" title="Copy commit SHA" aria-label={`Copy commit SHA ${job.commitSha.slice(0, 7)}`} className="copy-sha" onClick={() => onCopy(job.commitSha)}>{job.commitSha.slice(0, 7)} <Copy size={11} /></button>}
              {job.isSimulation && <span className="badge tone-info">Demo</span>}
            </div>
          </div>
        </div>
      </td>
      <td role="cell" data-label="Status"><StatusBadge status={job.status} /></td>
      <td role="cell" data-label="Details">
        <div className="job-table-meta">
          <JobTypeBadge jobType={job.jobType} />
          {['PR_OPEN', 'MERGED', 'COMPLETED', 'PR_CREATED'].includes(job.status) && <DriftScoreBadge score={job.driftScore} />}
          {job.prUrl && <a className="text-link" href={job.prUrl} target="_blank" rel="noreferrer">PR {job.prNumber ? `#${job.prNumber}` : ''} <ExternalLink size={11} /></a>}
        </div>
        <div className="job-table-meta mt-1">
          <span>{job.changedFiles?.length || 0} analyzed</span>
          {!!job.ignoredFiles?.length && <span>· {job.ignoredFiles.length} filtered</span>}
          {!!job.assignedReviewers?.length && <span>· {job.assignedReviewers.map((name) => `@${name}`).join(', ')}</span>}
        </div>
      </td>
      <td role="cell" data-label="Date"><span>{jobTime(job.createdAt)}</span>{job.author && <div className="muted text-xs break-words mt-1">{job.author}</div>}</td>
      <td role="cell" className="job-inspect"><Link className="button button-icon" to={`/jobs/${job._id}`} state={{ overview }} aria-label={`Inspect ${title}`} title="Inspect sync job"><ArrowUpRight size={16} /></Link></td>
    </tr>
  );
}

export function DashboardPage() {
  const { user } = useAuth();
  const { pushToast } = useToast();
  const [params, setParams] = useSearchParams();
  const { search: locationSearch, hash } = useLocation();
  const [analytics, setAnalytics] = useState(null);
  const [repos, setRepos] = useState([]);
  const [result, setResult] = useState(null);
  const [overviewError, setOverviewError] = useState('');
  const [listError, setListError] = useState('');
  const [revision, setRevision] = useState(0);
  const [defaultStatus, setDefaultStatus] = useState(null);
  const [refreshing, setRefreshing] = useState(true);
  const [search, setSearch] = useState(params.get('search') || '');
  const [guideDismissed, setGuideDismissed] = useState(() => localStorage.getItem('docsync_guide_dismissed') === 'true');

  const kpis = analytics?.kpis;
  const breakdown = analytics?.statusBreakdown || {};
  const status = params.get('status') || defaultStatus || 'ALL';
  const repo = params.get('repo') || '';
  const query = params.get('search') || '';
  const page = Math.max(1, Number.parseInt(params.get('page'), 10) || 1);
  const activeJobs = Boolean(breakdown.QUEUED || breakdown.PROCESSING);
  const listKey = JSON.stringify([status, repo, query, page]);
  const currentResult = result?.key === listKey ? result : null;
  const listReady = Boolean(analytics || overviewError);

  useEffect(() => {
    if (hash !== '#sync-activity') return;
    const frame = requestAnimationFrame(() => document.getElementById('sync-activity')?.scrollIntoView());
    return () => cancelAnimationFrame(frame);
  }, [hash, listReady]);

  function filter(next) {
    setParams((previous) => {
      const updated = new URLSearchParams(previous);
      if (!Object.hasOwn(next, 'page')) updated.delete('page');
      for (const [key, value] of Object.entries(next)) {
        if (value) updated.set(key, value);
        else updated.delete(key);
      }
      return updated;
    }, { replace: true });
  }

  useEffect(() => {
    setSearch(query);
  }, [query]);

  useEffect(() => {
    if (search.trim() === query) return;
    const timer = setTimeout(() => setParams((previous) => {
      const updated = new URLSearchParams(previous);
      updated.delete('page');
      if (search.trim()) updated.set('search', search.trim());
      else updated.delete('search');
      return updated;
    }, { replace: true }), 250);
    return () => clearTimeout(timer);
  }, [search, query, setParams]);

  useEffect(() => {
    let active = true;
    let inFlight = false;
    async function load() {
      if (inFlight) return;
      inFlight = true;
      try {
        const [stats, repositories] = await Promise.all([jobsApi.analytics(), reposApi.list()]);
        if (!active) return;
        setAnalytics(stats);
        setDefaultStatus((previous) => previous ?? (stats.kpis?.prsOpen ? 'PR_OPEN' : 'ALL'));
        setRepos(repositories.repositories || []);
        setOverviewError('');
      } catch (error) {
        if (active) setOverviewError(error.message);
      } finally {
        inFlight = false;
        if (active) setRefreshing(false);
      }
    }
    load();
    const timer = setInterval(() => { if (!document.hidden) load(); }, activeJobs ? 2500 : 8000);
    return () => { active = false; clearInterval(timer); };
  }, [revision, activeJobs]);

  useEffect(() => {
    if (!listReady) return;
    let active = true;
    let inFlight = false;
    setListError('');
    async function load() {
      if (inFlight) return;
      inFlight = true;
      try {
        const data = await jobsApi.list({
          limit: PAGE_SIZE, page, repoId: repo || undefined, search: query || undefined,
          status: status === 'ALL' ? undefined : status,
        });
        if (!active) return;
        if (page > (data.pagination?.totalPages || 1)) {
          setParams((previous) => {
            const updated = new URLSearchParams(previous);
            updated.delete('page');
            return updated;
          }, { replace: true });
          return;
        }
        setResult({ ...data, key: listKey });
        setListError('');
      } catch (error) {
        if (active) setListError(error.message);
      } finally {
        inFlight = false;
      }
    }
    load();
    const timer = setInterval(() => { if (!document.hidden) load(); }, activeJobs ? 2500 : 8000);
    return () => { active = false; clearInterval(timer); };
  }, [activeJobs, listKey, listReady, page, query, repo, revision, setParams, status]);

  const refresh = () => { setRefreshing(true); setRevision((value) => value + 1); };
  const clearFilters = () => { setSearch(''); filter({ status: 'ALL', repo: '', search: '' }); };
  const jobs = currentResult?.jobs || [];
  const pagination = currentResult?.pagination;
  const hasFilters = status !== 'ALL' || Boolean(repo || query);
  const latestReviewableJob = jobs.find((job) => ['PR_OPEN', 'MERGED', 'PR_CREATED', 'COMPLETED'].includes(job.status));
  const metrics = [
    { label: 'Repositories', Icon: FolderGit2, value: kpis?.connectedRepos, note: 'Connected to this workspace' },
    { label: 'Sync jobs', Icon: GitCommitHorizontal, value: kpis?.totalCommitsAnalyzed, note: `${kpis?.skippedNoiseCount || 0} filtered as noise` },
    { label: 'Average drift', Icon: Activity, value: kpis?.avgDriftScore, slash: '/ 100', note: 'Across documentation PRs' },
    { label: 'Documentation PRs', Icon: GitPullRequest, value: kpis?.prsCreated, note: `${kpis?.prsOpen || 0} open · ${kpis?.prsMerged || 0} merged` },
  ];

  return (
    <div className="page-stack">
      <PageHeader title="Overview" description="Track documentation drift and review changes across your repositories." actions={
        <>
          <button type="button" className="button" onClick={refresh} disabled={refreshing}><RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} />Refresh</button>
          <Link className="button button-primary" to={CONNECT_PATH}><Plus size={17} />Connect repository</Link>
        </>
      } />
      {overviewError && <Notice action={<button type="button" className="button" onClick={refresh} disabled={refreshing}>Retry</button>}>Couldn’t load workspace metrics. {overviewError}</Notice>}

      <section className="surface metric-strip" aria-label="Workspace metrics" aria-busy={!analytics && refreshing}>
        {metrics.map(({ label, Icon, value, slash, note }) => (
          <div className="metric" key={label}>
            <div className="metric-label"><span>{label}</span><Icon size={17} aria-hidden="true" /></div>
            <div className="metric-value">{value?.toLocaleString() ?? '—'} {slash && <span>{slash}</span>}</div>
            <div className="muted text-xs">{note}</div>
          </div>
        ))}
      </section>

      {kpis && !guideDismissed && (kpis.connectedRepos === 0 || kpis.prsCreated === 0) && (
        <OnboardingGuide user={user} repos={repos} kpis={kpis} latestReviewableJob={latestReviewableJob}
          onCollapse={() => { setGuideDismissed(true); localStorage.setItem('docsync_guide_dismissed', 'true'); }} />
      )}

      <div className="dashboard-panels">
        <DriftTrend trend={analytics?.recentTrend || []} loading={!analytics && refreshing} />
        <section className="surface min-w-0" aria-labelledby="breakdown-title">
          <div className="panel-heading"><div><h2 id="breakdown-title">Sync pipeline</h2><p>Jobs by current status</p></div><Activity size={18} className="muted" /></div>
          <div className="pipeline-summary">
            <div className="pipeline-meter" aria-hidden="true">
              {STATUSES.filter((key) => breakdown[key]).map((key) => <span key={key} className={`tone-${STATUS_TONES[key]}`} style={{ flexGrow: breakdown[key] }} />)}
            </div>
            <div className="pipeline-rows">
              {STATUSES.map((key) => (
                <button key={key} type="button" aria-pressed={status === key} className="pipeline-row"
                  onClick={() => {
                    filter({ status: status === key ? 'ALL' : key });
                    const activity = document.getElementById('sync-activity');
                    activity.focus({ preventScroll: true });
                    activity.scrollIntoView({ block: 'start' });
                  }}>
                  <span className={`status-dot tone-${STATUS_TONES[key]}`} />
                  <span>{STATUS_LABELS[key]}</span><strong>{kpis ? (breakdown[key] || 0).toLocaleString() : '—'}</strong>
                </button>
              ))}
            </div>
          </div>
        </section>
      </div>

      <section id="sync-activity" tabIndex={-1} aria-labelledby="activity-title" className="surface activity-panel">
        <div className="panel-heading">
          <div><h2 id="activity-title">Sync activity {activeJobs && <span className="badge tone-info">Sync in progress</span>}</h2><p>Inspect updates, review pull requests, and find past jobs.</p></div>
        </div>
        <div className="activity-filters">
          <div className="filter-search">
            <Search size={16} aria-hidden="true" />
            <input className="input-field" type="search" aria-label="Search sync jobs" placeholder="Search commits or authors" value={search} onChange={(event) => setSearch(event.target.value)} />
          </div>
          <select className="input-field" aria-label="Filter by repository" value={repo} onChange={(event) => filter({ repo: event.target.value })}>
            <option value="">All repositories</option>
            {repos.map((item) => <option key={item._id} value={item._id}>{item.owner}/{item.repoName}</option>)}
          </select>
          <select className="input-field" aria-label="Filter by status" value={status} onChange={(event) => filter({ status: event.target.value })}>
            <option value="ALL">All statuses</option>
            {STATUSES.map((key) => <option key={key} value={key}>{STATUS_LABELS[key]}</option>)}
          </select>
          {hasFilters && <button type="button" className="button button-plain" onClick={clearFilters}><X size={15} />Clear</button>}
        </div>
        {listError && <div className="px-5 pb-4"><Notice action={<button type="button" className="button" onClick={refresh}>Retry</button>}>{listError}</Notice></div>}
        {!currentResult ? (!listError && <LoadingState>Loading sync jobs…</LoadingState>) : jobs.length ? (
          <>
            <table className="jobs-table" role="table">
              <thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">Sync job</th><th role="columnheader" scope="col">Status</th><th role="columnheader" scope="col">Details</th><th role="columnheader" scope="col">Date</th><th role="columnheader" scope="col"><span className="sr-only">Inspect</span></th></tr></thead>
              <tbody role="rowgroup">{jobs.map((job) => <JobRow key={job._id} job={job} overview={`/${locationSearch}#sync-activity`} onCopy={async (sha) => {
                try { await navigator.clipboard.writeText(sha); pushToast({ title: 'Commit SHA copied', variant: 'success' }); }
                catch { pushToast({ title: 'Couldn’t copy commit SHA', variant: 'error' }); }
              }} />)}</tbody>
            </table>
            <div className="table-footer">
              <span>{(page - 1) * PAGE_SIZE + 1}–{(page - 1) * PAGE_SIZE + jobs.length} of {pagination?.total ?? jobs.length} jobs</span>
              {pagination?.totalPages > 1 && <div className="action-row">
                <button type="button" className="button button-icon" aria-label="Previous page" disabled={page === 1} onClick={() => filter({ page: page - 1 })}><ArrowLeft size={16} /></button>
                <button type="button" className="button button-icon" aria-label="Next page" disabled={page >= pagination.totalPages} onClick={() => filter({ page: page + 1 })}><ArrowRight size={16} /></button>
              </div>}
            </div>
          </>
        ) : (
          <EmptyState icon={FileStack} title={hasFilters ? 'No matching sync jobs' : 'No sync jobs yet'} description={hasFilters ? 'Try another repository, status, or search term.' : 'Generate initial documentation or push a commit to a connected repository.'}>
            {hasFilters ? <button type="button" className="button" onClick={clearFilters}>Clear filters</button> : <Link className="button" to="/repos">View repositories <ArrowDownRight size={15} /></Link>}
          </EmptyState>
        )}
      </section>
    </div>
  );
}
