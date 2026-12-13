export function StudioLoader({ label }: { label: string }) {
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
