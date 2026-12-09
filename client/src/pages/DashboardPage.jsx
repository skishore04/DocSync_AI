import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowUpRight,
  Copy,
  ExternalLink,
  FileCode2,
  Filter,
  FolderGit2,
  GitCommitHorizontal,
  GitPullRequest,
  HelpCircle,
  Plus,
  RefreshCw,
  Search,
  UserCheck,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { jobsApi, reposApi } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { DriftScoreBadge, JobTypeBadge, StatusBadge } from '../components/StatusBadge.jsx';
import { OnboardingGuide } from '../components/OnboardingGuide.jsx';

const PRIMARY_SEGMENTS = [
  {
    key: 'PR_OPEN',
    label: 'Needs Review',
    dot: 'bg-emerald-500',
  },
  {
    key: 'ALL',
    label: 'All Jobs',
  },
  {
    key: 'MERGED',
    label: 'Merged',
    dot: 'bg-violet-500',
  },
];

const SECONDARY_STATUS_FILTERS = ['QUEUED', 'PROCESSING', 'SKIPPED_NOISE', 'FAILED'];

const BREAKDOWN_ITEMS = [
  {
    key: 'PR_OPEN',
    label: 'Open PRs',
    bar: 'bg-emerald-500 dark:bg-emerald-400',
    dot: 'bg-emerald-500',
  },
  {
    key: 'MERGED',
    label: 'Merged PRs',
    bar: 'bg-violet-500 dark:bg-violet-400',
    dot: 'bg-violet-500',
  },
  {
    key: 'SKIPPED_NOISE',
    label: 'Noise Filtered',
    bar: 'bg-slate-400 dark:bg-zinc-500',
    dot: 'bg-slate-400 dark:bg-zinc-500',
  },
  {
    key: 'QUEUED',
    label: 'Queued',
    bar: 'bg-amber-500 dark:bg-amber-400',
    dot: 'bg-amber-500',
  },
  {
    key: 'PROCESSING',
    label: 'Processing',
    bar: 'bg-indigo-500 dark:bg-indigo-400',
    dot: 'bg-indigo-500',
  },
  {
    key: 'FAILED',
    label: 'Failed',
    bar: 'bg-rose-500 dark:bg-rose-400',
    dot: 'bg-rose-500',
  },
];

