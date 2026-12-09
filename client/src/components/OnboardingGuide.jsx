import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronUp,
  Circle,
  FolderGit2,
  GitMerge,
  KeyRound,
  Rocket,
} from 'lucide-react';

export function OnboardingGuide({
  user,
  repos = [],
  kpis = {},
  latestReviewableJob = null,
  onCollapse,
}) {
  const step1Done = Boolean(user?.hasGithubToken);
  const step2Done = repos.length > 0 || (kpis.connectedRepos || 0) > 0;
  const step3Done = (kpis.totalCommitsAnalyzed || 0) > 0;
  const step4Done = (kpis.prsMerged || 0) > 0;
  const step4Ready = (kpis.prsOpen || 0) > 0 && !step4Done;

  const completedCount = [step1Done, step2Done, step3Done, step4Done].filter(Boolean).length;

  const steps = [
    {
      num: '1',
      title: 'Save your GitHub Token',
      desc: 'Add a GitHub Personal Access Token (repo scope) so DocSync can read changes and open Pull Requests.',
      done: step1Done,
      to: '/settings',
      cta: step1Done ? 'Token Saved' : 'Go to Settings',
      Icon: KeyRound,
      accent: 'text-indigo-600 dark:text-indigo-400',
    },
    {
      num: '2',
      title: 'Connect a Repository',
      desc: 'Add owner/repo to generate your webhook secret and target documentations/PROJECT_DOCS.md.',
      done: step2Done,
      to: '/repos',
      cta: step2Done ? 'Repo Connected' : 'Connect Repo',
      Icon: FolderGit2,
      accent: 'text-sky-600 dark:text-sky-400',
    },
    {
      num: '3',
      title: 'Generate Docs or Push Code',
      desc: 'Run Generate Full Repo Docs or push a commit to GitHub to open a documentation PR.',
      done: step3Done,
      to: '/repos',
      cta: step3Done ? 'Sync Triggered' : 'Open Repositories',
      Icon: BookOpen,
      accent: 'text-violet-600 dark:text-violet-400',
    },
    {
      num: '4',
      title: 'Preview & Merge PR',
      desc: 'Review live diffs, preview HTML, PDF, or Word (.docx), and squash-merge into your base branch.',
      done: step4Done,
      ready: step4Ready,
      to: latestReviewableJob ? `/jobs/${latestReviewableJob._id}` : '/repos',
      cta: step4Done ? 'PR Merged' : latestReviewableJob ? 'Open Studio' : 'View Jobs',
      Icon: GitMerge,
      accent: 'text-emerald-600 dark:text-emerald-400',
    },
  ];

  return (
    <div className="surface-card rounded-2xl p-5 sm:p-6 space-y-4 border-indigo-200/80 dark:border-indigo-500/25">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-md shadow-indigo-500/20">
            <Rocket className="w-4 h-4 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Getting Started Checklist
              </h2>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30">
                {completedCount}/4 Complete
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Complete these 4 setup steps to connect a repository and merge your first documentation PR.
            </p>
          </div>
        </div>

        {onCollapse && (
          <button
            type="button"
            onClick={onCollapse}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-900 transition-colors"
          >
            <span>Hide Guide</span>
            <ChevronUp className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
        <div
          className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-violet-500 to-emerald-500 transition-all duration-500"
          style={{ width: `${Math.max(6, (completedCount / 4) * 100)}%` }}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {steps.map((step) => {
          const { Icon } = step;
          return (
            <Link
              key={step.num}
              to={step.to}
              className={`group rounded-xl p-4 border flex flex-col justify-between gap-3 transition-all ${
                step.done
                  ? 'bg-emerald-50/60 dark:bg-emerald-500/5 border-emerald-200/80 dark:border-emerald-500/25'
                  : step.ready
                    ? 'bg-indigo-50/70 dark:bg-indigo-500/10 border-indigo-200 dark:border-indigo-500/30 shadow-sm'
                    : 'surface-subcard hover:border-indigo-300 dark:hover:border-indigo-500/40'
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-mono font-semibold text-slate-500 dark:text-zinc-400">
                    <Icon className={`w-3.5 h-3.5 ${step.accent}`} />
                    Step {step.num}
                  </span>
                  {step.done ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Circle className="w-4 h-4 text-slate-300 dark:text-zinc-700" />
                  )}
                </div>
                <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                  {step.title}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed">
                  {step.desc}
                </p>
              </div>

              <span
                className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                  step.done
                    ? 'text-emerald-700 dark:text-emerald-300'
                    : 'text-indigo-600 dark:text-indigo-400 group-hover:translate-x-0.5 transition-transform'
                }`}
              >
                {step.cta}
                <ArrowRight className="w-3 h-3" />
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
