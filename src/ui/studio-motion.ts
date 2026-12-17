import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

function safeAnimate(
  el: Element,
  keyframes: Keyframe[] | PropertyIndexedKeyframes,
  options: KeyframeAnimationOptions,
): Animation | undefined {
  if (typeof (el as Element & { animate?: unknown }).animate !== 'function') {
    return undefined;
  }
  try {
    return el.animate(keyframes, options);
  } catch {
    return undefined;
  }
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return true;
  if (document.documentElement.dataset.motion === 'reduce') return true;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Animates staggered card or swatch entrances whenever triggerKey changes. */
export function useStaggerEntrance(
  containerRef: RefObject<HTMLElement | null>,
  selector: string,
  triggerKey: string | number,
  options?: { y?: number },
) {
  const yOffset = options?.y ?? 8;
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container || prefersReducedMotion()) return;

    const targets = Array.from(container.querySelectorAll<HTMLElement>(selector));
    if (!targets.length) return;

    const anims: Animation[] = [];
    targets.forEach((el, index) => {
      const anim = safeAnimate(
        el,
        [
          { transform: `translateY(${yOffset}px)`, opacity: 0.35 },
          { transform: 'translateY(0)', opacity: 1 },
        ],
        {
          duration: 240,
          delay: Math.min(index, 12) * 30,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'backwards',
        },
      );
      if (anim) anims.push(anim);
    });

    return () => {
      for (const anim of anims) anim.cancel();
    };
  }, [containerRef, selector, triggerKey, yOffset]);
}

/** Reveals off-screen sections cleanly on scroll with IntersectionObserver. */
export function useScrollReveal(
  containerRef: RefObject<HTMLElement | null>,
  selector: string,
) {
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container || prefersReducedMotion()) return;

    const elements = Array.from(container.querySelectorAll<HTMLElement>(selector));
    if (!elements.length) return;

    const reveal = (el: HTMLElement) =>
      safeAnimate(
        el,
        [{ transform: 'translateY(12px)' }, { transform: 'translateY(0)' }],
        { duration: 340, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      );

    if (typeof IntersectionObserver === 'undefined') {
      const anims = elements
        .map(reveal)
        .filter((anim): anim is Animation => Boolean(anim));
      return () => {
        for (const anim of anims) anim.cancel();
      };
    }

    const revealed = new WeakSet<Element>();
    const anims: Animation[] = [];
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting || revealed.has(entry.target)) continue;
          revealed.add(entry.target);
          observer.unobserve(entry.target);
          const anim = reveal(entry.target as HTMLElement);
          if (anim) anims.push(anim);
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -8% 0px' },
    );

    for (const el of elements) observer.observe(el);

    return () => {
      observer.disconnect();
      for (const anim of anims) anim.cancel();
    };
  }, [containerRef, selector]);
}

/** Tracks fine pointer position over cards for a warm bench-lamp highlight. */
export function useBenchSpotlight(
  containerRef: RefObject<HTMLElement | null>,
  selector = '.media-card',
) {
  useEffect(() => {
    const container = containerRef.current;
    if (
      !container ||
      prefersReducedMotion() ||
      !window.matchMedia('(pointer: fine)').matches
    ) {
      return;
    }

    let activeCard: HTMLElement | null = null;
    let raf = 0;
    let pendingX = 0;
    let pendingY = 0;

    function flush() {
      raf = 0;
      if (!activeCard) return;
      const rect = activeCard.getBoundingClientRect();
      activeCard.style.setProperty('--spot-x', `${Math.round(pendingX - rect.left)}px`);
      activeCard.style.setProperty('--spot-y', `${Math.round(pendingY - rect.top)}px`);
    }

    function onPointerMove(event: PointerEvent) {
      const target = (event.target as Element | null)?.closest<HTMLElement>(
        selector,
      );
      if (!target || !container?.contains(target)) {
        if (activeCard) {
          activeCard.removeAttribute('data-spot');
          activeCard = null;
        }
        return;
      }
      if (activeCard !== target) {
        activeCard?.removeAttribute('data-spot');
        activeCard = target;
        activeCard.setAttribute('data-spot', 'active');
      }
      pendingX = event.clientX;
      pendingY = event.clientY;
      if (!raf) raf = window.requestAnimationFrame(flush);
    }

    function onPointerLeave() {
      if (raf) {
        window.cancelAnimationFrame(raf);
        raf = 0;
      }
      activeCard?.removeAttribute('data-spot');
      activeCard = null;
    }

    container.addEventListener('pointermove', onPointerMove, { passive: true });
    container.addEventListener('pointerleave', onPointerLeave);
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      activeCard?.removeAttribute('data-spot');
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerleave', onPointerLeave);
    };
  }, [containerRef, selector]);
}

