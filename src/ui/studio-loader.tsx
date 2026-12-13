export function StudioLoader({
  label,
  hint,
  variant = 'inline',
}: {
  label: string;
  hint?: string;
  variant?: 'inline' | 'stage' | 'fullscreen';
}) {
  if (variant === 'inline') {
    return (
      <div className="studio-loader" role="status" aria-live="polite">
        <svg
          className="studio-loader-icon"
          viewBox="0 0 28 28"
          width="22"
          height="22"
          fill="none"
          aria-hidden="true"
        >
          <circle
            cx="14"
            cy="14"
            r="10"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeDasharray="44 20"
          />
          <circle cx="10.5" cy="11" r="1.8" fill="var(--accent-brand)" />
          <circle cx="17" cy="10.5" r="1.8" fill="var(--accent)" />
          <circle cx="14" cy="17.5" r="1.8" fill="var(--muted)" />
        </svg>
        <span>{label}</span>
      </div>
    );
  }

  return (
    <div
      className={
        variant === 'fullscreen'
          ? 'studio-loader-centered is-fullscreen'
          : 'studio-loader-centered'
      }
      role="status"
      aria-live="polite"
    >
      <div className="studio-loader-emblem" aria-hidden="true">
        <svg viewBox="0 0 80 80" width="68" height="68" fill="none">
          <circle
            className="studio-loader-orbit"
            cx="40"
            cy="40"
            r="34"
            stroke="currentColor"
            strokeWidth="2"
            strokeDasharray="58 24 14 24"
            strokeLinecap="round"
          />
          <circle
            className="studio-loader-orbit-inner"
            cx="40"
            cy="40"
            r="25"
            stroke="var(--accent-brand)"
            strokeWidth="2"
            strokeDasharray="36 42"
            strokeLinecap="round"
          />
          <path
            d="M36 44 52 26a3 3 0 0 1 4.2 4.2L40.5 47.5Z"
            fill="var(--text)"
          />
          <path
            d="M37 43c-5.6-.8-8 3.2-9.6 6.4-1.6 3.2-4 4.8-7.2 5.6 9.6 4.8 19.2-.8 20-7.2Z"
            fill="var(--accent-brand)"
          />
          <circle className="studio-loader-dot d1" cx="20" cy="22" r="2.6" fill="var(--accent-sky)" />
          <circle className="studio-loader-dot d2" cx="62" cy="54" r="2.6" fill="var(--accent-brand)" />
        </svg>
      </div>
      <div className="studio-loader-copy">
        <strong>{label}</strong>
        {hint && <small>{hint}</small>}
      </div>
      <span className="studio-loader-bar" aria-hidden="true" />
    </div>
  );
}
