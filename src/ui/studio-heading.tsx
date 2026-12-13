import { useRef, type ReactNode, type RefObject } from 'react';
import { HelpCircle } from 'lucide-react';
import { moduleGuides, type ModuleGuide } from '../domain/module-guides';
import { useStudioPreferences } from '../infrastructure/studio-preferences';
import { StudioDialog } from './studio-dialog';

type GuideKey = keyof typeof moduleGuides;

const guideByRef = new Map<ModuleGuide, GuideKey>(
  (Object.entries(moduleGuides) as Array<[GuideKey, ModuleGuide]>).map(
    ([key, value]) => [value, key],
  ),
);

function ModuleGuideDialog({ guide }: { guide: ModuleGuide }) {
  const { t } = useStudioPreferences();
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  function openGuide() {
    const element = dialog.current;
    if (!element || element.open) return;
    element.showModal();
    closeButton.current?.focus();
  }

  function closeGuide() {
    const element = dialog.current;
    if (element?.open) element.close();
    requestAnimationFrame(() => trigger.current?.focus());
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="tool-help-trigger"
        onClick={openGuide}
      >
        <HelpCircle size={15} aria-hidden="true" />
        <span>{t.guideTrigger}</span>
      </button>
      <StudioDialog
        dialogRef={dialog}
        title={guide.title}
        onCancel={(event) => {
          event.preventDefault();
          closeGuide();
        }}
        onClick={(event) => {
          if (event.target === dialog.current) closeGuide();
        }}
      >
        <div className="module-guide-body">
          <div className="module-guide-overview">
            <div className="module-guide-section">
              <strong>{t.guidePurpose}</strong>
              <p>{guide.purpose}</p>
            </div>
            <div className="module-guide-section">
              <strong>{t.guideWhen}</strong>
              <p>{guide.whenToUse}</p>
            </div>
          </div>
          <div className="module-guide-section">
            <strong>{t.guideSteps}</strong>
            <ol className="module-guide-steps">
              {guide.steps.map((step, index) => (
                <li key={step}>
                  <span className="module-guide-step-badge" aria-hidden="true">
                    {index + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </div>
          {guide.note && (
            <p className="module-guide-note" role="note">
              {guide.note}
            </p>
          )}
        </div>
        <div className="studio-dialog-actions">
          <button
            ref={closeButton}
            type="button"
            className="tool-primary"
            onClick={closeGuide}
          >
            {t.guideUnderstand}
          </button>
        </div>
      </StudioDialog>
    </>
  );
}

export function StudioHeading({
  title,
  description,
  guide,
  guideId,
  headingRef,
  children,
}: {
  title: string;
  description: string;
  guide?: ModuleGuide;
  guideId?: GuideKey;
  headingRef?: RefObject<HTMLHeadingElement | null>;
  children?: ReactNode;
}) {
  const { t } = useStudioPreferences();
  const resolvedKey = guideId ?? (guide ? guideByRef.get(guide) : undefined);
  const localizedGuide = resolvedKey ? t.guides[resolvedKey] : guide;
  return (
    <header className="tool-heading">
      <div className="tool-heading-main">
        <h1 ref={headingRef} tabIndex={-1}>
          {title}
        </h1>
        <p>{description}</p>
      </div>
      {(children || localizedGuide) && (
        <div className="tool-heading-side">
          {children}
          {localizedGuide && <ModuleGuideDialog guide={localizedGuide} />}
        </div>
      )}
    </header>
  );
}
