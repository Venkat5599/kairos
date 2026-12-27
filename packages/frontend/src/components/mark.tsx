/** The Kairos mark: a bar and an arrow that together read as a K. */
export function Mark({ className = "size-6 shrink-0" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <rect x="3" y="2" width="5" height="20" rx="1.5" />
      <path d="M10 12 17.2 2H22.6L15.4 12 22.6 22H17.2Z" />
    </svg>
  );
}
