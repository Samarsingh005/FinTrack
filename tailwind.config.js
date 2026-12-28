/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Mint leads (the frame, headers, nav and links). Orange asks for action. Blue is the extra for investments and info.
        mint: { 950: '#06251B', 900: '#0A3A2B', 800: '#0D5640', 700: '#0F7A57', 600: '#17A673', 400: '#4FE0A3', 300: '#A3F0CB', 100: '#E4F9EF' },
        blue: { 950: '#082B52', 900: '#0B3D70', 800: '#0B5798', 700: '#1272B8', 600: '#218ED0', 400: '#59B8EA', 300: '#8DD0F2', 100: '#E6F4FC' },
        green: { 800: '#087A57', 600: '#10A875', 400: '#43D39E', 100: '#E3F8EF' },
        orange: { 800: '#C95A13', 600: '#F07820', 400: '#FFA04D', 100: '#FFF0E3' },
        // Surfaces and text. Content sits on white and off-white; the blue frame is drawn by the shell.
        obsidian: '#F5FBF8',
        surface: '#FFFFFF',
        elevated: '#E8F5EE',
        ink: '#0C2A20',
        mute: '#587064',
        // Meaning colours.
        emerald: { DEFAULT: '#10A875', dim: '#087A57' },
        brand: { DEFAULT: '#0F7A57', dim: '#0D5640' },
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
        hairline: '#D5E9DF',
      },
      boxShadow: {
        lift: '0 24px 60px -24px rgba(6, 37, 27, 0.45)',
        pop: '0 3px 0 0 rgba(6, 37, 27, 0.9)',
        card: '0 1px 2px rgba(6, 37, 27, 0.05), 0 10px 24px -14px rgba(6, 37, 27, 0.22)',
      },
    },
  },
  plugins: [],
};
