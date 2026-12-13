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
        <span className="studio-loader-pulse" aria-hidden="true" />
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
      <img
        src="/minipaint-mark.svg"
        alt=""
        width="32"
        height="32"
        className="studio-loader-mark"
        aria-hidden="true"
      />
      <div className="studio-loader-copy">
        <strong>{label}</strong>
        {hint && <small>{hint}</small>}
      </div>
      <span className="studio-loader-bar" aria-hidden="true" />
    </div>
  );
}
