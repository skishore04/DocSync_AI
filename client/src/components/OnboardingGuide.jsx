import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, Check, X } from 'lucide-react';

export function OnboardingGuide({ user, repos, kpis, latestReviewableJob, onCollapse }) {
  const steps = [
    { label: 'Connect GitHub', done: Boolean(user?.hasGithubToken), to: '/settings#github' },
    { label: 'Add a repository', done: repos.length > 0, to: '/repos?connect=1' },
    { label: 'Review a sync', done: kpis.prsCreated > 0, to: latestReviewableJob ? `/jobs/${latestReviewableJob._id}` : '/how-to-use#review' },
  ];
  const next = steps.find((step) => !step.done);
  return (
    <section className="onboarding" aria-labelledby="onboarding-title">
      <span className="feature-icon"><BookOpen size={19} /></span>
      <div className="onboarding-content">
        <h2 id="onboarding-title">Set up your workspace</h2>
        <ol>
          {steps.map((step) => <li key={step.label}><Link to={step.to}>
            {step.done && <><Check size={14} /><span className="sr-only">Complete: </span></>}{step.label}
          </Link></li>)}
        </ol>
      </div>
      <div className="action-row">
        {next && <Link className="button" to={next.to}>Continue setup <ArrowRight size={15} /></Link>}
        <button type="button" className="button button-plain button-icon" aria-label="Dismiss setup checklist" onClick={onCollapse}><X size={17} /></button>
      </div>
    </section>
  );
}
