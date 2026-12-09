import { FileCode2, Filter, GitCommitHorizontal, GitMerge } from 'lucide-react';

const FLOW_STEPS = [
  {
    step: '01',
    title: 'Code Push',
    desc: 'Webhook push or repo scan',
    Icon: GitCommitHorizontal,
    accent:
      'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-500/15 border-indigo-200 dark:border-indigo-500/30',
  },
  {
    step: '02',
    title: 'Filter & Scrub',
    desc: 'Drops noise & masks secrets',
    Icon: Filter,
    accent:
      'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-500/30',
  },
  {
    step: '03',
    title: 'Update Docs PR',
    desc: 'Commits Markdown & HTML',
    Icon: FileCode2,
    accent:
      'text-violet-600 dark:text-violet-400 bg-violet-50 dark:bg-violet-500/15 border-violet-200 dark:border-violet-500/30',
  },
  {
    step: '04',
    title: 'Preview & Merge',
    desc: 'HTML, PDF, Word + merge PR',
    Icon: GitMerge,
    accent:
      'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30',
  },
];

export function WorkflowStrip({ compact = false, darkOnly = false, sidebar = false }) {
  if (sidebar) {
    return (
      <div className="rounded-xl bg-slate-50/90 dark:bg-zinc-900/60 border border-slate-200/80 dark:border-zinc-800/80 p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
            How It Works
          </span>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200/80 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/20">
            GitHub Sync
          </span>
        </div>

        <div className="space-y-2">
          {FLOW_STEPS.map((item, idx) => {
            const { Icon } = item;
            return (
              <div key={item.step} className="flex items-start gap-2">
                <div
                  className={`w-6 h-6 rounded-md border flex items-center justify-center shrink-0 mt-0.5 ${item.accent}`}
                >
                  <Icon className="w-3 h-3" />
                </div>
                <div className="min-w-0 leading-tight">
                  <div className="text-[11px] font-semibold text-slate-800 dark:text-zinc-200 truncate">
                    {idx + 1}. {item.title}
                  </div>
                  <div className="text-[10px] text-slate-500 dark:text-zinc-500 truncate">
                    {item.desc}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className={darkOnly ? 'grid grid-cols-2 sm:grid-cols-4 gap-2' : 'grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5'}>
      {FLOW_STEPS.map((item) => {
        const { Icon } = item;
        return (
          <div
            key={item.step}
            className={`rounded-xl border p-2.5 flex items-center gap-2.5 transition-colors ${
              darkOnly ? 'bg-zinc-900/90 border-zinc-800 text-zinc-200' : 'surface-subcard'
            }`}
          >
            <div
              className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${
                darkOnly ? 'bg-zinc-800 border-zinc-700 text-indigo-400' : item.accent
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0">
              <div
                className={`text-xs font-semibold truncate ${
                  darkOnly ? 'text-white' : 'text-slate-800 dark:text-zinc-100'
                }`}
              >
                {item.title}
              </div>
              {!compact && (
                <div
                  className={`text-[11px] truncate ${
                    darkOnly ? 'text-zinc-400' : 'text-slate-500 dark:text-zinc-400'
                  }`}
                >
                  {item.desc}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
