import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { Flip } from 'gsap/Flip';

let registered = false;

function ensurePlugins() {
  if (registered || typeof window === 'undefined') return;
  gsap.registerPlugin(ScrollTrigger, Flip);
  registered = true;
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return true;
  if (document.documentElement.dataset.motion === 'reduce') return true;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Animates staggered card or swatch entrances whenever triggerKey changes. */
export function useGsapStagger(
  containerRef: RefObject<HTMLElement | null>,
  selector: string,
  triggerKey: string | number,
  options?: { y?: number },
) {
  const yOffset = options?.y ?? 8;
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container || prefersReducedMotion()) return;
    ensurePlugins();

    const targets = container.querySelectorAll<HTMLElement>(selector);
    if (!targets.length) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        targets,
        { y: yOffset, opacity: 0.35 },
        {
          y: 0,
          opacity: 1,
          duration: 0.24,
          stagger: 0.03,
          ease: 'power2.out',
          clearProps: 'transform,opacity',
          overwrite: 'auto',
        },
      );
    }, container);

    return () => ctx.revert();
  }, [containerRef, selector, triggerKey, yOffset]);
}

/** Reveals off-screen sections cleanly on scroll with ScrollTrigger. */
export function useGsapScrollReveal(
  containerRef: RefObject<HTMLElement | null>,
  selector: string,
) {
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container || prefersReducedMotion()) return;
    ensurePlugins();

    const elements = Array.from(container.querySelectorAll<HTMLElement>(selector));
    if (!elements.length) return;

    const ctx = gsap.context(() => {
      for (const el of elements) {
        gsap.fromTo(
          el,
          { y: 12 },
          {
            y: 0,
            duration: 0.34,
            ease: 'power2.out',
            clearProps: 'transform',
            scrollTrigger: {
              trigger: el,
              start: 'top 92%',
              once: true,
            },
          },
        );
      }
    }, container);

    return () => ctx.revert();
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
  formatRef.current = format;

  useEffect(() => {
    if (target === undefined || !Number.isFinite(target)) {
      current.current = 0;
      setDisplay('—');
      return;
    }
    if (prefersReducedMotion()) {
      current.current = target;
      setDisplay(formatRef.current(target));
      return;
    }

    const proxy = { value: current.current };
    const tween = gsap.to(proxy, {
      value: target,
      duration: 0.22,
      ease: 'power2.out',
      onUpdate: () => {
        current.current = proxy.value;
        setDisplay(formatRef.current(proxy.value));
      },
      onComplete: () => {
        current.current = target;
        setDisplay(formatRef.current(target));
      },
    });
    return () => {
      tween.kill();
    };
  }, [target]);

  return display;
}

/** Triggers a Flip layout transition whenever filterKey changes. */
export function useFlipGrid(
  containerRef: RefObject<HTMLElement | null>,
  itemSelector: string,
  filterKey: string,
) {
  const prevState = useRef<Flip.FlipState | null>(null);
  const prevKey = useRef(filterKey);

  if (prevKey.current !== filterKey) {
    prevKey.current = filterKey;
    const container = containerRef.current;
    if (container && !prefersReducedMotion()) {
      ensurePlugins();
      const items = container.querySelectorAll(itemSelector);
      if (items.length > 0 && items.length <= 36) {
        prevState.current = Flip.getState(items);
      }
    }
  }

  useLayoutEffect(() => {
    const state = prevState.current;
    prevState.current = null;
    if (!state || prefersReducedMotion()) return;
    Flip.from(state, {
      duration: 0.28,
      ease: 'power2.out',
      stagger: 0.015,
      simple: true,
      prune: true,
      clearProps: 'transform,opacity',
    });
  }, [filterKey]);
}

/** Pulses a concentric ink ripple in the given paint color on a swatch container. */
export function animateInkRipple(el: HTMLElement | null, hex: string) {
  if (!el || prefersReducedMotion()) return;
  const ripple = el.querySelector<HTMLElement>('.mix-ink-ripple');
  if (!ripple) return;
  gsap.fromTo(
    ripple,
    { scale: 0.28, opacity: 0.78, backgroundColor: hex },
    {
      scale: 1.55,
      opacity: 0,
      duration: 0.42,
      ease: 'power2.out',
      overwrite: 'auto',
    },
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

  const dots: HTMLElement[] = [];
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
    dots.push(dot);
  }

  let finished = 0;
  dots.forEach((dot, i) => {
    const angle = (Math.PI * 2 * i) / count + (i % 2 === 0 ? 0.14 : -0.14);
    const radius = fullCourse ? 54 + (i % 3) * 26 : 32 + (i % 2) * 18;
    gsap.to(dot, {
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius - (fullCourse ? 18 : 10),
      scale: 0.15,
      opacity: 0,
      duration: fullCourse ? 0.72 : 0.48,
      ease: 'power2.out',
      onComplete: () => {
        finished += 1;
        if (finished >= dots.length) host.remove();
      },
    });
  });
}
