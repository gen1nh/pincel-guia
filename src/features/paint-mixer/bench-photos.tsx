import { useEffect, useState } from 'react';
import { Upload } from 'lucide-react';
import {
  deleteBenchPhoto,
  readBenchContext,
  readBenchPhoto,
  saveBenchContext,
  saveBenchPhoto,
  type BenchContext,
} from '../../infrastructure/bench-photo-store';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';

function PhotoField({ id, label }: { id: string; label: string }) {
  const [file, setFile] = useState<Blob>();
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void readBenchPhoto(id)
      .then((entry) => {
        if (active) setFile(entry);
      })
      .catch(() => {
        if (active) setError('Não foi possível ler a foto neste navegador.');
      });
    return () => {
      active = false;
    };
  }, [id]);

  useEffect(() => {
    if (!file) {
      setUrl('');
      return;
    }
    const address = URL.createObjectURL(file);
    setUrl(address);
    return () => URL.revokeObjectURL(address);
  }, [file]);

  async function update(next?: File) {
    if (
      next &&
      (!['image/jpeg', 'image/png', 'image/webp'].includes(next.type) ||
        next.size > 8 * 1024 * 1024)
    ) {
      setError('Use uma foto JPG, PNG ou WebP de até 8 MB.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (next) await saveBenchPhoto(id, next);
      else await deleteBenchPhoto(id);
      setFile(next);
    } catch {
      setError('Não foi possível guardar a alteração neste navegador.');
    } finally {
      setBusy(false);
    }
  }

  const { t } = useStudioPreferences();
  const bp = t.benchPhotos;
  return (
    <div>
      {url && <img src={url} alt={label} width={160} />}
      <label className="tool-secondary studio-file-btn">
        <Upload size={14} aria-hidden="true" />
        <span>{label}</span>
        <input
          type="file"
          className="sr-only"
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          onChange={(event) => {
            const next = event.currentTarget.files?.[0];
            if (next) void update(next);
            event.currentTarget.value = '';
          }}
        />
      </label>
      {file && (
        <button
          type="button"
          className="tool-secondary"
          disabled={busy}
          onClick={() => void update()}
        >
          {bp.removePhoto}
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

export default function BenchPhotos({ recipeId }: { recipeId: string }) {
  const { t } = useStudioPreferences();
  const bp = t.benchPhotos;
  const [context, setContext] = useState<BenchContext>({
    id: recipeId,
    piece: '',
    primer: '',
    light: '',
  });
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

  return (
    <fieldset>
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
      <button
        type="button"
        className="tool-secondary"
        disabled={!loaded}
        onClick={() => {
          void saveBenchContext(context)
            .then(() => setStatus(bp.savedStatus))
            .catch(() => setStatus(bp.saveError));
        }}
      >
        {bp.saveButton}
      </button>
      {status && <p role="status">{status}</p>}
      <PhotoField id={`${recipeId}:before`} label={bp.photoBefore} />
      <PhotoField id={`${recipeId}:after`} label={bp.photoAfter} />
    </fieldset>
  );
}
