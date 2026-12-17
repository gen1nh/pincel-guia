/**
 * Cloudflare Turnstile (anti-bot) for the AI studio.
 *
 * Only the public site key lives in the front-end (`VITE_TURNSTILE_SITE_KEY`);
 * it is safe to ship in the bundle. The matching secret stays exclusively in
 * the Worker (`TURNSTILE_SECRET`), which verifies every token server-side.
 * Without a site key the widget is not rendered and generation keeps working
 * against a Worker that does not require Turnstile yet — the local preview
 * never depends on it either way.
 */

export type TurnstileRenderOptions = {
  sitekey: string;
  action?: string;
  theme?: 'auto' | 'light' | 'dark';
  language?: string;
  size?: 'normal' | 'compact' | 'flexible';
  callback?: (token: string) => void;
  'expired-callback'?: () => void;
  'error-callback'?: (errorCode?: string) => void;
  'timeout-callback'?: () => void;
};

export type TurnstileApi = {
  render: (container: HTMLElement, options: TurnstileRenderOptions) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId?: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const TURNSTILE_SCRIPT_SRC =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

/** Trims the configured site key; empty/whitespace means "not configured". */
export function resolveTurnstileSiteKey(
  raw: string | undefined,
): string | null {
  const clean = raw?.trim() ?? '';
  return clean ? clean : null;
}

/**
 * Cloudflare only accepts lowercase region codes ('pt-br'); passing
 * 'pt-BR' logs "Language pt-BR is not supported" in the console and
 * falls back. Keep the mapping here so the widget never warns.
 */
export function turnstileLanguageFor(
  language: 'pt' | 'en' | 'es',
): string {
  return language === 'pt' ? 'pt-br' : language;
}

export const turnstileSiteKey = resolveTurnstileSiteKey(
  import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined,
);

let scriptPromise: Promise<TurnstileApi> | null = null;

/** Loads the Turnstile script once (explicit render); rejects on failure. */
export function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  scriptPromise ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = TURNSTILE_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (window.turnstile) {
        resolve(window.turnstile);
      } else {
        scriptPromise = null;
        reject(new Error('turnstile_unavailable'));
      }
    };
    script.onerror = () => {
      scriptPromise = null;
      script.remove();
      reject(new Error('turnstile_unavailable'));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}
