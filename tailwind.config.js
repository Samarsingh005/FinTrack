/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        obsidian: '#0B0D10',
        surface: '#171B22',
        elevated: '#202630',
        ink: '#F4F1EA',
        mute: '#9AA3AE',
        emerald: { DEFAULT: '#35C98A', dim: '#1E7A55' },
        gold: { DEFAULT: '#D6B56D', dim: '#8E7840' },
        violet: { DEFAULT: '#8B7CF6' },
        ruby: '#E16B72',
        amber: '#D9A25E',
      },
      fontFamily: {
        sans: ['"Manrope Variable"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['"Fraunces Variable"', 'ui-serif', 'Georgia', 'serif'],
      },
      borderColor: {
        hairline: 'rgba(244, 241, 234, 0.08)',
      },
      boxShadow: {
        lift: '0 24px 60px -24px rgba(0, 0, 0, 0.7)',
      },
    },
  },
  plugins: [],
};
