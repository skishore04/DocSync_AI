import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, ChevronDown, Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { AuthLayout, SecretInput } from '../components/AuthLayout.jsx';
import { Notice } from '../components/WorkspaceUI.jsx';

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    form.name = form.name.trim();
    form.email = form.email.trim();
    if (form.name.length < 2) {
      setError('Enter a name with at least 2 characters.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      await register(form);
      navigate('/', { replace: true });
    } catch (error) {
      setError(error.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout title="Create your account" description="Set up your workspace for documentation reviews."
      footer={<>Already have an account? <Link className="text-link" to="/login">Sign in</Link></>}>
      <form className="auth-form field-stack" onSubmit={submit}>
        {error && <Notice>{error}</Notice>}
        <label className="field">
          <span>Full name</span>
          <input className="input-field" name="name" autoComplete="name" placeholder="Alex Rivera" required minLength={2} maxLength={100} />
        </label>
        <label className="field">
          <span>Email address</span>
          <input className="input-field" name="email" type="email" autoComplete="email" placeholder="you@company.com" required />
        </label>
        <div className="field">
          <label htmlFor="register-password">Password</label>
          <SecretInput id="register-password" name="password" autoComplete="new-password" label="password" minLength={6} maxLength={128} aria-describedby="register-password-help" required />
          <small id="register-password-help">Use at least 6 characters.</small>
        </div>
        <details className="form-disclosure">
          <summary><ChevronDown size={16} /> GitHub credentials <span className="muted">Optional</span></summary>
          <div className="field-stack">
            <label className="field">
              <span>GitHub username</span>
              <input className="input-field" name="githubUsername" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={80} />
            </label>
            <div className="field">
              <label htmlFor="register-token">Personal access token</label>
              <SecretInput id="register-token" name="githubAccessToken" autoComplete="off" label="GitHub token" maxLength={500} aria-describedby="register-token-help" />
              <small id="register-token-help">Use a token with repository access. You can add or replace it later in Settings.</small>
            </div>
          </div>
        </details>
        <button className="button button-primary auth-submit" type="submit" disabled={submitting}>
          {submitting ? 'Creating account…' : 'Create account'}{submitting ? <Loader2 size={16} className="animate-spin" /> : <ArrowRight size={16} />}
        </button>
      </form>
    </AuthLayout>
  );
}
