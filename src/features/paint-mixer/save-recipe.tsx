import type { PrimerSetup } from '../../domain/color/primer';
import type { PieceSize } from '../../domain/color/paint-usage';
import { StudioDialog } from '../../ui/studio-dialog';
import { useStudioNotice } from '../../ui/studio-notice';
import { useLayoutEffect, useRef, useState } from 'react';
import { Bookmark } from 'lucide-react';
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
        <Bookmark size={18} aria-hidden="true" /> {s.button}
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
            ×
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
            <small>
              Tamanho da peça: {piece.areaCm2} cm² · {piece.coats}{' '}
              {piece.coats === 1 ? 'demão' : 'demãos'} (estimativa de gotas
              salva junto)
            </small>
          )}
          {origin && (
            <small>
              {formatMessage(s.originSummary, {
                target: origin.targetName
                  ? `${origin.targetName} (${origin.targetHex.toUpperCase()})`
                  : origin.targetHex.toUpperCase(),
              })}
            </small>
          )}
          {storageError && <p role="alert">{s.storageUnavailable}</p>}
          {error && <p role="alert">{error}</p>}
          <small>{s.localNotice}</small>
          {readPersistenceDenied() && (
            <small className="muted">{t.common.storageEvictWarning}</small>
          )}
          <div className="studio-dialog-actions">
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
