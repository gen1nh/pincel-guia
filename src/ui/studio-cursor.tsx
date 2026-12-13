import { motion, useMotionValue, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { useStudioPreferences } from '../infrastructure/studio-preferences';

type CursorVariant = 'default' | 'interactive' | 'swatch';

const finePointerQuery = '(hover: hover) and (pointer: fine)';

function readTargetState(target: EventTarget | null): {
  variant: CursorVariant;
  swatchColor: string | null;
} {
  if (!(target instanceof HTMLElement)) {
    return { variant: 'default', swatchColor: null };
  }

  const colorHolder = target.closest<HTMLElement>(
    '[data-cursor-color], .swatch-block, .swatch-button, .color-field-sample, .image-live-swatch, .paint-square-swatch, .atelier-card-swatch, .cel-region-chip, .paint-chip, .catalog-swatch',
  );
  if (colorHolder) {
    const explicit = colorHolder.getAttribute('data-cursor-color');
    const bg = explicit ?? getComputedStyle(colorHolder).backgroundColor;
    if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') {
      return { variant: 'swatch', swatchColor: bg };
    }
  }

  const interactive = target.closest(
    'a, button, summary, select, input[type="range"], input[type="checkbox"], [role="button"], [role="tab"]',
  );
  if (
    interactive &&
    !(interactive instanceof HTMLButtonElement && interactive.disabled)
  ) {
    return { variant: 'interactive', swatchColor: null };
  }

  return { variant: 'default', swatchColor: null };
}

