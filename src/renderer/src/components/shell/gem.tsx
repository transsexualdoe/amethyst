/** The app's own mark: a cut amethyst. */
export function Gem({ className = 'size-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden className={className}>
      <path d="M14 7h20l9 12-19 23L5 19z" fill="var(--accent-deep)" />
      <path d="M14 7 5 19h11z" fill="#d8b4fe" />
      <path d="M34 7l9 12H32z" fill="#9333ea" />
      <path d="M14 7h20l-2 12H16z" fill="#c084fc" />
      <path d="M16 19h16l-8 23z" fill="var(--accent)" />
      <path d="M5 19h11l8 23z" fill="#b57bf9" />
      <path d="M43 19H32l-8 23z" fill="#7c3aed" />
    </svg>
  );
}
