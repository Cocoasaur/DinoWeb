# DinoWeb: first version (archived)

> This branch is an archive of the first version of DinoWeb, built in 2025 and early 2026 with plain HTML, CSS and JavaScript. It is kept for reference and is no longer maintained. The current portfolio is on [`main`](../../tree/main), live at https://cocoasaur.github.io/DinoWeb/.

## Overview

DinoWeb is the personal portfolio of John Jessienel Arquesola (JL). This first version introduced the site's name and dinosaur identity, presented its author and listed selected projects. It is a static site with no build step and no dependencies.

## Screenshots

| Home | About |
|---|---|
| ![Home: a typed greeting on a card over a moving constellation background](screenshots/home-desktop.webp) | ![About: the biography beside a portrait](screenshots/about-desktop.webp) |

| Projects | Phone |
|---|---|
| ![Projects: a searchable, filterable grid of project cards](screenshots/projects-desktop.webp) | <img src="screenshots/home-phone.webp" alt="Home on a phone: the same card, with stacked buttons and a menu button" width="260"> |

## Features

- A constellation background drawn on a canvas (`src/2d-background.js`).
- A typed greeting, and a pill-shaped navigation bar that turns into a menu on phones.
- A project grid with search, a category filter and tag tooltips.
- Light and dark appearance that follows the system setting (`color-scheme`).

## Tech stack

| Area | Technology |
|---|---|
| Markup and styling | HTML5, CSS3 |
| Behaviour | JavaScript (no framework), Canvas 2D |
| Hosting | GitHub Pages |

## Running locally

No build is needed. Serve the folder and open it in a browser:

```sh
python3 -m http.server 8000
# then open http://localhost:8000/
```

## Versions

| Version | Branch |
|---|---|
| Current: CRT board (React, Vite, GSAP, WebGL) | [`main`](../../tree/main) |
| Second: the 3D cube (React, Three.js) | [`backup/old-portfolio-cube`](../../tree/backup/old-portfolio-cube) |
| First: static site (this branch) | `backup/old-portfolio` |