/** Smoothly counts displayed numeric values while respecting reduced motion. */
export function useAnimatedNumber(
  target: number | undefined,
  format: (value: number) => string,
): string {
  const [display, setDisplay] = useState<string>(() =>
    target === undefined ? '—' : format(target),
  );
  const current = useRef<number>(target ?? 0);
  const formatRef = useRef(format);
  useEffect(() => {
    formatRef.current = format;
  }, [format]);

  useEffect(() => {
    if (target === undefined || !Number.isFinite(target)) {
      current.current = 0;
      return;
    }
    if (prefersReducedMotion()) {
      current.current = target;
      const timer = window.setTimeout(() => {
        setDisplay(formatRef.current(target));
      }, 0);
      return () => window.clearTimeout(timer);
    }

    const from = current.current;
    const delta = target - from;
    if (Math.abs(delta) < 1e-6) {
      current.current = target;
      setDisplay(formatRef.current(target));
      return;
    }

    let raf = 0;
    const duration = 220;
    const start = performance.now();

    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - progress) * (1 - progress);
      const value = from + delta * eased;
      current.current = value;
      setDisplay(formatRef.current(progress >= 1 ? target : value));
      if (progress < 1) {
        raf = window.requestAnimationFrame(tick);
      } else {
        current.current = target;
      }
    };

    raf = window.requestAnimationFrame(tick);
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [target]);

  if (target === undefined || !Number.isFinite(target)) return '—';
  return display;
}

/** Triggers a lightweight FLIP layout transition whenever filterKey changes. */
export function useFlipGrid(
  containerRef: RefObject<HTMLElement | null>,
  itemSelector: string,
  filterKey: string,
) {
  const prevBoxes = useRef<Map<Element, DOMRect> | null>(null);
  const prevKey = useRef(filterKey);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container || prefersReducedMotion()) {
      prevKey.current = filterKey;
      prevBoxes.current = null;
      return;
    }

    const anims: Animation[] = [];
    if (prevKey.current !== filterKey && prevBoxes.current) {
      let index = 0;
      prevBoxes.current.forEach((first, el) => {
        if (!el.isConnected) return;
        const last = el.getBoundingClientRect();
        const dx = first.left - last.left;
        const dy = first.top - last.top;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
        const anim = safeAnimate(
          el,
          [
            { transform: `translate(${dx}px, ${dy}px)` },
            { transform: 'translate(0, 0)' },
          ],
          {
            duration: 280,
            delay: Math.min(index++, 12) * 15,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          },
        );
        if (anim) anims.push(anim);
      });
    }

    prevKey.current = filterKey;
    const items = container.querySelectorAll(itemSelector);
    if (items.length > 0 && items.length <= 36) {
      const boxes = new Map<Element, DOMRect>();
      items.forEach((item) => boxes.set(item, item.getBoundingClientRect()));
      prevBoxes.current = boxes;
    } else {
      prevBoxes.current = null;
    }

    return () => {
      for (const anim of anims) anim.cancel();
    };
  }, [containerRef, itemSelector, filterKey]);
}

/** Pulses a concentric ink ripple in the given paint color on a swatch container. */
export function animateInkRipple(el: HTMLElement | null, hex: string) {
  if (!el || prefersReducedMotion()) return;
  const ripple = el.querySelector<HTMLElement>('.mix-ink-ripple');
  if (!ripple) return;
  safeAnimate(
    ripple,
    [
      { transform: 'scale(0.28)', opacity: 0.78, backgroundColor: hex },
      { transform: 'scale(1.55)', opacity: 0, backgroundColor: hex },
    ],
    { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
  );
}

/** Bursts pigment droplets from a milestone button when completing a lesson or course. */
export function animateCourseCelebration(
  anchor: HTMLElement | null,
  fullCourse = false,
) {
  if (!anchor || prefersReducedMotion() || typeof document === 'undefined') {
    return;
  }
  const rect = anchor.getBoundingClientRect();
  const originX = rect.left + rect.width / 2;
  const originY = rect.top + rect.height / 2;
  const palette = ['#e46642', '#f5c26b', '#58b89c', '#8a7df0', '#f5f2eb'];
  const count = fullCourse ? 16 : 8;
  const duration = fullCourse ? 720 : 480;

  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  Object.assign(host.style, {
    position: 'fixed',
    inset: '0',
    pointerEvents: 'none',
    zIndex: '9999',
    overflow: 'hidden',
  });
  document.body.appendChild(host);

  let remaining = count;
  const fallbackTimer = window.setTimeout(() => host.remove(), duration + 120);
  const doneOne = () => {
    remaining -= 1;
    if (remaining <= 0) {
      window.clearTimeout(fallbackTimer);
      host.remove();
    }
  };

  for (let i = 0; i < count; i++) {
    const dot = document.createElement('span');
    const size = fullCourse ? 7 + (i % 4) * 2 : 6 + (i % 3) * 2;
    Object.assign(dot.style, {
      position: 'fixed',
      left: `${originX}px`,
      top: `${originY}px`,
      width: `${size}px`,
      height: `${size}px`,
      borderRadius: '999px',
      backgroundColor: palette[i % palette.length],
      transform: 'translate(-50%, -50%)',
    });
    host.appendChild(dot);

    const angle = (Math.PI * 2 * i) / count + (i % 2 === 0 ? 0.14 : -0.14);
    const radius = fullCourse ? 54 + (i % 3) * 26 : 32 + (i % 2) * 18;
    const tx = Math.cos(angle) * radius;
    const ty = Math.sin(angle) * radius - (fullCourse ? 18 : 10);
    const anim = safeAnimate(
      dot,
      [
        { transform: 'translate(-50%, -50%) scale(1)', opacity: 1 },
        {
          transform: `translate(calc(-50% + ${tx}px), calc(-50% + ${ty}px)) scale(0.15)`,
          opacity: 0,
        },
      ],
      { duration, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' },
    );
    if (anim) {
      void anim.finished.finally(doneOne);
    } else {
      doneOne();
    }
  }
}
