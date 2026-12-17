import { useState } from 'react';
import type { UiDictionary } from '../domain/i18n';
import './empty-guide-steps.css';

type EmptyGuide = Pick<UiDictionary['guides']['mixer'], 'title' | 'steps'>;

export function EmptyGuideSteps({
  guide,
  onDismiss,
  dismissLabel,
}: {
  guide: EmptyGuide;
  onDismiss?: () => void;
  dismissLabel?: string;
}) {
  return (
    <div className="empty-guide-steps" aria-label={guide.title}>
      <strong className="empty-guide-title">{guide.title}</strong>
      <ol className="empty-guide-list">
        {guide.steps.slice(0, 3).map((step, index) => (
          <li key={step}>
            <span className="empty-guide-num" aria-hidden="true">
              {index + 1}
            </span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
      {onDismiss && (
        <button
          type="button"
          className="tool-secondary tool-compact empty-guide-dismiss"
          onClick={onDismiss}
        >
          {dismissLabel}
        </button>
      )}
    </div>
  );
}

/**
 * Guia visível de 3 passos para telas sem estado vazio (Mixer, Buscar
 * tinta): aparece até a pessoa dispensar, e a dispensa fica salva.
 */
export function DismissibleGuideSteps({
  guide,
  storageKey,
  dismissLabel,
}: {
  guide: EmptyGuide;
  storageKey: string;
  dismissLabel: string;
}) {
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(storageKey) === '1';
    } catch {
      return false;
    }
  });
  if (dismissed) return null;
  return (
    <EmptyGuideSteps
      guide={guide}
      dismissLabel={dismissLabel}
      onDismiss={() => {
        setDismissed(true);
        try {
          localStorage.setItem(storageKey, '1');
        } catch {
          // Sem storage, dispensa só nesta visita.
        }
      }}
    />
  );
}
