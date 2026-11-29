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
        // Body copy: open counters, made to stay legible small (and on curved,
        // scanlined, rim-blurred glass).
        sans: ['"Atkinson Hyperlegible Next Variable"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        // Labels, captions, the info block, the HUDs and the smaller display
        // type: a broadcast-caption mono with a width axis.
        mono: ['"Martian Mono Variable"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
        // The big words: dot-matrix, like the pixel wordmark and cursors.
        display: ['"Doto Variable"', '"Martian Mono Variable"', 'ui-monospace', 'monospace'],
      },
    },
  },
  plugins: [],
}
