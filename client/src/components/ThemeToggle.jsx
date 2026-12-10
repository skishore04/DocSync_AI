import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../context/ThemeContext.jsx';

export function ThemeToggle({ compact = false, className = '' }) {
  const { theme, isDark, setTheme, toggleTheme } = useTheme();

  if (compact) {
    const label = `Switch to ${isDark ? 'light' : 'dark'} mode`;
    return (
      <button type="button" onClick={toggleTheme} aria-label={label} title={label} className={`button button-icon ${className}`}>
        {isDark ? <Sun size={17} /> : <Moon size={17} />}
      </button>
    );
  }

  return (
    <div role="group" aria-label="Color theme" className={`segments ${className}`}>
      <button type="button" onClick={() => setTheme('light')} aria-pressed={theme === 'light'}><Sun size={15} />Light</button>
      <button type="button" onClick={() => setTheme('dark')} aria-pressed={theme === 'dark'}><Moon size={15} />Dark</button>
    </div>
  );
}
