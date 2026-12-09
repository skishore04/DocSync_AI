import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  FolderGit2,
  GitMerge,
  Globe,
  KeyRound,
  LayoutDashboard,
  Lock,
  Printer,
  ShieldCheck,
  Webhook,
} from 'lucide-react';

const GUIDE_STEPS = [
  {
    id: 'token',
    step: '01',
    title: 'Add Your GitHub Token',
    shortDesc: 'Connect your GitHub account so DocSync can open Pull Requests',
    Icon: KeyRound,
    ctaLabel: 'Go to Settings',
    ctaTo: '/settings',
    color: {
      badge:
        'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30',
      ring: 'ring-indigo-500/30 border-indigo-300 dark:border-indigo-500/50',
      iconBg: 'bg-gradient-to-br from-indigo-500 to-indigo-600 text-white shadow-indigo-500/25',
      bar: 'from-indigo-500 to-violet-500',
    },
    headline: '1. Save your GitHub Personal Access Token in Settings',
    summary:
      'To read code updates and open documentation Pull Requests on your behalf, DocSync AI needs a GitHub Personal Access Token with repository access.',
    bullets: [
      'Open Settings from the left navigation bar',
      'Create a GitHub Personal Access Token (with repo access enabled) on GitHub',
      'Paste and save it under Developer Profile & GitHub Access — it is stored encrypted and never displayed again',
    ],
    checklistTitle: 'Quick Walkthrough',
    checklistItems: [
      { label: 'Where to click', value: 'Sidebar → Settings' },
      { label: 'Required permission', value: 'repo (read files & open Pull Requests)' },
      { label: 'Optional step', value: 'You can customize your AI model and API key in Settings' },
    ],
  },
  {
    id: 'repo',
    step: '02',
    title: 'Connect a Repository',
    shortDesc: 'Register your repository and generate initial documentation',
    Icon: FolderGit2,
    ctaLabel: 'Go to Repositories',
    ctaTo: '/repos',
    color: {
      badge:
        'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30',
      ring: 'ring-sky-500/30 border-sky-300 dark:border-sky-500/50',
      iconBg: 'bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow-sky-500/25',
      bar: 'from-sky-500 to-indigo-500',
    },
    headline: '2. Add your GitHub repository to start tracking documentation',
    summary:
      'Go to the Repositories page and add your project by entering the owner and repository name—or simply paste the full GitHub URL. If your project does not have documentation yet, DocSync AI creates a Pull Request with a complete starter guide.',
    bullets: [
      'Open Repositories and fill in the Add a GitHub Repository box at the top',
      'Set your main branch (usually main) and target doc file path (documentations/PROJECT_DOCS.md)',
      'Click Connect Repository — you can also click Generate Full Repo Docs anytime to build fresh docs from your project files',
    ],
    checklistTitle: 'What Happens Next',
    checklistItems: [
      { label: 'Unique credentials', value: 'DocSync creates a dedicated Webhook URL & Secret for your repo' },
      { label: 'Initial docs PR', value: 'Creates PROJECT_DOCS.md & PROJECT_DOCS.html if missing' },
      { label: 'Safe & private', value: 'Your source code is never kept in our storage' },
    ],
  },
  {
    id: 'webhook',
    step: '03',
    title: 'Enable Automatic Push Sync',
    shortDesc: 'Paste the webhook into GitHub so docs update on every push',
    Icon: Webhook,
    ctaLabel: 'Copy Webhook from Repositories',
    ctaTo: '/repos',
    color: {
      badge:
        'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
      ring: 'ring-amber-500/30 border-amber-300 dark:border-amber-500/50',
      iconBg: 'bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-amber-500/25',
      bar: 'from-amber-500 to-orange-500',
    },
    headline: '3. Connect your GitHub webhook once for hands-free updates',
    summary:
      'Each connected repository card provides a Webhook URL and a Webhook Secret. Add those two values inside your GitHub repository settings so GitHub automatically notifies DocSync AI whenever you push code.',
    bullets: [
      'On your repository card in DocSync, click Copy on the Payload Webhook URL and Reveal + Copy on the Webhook Secret',
      'In GitHub, open your repository → Settings → Webhooks → Add webhook',
      'Paste the URL and Secret, keep "Just the push event" selected, and click Add webhook',
    ],
    checklistTitle: 'Smart Filtering Included',
    checklistItems: [
      { label: 'Noise skipped', value: 'Formatting-only, CSS, image, or test edits are skipped cleanly' },
      { label: 'Secrets protected', value: 'API keys and passwords in diffs are masked automatically' },
      { label: 'No infinite loops', value: 'Changes inside documentations/ never trigger duplicate syncs' },
    ],
  },
  {
    id: 'review',
    step: '04',
    title: 'Review, Export & Merge PR',
    shortDesc: 'Preview changes in 4 formats, edit inline, and merge to main',
    Icon: GitMerge,
    ctaLabel: 'Open Overview',
    ctaTo: '/',
    color: {
      badge:
        'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
      ring: 'ring-emerald-500/30 border-emerald-300 dark:border-emerald-500/50',
      iconBg: 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-emerald-500/25',
      bar: 'from-emerald-500 to-teal-500',
    },
    headline: '4. Inspect the Pull Request, download exports, and merge in one click',
    summary:
      'When a code push updates your docs, a new Pull Request appears in Overview. Click Inspect to compare changes side by side, make edits directly, preview how your documentation looks in HTML, PDF, or Word, and merge it straight into GitHub.',
    bullets: [
      'Go to Overview and click Inspect on any job with status PR_OPEN',
      'Use the tabs to check Git Diff, Edit Markdown, HTML View, PDF View, or Word (.docx) View',
      'Download a local HTML, PDF, or Word copy if needed, or click Approve & Merge PR to update your GitHub branch',
    ],
    checklistTitle: 'Available Actions in Studio',
    checklistItems: [
      { label: 'Inline editing', value: 'Save Markdown changes directly to your open PR branch' },
      { label: 'One-click exports', value: 'Download .html, print-ready .pdf, or .docx files anytime' },
      { label: 'Instant merge', value: 'Merge the Pull Request cleanly without leaving DocSync AI' },
    ],
  },
];

