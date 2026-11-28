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
        sans: ['"JetBrains Mono Variable"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
        display: ['"Unbounded Variable"', '"Arial Black"', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
