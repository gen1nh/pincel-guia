import { useStudioPreferences } from '../infrastructure/studio-preferences';
import { StudioLoader } from './studio-loader';

/**
 * Catalog loading/error status. The loader store still publishes its
 * status text in Portuguese; map the two known states to the active
 * dictionary so en/es never leak PT here.
 */
export function CatalogStatus({
  status,
  retry,
  prefix,
  onAfterRetry,
}: {
  status?: string;
  retry?: () => void;
  prefix?: string;
  onAfterRetry?: () => void;
}) {
  const { t } = useStudioPreferences();
  if (!status && !retry) return null;

  const label =
    status === 'Carregando catálogo…'
      ? t.common.catalogLoading
      : status === 'Catálogo indisponível'
        ? t.common.catalogUnavailable
        : status;
  const text = label ? (prefix ? `${prefix} · ${label}` : label) : undefined;

  if (text && !retry) {
    return <StudioLoader label={text} />;
  }

  return (
    <div className="studio-catalog-status">
      {text && (
        <span role={retry ? 'alert' : 'status'} aria-live="polite">
          {text}
        </span>
      )}
      {retry && (
        <button
          type="button"
          className="tool-secondary tool-compact"
          onClick={() => {
            retry();
            onAfterRetry?.();
          }}
        >
          {t.common.retry}
        </button>
      )}
    </div>
  );
}
