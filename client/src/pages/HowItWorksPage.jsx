import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, ArrowRight, FolderGit2, GitPullRequest, KeyRound, Webhook } from 'lucide-react';
import { PageHeader } from '../components/WorkspaceUI.jsx';

const STEPS = [
  {
    id: 'token', title: 'Connect your GitHub account', Icon: KeyRound,
    description: 'A GitHub personal access token lets DocSync read repository files and open documentation pull requests on your behalf.',
    tasks: [
      'Create a personal access token in GitHub with access to the repositories you want to use.',
      'Open Settings → GitHub access, enter your token, and save it. DocSync encrypts the token before storing it.',
    ],
    action: 'Open GitHub settings in DocSync', to: '/settings#github',
  },
  {
    id: 'repo', title: 'Add a repository', Icon: FolderGit2,
    description: 'Connect the project you want DocSync to track.',
    tasks: [
      'Choose Connect repository and paste a GitHub URL or enter owner/repository.',
      'Set the default branch and documentation path if your project uses different defaults.',
      'DocSync can generate detailed documentation explaining what the project does, how it is built, and how it works. Select Generate docs to create it or propose a new version.',
    ],
    action: 'Connect repository', to: '/repos?connect=1',
  },
  {
    id: 'webhook', title: 'Enable automatic sync', Icon: Webhook,
    description: 'A GitHub webhook tells DocSync when a push changes your project.',
    tasks: [
      'In Repositories, open Manage and copy the payload URL and webhook secret.',
      'In GitHub, open the repository’s Settings → Webhooks → Add webhook. Paste both values into the matching fields.',
      'Select Just the push event, keep the webhook active, and save it. GitHub must be able to reach the payload URL over the internet.',
    ],
    action: 'Manage repository webhooks', to: '/repos',
  },
  {
    id: 'review', title: 'Review documentation changes', Icon: GitPullRequest,
    description: 'DocSync opens a pull request when it finds a meaningful documentation update.',
    tasks: [
      'In Overview, filter Sync activity to Needs review and open a job.',
      'Compare the Git diff, adjust the proposed Markdown, or preview the document as HTML, PDF, or Word.',
      'Download a copy or merge the pull request into the default branch from the review screen.',
    ],
    action: 'View jobs needing review', to: '/?status=PR_OPEN#sync-activity',
  },
];

export function HowItWorksPage() {
  const { hash } = useLocation();
  const current = Math.max(0, STEPS.findIndex(({ id }) => `#${id}` === hash));
  const { Icon, title, description, tasks, action, to } = STEPS[current];
  return (
    <div className="page-stack">
      <PageHeader title="Setup guide" description="From connecting GitHub to reviewing your first documentation update." />
      <div className="guide-layout">
        <nav className="surface guide-nav" aria-label="Setup steps">
          {STEPS.map(({ id, title }, index) => (
            <Link key={id} className="guide-step" to={`#${id}`} aria-current={current === index ? 'step' : undefined}>
              <span>{index + 1}</span>{title}
            </Link>
          ))}
        </nav>
        <section className="surface guide-content" aria-labelledby="guide-title">
          <span className="feature-icon"><Icon size={21} /></span>
          <div className="guide-title">
            <h2 id="guide-title">{title}</h2>
            <p>{description}</p>
          </div>
          <ol className="instruction-list">
            {tasks.map((task) => <li key={task}>{task}</li>)}
          </ol>
          <Link className="button button-primary" to={to}>{action}<ArrowRight size={16} /></Link>
          <div className="guide-pagination">
            {current > 0 && <Link className="button button-plain" to={`#${STEPS[current - 1].id}`}><ArrowLeft size={16} />Previous</Link>}
            {current < STEPS.length - 1 && <Link className="button" to={`#${STEPS[current + 1].id}`}>Next step<ArrowRight size={16} /></Link>}
          </div>
        </section>
      </div>
    </div>
  );
}
