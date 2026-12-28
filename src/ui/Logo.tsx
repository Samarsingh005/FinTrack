import { useId } from 'react';

/** A mint tile with a rupee sign and a small orange spark. The same mark as the app icon. */
export function Logo({ size = 28 }: { size?: number }) {
  // Each logo gets its own gradient id: a hidden copy (the desktop sidebar on a phone) would otherwise break the visible one.
  const gid = `logo-mint-${useId().replace(/:/g, '')}`;
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden>
      <defs>
        <linearGradient id={gid} x1="4" y1="2" x2="28" y2="30" gradientUnits="userSpaceOnUse">
          <stop stopColor="#7CF0BE" />
          <stop offset="1" stopColor="#17A673" />
        </linearGradient>
      </defs>
      <rect x="1.5" y="1.5" width="29" height="29" rx="9.5" fill={`url(#${gid})`} />
      <path d="M9.5 10h10M9.5 14.5h10M10.5 10h4.2a4.5 4.5 0 0 1 0 9h-4.2l9 6.5" stroke="#06251B" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="25.5" cy="6.5" r="2.8" fill="#F07820" stroke="#06251B" strokeWidth="1.2" />
    </svg>
  );
}
