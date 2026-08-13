// 主题管理: 深浅色模式 + 主题配色方案
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react';
import type { ReactNode } from 'react';

const STORAGE_KEY = 'copilot_theme_preference';
const COLOR_THEME_KEY = 'copilot_color_theme';

export type ThemePreference = 'system' | 'light' | 'dark';
export type ColorTheme = 'aurora' | 'neon' | 'sunset' | 'mint' | 'midnight';

export const COLOR_THEMES: { id: ColorTheme; label: string; from: string; to: string }[] = [
  { id: 'aurora', label: '极光蓝青', from: '#0061FF', to: '#60EFFF' },
  { id: 'neon', label: '霓虹紫粉', from: '#7F00FF', to: '#E100FF' },
  { id: 'sunset', label: '日落暖橘', from: '#FF4E50', to: '#F9D423' },
  { id: 'mint', label: '薄荷翠绿', from: '#11998E', to: '#38EF7D' },
  { id: 'midnight', label: '暗夜星芒', from: '#203A43', to: '#2C5364' },
];

interface ThemeContextValue {
  preference: ThemePreference;
  resolvedTheme: 'light' | 'dark';
  colorTheme: ColorTheme;
  setThemePreference: (p: ThemePreference) => Promise<void>;
  setColorTheme: (c: ColorTheme) => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function resolveTheme(preference: ThemePreference): 'light' | 'dark' {
  if (preference === 'dark') return 'dark';
  if (preference === 'light') return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyDomTheme(theme: 'light' | 'dark'): void {
  document.documentElement.classList.toggle('dark', theme === 'dark');
  document.documentElement.style.colorScheme = theme === 'dark' ? 'dark' : 'light';
}

function applyColorTheme(ct: ColorTheme): void {
  document.documentElement.setAttribute('data-color-theme', ct);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>('system');
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>('light');
  const [colorTheme, setColorThemeState] = useState<ColorTheme>('aurora');
  const [storageReady, setStorageReady] = useState(false);

  useLayoutEffect(() => {
    applyDomTheme(resolveTheme('system'));
    applyColorTheme('aurora');
  }, []);

  useEffect(() => {
    chrome.storage.local.get([STORAGE_KEY, COLOR_THEME_KEY]).then((r) => {
      const raw = r[STORAGE_KEY] as ThemePreference | undefined;
      const p: ThemePreference =
        raw === 'light' || raw === 'dark' || raw === 'system' ? raw : 'system';
      setPreferenceState(p);

      const ct = r[COLOR_THEME_KEY] as ColorTheme | undefined;
      const validIds = COLOR_THEMES.map(t => t.id);
      const resolvedCt = ct && validIds.includes(ct) ? ct : 'aurora';
      setColorThemeState(resolvedCt);
      applyColorTheme(resolvedCt);

      setStorageReady(true);
    });
  }, []);

  useEffect(() => {
    if (!storageReady) return;
    const rt = resolveTheme(preference);
    setResolvedTheme(rt);
    applyDomTheme(rt);
  }, [preference, storageReady]);

  useEffect(() => {
    if (!storageReady || preference !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      const rt = resolveTheme('system');
      setResolvedTheme(rt);
      applyDomTheme(rt);
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [preference, storageReady]);

  const setThemePreference = useCallback(async (p: ThemePreference) => {
    setPreferenceState(p);
    await chrome.storage.local.set({ [STORAGE_KEY]: p });
  }, []);

  const setColorTheme = useCallback(async (c: ColorTheme) => {
    setColorThemeState(c);
    applyColorTheme(c);
    await chrome.storage.local.set({ [COLOR_THEME_KEY]: c });
  }, []);

  const value = useMemo(
    () => ({ preference, resolvedTheme, colorTheme, setThemePreference, setColorTheme }),
    [preference, resolvedTheme, colorTheme, setThemePreference, setColorTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
