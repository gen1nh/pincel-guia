import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  defaultLocale,
  languageOptions,
  type MotionPreference,
  type StudioLanguage,
  type TextScaleOption,
  type UiDictionary,
} from '../domain/i18n';

import { setStudioSoundEnabled } from './studio-sound';

export type StudioPreferences = {
  language: StudioLanguage;
  textScale: TextScaleOption;
  highContrast: boolean;
  wideSpacing: boolean;
  reducedMotion: MotionPreference;
  soundEnabled: boolean;
};

const defaultPreferences: StudioPreferences = {
  language: 'pt',
  textScale: '100',
  highContrast: false,
  wideSpacing: false,
  reducedMotion: 'system',
  soundEnabled: true,
};

export const preferencesStorageKey = 'minipaint:preferences:v1';
const storageKey = preferencesStorageKey;
const preferencesSyncEvent = 'minipaint:preferences-sync';

function sanitizePreferences(raw: unknown): StudioPreferences | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const parsed = raw as Partial<StudioPreferences>;
  return {
    language:
      parsed.language === 'en' || parsed.language === 'es'
        ? parsed.language
        : 'pt',
    textScale:
      parsed.textScale === '112' || parsed.textScale === '125'
        ? parsed.textScale
        : '100',
    highContrast: Boolean(parsed.highContrast),
    wideSpacing: Boolean(parsed.wideSpacing),
    reducedMotion: parsed.reducedMotion === 'reduce' ? 'reduce' : 'system',
    soundEnabled: parsed.soundEnabled !== false,
  };
}

export function isStudioPreferencesBackup(
  value: unknown,
): value is StudioPreferences {
  return Boolean(sanitizePreferences(value));
}

export function readPreferencesBackup(): StudioPreferences {
  return readStoredPreferences();
}

export function restorePreferencesBackup(raw: StudioPreferences): void {
  const clean = sanitizePreferences(raw);
  if (!clean) return;
  localStorage.setItem(storageKey, JSON.stringify(clean));
  window.dispatchEvent(new CustomEvent(preferencesSyncEvent, { detail: clean }));
}

const loadedDictionaries = new Map<StudioLanguage, UiDictionary>([
  ['pt', defaultLocale],
]);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Recursively fills any missing keys in a fetched/cached locale from `defaultLocale`. */
export function mergeLocaleDictionary<T extends Record<string, unknown>>(
  fallback: T,
  incoming: Record<string, unknown>,
): T {
  const result: Record<string, unknown> = { ...fallback };
  for (const key of Object.keys(fallback)) {
    const baseValue = fallback[key];
    const nextValue = incoming[key];
    if (nextValue === undefined) continue;
    if (isPlainRecord(baseValue) && isPlainRecord(nextValue)) {
      result[key] = mergeLocaleDictionary(baseValue, nextValue);
    } else if (
      typeof nextValue === typeof baseValue &&
      Array.isArray(nextValue) === Array.isArray(baseValue)
    ) {
      result[key] = nextValue;
    }
  }
  return result as T;
}

async function fetchLocaleDictionary(
  language: StudioLanguage,
): Promise<UiDictionary | undefined> {
  const cached = loadedDictionaries.get(language);
  if (cached) return cached;
  if (typeof fetch !== 'function') return undefined;
  try {
    const response = await fetch(`/locales/${language}.json`);
    if (!response.ok) return undefined;
    const data = (await response.json()) as unknown;
    if (isPlainRecord(data) && 'nav' in data && 'home' in data) {
      const merged = mergeLocaleDictionary(
        defaultLocale as unknown as Record<string, unknown>,
        data,
      ) as unknown as UiDictionary;
      loadedDictionaries.set(language, merged);
      return merged;
    }
  } catch {
    // Offline or test environments safely keep default fallback until reachable.
  }
  return undefined;
}

function readStoredPreferences(): StudioPreferences {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return defaultPreferences;
    const parsed = JSON.parse(raw) as Partial<StudioPreferences>;
    return {
      language:
        parsed.language === 'en' || parsed.language === 'es'
          ? parsed.language
          : 'pt',
      textScale:
        parsed.textScale === '112' || parsed.textScale === '125'
          ? parsed.textScale
          : '100',
      highContrast: Boolean(parsed.highContrast),
      wideSpacing: Boolean(parsed.wideSpacing),
      reducedMotion: parsed.reducedMotion === 'reduce' ? 'reduce' : 'system',
      soundEnabled: parsed.soundEnabled !== false,
    };
  } catch {
    return defaultPreferences;
  }
}

type StudioPreferencesContextValue = {
  prefs: StudioPreferences;
  t: UiDictionary;
  updatePrefs: (patch: Partial<StudioPreferences>) => void;
  resetPrefs: () => void;
};

const StudioPreferencesContext = createContext<StudioPreferencesContextValue>({
  prefs: defaultPreferences,
  t: defaultLocale,
  updatePrefs: () => {},
  resetPrefs: () => {},
});

export function StudioPreferencesProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [prefs, setPrefs] = useState<StudioPreferences>(readStoredPreferences);
  const [dictionary, setDictionary] = useState<UiDictionary>(
    () => loadedDictionaries.get(readStoredPreferences().language) ?? defaultLocale,
  );
  const activeDictionary = loadedDictionaries.get(prefs.language) ?? dictionary;

  useEffect(() => {
    let active = true;
    if (loadedDictionaries.has(prefs.language)) {
      return () => {
        active = false;
      };
    }
    void fetchLocaleDictionary(prefs.language).then((loaded) => {
      if (active && loaded) setDictionary(loaded);
    });
    return () => {
      active = false;
    };
  }, [prefs.language]);

  useEffect(() => {
    const handleSync = (event: Event) => {
      const next = (event as CustomEvent<StudioPreferences>).detail;
      if (next) setPrefs(next);
    };
    window.addEventListener(preferencesSyncEvent, handleSync);
    return () => window.removeEventListener(preferencesSyncEvent, handleSync);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const langMeta = languageOptions.find((item) => item.id === prefs.language);
    root.lang = langMeta?.code ?? 'pt-BR';
    if (prefs.textScale === '100') delete root.dataset.textScale;
    else root.dataset.textScale = prefs.textScale;
    if (prefs.highContrast) root.dataset.contrast = 'high';
    else delete root.dataset.contrast;
    if (prefs.wideSpacing) root.dataset.reading = 'wide';
    else delete root.dataset.reading;
    if (prefs.reducedMotion === 'reduce') root.dataset.motion = 'reduce';
    else delete root.dataset.motion;
    setStudioSoundEnabled(prefs.soundEnabled);

    try {
      localStorage.setItem(storageKey, JSON.stringify(prefs));
    } catch {
      // Storage may be restricted in private sessions.
    }
  }, [prefs]);

  const value = useMemo<StudioPreferencesContextValue>(
    () => ({
      prefs,
      t: activeDictionary,
      updatePrefs: (patch) =>
        setPrefs((current) => ({ ...current, ...patch })),
      resetPrefs: () =>
        setPrefs((current) => ({
          ...defaultPreferences,
          language: current.language,
        })),
    }),
    [prefs, activeDictionary],
  );

  return (
    <StudioPreferencesContext.Provider value={value}>
      {children}
    </StudioPreferencesContext.Provider>
  );
}

export function useStudioPreferences() {
  return useContext(StudioPreferencesContext);
}
