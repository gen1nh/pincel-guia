import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { useStudioPreferences } from '../infrastructure/studio-preferences';

export function ScrollControls() {
  const { prefs, t } = useStudioPreferences();
  const [state, setState] = useState({
    scrollable: false,
    atTop: true,
    atBottom: true,
  });

  useEffect(() => {
    let raf = 0;

    const measure = () => {
      raf = 0;
      const doc = document.documentElement;
      const scrollHeight = doc.scrollHeight;
      const viewport = window.innerHeight;
      const y = window.scrollY;
      const scrollable = scrollHeight > viewport + 160;
      const atTop = y < 100;
      const atBottom = y + viewport >= scrollHeight - 100;
      setState((prev) =>
        prev.scrollable === scrollable &&
        prev.atTop === atTop &&
        prev.atBottom === atBottom
          ? prev
          : { scrollable, atTop, atBottom },
      );
    };

    const scheduleMeasure = () => {
      if (!raf) raf = window.requestAnimationFrame(measure);
    };

    measure();
    window.addEventListener('scroll', scheduleMeasure, { passive: true });
    window.addEventListener('resize', scheduleMeasure, { passive: true });
    window.addEventListener('studio-navigate', scheduleMeasure);
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(scheduleMeasure)
        : null;
    ro?.observe(document.body);

    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener('scroll', scheduleMeasure);
      window.removeEventListener('resize', scheduleMeasure);
      window.removeEventListener('studio-navigate', scheduleMeasure);
      ro?.disconnect();
    };
  }, []);

  if (!state.scrollable || (state.atTop && state.atBottom)) return null;

  const behavior: ScrollBehavior =
    prefs.reducedMotion === 'reduce' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ? 'auto'
      : 'smooth';

  return (
    <div
      className="studio-scroll-dock"
      role="group"
      aria-label={t.common.scrollControlsLabel}
    >
      {!state.atTop && (
        <button
          type="button"
          className="studio-scroll-btn"
          aria-label={t.common.scrollTop}
          title={t.common.scrollTop}
          onClick={() => window.scrollTo({ top: 0, behavior })}
        >
          <ArrowUp size={17} aria-hidden="true" />
        </button>
      )}
      {!state.atBottom && (
        <button
          type="button"
          className="studio-scroll-btn"
          aria-label={t.common.scrollBottom}
          title={t.common.scrollBottom}
          onClick={() =>
            window.scrollTo({
              top: document.documentElement.scrollHeight,
              behavior,
            })
          }
        >
          <ArrowDown size={17} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
