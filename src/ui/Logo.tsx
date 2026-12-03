/** Two nested gold diamonds around an emerald point: the same mark as the app icon. */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden>
      <path d="M16 3 29 16 16 29 3 16Z" stroke="#D6B56D" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M16 9 23 16 16 23 9 16Z" stroke="#D6B56D" strokeWidth="1" strokeLinejoin="round" opacity="0.7" />
      <circle cx="16" cy="16" r="2.4" fill="#35C98A" />
    </svg>
  );
}
