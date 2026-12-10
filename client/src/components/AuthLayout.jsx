import { Eye, EyeOff, FileText, GitPullRequest } from 'lucide-react';
import { useState } from 'react';
import { ThemeToggle } from './ThemeToggle.jsx';
import { Brand } from './WorkspaceUI.jsx';

export function AuthLayout({ title, description, children, footer }) {
  return (
    <main className="auth-layout">
      <div className="auth-form-side">
        <header className="auth-header"><Brand subtitle="Documentation workspace" /><ThemeToggle compact /></header>
        <div className="auth-content">
          <h1>{title}</h1><p className="muted">{description}</p>
          {children}
          <p className="auth-footer">{footer}</p>
        </div>
      </div>
      <aside className="auth-example">
        <div className="auth-example-inner">
          <h2>Documentation changes you can review.</h2>
          <p>Connect a GitHub repository to turn meaningful code changes into documentation pull requests.</p>
          <div className="example-window" aria-label="Example documentation pull request">
            <div className="example-toolbar"><span><GitPullRequest size={17} /> Documentation update</span><span className="example-status">Needs review</span></div>
            <div className="example-file"><FileText size={15} /> documentations/PROJECT_DOCS.md</div>
            <div className="example-code">
              <div><span>18</span><span> ## Webhook events</span></div>
              <div className="example-removed"><span>19</span><span>− Accepts push events.</span></div>
              <div className="example-added"><span>19</span><span>+ Accepts push and pull request events.</span></div>
              <div className="example-added"><span>20</span><span>+ Deliveries are verified before processing.</span></div>
            </div>
            <div className="example-footer">Example pull request</div>
          </div>
        </div>
      </aside>
    </main>
  );
}

export function SecretInput({ label, ...props }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="secret-field">
      <input {...props} type={visible ? 'text' : 'password'} className={`input-field ${props.className || ''}`} spellCheck={false} autoCapitalize="none" />
      <button type="button" className="button button-icon button-plain" onClick={() => setVisible((value) => !value)} aria-label={`${visible ? 'Hide' : 'Show'} ${label}`}>
        {visible ? <EyeOff size={17} /> : <Eye size={17} />}
      </button>
    </div>
  );
}
