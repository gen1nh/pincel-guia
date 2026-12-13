import { useEffect, useRef } from 'react';
import { Accessibility, RotateCcw, Volume2 } from 'lucide-react';
import {
  languageOptions,
  type TextScaleOption,
} from '../domain/i18n';
import { playStudioSound } from '../infrastructure/studio-sound';
import { useStudioPreferences } from '../infrastructure/studio-preferences';
import { StudioDialog } from './studio-dialog';

const scaleOptions: readonly TextScaleOption[] = ['100', '112', '125'];

export function AccessibilityPanel() {
  const { prefs, t, updatePrefs, resetPrefs } = useStudioPreferences();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  function openPanel() {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    closeRef.current?.focus();
  }

  function closePanel() {
    const dialog = dialogRef.current;
    if (dialog?.open) dialog.close();
    requestAnimationFrame(() => triggerRef.current?.focus());
  }

  useEffect(() => {
    function onShortcut(event: KeyboardEvent) {
      if (
        event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        event.key.toLowerCase() === 'a'
      ) {
        event.preventDefault();
        openPanel();
      }
    }
    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  }, []);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="studio-a11y-trigger"
        aria-label={t.a11y.triggerLabel}
        title={`${t.a11y.triggerLabel} (Alt+A)`}
        onClick={openPanel}
      >
        <Accessibility size={18} aria-hidden="true" />
      </button>

      <StudioDialog
        dialogRef={dialogRef}
        title={t.a11y.dialogTitle}
        onCancel={(event) => {
          event.preventDefault();
          closePanel();
        }}
        onClick={(event) => {
          if (event.target === dialogRef.current) closePanel();
        }}
      >
        <div className="a11y-panel-body is-compact">
          <div className="a11y-top-grid">
            <section className="a11y-section" aria-label={t.a11y.languageHeading}>
              <h3>{t.a11y.languageHeading}</h3>
              <div
                className="a11y-pill-row"
                role="group"
                aria-label={t.a11y.languageHeading}
              >
                {languageOptions.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="a11y-pill-btn"
                    aria-pressed={prefs.language === item.id}
                    onClick={() => updatePrefs({ language: item.id })}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </section>

            <section className="a11y-section" aria-label={t.a11y.textSizeLabel}>
              <h3>{t.a11y.textSizeLabel}</h3>
              <div
                className="a11y-pill-row"
                role="group"
                aria-label={t.a11y.textSizeLabel}
              >
                {scaleOptions.map((option) => (
                  <button
                    key={option}
                    type="button"
                    className="a11y-pill-btn"
                    aria-pressed={prefs.textScale === option}
                    onClick={() => updatePrefs({ textScale: option })}
                  >
                    {t.a11y.textSizes[option]}
                  </button>
                ))}
              </div>
            </section>
          </div>

          <section className="a11y-section" aria-label={t.a11y.visualHeading}>
            <h3>{t.a11y.visualHeading}</h3>
            <div className="a11y-toggles-grid">
              <label className="a11y-toggle-row" title={t.a11y.highContrastHint}>
                <input
                  type="checkbox"
                  checked={prefs.highContrast}
                  onChange={(event) =>
                    updatePrefs({ highContrast: event.target.checked })
                  }
                />
                <span>
                  <strong>{t.a11y.highContrast}</strong>
                </span>
              </label>

              <label className="a11y-toggle-row" title={t.a11y.wideSpacingHint}>
                <input
                  type="checkbox"
                  checked={prefs.wideSpacing}
                  onChange={(event) =>
                    updatePrefs({ wideSpacing: event.target.checked })
                  }
                />
                <span>
                  <strong>{t.a11y.wideSpacing}</strong>
                </span>
              </label>

              <label className="a11y-toggle-row" title={t.a11y.reducedMotionHint}>
                <input
                  type="checkbox"
                  checked={prefs.reducedMotion === 'reduce'}
                  onChange={(event) =>
                    updatePrefs({
                      reducedMotion: event.target.checked ? 'reduce' : 'system',
                    })
                  }
                />
                <span>
                  <strong>{t.a11y.reducedMotion}</strong>
                </span>
              </label>

              <div className="a11y-sound-row">
                <label className="a11y-toggle-row" title={t.a11y.soundEffectsHint}>
                  <input
                    type="checkbox"
                    checked={prefs.soundEnabled}
                    onChange={(event) =>
                      updatePrefs({ soundEnabled: event.target.checked })
                    }
                  />
                  <span>
                    <strong>{t.a11y.soundEffects}</strong>
                  </span>
                </label>
                <button
                  type="button"
                  className="tool-secondary tool-compact"
                  disabled={!prefs.soundEnabled}
                  onClick={() => playStudioSound('complete')}
                >
                  <Volume2 size={14} aria-hidden="true" /> {t.a11y.testSound}
                </button>
              </div>
            </div>
          </section>

          <section className="a11y-section" aria-label={t.a11y.shortcutsHeading}>
            <h3>{t.a11y.shortcutsHeading}</h3>
            <dl className="a11y-shortcuts-list">
              {t.a11y.shortcuts.map((item) => (
                <div key={item.keys}>
                  <dt>
                    <kbd>{item.keys}</kbd>
                  </dt>
                  <dd>{item.description}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>

        <div className="studio-dialog-actions a11y-dialog-footer">
          <button
            type="button"
            className="tool-secondary"
            onClick={resetPrefs}
          >
            <RotateCcw size={15} aria-hidden="true" />
            {t.a11y.resetButton}
          </button>
          <button
            ref={closeRef}
            type="button"
            className="tool-primary"
            onClick={closePanel}
          >
            {t.a11y.closeButton}
          </button>
        </div>
      </StudioDialog>
    </>
  );
}
