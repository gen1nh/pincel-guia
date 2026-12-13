import { useStudioPreferences } from '../infrastructure/studio-preferences';
import { StudioLoader } from './studio-loader';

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

  if (status && !retry) {
    return <StudioLoader label={prefix ? `${prefix} · ${status}` : status} />;
  }

  return (
    <div className="studio-catalog-status">
      {status && (
        <span role="status">{prefix ? `${prefix} · ${status}` : status}</span>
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
