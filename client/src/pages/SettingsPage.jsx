import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Cpu, Github, Loader2, Moon, Pencil, RotateCcw, Sun, Trash2, UserRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { healthApi } from '../api/client.js';
import { SecretInput } from '../components/AuthLayout.jsx';
import { Dialog, Notice, PageHeader } from '../components/WorkspaceUI.jsx';

function SettingsSection({ id, title, description, icon: Icon, children }) {
  return (
    <section id={id} className="settings-section" aria-labelledby={`${id}-title`}>
      <div className="settings-heading">
        <span className="feature-icon"><Icon size={18} /></span>
        <h2 id={`${id}-title`}>{title}</h2>
        <p className="muted">{description}</p>
      </div>
      <div className="surface settings-card">{children}</div>
    </section>
  );
}

export function SettingsPage() {
  const { user, updateProfile } = useAuth();
  const { theme, setTheme } = useTheme();
  const { pushToast } = useToast();
  const { hash } = useLocation();
  const [name, setName] = useState(user?.name || '');
  const [githubUsername, setGithubUsername] = useState(user?.githubUsername || '');
  const [githubToken, setGithubToken] = useState('');
  const [editingAi, setEditingAi] = useState(false);
  const [aiModel, setAiModel] = useState('');
  const [aiKey, setAiKey] = useState('');
  const [defaultAiReady, setDefaultAiReady] = useState(null);
  const [busy, setBusy] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [confirmation, setConfirmation] = useState('');

  const customModel = user?.openaiModel || user?.geminiModel || '';
  const hasCustomKey = Boolean(user?.hasGeminiApiKey || user?.hasOpenaiApiKey);
  const hasCustomOverride = Boolean(customModel || hasCustomKey);

  useEffect(() => {
    let active = true;
    healthApi.check().then((response) => {
      if (active) setDefaultAiReady(Boolean(response?.ai?.geminiConfigured || response?.ai?.openaiConfigured));
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!hash) return;
    const frame = requestAnimationFrame(() => document.getElementById(hash.slice(1))?.scrollIntoView());
    return () => cancelAnimationFrame(frame);
  }, [hash]);

  async function save(section, payload, message, onSuccess) {
    setBusy(section);
    setFeedback(null);
    try {
      await updateProfile(payload);
      onSuccess?.();
      pushToast({ title: message, variant: 'success' });
    } catch (error) {
      setFeedback({ section, message: error.message });
    } finally {
      setBusy('');
    }
  }

  function saveProfile(event) {
    event.preventDefault();
    if (name.trim().length < 2) {
      setFeedback({ section: 'profile', message: 'Enter a display name with at least 2 characters.' });
      return;
    }
    save('profile', { name }, 'Profile saved');
  }

  function saveGithub(event) {
    event.preventDefault();
    const token = githubToken.trim();
    save('github', { githubUsername, ...(token ? { githubAccessToken: token } : {}) }, 'GitHub settings saved', () => setGithubToken(''));
  }

  function saveAi(event) {
    event.preventDefault();
    const model = aiModel.trim();
    const key = aiKey.trim();
    const existingIsSecondary = Boolean(user?.hasOpenaiApiKey || user?.openaiModel) &&
      !Boolean(user?.hasGeminiApiKey || user?.geminiModel);
    const useSecondary = key ? key.startsWith('sk-') : /^(gpt-|o[134](-|$)|chatgpt)/i.test(model) || (!model && existingIsSecondary);
    const payload = useSecondary
      ? { openaiModel: model, geminiModel: '', ...(key ? { openaiApiKey: key, clearGeminiApiKey: true } : {}) }
      : { geminiModel: model, openaiModel: '', ...(key ? { geminiApiKey: key, clearOpenaiApiKey: true } : {}) };

    save('ai', payload, 'AI settings saved', () => { setAiKey(''); setEditingAi(false); });
  }

  function confirm() {
    if (confirmation === 'remove-token') {
      save(confirmation, { clearGithubToken: true }, 'GitHub token removed', () => { setGithubToken(''); setConfirmation(''); });
    } else {
      save(confirmation, { geminiModel: '', openaiModel: '', clearGeminiApiKey: true, clearOpenaiApiKey: true }, 'Workspace AI defaults restored', () => {
        setAiKey(''); setEditingAi(false); setConfirmation('');
      });
    }
  }

  const removeToken = confirmation === 'remove-token';
  const aiKeyStatus = hasCustomKey ? 'Custom key saved' : defaultAiReady === null ? 'Workspace availability unknown' : defaultAiReady ? 'Workspace key configured' : 'No key configured';

  return (
    <div className="page-stack">
      <PageHeader title="Settings" description="Manage your profile, GitHub access, AI preferences, and appearance." />
      <SettingsSection id="profile" title="Profile" description="Update how your name appears in DocSync." icon={UserRound}>
        <form className="field-stack" onSubmit={saveProfile}>
          {feedback?.section === 'profile' && <Notice>{feedback.message}</Notice>}
          <div className="field-grid">
            <label className="field"><span>Display name</span><input className="input-field" autoComplete="name" required minLength={2} maxLength={100} value={name} onChange={(event) => setName(event.target.value)} /></label>
            <label className="field"><span>Email address</span><input className="input-field" type="email" readOnly value={user?.email || ''} /></label>
          </div>
          <div className="form-actions"><button type="submit" className="button button-primary" disabled={Boolean(busy)}>{busy === 'profile' ? 'Saving…' : 'Save profile'}</button></div>
        </form>
      </SettingsSection>

      <SettingsSection id="github" title="GitHub access" description="Authorize DocSync to read repository files and manage documentation pull requests." icon={Github}>
        <form className="field-stack" onSubmit={saveGithub}>
          <span className={`badge w-fit tone-${user?.hasGithubToken ? 'accent' : 'neutral'}`}><span className="status-dot" />{user?.hasGithubToken ? 'Token saved' : 'No token saved'}</span>
          {feedback?.section === 'github' && <Notice>{feedback.message}</Notice>}
          <label className="field"><span>GitHub username</span><input className="input-field" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={80} placeholder="octocat" value={githubUsername} onChange={(event) => setGithubUsername(event.target.value)} /></label>
          <div className="field">
            <label htmlFor="settings-github-token">{user?.hasGithubToken ? 'Replace personal access token' : 'Personal access token'}</label>
            <SecretInput id="settings-github-token" key={String(user?.hasGithubToken)} label="GitHub token" autoComplete="off" maxLength={500} value={githubToken} onChange={(event) => setGithubToken(event.target.value)} aria-describedby="settings-token-help" />
            <small id="settings-token-help">{user?.hasGithubToken ? 'Leave blank to keep the saved token.' : 'Use a GitHub token with repository access. It is stored encrypted.'}</small>
          </div>
          <div className="form-actions">
            {user?.hasGithubToken && <button type="button" className="button button-plain danger-text" disabled={Boolean(busy)} onClick={() => { setFeedback(null); setConfirmation('remove-token'); }}><Trash2 size={15} />Remove token</button>}
            <button type="submit" className="button button-primary" disabled={Boolean(busy)}>{busy === 'github' ? 'Saving…' : 'Save GitHub settings'}</button>
          </div>
        </form>
      </SettingsSection>

      <SettingsSection id="ai" title="AI model" description="Use the workspace defaults or provide your own model and API key." icon={Cpu}>
        {editingAi ? (
          <form className="field-stack" onSubmit={saveAi}>
            {feedback?.section === 'ai' && <Notice>{feedback.message}</Notice>}
            <label className="field"><span>Model name</span><input className="input-field font-mono" maxLength={100} value={aiModel} onChange={(event) => setAiModel(event.target.value)} placeholder="Workspace default" /></label>
            <div className="field">
              <label htmlFor="settings-ai-key">API key</label>
              <SecretInput id="settings-ai-key" label="API key" autoComplete="off" maxLength={500} value={aiKey} onChange={(event) => setAiKey(event.target.value)} aria-describedby="settings-ai-key-help" />
              <small id="settings-ai-key-help">Leave blank to keep the active key. Custom keys are stored encrypted.</small>
            </div>
            <div className="form-actions">
              {hasCustomOverride && <button type="button" className="button button-plain" disabled={Boolean(busy)} onClick={() => { setFeedback(null); setConfirmation('reset-ai'); }}><RotateCcw size={15} />Restore defaults</button>}
              <button type="button" className="button" disabled={Boolean(busy)} onClick={() => { setEditingAi(false); setAiKey(''); setFeedback(null); }}>Cancel</button>
              <button type="submit" className="button button-primary" disabled={Boolean(busy)}>{busy === 'ai' ? 'Saving…' : 'Save AI settings'}</button>
            </div>
          </form>
        ) : (
          <>
            <dl className="settings-data">
              <div><dt>Model</dt><dd>{customModel || 'Workspace default'}</dd></div>
              <div><dt>API key</dt><dd>{aiKeyStatus}</dd></div>
            </dl>
            <div className="form-actions">
              <button type="button" className="button" onClick={() => { setAiModel(customModel); setAiKey(''); setEditingAi(true); }}><Pencil size={15} />Edit AI settings</button>
            </div>
          </>
        )}
      </SettingsSection>

      <SettingsSection id="appearance" title="Appearance" description="Choose the theme for this browser." icon={Sun}>
        <div className="theme-choices" role="group" aria-label="Appearance theme">
          {[{ key: 'light', Icon: Sun, title: 'Light' }, { key: 'dark', Icon: Moon, title: 'Dark' }].map(({ key, Icon, title }) => (
            <button type="button" className="theme-choice" key={key} aria-pressed={theme === key} onClick={() => setTheme(key)}>
              <span className={`theme-sample theme-sample-${key}`} aria-hidden="true"><span /><span><i /><i /></span></span>
              <span><Icon size={16} />{title}{theme === key && <small>Selected</small>}</span>
            </button>
          ))}
        </div>
      </SettingsSection>

      {confirmation && (
        <Dialog title={removeToken ? 'Remove the GitHub token?' : 'Restore workspace AI defaults?'} onClose={() => { setConfirmation(''); setFeedback(null); }} busy={busy === confirmation}>
          <div className="dialog-body field-stack">
            <p className="muted">{removeToken ? 'DocSync needs a token to read private repositories and manage pull requests on your behalf.' : 'This removes your saved model override and encrypted API keys.'}</p>
            {feedback?.section === confirmation && <Notice>{feedback.message}</Notice>}
            <div className="dialog-actions">
              <button type="button" className="button" autoFocus onClick={() => { setConfirmation(''); setFeedback(null); }} disabled={Boolean(busy)}>Cancel</button>
              <button type="button" className="button button-danger" disabled={Boolean(busy)} onClick={confirm}>{busy === confirmation && <Loader2 size={16} className="animate-spin" />}{removeToken ? 'Remove token' : 'Restore defaults'}</button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}
