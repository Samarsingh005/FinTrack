/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // The palette from the design brief. Blue leads; green means income and growth; orange asks for action.
        blue: { 950: '#082B52', 900: '#0B3D70', 800: '#0B5798', 700: '#1272B8', 600: '#218ED0', 400: '#59B8EA', 300: '#8DD0F2', 100: '#E6F4FC' },
        green: { 800: '#087A57', 600: '#10A875', 400: '#43D39E', 100: '#E3F8EF' },
        orange: { 800: '#C95A13', 600: '#F07820', 400: '#FFA04D', 100: '#FFF0E3' },
        // Surfaces and text. Content sits on white and off-white; the blue frame is drawn by the shell.
        obsidian: '#F6FAFD',
        surface: '#FFFFFF',
        elevated: '#EAF3FA',
        ink: '#0F2742',
        mute: '#5D6F86',
        // Meaning colours.
        emerald: { DEFAULT: '#10A875', dim: '#087A57' },
        brand: { DEFAULT: '#1272B8', dim: '#0B5798' },
        reward: '#F2B63C',
        violet: { DEFAULT: '#7C6CF2' },
        ruby: '#D94B4B',
        amber: '#F07820',
      },
      fontFamily: {
        sans: ['"Inter Variable"', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        display: ['"Bricolage Grotesque Variable"', '"Inter Variable"', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
      },
      borderColor: {
        hairline: '#DCE7F0',
      },
      boxShadow: {
        lift: '0 24px 60px -24px rgba(8, 43, 82, 0.45)',
        pop: '0 3px 0 0 rgba(8, 43, 82, 0.9)',
        card: '0 1px 2px rgba(8, 43, 82, 0.05), 0 10px 24px -14px rgba(8, 43, 82, 0.22)',
      },
    },
  },
  plugins: [],
};
