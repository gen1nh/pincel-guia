import { useEffect, useRef } from 'react';
import {
  loadTurnstile,
  turnstileLanguageFor,
} from '../../infrastructure/turnstile';
import type { StudioLanguage } from '../../domain/i18n';

/**
 * Explicit-render Turnstile widget. Tokens are single-use and expire after
 * ~5 minutes: the parent clears its token on `onExpire`/`onError` and bumps
 * `resetSignal` after each generation attempt to mint a fresh one.
 */
export function TurnstileWidget({
  siteKey,
  language,
  resetSignal,
  onToken,
  onExpire,
  onError,
}: {
  siteKey: string;
  language: StudioLanguage;
  resetSignal: number;
  onToken: (token: string) => void;
  onExpire: () => void;
  onError: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const callbacksRef = useRef({ onToken, onExpire, onError });
  useEffect(() => {
    callbacksRef.current = { onToken, onExpire, onError };
  }, [onToken, onExpire, onError]);
  const firstResetSignal = useRef(resetSignal);

  useEffect(() => {
    let cancelled = false;
    loadTurnstile()
      .then((turnstile) => {
        if (cancelled || !containerRef.current) return;
        widgetIdRef.current = turnstile.render(containerRef.current, {
          sitekey: siteKey,
          action: 'ai-generate',
          theme: 'dark',
          language: turnstileLanguageFor(language),
          size: 'flexible',
          callback: (token) => callbacksRef.current.onToken(token),
          'expired-callback': () => callbacksRef.current.onExpire(),
          'error-callback': () => callbacksRef.current.onError(),
          'timeout-callback': () => callbacksRef.current.onExpire(),
        });
      })
      .catch(() => {
        if (!cancelled) callbacksRef.current.onError();
      });
    return () => {
      cancelled = true;
      if (widgetIdRef.current) {
        window.turnstile?.remove(widgetIdRef.current);
        widgetIdRef.current = null;
      }
    };
  }, [siteKey, language]);

  useEffect(() => {
    if (resetSignal === firstResetSignal.current) return;
    if (widgetIdRef.current) {
      window.turnstile?.reset(widgetIdRef.current);
    }
  }, [resetSignal]);

  return <div ref={containerRef} className="ai-turnstile-widget" />;
}
