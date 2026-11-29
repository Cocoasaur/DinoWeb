/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        concrete: 'var(--concrete)',
        floor: 'var(--floor)',
        ink: 'var(--ink)',
        acid: 'var(--acid)',
      },
      fontFamily: {
        // Body copy: a rounded geometric sans.
        sans: ['"Figtree Variable"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        // Labels, the info block and the views' HUDs: the CRT's own voice.
        mono: ['"JetBrains Mono Variable"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
        // The few big words: heavy and condensed (Archivo's width axis).
        display: ['"Archivo Variable"', '"Arial Narrow"', 'sans-serif-condensed', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