export function HowItWorksPage() {
  const [activeId, setActiveId] = useState('token');
  const activeStep = GUIDE_STEPS.find((s) => s.id === activeId) || GUIDE_STEPS[0];
  const ActiveIcon = activeStep.Icon;

  return (
    <div className="space-y-6 animate-fade-in-up">
      {/* Header without badge */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            How to Use DocSync AI
          </h1>
          <p className="text-sm text-slate-500 dark:text-zinc-400 mt-1">
            Follow these 4 steps to connect your GitHub repository, automate documentation Pull Requests, and export polished docs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link
            to="/settings"
            className="btn-press inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-[#111116] border border-slate-200 dark:border-zinc-800 hover:border-slate-300 dark:hover:border-zinc-700 text-xs font-medium text-slate-700 dark:text-zinc-200 shadow-sm transition-all"
          >
            <KeyRound className="w-3.5 h-3.5 text-indigo-500" />
            Settings
          </Link>
          <Link
            to="/repos"
            className="btn-press inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-xs font-semibold text-white shadow-sm shadow-indigo-500/25 transition-all"
          >
            <FolderGit2 className="w-3.5 h-3.5" />
            Connect Repository
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* Interactive 4-Step Guide Selector */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {GUIDE_STEPS.map((item, idx) => {
          const { Icon } = item;
          const isActive = item.id === activeStep.id;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveId(item.id)}
              style={{ animationDelay: `${idx * 45}ms` }}
              className={`group text-left rounded-2xl p-4 border transition-all duration-200 animate-fade-in-up btn-press relative overflow-hidden ${
                isActive
                  ? `bg-white dark:bg-[#14141b] shadow-lg ${item.color.ring} ring-2 -translate-y-0.5`
                  : 'surface-card hover:-translate-y-0.5 hover:border-slate-300 dark:hover:border-zinc-700'
              }`}
            >
              <div
                className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${item.color.bar} transition-opacity ${
                  isActive ? 'opacity-100' : 'opacity-40 group-hover:opacity-80'
                }`}
              />
              <div className="flex items-center justify-between mb-3 pt-0.5">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shadow-md transition-transform group-hover:scale-105 ${item.color.iconBg}`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <span className="font-mono text-[11px] font-semibold text-slate-400 dark:text-zinc-500">
                  STEP {item.step}
                </span>
              </div>
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                {item.title}
              </div>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1 leading-relaxed">
                {item.shortDesc}
              </p>
            </button>
          );
        })}
      </div>

      {/* Step Instructions Panel */}
      <div
        key={activeStep.id}
        className="surface-card rounded-2xl p-6 sm:p-7 grid grid-cols-1 lg:grid-cols-5 gap-6 animate-scale-in"
      >
        <div className="lg:col-span-3 space-y-4">
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shadow-md ${activeStep.color.iconBg}`}
            >
              <ActiveIcon className="w-5 h-5" />
            </div>
            <div>
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold border ${activeStep.color.badge}`}
              >
                STEP {activeStep.step} OF 04
              </span>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white mt-1">
                {activeStep.title}
              </h2>
            </div>
          </div>

          <p className="text-sm font-medium text-slate-800 dark:text-zinc-200">
            {activeStep.headline}
          </p>

          <p className="text-sm text-slate-600 dark:text-zinc-400 leading-relaxed">
            {activeStep.summary}
          </p>

          <ul className="space-y-2.5 pt-1">
            {activeStep.bullets.map((bullet) => (
              <li
                key={bullet}
                className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-700 dark:text-zinc-300"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                <span>{bullet}</span>
              </li>
            ))}
          </ul>

          <div className="pt-2">
            <Link
              to={activeStep.ctaTo}
              className="btn-press inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-xs font-semibold text-white shadow-sm shadow-indigo-500/20 transition-all"
            >
              {activeStep.ctaLabel}
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        <div className="lg:col-span-2 flex flex-col justify-between gap-4">
          <div className="surface-subcard rounded-2xl p-5 space-y-3.5">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
              {activeStep.checklistTitle}
            </div>
            <div className="space-y-3">
              {activeStep.checklistItems.map((item) => (
                <div
                  key={item.label}
                  className="p-3 rounded-xl bg-white dark:bg-[#111116] border border-slate-200/80 dark:border-zinc-800 space-y-1"
                >
                  <div className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400">
                    {item.label}
                  </div>
                  <div className="text-xs text-slate-700 dark:text-zinc-300 leading-relaxed">
                    {item.value}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 px-1">
            <span className="text-xs text-slate-500 dark:text-zinc-400">
              Step {activeStep.step} of 04
            </span>
            <button
              type="button"
              onClick={() => {
                const idx = GUIDE_STEPS.findIndex((s) => s.id === activeStep.id);
                setActiveId(GUIDE_STEPS[(idx + 1) % GUIDE_STEPS.length].id);
              }}
              className="btn-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs font-medium text-slate-700 dark:text-zinc-200 hover:border-indigo-300 dark:hover:border-indigo-500/50 transition-colors"
            >
              Next step
              <ArrowRight className="w-3.5 h-3.5 text-indigo-500" />
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Helpful Highlights */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="surface-card rounded-2xl p-5 space-y-2.5 interactive-lift">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/25 flex items-center justify-center">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Your Code Stays Yours
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-zinc-400 leading-relaxed">
            Documentation is stored directly inside your GitHub repository&apos;s{' '}
            <span className="font-mono text-indigo-600 dark:text-indigo-400">documentations/</span> folder. Your source code is never kept on our servers.
          </p>
        </div>

        <div className="surface-card rounded-2xl p-5 space-y-2.5 interactive-lift">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 border border-indigo-200 dark:border-indigo-500/25 flex items-center justify-center">
              <Lock className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            </div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Automatic Secret Safety
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-zinc-400 leading-relaxed">
            Access tokens are stored encrypted, and accidental API keys or credentials inside code diffs are masked automatically before documentation is generated.
          </p>
        </div>

        <div className="surface-card rounded-2xl p-5 space-y-2.5 interactive-lift">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-violet-50 dark:bg-violet-500/15 border border-violet-200 dark:border-violet-500/25 flex items-center justify-center">
              <FileText className="w-4 h-4 text-violet-600 dark:text-violet-400" />
            </div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Preview &amp; Download Formats
            </h3>
          </div>
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-[11px] font-mono">
              <Globe className="w-3 h-3" /> HTML
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 text-[11px] font-mono">
              <Printer className="w-3 h-3" /> PDF
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-50 dark:bg-sky-500/10 text-sky-700 dark:text-sky-300 text-[11px] font-mono">
              <FileSpreadsheet className="w-3 h-3" /> Word .docx
            </span>
            <Link
              to="/"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 text-[11px] font-mono hover:underline"
            >
              <LayoutDashboard className="w-3 h-3" /> Studio
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