/** Desktop-only zero-delay optical reticle cursor that stays above native modal dialogs via the Top Layer. */
export function StudioCursor() {
  const osReduceMotion = useReducedMotion();
  const { prefs } = useStudioPreferences();
  const reduceMotion = osReduceMotion || prefs.reducedMotion === 'reduce';
  const layerRef = useRef<HTMLDivElement>(null);
  const [eligible, setEligible] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia(finePointerQuery).matches,
  );
  const [visible, setVisible] = useState(false);
  const [variant, setVariant] = useState<CursorVariant>('default');
  const [pressed, setPressed] = useState(false);
  const [swatchColor, setSwatchColor] = useState<string | null>(null);

  const rawX = useMotionValue(-100);
  const rawY = useMotionValue(-100);

  useEffect(() => {
    const media = window.matchMedia(finePointerQuery);
    const updateMedia = () => setEligible(media.matches);
    updateMedia();
    media.addEventListener('change', updateMedia);
    return () => media.removeEventListener('change', updateMedia);
  }, []);

  useEffect(() => {
    if (!eligible || reduceMotion) {
      document.body.classList.remove('has-studio-cursor');
      return;
    }

    const layer = layerRef.current as
      | (HTMLDivElement & {
          showPopover?: () => void;
          hidePopover?: () => void;
        })
      | null;
    let topLayerSupported = false;
    let visibleNow = false;
    let bodyHasClass = false;
    let lastTarget: EventTarget | null = null;
    let lastVariant: CursorVariant = 'default';
    let lastSwatch: string | null = null;

    const promoteToTopLayer = () => {
      if (!layer || typeof layer.showPopover !== 'function') return false;
      try {
        if (layer.matches(':popover-open')) layer.hidePopover?.();
        layer.showPopover();
        return true;
      } catch {
        return false;
      }
    };

    topLayerSupported = promoteToTopLayer();

    const releaseCursor = () => {
      lastTarget = null;
      setPressed(false);
      if (visibleNow) {
        visibleNow = false;
        setVisible(false);
      }
      if (bodyHasClass) {
        bodyHasClass = false;
        document.body.classList.remove('has-studio-cursor');
      }
    };

    const syncDialogCursor = () => {
      const hasOpenModal = Boolean(document.querySelector('dialog[open]'));
      if (hasOpenModal) {
        const promoted = promoteToTopLayer();
        if (!promoted && !topLayerSupported) {
          releaseCursor();
        }
      }
    };

    const observer = new MutationObserver(() => {
      syncDialogCursor();
    });
    observer.observe(document.body, {
      subtree: true,
      attributes: true,
      attributeFilter: ['open'],
    });

    const onMove = (event: PointerEvent) => {
      if (event.pointerType && event.pointerType !== 'mouse') return;
      if (
        (!topLayerSupported && document.querySelector('dialog[open]')) ||
        document.body.dataset.cursorBusy === 'true'
      ) {
        releaseCursor();
        return;
      }
      rawX.set(event.clientX);
      rawY.set(event.clientY);
      if (!visibleNow) {
        visibleNow = true;
        setVisible(true);
      }
      if (!bodyHasClass) {
        bodyHasClass = true;
        document.body.classList.add('has-studio-cursor');
      }

      if (event.target !== lastTarget) {
        lastTarget = event.target;
        const state = readTargetState(event.target);
        if (state.variant !== lastVariant) {
          lastVariant = state.variant;
          setVariant(state.variant);
        }
        if (state.swatchColor !== lastSwatch) {
          lastSwatch = state.swatchColor;
          setSwatchColor(state.swatchColor);
        }
      }
    };

    const onDown = (event: PointerEvent) => {
      if (
        event.target instanceof HTMLElement &&
        event.target.closest(
          'label:has(input[type="file"]), .studio-file-btn, .image-upload, .budget-mesh-drop, input[type="file"]',
        )
      ) {
        releaseCursor();
        return;
      }
      setPressed(true);
    };
    const onUp = () => setPressed(false);
    const onClick = (event: MouseEvent) => {
      if (
        event.target instanceof HTMLInputElement &&
        event.target.type === 'file'
      ) {
        releaseCursor();
      }
    };
    const onVisibility = () => {
      if (document.hidden) releaseCursor();
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown, { passive: true });
    window.addEventListener('pointerup', onUp, { passive: true });
    window.addEventListener('pointercancel', onUp, { passive: true });
    window.addEventListener('blur', releaseCursor);
    document.addEventListener('click', onClick, true);
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('mouseleave', releaseCursor);

    return () => {
      observer.disconnect();
      try {
        if (layer?.matches(':popover-open')) layer.hidePopover?.();
      } catch {
        /* ignore cleanup mismatch */
      }
      document.body.classList.remove('has-studio-cursor');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('blur', releaseCursor);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('mouseleave', releaseCursor);
    };
  }, [eligible, reduceMotion, rawX, rawY]);

  if (!eligible || reduceMotion) return null;

  const reticleScale = pressed
    ? 0.84
    : variant === 'swatch'
      ? 1.42
      : variant === 'interactive'
        ? 1.24
        : 1;
  const reticleRotate = pressed
    ? 0
    : variant === 'interactive'
      ? 45
      : 0;
  const dotScale = pressed
    ? 0.7
    : variant === 'swatch'
      ? 1.45
      : variant === 'interactive'
        ? 0.72
        : 1;
  const ringStroke =
    swatchColor ??
    (variant === 'interactive'
      ? 'var(--accent-brand)'
      : 'rgba(243, 239, 230, 0.85)');

  return (
    <div
      ref={layerRef}
      popover="manual"
      className="studio-cursor-layer"
      aria-hidden="true"
    >
      <motion.div
        className="studio-cursor-anchor"
        style={{ x: rawX, y: rawY }}
        animate={{ opacity: visible ? 1 : 0 }}
        transition={{ duration: 0.08 }}
      >
        <motion.svg
          className="studio-cursor-reticle"
          viewBox="0 0 24 24"
          fill="none"
          animate={{ scale: reticleScale, rotate: reticleRotate }}
          transition={{ duration: 0.12, ease: 'easeOut' }}
        >
          <circle
            cx="12"
            cy="12"
            r={variant === 'swatch' ? 9.5 : 8.5}
            stroke={ringStroke}
            strokeWidth={variant === 'swatch' ? 2.2 : 1.2}
            strokeDasharray={variant === 'swatch' ? 'none' : '4 3.5'}
          />
          {variant !== 'swatch' && (
            <path
              d="M12 1.5V4.5M12 19.5V22.5M1.5 12H4.5M19.5 12H22.5"
              stroke={ringStroke}
              strokeWidth="1.25"
              strokeLinecap="round"
            />
          )}
        </motion.svg>
        <motion.span
          className="studio-cursor-dot"
          style={{ backgroundColor: swatchColor ?? 'var(--accent-brand)' }}
          animate={{ scale: dotScale }}
          transition={{ duration: 0.1, ease: 'easeOut' }}
        />
      </motion.div>
    </div>
  );
}
