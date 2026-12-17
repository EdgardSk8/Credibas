import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type ThemeMode = 'gold' | 'green' | 'gray' | 'ocean' | 'sunset';

/** La barra lateral puede ir fija en escritorio (como siempre) o como menú hamburguesa. */
export type SidebarMode = 'fixed' | 'hamburger';

const STORAGE_KEY = 'credibas-theme-v2';
const SIDEBAR_STORAGE_KEY = 'credibas-sidebar-mode';
const THEME_MODES: ThemeMode[] = ['gold', 'green', 'gray', 'ocean', 'sunset'];
const THEME_COLORS: Record<ThemeMode, string> = {
  gold: '#f2f6ef',
  green: '#16211f',
  gray: '#18181b',
  ocean: '#0c1a2b',
  sunset: '#fbf3ec',
};

interface ThemeContextValue {
  mode: ThemeMode;
  isGold: boolean;
  setMode: (mode: ThemeMode) => void;
  toggle: () => void;
  sidebarMode: SidebarMode;
  setSidebarMode: (mode: SidebarMode) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function normalizeTheme(value: string | null): ThemeMode {
  if (value === 'dark' || value === 'green') return 'green';
  if (value && (THEME_MODES as string[]).includes(value)) return value as ThemeMode;
  return 'gold';
}

function readStoredTheme(): ThemeMode {
  try {
    return normalizeTheme(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return 'gold';
  }
}

function readStoredSidebarMode(): SidebarMode {
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'hamburger' ? 'hamburger' : 'fixed';
  } catch {
    return 'fixed';
  }
}

function applyTheme(mode: ThemeMode): void {
  const root = document.documentElement;

  // Verde es el tema base de :root (sin atributo); el resto se activa con data-theme.
  if (mode === 'green') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', mode);

  const themeColor = document.getElementById('theme-color-meta');
  if (themeColor) themeColor.setAttribute('content', THEME_COLORS[mode]);

  const colorScheme = document.head.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (colorScheme) {
    const light = mode === 'gold' || mode === 'sunset';
    colorScheme.setAttribute('content', light ? 'light dark' : 'dark light');
  }
}

/**
 * Preferencias visuales del navegador: 5 temas (Claro, Verde, Oscuro, Océano y
 * Atardecer) y el modo de la barra lateral en escritorio (fija o hamburguesa).
 * Se guardan solo en este navegador y pueden cambiarse en cualquier momento.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<ThemeMode>(readStoredTheme);
  const [sidebarMode, setSidebarMode] = useState<SidebarMode>(readStoredSidebarMode);

  useEffect(() => {
    applyTheme(mode);
    try {
      window.localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      /* Modo privado sin almacenamiento: se aplica solo en esta sesión. */
    }
  }, [mode]);

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, sidebarMode);
    } catch {
      /* Modo privado sin almacenamiento: se aplica solo en esta sesión. */
    }
  }, [sidebarMode]);

  const toggle = useCallback(() => {
    setMode((current) => (current === 'gold' ? 'green' : 'gold'));
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({ mode, isGold: mode === 'gold', setMode, toggle, sidebarMode, setSidebarMode }),
    [mode, toggle, sidebarMode],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme debe usarse dentro de ThemeProvider');
  return context;
}
