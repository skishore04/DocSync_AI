import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Moon,
  Palette,
  Pencil,
  RotateCcw,
  Save,
  Shield,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { healthApi } from '../api/client.js';

export function SettingsPage() {
  const { user, updateProfile } = useAuth();
  const { theme, setTheme } = useTheme();
  const { pushToast } = useToast();

  // Developer Profile & GitHub Access
  const [name, setName] = useState(user?.name || '');
  const [githubUsername, setGithubUsername] = useState(user?.githubUsername || '');
  const [githubAccessToken, setGithubAccessToken] = useState('');
  const [showPat, setShowPat] = useState(false);
  const [saving, setSaving] = useState(false);

  // Unified AI Model & API Key (defaults to configured workspace model & key)
  const [editingAi, setEditingAi] = useState(false);
  const [aiModel, setAiModel] = useState(user?.openaiModel || user?.geminiModel || '');
  const [aiApiKey, setAiApiKey] = useState('');
  const [showAiKey, setShowAiKey] = useState(false);
  const [savingAi, setSavingAi] = useState(false);

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [defaultAiReady, setDefaultAiReady] = useState(true);

  const checkAiDefaults = useCallback(async () => {
    try {
      const res = await healthApi.check();
      setDefaultAiReady(Boolean(res?.ai?.geminiConfigured || res?.ai?.openaiConfigured));
    } catch {
      setDefaultAiReady(true);
    }
  }, []);

  useEffect(() => {
    checkAiDefaults();
  }, [checkAiDefaults]);

  const customModel = user?.openaiModel || user?.geminiModel || '';
  const hasCustomKey = Boolean(user?.hasGeminiApiKey || user?.hasOpenaiApiKey);
  const hasCustomOverride = Boolean(customModel || hasCustomKey);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const payload = {
        name,
        githubUsername,
      };
      if (githubAccessToken.trim()) {
        payload.githubAccessToken = githubAccessToken.trim();
      }
      await updateProfile(payload);
      setGithubAccessToken('');
      setSuccess('Profile and GitHub credentials updated.');
      pushToast({
        variant: 'success',
        title: 'Settings saved',
        description: 'Developer profile and GitHub credentials updated.',
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleClearToken = async () => {
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await updateProfile({ clearGithubToken: true });
      setSuccess('Stored GitHub token removed.');
      pushToast({ variant: 'info', title: 'Stored GitHub token removed' });
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const startEditingAi = () => {
    setAiModel(customModel);
    setAiApiKey('');
    setShowAiKey(false);
    setEditingAi(true);
  };

  const handleSaveAiSettings = async (e) => {
    e.preventDefault();
    setSavingAi(true);
    setError('');
    setSuccess('');
    try {
      const trimmedModel = aiModel.trim();
      const trimmedKey = aiApiKey.trim();

      const existingIsSecondary =
        Boolean(user?.hasOpenaiApiKey || user?.openaiModel) &&
        !Boolean(user?.hasGeminiApiKey || user?.geminiModel);

      const useSecondaryRoute = trimmedKey
        ? trimmedKey.startsWith('sk-')
        : /^(gpt-|o[134](-|$)|chatgpt)/i.test(trimmedModel) ||
          (!trimmedModel && existingIsSecondary);

      const payload = useSecondaryRoute
        ? {
            openaiModel: trimmedModel,
            geminiModel: '',
            ...(trimmedKey ? { openaiApiKey: trimmedKey, clearGeminiApiKey: true } : {}),
          }
        : {
            geminiModel: trimmedModel,
            openaiModel: '',
            ...(trimmedKey ? { geminiApiKey: trimmedKey, clearOpenaiApiKey: true } : {}),
          };

      await updateProfile(payload);
      setAiApiKey('');
      setEditingAi(false);
      setSuccess('AI model configuration saved.');
      pushToast({
        variant: 'success',
        title: 'AI settings updated',
        description: 'Your AI model preferences are active.',
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingAi(false);
    }
  };

  const handleResetAiDefaults = async () => {
    setSavingAi(true);
    setError('');
    setSuccess('');
    try {
      await updateProfile({
        geminiModel: '',
        openaiModel: '',
        clearGeminiApiKey: true,
        clearOpenaiApiKey: true,
      });
      setAiModel('');
      setAiApiKey('');
      setEditingAi(false);
      setSuccess('Restored workspace default AI model and API key.');
      pushToast({
        variant: 'info',
        title: 'Restored default AI settings',
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingAi(false);
    }
  };

  const handleThemeSelect = (nextTheme) => {
    setTheme(nextTheme);
    pushToast({
      variant: 'info',
      title: `Switched to ${nextTheme === 'dark' ? 'Dark' : 'Light'} Mode`,
    });
  };

  return (
    <div className="max-w-3xl space-y-6 animate-fade-in-up">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
          Settings
        </h1>
        <p className="text-sm text-slate-500 dark:text-zinc-400 mt-1">
          Manage workspace theme, AI model preferences, and GitHub credentials.
        </p>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {success && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/25 text-sm text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {success}
        </div>
      )}

      {/* Theme Appearance Card */}
      <div className="surface-card rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Appearance &amp; Theme
            </h2>
          </div>
          <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-400">
            Active: {theme === 'dark' ? 'Dark Mode' : 'Light Mode'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <button
            type="button"
            onClick={() => handleThemeSelect('light')}
            className={`btn-press text-left rounded-xl p-4 border-2 transition-all space-y-3 ${
              theme === 'light'
                ? 'border-indigo-500 bg-indigo-50/40 dark:bg-indigo-500/10 shadow-sm'
                : 'border-slate-200 dark:border-zinc-800 hover:border-slate-300 dark:hover:border-zinc-700'
            }`}
          >
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <div className="h-2 w-14 rounded bg-slate-300" />
                <div className="h-2 w-6 rounded bg-indigo-500" />
              </div>
              <div className="h-6 rounded bg-white border border-slate-200 flex items-center px-2 gap-1.5">
                <div className="w-2 h-2 rounded-full bg-emerald-500" />
                <div className="h-1.5 w-20 rounded bg-slate-200" />
              </div>
            </div>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                <Sun className="w-3.5 h-3.5 text-amber-500" />
                Light Mode
              </span>
              {theme === 'light' && (
                <CheckCircle2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              )}
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleThemeSelect('dark')}
            className={`btn-press text-left rounded-xl p-4 border-2 transition-all space-y-3 ${
              theme === 'dark'
                ? 'border-indigo-500 bg-indigo-50/40 dark:bg-indigo-500/10 shadow-sm'
                : 'border-slate-200 dark:border-zinc-800 hover:border-slate-300 dark:hover:border-zinc-700'
            }`}
          >
            <div className="rounded-lg bg-[#09090b] border border-zinc-800 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <div className="h-2 w-14 rounded bg-zinc-700" />
                <div className="h-2 w-6 rounded bg-indigo-500" />
              </div>
              <div className="h-6 rounded bg-[#111116] border border-zinc-800 flex items-center px-2 gap-1.5">
                <div className="w-2 h-2 rounded-full bg-emerald-400" />
                <div className="h-1.5 w-20 rounded bg-zinc-700" />
              </div>
            </div>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                <Moon className="w-3.5 h-3.5 text-indigo-400" />
                Dark Mode
              </span>
              {theme === 'dark' && (
                <CheckCircle2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              )}
            </div>
          </button>
        </div>
      </div>

      {/* Unified AI Model & AI Model API Key Card */}
      <div className="surface-card rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-violet-600 dark:text-violet-400" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                AI Model
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Uses the preconfigured default model and API key automatically. Edit only if you prefer your own.
            </p>
          </div>

          {!editingAi ? (
            <button
              type="button"
              onClick={startEditingAi}
              className="btn-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 hover:bg-indigo-100 dark:hover:bg-indigo-500/25 border border-indigo-200 dark:border-indigo-500/30 text-xs font-semibold text-indigo-700 dark:text-indigo-300 transition-colors"
            >
              <Pencil className="w-3.5 h-3.5" />
              Edit
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setEditingAi(false)}
              className="btn-press inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-xs font-medium text-slate-600 dark:text-zinc-400"
            >
              <X className="w-3.5 h-3.5" />
              Cancel
            </button>
          )}
        </div>

        {!editingAi ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="surface-subcard rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800 dark:text-zinc-200">
                  AI Model
                </span>
                <span
                  className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${
                    customModel
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/25'
                      : 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-300 dark:border-indigo-500/25'
                  }`}
                >
                  {customModel ? 'Custom' : 'Default'}
                </span>
              </div>
              <div className="font-mono text-[11px] text-slate-600 dark:text-zinc-300 truncate">
                {customModel || 'Workspace Default Model'}
              </div>
            </div>

            <div className="surface-subcard rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800 dark:text-zinc-200">
                  AI Model API Key
                </span>
                <span
                  className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${
                    hasCustomKey
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/25'
                      : defaultAiReady
                        ? 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-300 dark:border-indigo-500/25'
                        : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/25'
                  }`}
                >
                  {hasCustomKey ? 'Custom Key' : defaultAiReady ? 'Default Active' : 'Not Set'}
                </span>
              </div>
              <div className="font-mono text-[11px] text-slate-600 dark:text-zinc-300">
                {hasCustomKey || defaultAiReady ? '••••••••••••••••••••' : 'No API key configured'}
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSaveAiSettings} className="space-y-4 pt-1 animate-scale-in">
            <div className="surface-subcard rounded-xl p-4 space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400">
                  AI Model
                </label>
                <input
                  type="text"
                  value={aiModel}
                  onChange={(e) => setAiModel(e.target.value)}
                  placeholder="Leave blank to use default AI model"
                  className="input-field font-mono text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400">
                  AI Model API Key
                </label>
                <div className="relative">
                  <input
                    type={showAiKey ? 'text' : 'password'}
                    value={aiApiKey}
                    onChange={(e) => setAiApiKey(e.target.value)}
                    placeholder={
                      hasCustomKey || defaultAiReady
                        ? '•••••••••••••••••••• (leave blank to keep active key)'
                        : 'Enter your AI model API key'
                    }
                    className="input-field pr-10 font-mono text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAiKey((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:text-zinc-500 dark:hover:text-zinc-300"
                    aria-label={showAiKey ? 'Hide API key' : 'Show API key'}
                  >
                    {showAiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <p className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-zinc-500">
                  <Shield className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                  Encrypted at rest and isolated to your account.
                </p>
                {hasCustomOverride && (
                  <button
                    type="button"
                    disabled={savingAi}
                    onClick={handleResetAiDefaults}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:underline"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset to Default
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={savingAi}
                className="btn-press inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:opacity-50 text-xs font-semibold text-white shadow-sm shadow-indigo-500/25 transition-all"
              >
                {savingAi ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                Save AI Settings
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Developer Profile & GitHub Access */}
      <form onSubmit={handleSaveProfile} className="surface-card rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Developer Profile &amp; GitHub Access
            </h2>
          </div>
          <span
            className={`text-[11px] font-mono px-2.5 py-0.5 rounded-full border ${
              user?.hasGithubToken
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/25'
                : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-zinc-900 dark:text-zinc-400 dark:border-zinc-800'
            }`}
          >
            {user?.hasGithubToken ? 'Connected' : 'No Token Saved'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400">
              Display Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="input-field"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400">
              GitHub Username
            </label>
            <input
              type="text"
              value={githubUsername}
              onChange={(e) => setGithubUsername(e.target.value)}
              placeholder="octocat"
              className="input-field font-mono"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-slate-600 dark:text-zinc-400">
            {user?.hasGithubToken ? 'Replace GitHub Personal Access Token' : 'GitHub Personal Access Token'}
          </label>
          <div className="relative">
            <input
              type={showPat ? 'text' : 'password'}
              value={githubAccessToken}
              onChange={(e) => setGithubAccessToken(e.target.value)}
              placeholder={
                user?.hasGithubToken
                  ? '•••••••••••••••••••• (leave blank to keep existing token)'
                  : 'ghp_... (requires repo scope for reading commits and opening PRs)'
              }
              className="input-field pr-10 font-mono"
            />
            <button
              type="button"
              onClick={() => setShowPat((prev) => !prev)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:text-zinc-500 dark:hover:text-zinc-300"
              aria-label={showPat ? 'Hide token' : 'Show token'}
            >
              {showPat ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          <p className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-zinc-500 pt-0.5">
            <Shield className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
            Tokens are encrypted at rest and never exposed in responses.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          {user?.hasGithubToken ? (
            <button
              type="button"
              disabled={saving}
              onClick={handleClearToken}
              className="btn-press inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-900 hover:bg-rose-50 dark:hover:bg-rose-500/10 border border-slate-200 dark:border-zinc-800 hover:border-rose-300 dark:hover:border-rose-500/30 text-xs text-slate-500 dark:text-zinc-400 hover:text-rose-600 dark:hover:text-rose-300 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Remove Stored Token
            </button>
          ) : (
            <div />
          )}

          <button
            type="submit"
            disabled={saving}
            className="btn-press inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:opacity-50 text-xs font-semibold text-white shadow-sm shadow-indigo-500/25 transition-all"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Save Profile
          </button>
        </div>
      </form>
    </div>
  );
}