function formatRelativeTime(dateInput) {
  if (!dateInput) return 'Never';
  const diffSec = Math.floor((Date.now() - new Date(dateInput).getTime()) / 1000);
  if (diffSec < 60) return `${Math.max(1, diffSec)}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(dateInput).toLocaleDateString();
}

function CustomChartTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const item = payload[0].payload;
  return (
    <div className="rounded-xl bg-white/95 dark:bg-[#111116]/95 border border-slate-200 dark:border-zinc-700 px-3.5 py-2.5 shadow-xl text-xs space-y-1 backdrop-blur-md">
      <div className="font-mono text-slate-800 dark:text-zinc-200 font-semibold">
        {item.repoName} · {item.shortSha}
      </div>
      <div className="flex items-center justify-between gap-4 text-slate-500 dark:text-zinc-400">
        <span>Drift Score</span>
        <span className="font-mono font-semibold text-indigo-600 dark:text-indigo-300">
          {item.driftScore}/100
        </span>
      </div>
      <div className="text-[11px] font-mono text-slate-400 dark:text-zinc-500">
        {item.jobType || 'COMMIT_SYNC'} · {item.status}
      </div>
    </div>
  );
}

function KpiSkeleton() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      {[1, 2, 3, 4].map((idx) => (
        <div key={idx} className="surface-card rounded-2xl p-5 space-y-3 animate-pulse">
          <div className="flex items-center justify-between">
            <div className="h-3 w-28 rounded bg-slate-200 dark:bg-zinc-800" />
            <div className="h-9 w-9 rounded-xl bg-slate-200 dark:bg-zinc-800" />
          </div>
          <div className="h-8 w-16 rounded bg-slate-200 dark:bg-zinc-800" />
          <div className="h-3 w-36 rounded bg-slate-100 dark:bg-zinc-900" />
        </div>
      ))}
    </div>
  );
}

export function DashboardPage() {
  const { user } = useAuth();
  const { isDark } = useTheme();
  const { pushToast } = useToast();

  const [analytics, setAnalytics] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [repos, setRepos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [statusFilter, setStatusFilter] = useState(null); // null = auto-select Needs Review when open PRs exist
  const [repoFilter, setRepoFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [chartType, setChartType] = useState('area');
  const [guideDismissed, setGuideDismissed] = useState(() => {
    try {
      return localStorage.getItem('docsync_guide_dismissed') === 'true';
    } catch {
      return false;
    }
  });

  const activeStatusFilter = statusFilter || 'ALL';

  const fetchDashboardData = useCallback(
    async (silent = false) => {
      if (!silent) setRefreshing(true);
      try {
        if (statusFilter === null) {
          const baseParams = { limit: 30 };
          if (repoFilter) baseParams.repoId = repoFilter;
          if (searchQuery.trim()) baseParams.search = searchQuery.trim();

          const [analyticsRes, jobsRes, reposRes] = await Promise.all([
            jobsApi.analytics(),
            jobsApi.list(baseParams),
            reposApi.list(),
          ]);

          setAnalytics(analyticsRes);
          setRepos(reposRes.repositories || []);

          const openPrCount = analyticsRes?.kpis?.prsOpen || 0;
          const allLoaded = jobsRes.jobs || [];

          if (openPrCount > 0) {
            const openLoaded = allLoaded.filter((j) => j.status === 'PR_OPEN');
            if (openLoaded.length >= openPrCount || allLoaded.length < 30) {
              setJobs(openLoaded);
            } else {
              const openOnlyRes = await jobsApi.list({
                ...baseParams,
                status: 'PR_OPEN',
              });
              setJobs(openOnlyRes.jobs || []);
            }
            setStatusFilter('PR_OPEN');
          } else {
            setJobs(allLoaded);
            setStatusFilter('ALL');
          }
          setError('');
          return;
        }

        const params = { limit: 30 };
        if (statusFilter !== 'ALL') params.status = statusFilter;
        if (repoFilter) params.repoId = repoFilter;
        if (searchQuery.trim()) params.search = searchQuery.trim();

        const [analyticsRes, jobsRes, reposRes] = await Promise.all([
          jobsApi.analytics(),
          jobsApi.list(params),
          reposApi.list(),
        ]);

        setAnalytics(analyticsRes);
        setJobs(jobsRes.jobs || []);
        setRepos(reposRes.repositories || []);
        setError('');
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [statusFilter, repoFilter, searchQuery]
  );

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  const hasActiveJobs = useMemo(
    () => jobs.some((job) => job.status === 'QUEUED' || job.status === 'PROCESSING'),
    [jobs]
  );

  useEffect(() => {
    const intervalMs = hasActiveJobs ? 2500 : 8000;
    const timer = setInterval(() => {
      if (!document.hidden) {
        fetchDashboardData(true);
      }
    }, intervalMs);

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        fetchDashboardData(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [hasActiveJobs, fetchDashboardData]);

  const kpis = analytics?.kpis || {
    connectedRepos: 0,
    totalCommitsAnalyzed: 0,
    avgDriftScore: 0,
    prsOpen: 0,
    prsMerged: 0,
    prsCreated: 0,
    skippedNoiseCount: 0,
  };

  const trendData = analytics?.recentTrend || [];
  const statusBreakdown = analytics?.statusBreakdown || {};
  const totalBreakdownJobs = Math.max(1, kpis.totalCommitsAnalyzed || 0);
  const noiseFilterRate =
    kpis.totalCommitsAnalyzed > 0
      ? Math.round((kpis.skippedNoiseCount / kpis.totalCommitsAnalyzed) * 100)
      : 0;

  const hasFilters = activeStatusFilter !== 'ALL' || Boolean(repoFilter) || Boolean(searchQuery.trim());
  const showOnboarding =
    !loading && !guideDismissed && (kpis.connectedRepos === 0 || kpis.prsCreated === 0);

  const handleDismissGuide = () => {
    setGuideDismissed(true);
    try {
      localStorage.setItem('docsync_guide_dismissed', 'true');
    } catch {
      // Ignore storage failures
    }
  };
  const latestReviewableJob = useMemo(
    () => jobs.find((j) => ['PR_OPEN', 'MERGED', 'COMPLETED', 'PR_CREATED'].includes(j.status)) || null,
    [jobs]
  );

  const handleCopySha = async (sha) => {
    try {
      await navigator.clipboard.writeText(sha);
      pushToast({
        variant: 'success',
        title: 'Commit SHA copied',
        description: sha.slice(0, 12),
      });
    } catch {
      pushToast({ variant: 'error', title: 'Clipboard copy failed' });
    }
  };

  const chartColors = {
    grid: isDark ? '#27272a' : '#e2e8f0',
    axis: isDark ? '#71717a' : '#94a3b8',
    tick: isDark ? '#a1a1aa' : '#64748b',
    stroke: isDark ? '#818cf8' : '#4f46e5',
    bar: isDark ? '#6366f1' : '#4f46e5',
    gradOpacity: isDark ? 0.35 : 0.22,
  };

  return (
    <div className="space-y-6 animate-fade-in-up">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              {user?.name ? (
                <>
                  Welcome back,{' '}
                  <span className="bg-gradient-to-r from-indigo-600 via-violet-600 to-sky-500 dark:from-indigo-400 dark:via-violet-400 dark:to-sky-400 bg-clip-text text-transparent font-bold">
                    {user.name}
                  </span>
                </>
              ) : (
                'Overview'
              )}
            </h1>
            {hasActiveJobs && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30">
                <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-ping" />
                Syncing Live
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500 dark:text-zinc-400 mt-1">
            Track documentation updates, review changes, and merge GitHub Pull Requests.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => fetchDashboardData(false)}
            disabled={refreshing}
            className="btn-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-[#111116] border border-slate-200 dark:border-zinc-800 hover:border-slate-300 dark:hover:border-zinc-700 text-xs font-medium text-slate-700 dark:text-zinc-300 shadow-sm transition-all"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <Link
            to="/repos"
            className="group btn-press inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-xs font-semibold text-white shadow-sm shadow-indigo-500/25 transition-all"
          >
            <Plus className="w-3.5 h-3.5 transition-transform duration-200 group-hover:rotate-90" />
            Connect Repository
          </Link>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Interactive Getting Started Checklist */}
      {showOnboarding && (
        <OnboardingGuide
          user={user}
          repos={repos}
          kpis={kpis}
          latestReviewableJob={latestReviewableJob}
          onCollapse={handleDismissGuide}
        />
      )}

      {/* KPI Cards */}
      {loading ? (
        <KpiSkeleton />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="surface-card rounded-2xl p-5 border-t-2 border-t-indigo-500 hover:-translate-y-0.5 transition-all">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                Connected Repos
              </span>
              <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 border border-indigo-100 dark:border-indigo-500/25 flex items-center justify-center">
                <FolderGit2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              </div>
            </div>
            <div className="mt-3 text-3xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {kpis.connectedRepos}
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-zinc-500">
              Repositories watched for doc updates
            </p>
          </div>

          <div className="surface-card rounded-2xl p-5 border-t-2 border-t-emerald-500 hover:-translate-y-0.5 transition-all">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                Commits Processed
              </span>
              <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-100 dark:border-emerald-500/25 flex items-center justify-center">
                <GitCommitHorizontal className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              </div>
            </div>
            <div className="mt-3 text-3xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {kpis.totalCommitsAnalyzed}
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-zinc-500">
              {kpis.skippedNoiseCount} noise filtered ({noiseFilterRate}%)
            </p>
          </div>

          <div className="surface-card rounded-2xl p-5 border-t-2 border-t-amber-500 hover:-translate-y-0.5 transition-all">
            <div className="flex items-center justify-between">
              <span
                title="How much your code changed compared to your docs"
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-zinc-400"
              >
                Avg Drift Score
                <HelpCircle className="w-3 h-3 opacity-70" />
              </span>
              <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-100 dark:border-amber-500/25 flex items-center justify-center">
                <Activity className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              </div>
            </div>
            <div className="mt-3 flex items-baseline gap-1.5">
              <span className="text-3xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
                {kpis.avgDriftScore}
              </span>
              <span className="text-sm font-mono text-slate-400 dark:text-zinc-500">/ 100</span>
            </div>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-zinc-500">
              How much code changed vs. docs
            </p>
            <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  kpis.avgDriftScore >= 65
                    ? 'bg-rose-500'
                    : kpis.avgDriftScore >= 30
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                }`}
                style={{ width: `${Math.min(100, Math.max(4, kpis.avgDriftScore))}%` }}
              />
            </div>
          </div>

          <div className="surface-card rounded-2xl p-5 border-t-2 border-t-violet-500 hover:-translate-y-0.5 transition-all">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
                GitHub Docs PRs
              </span>
              <div className="w-9 h-9 rounded-xl bg-violet-50 dark:bg-violet-500/15 border border-violet-100 dark:border-violet-500/25 flex items-center justify-center">
                <GitPullRequest className="w-4 h-4 text-violet-600 dark:text-violet-400" />
              </div>
            </div>
            <div className="mt-3 text-3xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {kpis.prsCreated}
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-zinc-500">
              {kpis.prsOpen || 0} open · {kpis.prsMerged || 0} merged
            </p>
          </div>
        </div>
      )}

      {/* Chart + Pipeline Breakdown */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="xl:col-span-2 surface-card rounded-2xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Documentation Drift Trend
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-500">
                Commit & bootstrap drift scores (0–100) across recent sync jobs
              </p>
            </div>
            <div className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-[#09090b] border border-slate-200 dark:border-zinc-800 p-1 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setChartType('area')}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition-all ${
                  chartType === 'area'
                    ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
                }`}
              >
                Area
              </button>
              <button
                type="button"
                onClick={() => setChartType('bar')}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition-all ${
                  chartType === 'bar'
                    ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
                }`}
              >
                Bar
              </button>
            </div>
          </div>

          {trendData.length === 0 ? (
            <div className="h-60 flex flex-col items-center justify-center text-center border border-dashed border-slate-200 dark:border-zinc-800 rounded-xl px-4 bg-slate-50/50 dark:bg-[#09090b]/40">
              <Activity className="w-6 h-6 text-indigo-500/70 dark:text-indigo-400/70 mb-2" />
              <p className="text-sm font-medium text-slate-700 dark:text-zinc-300">
                No drift data recorded yet
              </p>
              <p className="text-xs text-slate-500 dark:text-zinc-500 mt-1 max-w-sm">
                Connect a repository and generate initial documentation or push a commit to plot drift trends.
              </p>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                {chartType === 'area' ? (
                  <AreaChart data={trendData} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
                    <defs>
                      <linearGradient id="driftFill" x1="0" y1="0" x2="0" y2="1">
                        <stop
                          offset="5%"
                          stopColor={chartColors.stroke}
                          stopOpacity={chartColors.gradOpacity}
                        />
                        <stop offset="95%" stopColor={chartColors.stroke} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke={chartColors.grid} vertical={false} />
                    <XAxis
                      dataKey="label"
                      stroke={chartColors.axis}
                      tick={{ fill: chartColors.tick, fontSize: 11, fontFamily: 'JetBrains Mono' }}
                    />
                    <YAxis
                      domain={[0, 100]}
                      stroke={chartColors.axis}
                      tick={{ fill: chartColors.tick, fontSize: 11, fontFamily: 'JetBrains Mono' }}
                    />
                    <Tooltip content={<CustomChartTooltip />} />
                    <Area
                      type="monotone"
                      dataKey="driftScore"
                      stroke={chartColors.stroke}
                      strokeWidth={2.2}
                      fillOpacity={1}
                      fill="url(#driftFill)"
                    />
                  </AreaChart>
                ) : (
                  <BarChart data={trendData} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={chartColors.grid} vertical={false} />
                    <XAxis
                      dataKey="label"
                      stroke={chartColors.axis}
                      tick={{ fill: chartColors.tick, fontSize: 11, fontFamily: 'JetBrains Mono' }}
                    />
                    <YAxis
                      domain={[0, 100]}
                      stroke={chartColors.axis}
                      tick={{ fill: chartColors.tick, fontSize: 11, fontFamily: 'JetBrains Mono' }}
                    />
                    <Tooltip content={<CustomChartTooltip />} />
                    <Bar
                      dataKey="driftScore"
                      fill={chartColors.bar}
                      radius={[6, 6, 0, 0]}
                      maxBarSize={40}
                    />
                  </BarChart>
                )}
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Pipeline Status Breakdown */}
        <div className="surface-card rounded-2xl p-5 flex flex-col justify-between space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Pipeline Breakdown
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-500">
              Click any status to filter the feed below
            </p>
          </div>

          <div className="space-y-2.5 flex-1 flex flex-col justify-center">
            {BREAKDOWN_ITEMS.map((item) => {
              const count = statusBreakdown[item.key] || 0;
              const pct = kpis.totalCommitsAnalyzed
                ? Math.round((count / totalBreakdownJobs) * 100)
                : 0;
              const selected = statusFilter === item.key;

              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setStatusFilter(selected ? 'ALL' : item.key)}
                  className={`w-full text-left p-2.5 rounded-xl border transition-all ${
                    selected
                      ? 'bg-indigo-50/80 dark:bg-indigo-500/10 border-indigo-200 dark:border-indigo-500/30'
                      : 'bg-slate-50/70 dark:bg-[#09090b]/60 border-slate-200/70 dark:border-zinc-800/70 hover:border-slate-300 dark:hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="inline-flex items-center gap-2 font-medium text-slate-700 dark:text-zinc-300">
                      <span className={`w-2 h-2 rounded-full ${item.dot}`} />
                      {item.label}
                    </span>
                    <span className="font-mono tabular-nums text-slate-600 dark:text-zinc-400">
                      {count}{' '}
                      <span className="text-slate-400 dark:text-zinc-600 text-[11px]">
                        ({pct}%)
                      </span>
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-200/80 dark:bg-zinc-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${item.bar}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Recent Sync Activity Feed */}
      <div className="surface-card rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-slate-200/80 dark:border-zinc-800/80 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Recent Sync Activity
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-500">
                Open any job to inspect live GitHub diffs, preview HTML/PDF/Word formats, or squash-merge its PR.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search SHA, message, author..."
                  className="input-field pl-8 pr-8 py-1.5 text-xs sm:w-60"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:text-zinc-500 dark:hover:text-zinc-300"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <select
                value={repoFilter}
                onChange={(e) => setRepoFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#09090b] border border-slate-200 dark:border-zinc-800 text-xs text-slate-700 dark:text-zinc-200 focus:outline-none focus:border-indigo-500"
              >
                <option value="">All repositories</option>
                {repos.map((r) => (
                  <option key={r._id} value={r._id}>
                    {r.owner}/{r.repoName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Primary Actionable Segmented Control */}
            <div
              role="group"
              aria-label="Filter sync jobs by review state"
              className="inline-flex flex-wrap items-center rounded-xl bg-slate-100 dark:bg-[#09090b] border border-slate-200 dark:border-zinc-800 p-1"
            >
              {PRIMARY_SEGMENTS.map((seg) => {
                const count =
                  seg.key === 'ALL'
                    ? kpis.totalCommitsAnalyzed
                    : statusBreakdown[seg.key] || 0;
                const active = activeStatusFilter === seg.key;
                return (
                  <button
                    key={seg.key}
                    type="button"
                    onClick={() => setStatusFilter(seg.key)}
                    className={`btn-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                      active
                        ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
                    }`}
                  >
                    {seg.dot && <span className={`w-1.5 h-1.5 rounded-full ${seg.dot}`} />}
                    <span>{seg.label}</span>
                    <span
                      className={`font-mono text-[10px] px-1.5 py-0.5 rounded-md tabular-nums ${
                        active
                          ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300'
                          : 'bg-slate-200/70 text-slate-600 dark:bg-zinc-900 dark:text-zinc-400'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {SECONDARY_STATUS_FILTERS.map((st) => {
                const count = statusBreakdown[st] || 0;
                const active = activeStatusFilter === st;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(active ? 'ALL' : st)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-mono transition-all border ${
                      active
                        ? 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-600/20 dark:text-indigo-300 dark:border-indigo-500/40 font-semibold'
                        : 'bg-slate-50 dark:bg-[#09090b] text-slate-500 dark:text-zinc-400 border-slate-200 dark:border-zinc-800 hover:text-slate-900 dark:hover:text-zinc-200'
                    }`}
                  >
                    <span>{st}</span>
                    <span className="text-[10px] opacity-70">{count}</span>
                  </button>
                );
              })}

              {hasFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('ALL');
                    setRepoFilter('');
                    setSearchQuery('');
                  }}
                  className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline px-1.5"
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        </div>

        {loading ? (
          <div className="divide-y divide-slate-200/70 dark:divide-zinc-800/70">
            {[1, 2, 3].map((idx) => (
              <div key={idx} className="p-5 flex items-center justify-between gap-4 animate-pulse">
                <div className="space-y-2.5 flex-1">
                  <div className="flex gap-2">
                    <div className="h-5 w-24 rounded-full bg-slate-200 dark:bg-zinc-800" />
                    <div className="h-5 w-32 rounded bg-slate-200 dark:bg-zinc-800" />
                  </div>
                  <div className="h-4 w-2/3 rounded bg-slate-100 dark:bg-zinc-900" />
                </div>
                <div className="h-8 w-20 rounded-xl bg-slate-200 dark:bg-zinc-800" />
              </div>
            ))}
          </div>
        ) : jobs.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200/80 dark:border-indigo-500/20 flex items-center justify-center mx-auto">
              <FileCode2 className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-800 dark:text-zinc-200">
                {hasFilters ? 'No matching sync jobs' : 'No sync jobs yet'}
              </p>
              <p className="text-xs text-slate-500 dark:text-zinc-500 max-w-sm mx-auto">
                {hasFilters
                  ? 'Try adjusting your status filter, repository selection, or search query.'
                  : 'Connect a GitHub repository and generate initial documentation or push a commit to get started.'}
              </p>
            </div>
            {hasFilters ? (
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('ALL');
                  setRepoFilter('');
                  setSearchQuery('');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-700 text-xs font-medium text-slate-700 dark:text-zinc-200 transition-colors"
              >
                Clear filters
              </button>
            ) : (
              <Link
                to="/repos"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-xs font-medium text-white shadow-sm shadow-indigo-500/25 transition-all"
              >
                Go to Repositories
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-200/70 dark:divide-zinc-800/70">
            {jobs.map((job) => {
              const repoLabel = job.repoId
                ? `${job.repoId.owner}/${job.repoId.repoName}`
                : 'Repository';
              return (
                <div
                  key={job._id}
                  className="p-4 sm:px-5 hover:bg-slate-50/90 dark:hover:bg-zinc-900/40 transition-colors flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={job.status} />
                      <JobTypeBadge jobType={job.jobType} />
                      <span className="text-xs font-mono font-semibold text-slate-800 dark:text-zinc-200">
                        {repoLabel}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopySha(job.commitSha)}
                        title="Copy full commit SHA"
                        className="inline-flex items-center gap-1 text-xs font-mono px-2 py-0.5 rounded-md bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-400 hover:border-slate-300 dark:hover:border-zinc-700 transition-colors"
                      >
                        {job.commitSha.slice(0, 7)}
                        <Copy className="w-2.5 h-2.5 opacity-60" />
                      </button>
                      {job.isSimulation && (
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-500/10 dark:text-sky-300 dark:border-sky-500/20">
                          DEMO
                        </span>
                      )}
                      <span className="text-xs text-slate-500 dark:text-zinc-500">
                        by <span className="text-slate-700 dark:text-zinc-300 font-medium">{job.author}</span> ·{' '}
                        {formatRelativeTime(job.createdAt)}
                      </span>
                    </div>

                    <p className="text-sm font-medium text-slate-800 dark:text-zinc-200 truncate">
                      {job.commitMessage || 'Commit documentation check'}
                    </p>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-zinc-500">
                      <span className="inline-flex items-center gap-1">
                        <FileCode2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        {job.changedFiles?.length || 0} analyzed file(s)
                      </span>
                      {job.ignoredFiles?.length > 0 && (
                        <span className="inline-flex items-center gap-1">
                          <Filter className="w-3.5 h-3.5 text-slate-400 dark:text-zinc-500" />
                          {job.ignoredFiles.length} noise file(s) filtered
                        </span>
                      )}
                      {Array.isArray(job.assignedReviewers) &&
                        job.assignedReviewers.map((reviewer) => (
                          <span
                            key={reviewer}
                            title="Assigned GitHub PR reviewer"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-mono text-[11px] bg-indigo-50 text-indigo-700 border border-indigo-200/80 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30"
                          >
                            <UserCheck className="w-3 h-3" />@{reviewer}
                          </span>
                        ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    {['PR_OPEN', 'MERGED', 'COMPLETED', 'PR_CREATED'].includes(job.status) && (
                      <DriftScoreBadge score={job.driftScore} />
                    )}

                    {job.prUrl && (
                      <a
                        href={job.prUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-violet-50 dark:bg-violet-500/10 border border-violet-200 dark:border-violet-500/25 text-xs font-medium text-violet-700 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-500/20 transition-colors"
                      >
                        PR #{job.prNumber || ''}
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}

                    <Link
                      to={`/jobs/${job._id}`}
                      className="group btn-press inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 hover:bg-indigo-50 dark:hover:bg-zinc-800 border border-slate-200 dark:border-zinc-700/80 hover:border-indigo-200 dark:hover:border-indigo-500/40 text-xs font-medium text-slate-700 dark:text-zinc-200 shadow-sm transition-all"
                    >
                      Inspect
                      <ArrowUpRight className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
