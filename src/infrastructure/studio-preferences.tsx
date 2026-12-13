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

import { playStudioSound, setStudioSoundEnabled } from './studio-sound';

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

const storageKey = 'minipaint:preferences:v1';

const loadedDictionaries = new Map<StudioLanguage, UiDictionary>([
  ['pt', defaultLocale],
]);

async function fetchLocaleDictionary(
  language: StudioLanguage,
): Promise<UiDictionary | undefined> {
  const cached = loadedDictionaries.get(language);
  if (cached) return cached;
  if (typeof fetch !== 'function') return undefined;
  try {
    const response = await fetch(`/locales/${language}.json`);
    if (!response.ok) return undefined;
    const data = (await response.json()) as Partial<UiDictionary>;
    if (data && typeof data === 'object' && 'nav' in data && 'home' in data) {
      const merged = data as UiDictionary;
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

  useEffect(() => {
    let active = true;
    const immediate = loadedDictionaries.get(prefs.language);
    if (immediate) {
      setDictionary(immediate);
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

    if (!prefs.soundEnabled) return;
    const onGlobalClick = (event: MouseEvent) => {
      if (!event.isTrusted) return;
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      if (target.closest('.drop-stepper button')) return;
      const control = target.closest(
        'button:not(:disabled), summary, [role="tab"], input[type="checkbox"]',
      );
      if (control) playStudioSound('tap');
    };
    document.addEventListener('click', onGlobalClick, true);
    return () => document.removeEventListener('click', onGlobalClick, true);
  }, [prefs]);

  const value = useMemo<StudioPreferencesContextValue>(
    () => ({
      prefs,
      t: dictionary,
      updatePrefs: (patch) =>
        setPrefs((current) => ({ ...current, ...patch })),
      resetPrefs: () => setPrefs(defaultPreferences),
    }),
    [prefs, dictionary],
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
