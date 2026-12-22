import type { PrimerSetup } from '../../domain/color/primer';
import type { PieceSize } from '../../domain/color/paint-usage';
import { StudioDialog } from '../../ui/studio-dialog';
import { useStudioNotice } from '../../ui/studio-notice';
import { useLayoutEffect, useRef, useState } from 'react';
import { Bookmark, X } from 'lucide-react';
import { AnimatedIcon } from '../../ui/animated-icon';
import { primers } from '../../domain/color/primer';
import type { Preparation } from '../../domain/color/dilution';
import type { RecipePaint } from '../../domain/color/saved-recipe';
import type { MixOrigin } from '../../infrastructure/mix-draft-store';
import { formatMessage } from '../../domain/i18n';
import { recipePaintPreservingIdentity } from './mix-snapshot';
import { readRecipes, updateRecipes } from '../../infrastructure/recipe-store';
import {
  readPersistenceDenied,
  requestStudioPersistence,
} from '../../infrastructure/storage-persist';
import { playStudioSound } from '../../infrastructure/studio-sound';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';

export function SaveRecipe({
  origin,
  paints,
  thinner,
  preparation,
  primer,
  piece,
  active,
  onSaved,
  onOpenAtelier,
  hex,
}: {
  /** Find-colors/correction/share origin saved with the recipe. */
  origin?: MixOrigin;
  paints: RecipePaint[];
  thinner: number;
  preparation: Preparation;
  primer?: PrimerSetup;
  /** Piece size behind the drop estimate, saved with the recipe. */
  piece?: PieceSize;
  active: boolean;
  onSaved: () => void;
  onOpenAtelier?: () => void;
  hex: string;
}) {
  const { t } = useStudioPreferences();
  const s = t.saveRecipe;
  const [name, setName] = useState('');
  const [applicationNote, setApplicationNote] = useState('');
  const notify = useStudioNotice();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedName, setSavedName] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (!active && dialog.current?.open) dialog.current.close();
  }, [active]);

  const [storageError, setStorageError] = useState(false);
  function checkStorage() {
    try {
      readRecipes();
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }
  return (
    <div className="mix-save">
      <button
        type="button"
        className="tool-primary mix-save-trigger"
        aria-haspopup="dialog"
        onClick={() => {
          setError('');
          checkStorage();
          dialog.current?.showModal();
          nameInput.current?.focus();
        }}
      >
        <AnimatedIcon icon={Bookmark} /> {s.button}
      </button>
      {savedName && (
        <p className="mix-saved-bar" role="status">
          <span>
            Salva no Meu ateliê: <strong>{savedName}</strong>
          </span>
          {onOpenAtelier && (
            <button type="button" onClick={onOpenAtelier}>
              Ver no ateliê
            </button>
          )}
          <button
            type="button"
            aria-label="Fechar aviso de receita salva"
            onClick={() => setSavedName('')}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </p>
      )}
      <StudioDialog
        dialogRef={dialog}
        title={s.dialogTitle}
        onCancel={(event) => {
          if (saving) event.preventDefault();
        }}
      >
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            if (storageError || saving || !name.trim()) return;
            setSaving(true);
            setError('');
            try {
              await updateRecipes((current) => [
                ...current,
                {
                  id: crypto.randomUUID(),
                  name: name.trim(),
                  applicationNote: applicationNote.trim() || undefined,
                  paints: paints.map(recipePaintPreservingIdentity),
                  thinner,
                  preparation,
                  primer,
                  ...(piece ? { piece } : {}),
                  hex,
                  // Target, path, distance, confidence and dry-test
                  // feedback travel with the recipe (SavedRecipe.origin).
                  ...(origin ? { origin } : {}),
                } as never,
              ]);
              onSaved();
              void requestStudioPersistence();
              playStudioSound('success');
              setSavedName(name.trim());
              setName('');
              setApplicationNote('');
              dialog.current?.close();
              notify(s.savedNotice);
            } catch {
              setError(t.common.writeError);
            } finally {
              setSaving(false);
            }
          }}
        >
          <div className="mix-save-summary">
            <span
              className="mix-save-swatch pg-swatch-fill"
              style={{ background: hex }}
              aria-hidden="true"
            />
            <span>
              <strong>{hex.toUpperCase()}</strong>
              <span>
                {paints.reduce((sum, paint) => sum + paint.drops, 0)}{' '}
                {paints.reduce((sum, paint) => sum + paint.drops, 0) === 1
                  ? t.common.dropSingular
                  : t.common.dropsPlural}
                {thinner > 0
                  ? ` · ${thinner} ${t.mixer.diluentDropsLabel.toLowerCase()}`
                  : ''}
                {' · '}
                {
                  {
                    color: t.dilution.optionColor,
                    brush: t.dilution.optionBrush,
                    airbrush: t.dilution.optionAirbrush,
                  }[preparation.application]
                }
                {primer
                  ? ` · ${formatMessage(t.primerPreview.primerPrefix, {
                      name: (
                        t.primerPreview.names[
                          primer.hex as keyof typeof t.primerPreview.names
                        ] ??
                        primers.find((item) => item.hex === primer.hex)?.name ??
                        ''
                      ).toLowerCase(),
                    })}`
                  : ''}
              </span>
            </span>
          </div>
          <label>
            {s.nameLabel}
            <input
              ref={nameInput}
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={100}
            />
          </label>
          <label>
            {s.noteLabel}
            <textarea
              value={applicationNote}
              onChange={(event) => setApplicationNote(event.target.value)}
              maxLength={240}
              rows={2}
              placeholder={s.notePlaceholder}
            />
          </label>
          {piece && (
            <span className="mix-save-note">
              Tamanho da peça: {piece.areaCm2} cm² · {piece.coats}{' '}
              {piece.coats === 1 ? 'demão' : 'demãos'} (estimativa de gotas
              salva junto)
            </span>
          )}
          {origin && (
            <span className="mix-save-note">
              {formatMessage(s.originSummary, {
                target: origin.targetName
                  ? `${origin.targetName} (${origin.targetHex.toUpperCase()})`
                  : origin.targetHex.toUpperCase(),
              })}
            </span>
          )}
          {storageError && <p role="alert">{s.storageUnavailable}</p>}
          {error && <p role="alert">{error}</p>}
          <span className="mix-save-note">{s.localNotice}</span>
          {readPersistenceDenied() && (
            <span className="mix-save-note muted">
              {t.common.storageEvictWarning}
            </span>
          )}
          <div className="studio-dialog-actions pg-actions pg-actions--pair">
            <button
              type="button"
              className="tool-secondary"
              disabled={saving}
              onClick={() => dialog.current?.close()}
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              className="tool-primary"
              disabled={storageError || saving || !name.trim()}
            >
              {saving ? s.saving : s.saveButton}
            </button>
          </div>
        </form>
      </StudioDialog>
    </div>
  );
}
