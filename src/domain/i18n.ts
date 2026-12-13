import ptFallback from './locales/pt.json';

export type StudioLanguage = 'pt' | 'en' | 'es';
export type TextScaleOption = '100' | '112' | '125';
export type MotionPreference = 'system' | 'reduce';

export type StudioMessages = typeof ptFallback;
export type UiDictionary = StudioMessages;

export const defaultLocale: UiDictionary = ptFallback;

/**
 * External JSON translation registry:
 * To add a new language:
 * 1. Drop `public/locales/<code>.json` matching the schema of `public/locales/pt.json`
 * 2. Register it in `languageOptions` below — `StudioPreferencesProvider` loads `/locales/<code>.json` dynamically at runtime.
 */
export const languageOptions: ReadonlyArray<{
  id: StudioLanguage;
  code: string;
  label: string;
  short: string;
}> = [
  { id: 'pt', code: 'pt-BR', label: 'Português (BR)', short: 'PT' },
  { id: 'en', code: 'en', label: 'English', short: 'EN' },
  { id: 'es', code: 'es', label: 'Español', short: 'ES' },
];

export function formatMessage(
  template: string,
  vars: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    key in vars ? String(vars[key]) : '',
  );
}
