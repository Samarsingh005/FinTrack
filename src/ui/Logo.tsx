/** Three rising bars: the same mark as the app icon. White and light blue on the blue frame, orange for the last. */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden>
      <rect x="5" y="15" width="6" height="11" rx="2" fill="#8DD0F2" />
      <rect x="13" y="10" width="6" height="16" rx="2" fill="#FFFFFF" />
      <rect x="21" y="4" width="6" height="22" rx="2" fill="#F07820" />
    </svg>
  );
}
