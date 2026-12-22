import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useState,
} from 'react';
import { Upload } from 'lucide-react';
import {
  readBenchContext,
  readBenchPhoto,
  saveBenchContext,
  saveBenchPhoto,
  type BenchContext,
} from '../../infrastructure/bench-photos-store';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';
import { AnimatedIcon } from '../../ui/animated-icon';

export type BenchPhotosHandle = {
  /** Persists context and staged photos; false keeps the dialog open. */
  save: () => Promise<boolean>;
};

type StagedPhoto = File | null | undefined;

function PhotoField({
  id,
  label,
  staged,
  onStage,
}: {
  id: string;
  label: string;
  /** undefined = unchanged, null = remove on save, File = replace. */
  staged: StagedPhoto;
  onStage: (next: StagedPhoto) => void;
}) {
  const { t } = useStudioPreferences();
  const bp = t.benchPhotos;
  const [savedFile, setSavedFile] = useState<Blob>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    void readBenchPhoto(id)
      .then((entry) => {
        if (active) setSavedFile(entry);
      })
      .catch(() => {
        if (active) setError(bp.photoReadError);
      });
    return () => {
      active = false;
    };
  }, [id, bp.photoReadError]);
  const visible = staged === undefined ? savedFile : (staged ?? undefined);
  const displayUrl = useMemo(
    () => (visible ? URL.createObjectURL(visible) : ''),
    [visible],
  );
  useEffect(() => {
    if (!displayUrl) return;
    return () => URL.revokeObjectURL(displayUrl);
  }, [displayUrl]);

  function stage(next?: File) {
    if (
      next &&
      (!['image/jpeg', 'image/png', 'image/webp'].includes(next.type) ||
        next.size > 8 * 1024 * 1024)
    ) {
      setError(bp.fileError);
      return;
    }
    setError('');
    onStage(next ?? null);
  }
  return (
    <div className="bench-photo-field">
      {displayUrl && <img src={displayUrl} alt={label} width={160} />}
      <div className="pg-actions pg-actions--pair">
        <label className="tool-secondary studio-file-btn">
          <AnimatedIcon icon={Upload} size={16} anim="lift" />
          <span>{label}</span>
          <input
            type="file"
            className="sr-only"
            accept="image/jpeg,image/png,image/webp"
            onChange={(event) => {
              const next = event.currentTarget.files?.[0];
              if (next) stage(next);
              event.currentTarget.value = '';
            }}
          />
        </label>
        {visible && (
          <button
            type="button"
            className="tool-secondary"
            onClick={() => stage()}
          >
            {bp.removePhoto}
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

/**
 * Bench context and photos for one recipe. Nothing persists while
 * editing: the note dialog's single save calls `save()` through the
 * ref, so closing without saving discards every change together.
 */
const BenchPhotos = forwardRef<BenchPhotosHandle, { recipeId: string }>(
  function BenchPhotos({ recipeId }, ref) {
    const { t } = useStudioPreferences();
    const bp = t.benchPhotos;
    const [context, setContext] = useState<BenchContext>({
      id: recipeId,
      piece: '',
      primer: '',
      light: '',
    });
    const [staged, setStaged] = useState<{
      before: StagedPhoto;
      after: StagedPhoto;
    }>({ before: undefined, after: undefined });
    const [status, setStatus] = useState('');
    const [loaded, setLoaded] = useState(false);
    useEffect(() => {
      let active = true;
      void readBenchContext(recipeId)
        .then((entry) => {
          if (!active) return;
          if (entry) setContext(entry);
          setLoaded(true);
        })
        .catch(() => {
          if (active) setStatus(bp.loadError);
        });
      return () => {
        active = false;
      };
    }, [recipeId, bp.loadError]);

    useImperativeHandle(ref, () => ({
      async save() {
        try {
          if (loaded) await saveBenchContext(context);
          if (staged.before !== undefined) {
            await saveBenchPhoto(
              `${recipeId}:before`,
              staged.before ?? undefined,
            );
          }
          if (staged.after !== undefined) {
            await saveBenchPhoto(
              `${recipeId}:after`,
              staged.after ?? undefined,
            );
          }
          setStaged({ before: undefined, after: undefined });
          setStatus(bp.savedStatus);
          return true;
        } catch {
          setStatus(bp.saveError);
          return false;
        }
      },
    }));

    return (
      <fieldset className="bench-photos">
        <legend>{bp.legend}</legend>
        <p>{bp.localNote}</p>
        {(
          [
            ['piece', bp.piece],
            ['primer', bp.primer],
            ['light', bp.light],
          ] as const
        ).map(([key, title]) => (
          <label key={key}>
            {title}
            <input
              value={context[key]}
              disabled={!loaded}
              maxLength={100}
              onChange={(event) => {
                setContext({ ...context, [key]: event.target.value });
                setStatus('');
              }}
            />
          </label>
        ))}
        {status && <p role="status">{status}</p>}
        <PhotoField
          id={`${recipeId}:before`}
          label={bp.photoBefore}
          staged={staged.before}
          onStage={(before) => setStaged((old) => ({ ...old, before }))}
        />
        <PhotoField
          id={`${recipeId}:after`}
          label={bp.photoAfter}
          staged={staged.after}
          onStage={(after) => setStaged((old) => ({ ...old, after }))}
        />
      </fieldset>
    );
  },
);

export default BenchPhotos;
