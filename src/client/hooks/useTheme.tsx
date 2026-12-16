import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type ThemeMode = 'gold' | 'green' | 'gray';

const STORAGE_KEY = 'credibas-theme-v2';
const THEME_COLORS: Record<ThemeMode, string> = {
  gold: '#f2f6ef',
  green: '#16211f',
  gray: '#18181b',
};

interface ThemeContextValue {
  mode: ThemeMode;
  isGold: boolean;
  setMode: (mode: ThemeMode) => void;
  toggle: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function normalizeTheme(value: string | null): ThemeMode {
  if (value === 'dark' || value === 'green') return 'green';
  if (value === 'gray') return 'gray';
  return 'gold';
}

function readStoredTheme(): ThemeMode {
  try {
    return normalizeTheme(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return 'gold';
  }
}

function applyTheme(mode: ThemeMode): void {
  const root = document.documentElement;

  if (mode === 'gold') root.setAttribute('data-theme', 'gold');
  else if (mode === 'gray') root.setAttribute('data-theme', 'gray');
  else root.removeAttribute('data-theme');

  const themeColor = document.getElementById('theme-color-meta');
  if (themeColor) themeColor.setAttribute('content', THEME_COLORS[mode]);

  const colorScheme = document.head.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (colorScheme) colorScheme.setAttribute('content', mode === 'gold' ? 'light dark' : 'dark light');
}

/**
 * Tres temas visuales: Claro (oro), Verde (oscuro verdoso) y Oscuro (gris).
 * Se guarda solo en el navegador y puede cambiarse en cualquier momento.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<ThemeMode>(readStoredTheme);

  useEffect(() => {
    applyTheme(mode);
    try {
      window.localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      /* Modo privado sin almacenamiento: se aplica solo en esta sesión. */
    }
  }, [mode]);

  const toggle = useCallback(() => {
    setMode((current) => (current === 'gold' ? 'green' : 'gold'));
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({ mode, isGold: mode === 'gold', setMode, toggle }),
    [mode, toggle],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme debe usarse dentro de ThemeProvider');
  return context;
}
