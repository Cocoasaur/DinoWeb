# DinoWeb: the 3D cube (archived)

> This branch is an archive of the second version of DinoWeb (v1.x, 2026), a portfolio navigated by rotating a 3D cube. It is kept for reference and is no longer maintained. The current portfolio is on [`main`](../../tree/main), live at https://cocoasaur.github.io/DinoWeb/.

## Overview

DinoWeb is the personal portfolio of John Jessienel Arquesola (JL). In this version, a cube rendered in WebGL holds the site: each face is a section. Drag the cube to turn it, then click a face to zoom in and open that page. The front face carries the origami dinosaur, the side, back and top faces open Projects, Skills, Contacts and About, and the bottom face switches between the light and dark themes.

## Screenshots

| Home (light theme) | Home (dark theme) |
|---|---|
| ![Home: the DinoWeb wordmark beside the cube, its front face showing the origami dinosaur, over a grid floor](docs/screenshots/home-desktop.webp) | ![Home in the dark theme: the same layout in deep blue, the cube turned light grey](docs/screenshots/home-dark-desktop.webp) |

| Projects | Skills |
|---|---|
| ![Projects: "Ideas, made real", with a search field, category filters and project cards](docs/screenshots/projects-desktop.webp) | ![Skills: "Skills in perspective", with a layered illustration and the toolkit grouped by category](docs/screenshots/skills-desktop.webp) |

| About | Contacts |
|---|---|
| ![About: "About me", an introduction beside a portrait](docs/screenshots/about-desktop.webp) | ![Contacts: "Have something in mind?", with an email card](docs/screenshots/contacts-desktop.webp) |

| Phone |
|---|
| <img src="docs/screenshots/home-phone.webp" alt="Home on a phone: the wordmark stacked above the cube" width="260"> |

## Features

- A cube rendered with Three.js in a web worker (OffscreenCanvas, `src/workers/cubeRenderer.js`), with a main-thread fallback.
- Drag to rotate, scroll to zoom, and click a face to fly in and open its section.
- Light and dark themes, switched from the cube's bottom face with a wipe transition.
- A project gallery with search and category filters, and a detail view with an image carousel.
- A skills page, an about page, and a contact page.
- A CV viewer (react-pdf) and a GitHub contributions graph.
- A loading screen, a custom cursor, and adaptive rendering quality for slower devices.

## Tech stack

| Area | Technology |
|---|---|
| Framework | React 19, Vite 8 |
| 3D rendering | Three.js, React Three Fiber, React Three Drei |
| Animation | GSAP, CSS keyframes, the View Transitions API |
| Styling | Tailwind CSS, CSS custom properties |
| Type | Inter, Space Grotesk |
| Documents | react-pdf |
| Hosting | GitHub Pages |

## Running locally

Requires Node.js 22 or later.

```sh
npm ci
npm run dev        # http://localhost:5173/DinoWeb/
npm run build      # production build in dist/
npm run preview    # serve the build at http://localhost:4173/DinoWeb/
```

## Versions

| Version | Branch |
|---|---|
| Current: CRT board (React, Vite, GSAP, WebGL) | [`main`](../../tree/main) |
| Second: the 3D cube (this branch) | `backup/old-portfolio-cube` |
| First: static site (HTML, CSS, JavaScript) | [`backup/old-portfolio`](../../tree/backup/old-portfolio) |
