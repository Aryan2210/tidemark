// Small inline icon set (stroke icons, 24px grid) so the UI has no icon-font dependency.
type P = { className?: string };
const base = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

export const Logo = ({ className }: P) => (
  <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
    <path d="M2 8c2.5-2 5-2 7.5 0s5 2 7.5 0 3.5-1.5 5 0" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    <path d="M2 13c2.5-2 5-2 7.5 0s5 2 7.5 0 3.5-1.5 5 0" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity=".6" />
    <path d="M2 18c2.5-2 5-2 7.5 0s5 2 7.5 0 3.5-1.5 5 0" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity=".3" />
  </svg>
);
export const TableIcon = ({ className }: P) => (
  <svg {...base} className={className}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 10h18M9 10v10" /></svg>
);
export const Clock = ({ className }: P) => (
  <svg {...base} className={className}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
);
export const DiffIcon = ({ className }: P) => (
  <svg {...base} className={className}><path d="M7 4v12M3 12l4 4 4-4M17 20V8M13 12l4-4 4 4" /></svg>
);
export const User = ({ className }: P) => (
  <svg {...base} className={className}><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></svg>
);
export const Tag = ({ className }: P) => (
  <svg {...base} className={className}><path d="M3 12V4h8l10 10-8 8z" /><circle cx="7.5" cy="8.5" r="1.2" /></svg>
);
export const Undo = ({ className }: P) => (
  <svg {...base} className={className}><path d="M9 14 4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></svg>
);
export const Upload = ({ className }: P) => (
  <svg {...base} className={className}><path d="M12 16V4M7 9l5-5 5 5M4 20h16" /></svg>
);
export const Download = ({ className }: P) => (
  <svg {...base} className={className}><path d="M12 4v12M7 11l5 5 5-5M4 20h16" /></svg>
);
export const Plus = ({ className }: P) => (
  <svg {...base} className={className}><path d="M12 5v14M5 12h14" /></svg>
);
export const Trash = ({ className }: P) => (
  <svg {...base} className={className}><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>
);
export const History = ({ className }: P) => (
  <svg {...base} className={className}><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></svg>
);
export const Play = ({ className }: P) => (
  <svg {...base} className={className}><path d="M7 4v16l13-8z" /></svg>
);
export const Pause = ({ className }: P) => (
  <svg {...base} className={className}><path d="M8 4v16M16 4v16" /></svg>
);
export const Star = ({ className }: P) => (
  <svg {...base} className={className}><path d="m12 3 2.8 5.8 6.2.9-4.5 4.4 1 6.2L12 17.4l-5.5 2.9 1-6.2L3 9.7l6.2-.9z" /></svg>
);
export const X = ({ className }: P) => (
  <svg {...base} className={className}><path d="M6 6l12 12M18 6 6 18" /></svg>
);
export const Refresh = ({ className }: P) => (
  <svg {...base} className={className}><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" /></svg>
);
export const Github = ({ className }: P) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
    <path d="M12 2a10 10 0 0 0-3.2 19.5c.5.1.7-.2.7-.5v-1.7c-2.8.6-3.4-1.3-3.4-1.3-.5-1.2-1.1-1.5-1.1-1.5-.9-.6.1-.6.1-.6 1 .1 1.5 1 1.5 1 .9 1.6 2.4 1.1 3 .9.1-.7.4-1.1.6-1.4-2.2-.3-4.6-1.1-4.6-5 0-1.1.4-2 1-2.7-.1-.3-.4-1.3.1-2.7 0 0 .8-.3 2.8 1a9.6 9.6 0 0 1 5 0c1.9-1.3 2.8-1 2.8-1 .5 1.4.2 2.4.1 2.7.6.7 1 1.6 1 2.7 0 3.9-2.4 4.7-4.6 5 .4.3.7.9.7 1.9V21c0 .3.2.6.7.5A10 10 0 0 0 12 2z" />
  </svg>
);
