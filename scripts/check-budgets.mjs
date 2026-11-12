// Fails the build when shipped assets exceed the performance budget.
// Run after `vite build`: node scripts/check-budgets.mjs
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { gzipSync } from 'node:zlib'
import process from 'node:process'

const dist = new URL('../dist/', import.meta.url).pathname
const kB = 1000
const BUDGET = {
  initialGzip: 350 * kB,        // JS + CSS referenced by index.html, gzipped
  precache: 1200 * kB,          // everything the service worker installs up front
  heroStill: 150 * kB,          // any image named hero-* (preloaded)
  image: 300 * kB,              // any single image
  heroLoopWebm: 1200 * kB,
  heroLoopMp4: 1800 * kB,
  chapterLoop: 600 * kB,        // any other video
  videoTotal: 4000 * kB,
}

function walk(dir) {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : [path]
  })
}

const files = walk(dist).map(path => ({ path, name: relative(dist, path), size: statSync(path).size }))
const failures = []
const report = []
const check = (label, actual, limit) => {
  report.push(`${actual <= limit ? 'ok  ' : 'FAIL'}  ${label}: ${(actual / kB).toFixed(1)} kB / ${(limit / kB).toFixed(0)} kB`)
  if (actual > limit) failures.push(label)
}

// Initial route: every script, stylesheet and modulepreload in the HTML shell.
const html = readFileSync(join(dist, 'index.html'), 'utf8')
const initial = [...html.matchAll(/(?:src|href)="\/DinoWeb\/(assets\/[^"]+\.(?:js|css))"/g)].map(match => match[1])
check('initial JS + CSS (gzip)', [...new Set(initial)].reduce((sum, name) => sum + gzipSync(readFileSync(join(dist, name))).length, 0), BUDGET.initialGzip)

// Precache: sizes of the URLs listed in the generated worker.
const worker = readFileSync(join(dist, 'sw.js'), 'utf8')
const precached = [...worker.matchAll(/url:"([^"]+)"/g)].map(match => match[1])
check(`service worker precache (${precached.length} files)`, precached.reduce((sum, name) => sum + (files.find(file => file.name === name)?.size ?? 0), 0), BUDGET.precache)

for (const file of files) {
  if (/\.(?:avif|webp|png|jpe?g)$/.test(file.name)) {
    const hero = /assets\/hero-[^/]*\.(?:avif|webp)$/.test(file.name)
    if (hero) check(`hero still ${file.name}`, file.size, BUDGET.heroStill)
    else if (file.size > BUDGET.image) check(`image ${file.name}`, file.size, BUDGET.image)
  }
}

const videos = files.filter(file => /\.(?:webm|mp4)$/.test(file.name))
for (const video of videos) {
  const hero = /hero-loop/.test(video.name)
  const limit = !hero ? BUDGET.chapterLoop : video.name.endsWith('.webm') ? BUDGET.heroLoopWebm : BUDGET.heroLoopMp4
  check(`video ${video.name}`, video.size, limit)
}
check(`all video (${videos.length} files)`, videos.reduce((sum, video) => sum + video.size, 0), BUDGET.videoTotal)

console.log(report.join('\n'))
if (failures.length) {
  console.error(`\nBudget exceeded: ${failures.join('; ')}`)
  process.exit(1)
}
