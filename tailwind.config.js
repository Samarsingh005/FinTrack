/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Greens lead: deep emerald for the frame, mint for links, lime for highlights, teal for variety. Orange asks for action. Blue is the extra for investments and info.
        mint: { 950: '#06251B', 900: '#0A5C40', 800: '#0B7650', 700: '#0D8458', 600: '#19B57C', 400: '#4FE0A3', 300: '#A3F0CB', 100: '#D1F4E1' },
        lime: { 400: '#C6F36B', 300: '#D9F79B', 100: '#EEFBCB' },
        teal: { 800: '#0B6E6A', 600: '#12A39A', 400: '#5CD6CC', 100: '#D0F2EE' },
        blue: { 950: '#082B52', 900: '#0B3D70', 800: '#0B5798', 700: '#1272B8', 600: '#218ED0', 400: '#59B8EA', 300: '#8DD0F2', 100: '#E6F4FC' },
        green: { 800: '#087A57', 600: '#10A875', 400: '#43D39E', 100: '#E3F8EF' },
        orange: { 800: '#C95A13', 600: '#F07820', 400: '#FFA04D', 100: '#FFF0E3' },
        // Surfaces and text. Content sits on white and off-white; the blue frame is drawn by the shell.
        obsidian: '#DDF3E7',
        surface: '#F7FDFA',
        elevated: '#C9E9D8',
        ink: '#0C2A20',
        mute: '#4A6357',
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
        hairline: '#B9DDC8',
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
