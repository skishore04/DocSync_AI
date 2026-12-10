import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { AuthLayout, SecretInput } from '../components/AuthLayout.jsx';
import { Notice } from '../components/WorkspaceUI.jsx';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError('');
    setSubmitting(true);
    try {
      await login({ email: form.get('email').trim(), password: form.get('password') });
      navigate('/', { replace: true });
    } catch (error) {
      setError(error.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout title="Sign in" description="Access your documentation workspace."
      footer={<>New to DocSync AI? <Link className="text-link" to="/register">Create an account</Link></>}>
      <form className="auth-form field-stack" onSubmit={submit}>
        {error && <Notice>{error}</Notice>}
        <label className="field">
          <span>Email address</span>
          <input className="input-field" name="email" type="email" autoComplete="email" placeholder="you@company.com" required />
        </label>
        <div className="field">
          <label htmlFor="login-password">Password</label>
          <SecretInput id="login-password" name="password" autoComplete="current-password" label="password" required />
        </div>
        <button className="button button-primary auth-submit" type="submit" disabled={submitting}>
          {submitting ? 'Signing in…' : 'Sign in'}{submitting ? <Loader2 size={16} className="animate-spin" /> : <ArrowRight size={16} />}
        </button>
      </form>
    </AuthLayout>
  );
}
