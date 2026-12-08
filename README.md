# DinoWeb

[![CI](https://github.com/Cocoasaur/DinoWeb/actions/workflows/ci.yml/badge.svg)](https://github.com/Cocoasaur/DinoWeb/actions/workflows/ci.yml)
[![Deploy](https://github.com/Cocoasaur/DinoWeb/actions/workflows/pages/pages-build-deployment/badge.svg)](https://github.com/Cocoasaur/DinoWeb/actions/workflows/pages/pages-build-deployment)
[![CodeQL](https://github.com/Cocoasaur/DinoWeb/actions/workflows/codeql.yml/badge.svg)](https://github.com/Cocoasaur/DinoWeb/actions/workflows/codeql.yml)

My personal portfolio.

**Live site:** https://cocoasaur.github.io/DinoWeb/

On desktop, the sections sit on a board you pan and zoom, seen through a curved CRT screen drawn in WebGL. On phones and tablets, they form one scrolling page behind the same glass.

## Screenshots

| Desktop: home | Desktop: overview of the board |
|---|---|
| ![Home: the origami dino over its crease pattern, its facets labelled with the sections, through the curved CRT glass](.github/screenshots/desktop-home.webp) | ![The overview: every section's field laid out on the board](.github/screenshots/desktop-overview.webp) |

| Phone: home | Phone: works | Phone: a project | Phone: résumé |
|---|---|---|---|
| <img src=".github/screenshots/phone-home.webp" alt="Home on a phone: the dino above the section menu" width="190"> | <img src=".github/screenshots/phone-works.webp" alt="Works: a card in the sliding row, with the block progress meter" width="190"> | <img src=".github/screenshots/phone-project.webp" alt="A project: its title, summary and tech stack, then its screenshots" width="190"> | <img src=".github/screenshots/phone-resume.webp" alt="The résumé, full screen, with its zoom and download bar" width="190"> |

## Features

- **CRT glass:** the whole site is seen through a curved screen; text, pictures and lines bend with it.
- **Two layouts:** a draggable, zoomable board on desktop (keys 1–7 jump to sections, M shows the overview), and a scrolling page on phones and tablets.
- **Sections:** Works, Experience, Contributions (a live GitHub calendar), Certificates, Craft, About and Contact, with full-screen views for projects, certificates and the résumé/CV (zoom, pinch and download).
- **Performance:** loads only what's needed, adapts its quality to the device, and keeps scrolling smooth on slower phones.
- **Accessibility:** keyboard navigation, visible focus, a skip link, and reduced-motion support.
- **Installable** as a PWA.

## Tech stack

| Area | Technology |
|---|---|
| Framework | React 19, Vite 8 |
| Motion | GSAP 3, CSS scroll-driven animations |
| Rendering | WebGL, Canvas 2D |
| Styling | Tailwind CSS 3 |
| Testing | Playwright, ESLint, Lighthouse CI |
| Hosting | GitHub Pages, via GitHub Actions |

## Running locally

Requires Node.js 22.

```sh
npm ci
npm run dev        # http://localhost:5173/DinoWeb/
npm run check      # production build and size budgets
npm run preview    # serve the build at http://localhost:4173/DinoWeb/
npm run test:e2e   # Playwright tests, against the preview
```

## Quality checks

Every pull request runs lint, a dependency audit, the build with size budgets, the full Playwright suite (Chromium and Firefox), Lighthouse (mobile and desktop) and CodeQL security scanning. Merging to `main` deploys to GitHub Pages.

## Maintenance lock

To take the site offline for a while, hold every visitor on the loading screen with an "Under maintenance" message:

```sh
npm run lock                           # optionally: npm run lock -- "Back on Monday."
npm run unlock
npm run lock:status
```

The lock is stored in the repository variable `MAINTENANCE`, so later deploys stay locked until unlocked. Requires the GitHub CLI (`gh`), signed in.

For how it all works in detail, see [docs/how-it-works.md](docs/how-it-works.md).

## Versions

| Version | Branch | Built with |
|---|---|---|
| Current: CRT board | `main` | React, Vite, GSAP, WebGL |
| Second: the 3D cube | [`backup/old-portfolio-cube`](../../tree/backup/old-portfolio-cube) | React, Three.js |
| First: static site | [`backup/old-portfolio`](../../tree/backup/old-portfolio) | HTML, CSS, JavaScript |

## Author

John Jessienel Arquesola: [GitHub](https://github.com/Cocoasaur) · [LinkedIn](https://linkedin.com/in/jl-arquesola)
