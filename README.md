# DinoWeb

Portfolio of John Jessienel Arquesola (JL): a single-page, scroll-driven 2.5D story.
Live at https://cocoasaur.github.io/DinoWeb/.

## Stack

| Area | Technology |
|---|---|
| Framework | React 19, Vite 8 |
| Motion | GSAP 3 (ScrollTrigger), CSS 3D transforms |
| Styling | Tailwind CSS 3, CSS custom properties |
| Type | Space Grotesk, Instrument Serif, Martian Mono |
| Delivery | Installable PWA on GitHub Pages |

## Layout

- `src/content/` — all real copy and data. It follows `scripts/career_documents.py`, which also generates the résumé and CV.
- `src/acts/` — one module per act of the story.
- `src/components/Stage.jsx` — the 2.5D stage: depth layers that shift with the pointer.
- `public/legacy-upgrade.js` — moves returning visitors off the pre-redesign service worker cache.

## Commands

```sh
npm run dev        # local development
npm run check      # production build + size budgets
npm run lint
npm run preview    # serve dist at http://localhost:4173/DinoWeb/
npm run test:e2e   # Playwright, against the preview server
```

The previous WebGL cube site is preserved in the history of `main` up to commit `453e7d6`.
