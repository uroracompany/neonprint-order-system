// A large printer that is not printing, with its sheet half out: what is seen when no machine stopped.
export default function PrinterArt() {
  return (
    <svg className="tm-printer" viewBox="0 0 240 168" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <ellipse className="is-shade" cx="120" cy="158" rx="96" ry="7" stroke="none" />
      <path d="M52 92v58M188 92v58M40 153h24M176 153h24M52 132h136" />
      <rect className="is-soft" x="46" y="18" width="148" height="20" rx="10" />
      <path d="M58 28h124" strokeWidth="2" strokeDasharray="2 7" />
      <rect className="is-white" x="22" y="34" width="196" height="58" rx="14" />
      <path className="is-dark" d="M54 62h110a5 5 0 0 1 5 5v5H49v-5a5 5 0 0 1 5-5Z" />
      <rect className="is-dark" x="180" y="46" width="28" height="22" rx="5" />
      <path className="is-pause" d="M190 52.5v9M198 52.5v9" />
      <circle className="is-dark" cx="188" cy="80" r="2" /><circle cx="200" cy="80" r="2" />
      <path className="is-white" d="M62 72h94v58c0 5-6 5-10 2s-8-3-12 0-8 3-12 0-8-3-12 0-8 3-12 0-8-3-12 0-8 3-12 0-12 3-12-2Z" />
      <path className="is-print" d="M74 84h40M74 95h70M74 106h54" />
      <circle className="is-print" cx="137" cy="84" r="4" />
    </svg>
  );
}
