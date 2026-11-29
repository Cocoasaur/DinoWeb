import { gsap } from '../motion/gsap'
import { placeClusters } from './layout'
import { glassInsets } from '../lens/warp'

// After ntch.design's board camera (WORLD and PAN in its bundle): zoom up to
// 1, an elastic edge (rubberCamera, 0.55), arrow keys at 640 px/s, a hop out
// to 0.75 on long flights, the view breathing out while you drag (its
// "press"), and leaning towards the pointer (its "look"). Unlike ntch there
// is no magnet: the board stays exactly where you leave it.
const MAX_ZOOM = 1
// Zooming in on something being opened may go this far.
const FOCUS_ZOOM = 2.6
const MIN_ZOOM = 0.25
const OVERVIEW_MAX = 0.55
const RUBBER = 0.55
const FRICTION = 0.3 // seconds for a fling to lose ~63% of its speed
const DRAG_START = 5 // px before a press becomes a drag
const PAN_SPEED = 640 // px/s, arrow keys
const HOP_ZOOM = 0.75
const SLACK = 0.15 // how far past the outermost clusters the centre may rest, in screens
// Within those outer bounds the middle of the screen may only rest this close
// to some cluster (a share of the screen's width and height, at the zoom it
// is at): the board's empty corners (under Contact, beside Certificates) are
// not somewhere to stop. Dragged further, the board creeps and springs back
// to the nearest cluster, as at the outer edge.
const GUIDE_X = 0.08
const GUIDE_Y = 0.1
// A cluster with nothing under it on the board (the end of its column:
// Contact, Certificates) doesn't let the view rest past its bottom: at most
// this share of the screen's height of the field below its content shows
// above the glass's bottom edge (instead of GUIDE_Y past it, which left the
// bottom half of the screen empty paper). Dragged further, it creeps and springs back.
const CONTACT_BOTTOM_PAD = 0.04
// A section flown to keeps its content inside what the glass shows (its
// glassInsets), with this share of the screen's width to spare: the flight
// zooms out just enough if it wouldn't fit, and until the board is moved by
// hand again the lean may not push it under the rim (Contact's email fills
// the screen's width, and the lean is ~12% of it).
// (0.012 let a section's text sit in the rim's darkened, haloed band, where
// it read as cut off and soft: Experience's company column.)
const FRAME_PAD = 0.035
// Whether that lean limit applies at all (false: the lean is as free after
// a flight as anywhere else, and a wide section can run under the rim).
const FLIGHT_LEAN_GUARD = true
// The view leans towards the pointer: twice ntch's WORLD.lookPx (90 × 60 of
// its 1512 × 982 layout px), which across a whole section is too slight to
// notice. The pointer is smoothed first (ntch's eye, 180 ms), then the lean
// follows it (lookEaseMs 300); halved in the overview (lookOpenScale).
const LOOK_X = 180 / 1512
const LOOK_Y = 120 / 982
const EYE_EASE = 0.18 // seconds
const LOOK_EASE = 0.3 // seconds
const LOOK_OVERVIEW = 0.5
const LOOK_REST = 0.5 // px: within this the lean has arrived
// While you drag (or a fling coasts) the view breathes out by this share,
// around the point you grabbed, and back in once it stops: ntch's press
// (zoom · (1 − 0.08 · press), rising over ~160 ms, falling over 280 ms).
const PRESS_ZOOM = 0.1
// Zoomed out past this the board counts as far (the glass goes dark between
// the fields); back in past FAR_OUT it is near again. A flight's hop (0.75)
// never crosses it.
const FAR_IN = 0.68
const FAR_OUT = 0.74
// The world keeps its own GPU layer (will-change) only while it moves, so at
// rest the browser draws it again at the zoom it stopped at (sharp text close
// up, few tiles zoomed out) instead of scaling one drawing for good.
const MOVING_MS = 280
// Pointer moves under this many px don't move the lean.
const LOOK_JITTER = 6
const PRESS_IN = 0.16 // seconds
const PRESS_OUT = 0.28 // seconds

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const lerp = (a, b, t) => a + (b - a) * t

// ntch's rubber band: past [min, max] a value only creeps, up to `range`.
function rubber(value, min, max, range) {
  const give = d => range * (1 - 1 / ((d * RUBBER) / range + 1))
  return value < min ? min - give(min - value) : value > max ? max + give(value - max) : value
}

/**
 * The free-roam camera over the board. `world` holds the clusters
 * ([data-cluster-key], laid out by placeClusters). The camera is the board
 * point at the middle of the screen and a zoom; it is written to `world` as
 * one transform each frame, and to `world.lensScale` for the lens.
 *
 * Drag (with fling), wheel (pans; Ctrl zooms about the cursor), arrow keys,
 * +/-, 0 for home, M for the overview, 1–7 for each cluster, hash links and
 * keyboard focus all move it. When it comes to rest near a cluster it eases
 * onto it. On top of that the view leans a little towards the pointer (a
 * display-only offset: nothing that reasons about the camera sees it).
 * `onNearest(index, cluster)` reports the cluster nearest the middle, and
 * `onLayout()` that the clusters have been (re)placed.
 */
export function createBoardCamera({ world, onNearest, onOverview, onLayout, onZoom }) {
  const root = document.documentElement
  const cam = { x: 0, y: 0, z: 1 }
  const vel = { x: 0, y: 0 }
  const look = { x: 0, y: 0 } // the lean towards the pointer, screen px
  let pointer = null
  let eye = null // the pointer, smoothed
  let far = false // zoomed out past FAR_IN
  let press = 0 // 0–1: how far the view has breathed out for a drag
  let pressBack = null // { from, t } while it breathes back in
  let pressAt = { x: 0, y: 0 } // the screen point the drag grabbed
  let W = 0
  let H = 0
  let clusters = []
  let boxes = new Map()
  let bounds = null
  let floors = new Set() // the clusters at the end of their column (CONTACT_BOTTOM_PAD)
  let floorInset = 0 // how much of the screen's bottom the glass hides (px)
  let home = { x: 0, y: 0, z: 1 }
  let drag = null // a press, and once it moves, a drag
  let free = null // where a drag or wheel gesture would put the camera without the edge
  let flight = null
  let overview = null // the pose to return to
  let focused = null // while a panel is open: the pose to return to
  let framed = null // the content of the section a flight landed on ({ x0, x1 }, board px), until the board is moved by hand
  let insets = null // what the glass hides along each side (glassInsets)
  let settleTimer = 0
  let layoutTimer = 0
  let nearest = -1
  let written = ''
  const keys = new Set()
  let releasedAt = -Infinity
  let heldOver = null
  const samples = []
  let movedAt = 0
  let moving = false

  function layout() {
    W = window.innerWidth
    H = window.innerHeight
    clusters = [...world.querySelectorAll('[data-cluster-key]')]
    ;({ boxes, bounds } = placeClusters(clusters, W, H))
    // The clusters with nothing under them (none overlapping them across).
    const all = [...boxes.values()]
    // (Measured from where the glass's visible bottom is: it hides a band
    // along the screen's bottom edge.)
    insets = glassInsets(W, H)
    floorInset = insets.bottom
    floors = new Set(all.filter(b => !all.some(o => o !== b && o.y >= b.y + b.h && o.x < b.x + b.w && o.x + o.w > b.x)))
    const hero = boxes.get(clusters.find(el => el.dataset.clusterKey === 'intro')) ?? boxes.values().next().value
    home = { x: hero.x + W / 2, y: hero.y + H / 2, z: 1 }
    written = ''
    onLayout?.()
  }

  // Where the middle of the screen may rest at zoom z.
  function limits(z) {
    const halfW = W / (2 * z)
    const halfH = H / (2 * z)
    let minX = bounds.left + halfW - SLACK * W
    let maxX = bounds.right - halfW + SLACK * W
    let minY = bounds.top + halfH - SLACK * H
    let maxY = bounds.bottom - halfH + SLACK * H
    if (minX > maxX) minX = maxX = (bounds.left + bounds.right) / 2
    if (minY > maxY) minY = maxY = (bounds.top + bounds.bottom) / 2
    return { minX, maxX, minY, maxY }
  }

  // The nearest place the middle of the screen may rest at zoom z: on or
  // near a cluster (GUIDE_X, GUIDE_Y), and inside the outer bounds.
  function allowed(x, y, z) {
    const box = limits(z)
    const gx = (GUIDE_X * W) / z
    const gy = (GUIDE_Y * H) / z
    let best = null
    let bestDistance = Infinity
    for (const b of boxes.values()) {
      const nx = clamp(x, b.x - gx, b.x + b.w + gx)
      // (At the end of a column: no lower than where its bottom, plus
      // CONTACT_BOTTOM_PAD, meets the glass's visible bottom; zoomed out far enough
      // to see all of it, its middle.)
      const low = floors.has(b) ? Math.max(b.y + b.h / 2, b.y + b.h - (H / 2 - floorInset - CONTACT_BOTTOM_PAD * H) / z) : b.y + b.h + gy
      const ny = clamp(y, b.y - gy, low)
      const distance = (nx - x) ** 2 + (ny - y) ** 2
      if (distance < bestDistance) {
        bestDistance = distance
        best = { x: nx, y: ny }
      }
      if (!distance) break
    }
    best ??= { x, y }
    return { x: clamp(best.x, box.minX, box.maxX), y: clamp(best.y, box.minY, box.maxY) }
  }

  const inside = pose => ({ ...pose, ...allowed(pose.x, pose.y, pose.z) })

  // Past where it may rest, each axis only creeps (ntch's rubber band), from
  // the nearest place it may.
  function rubbered(pose) {
    const to = allowed(pose.x, pose.y, pose.z)
    return {
      x: rubber(pose.x, to.x, to.x, (0.25 * W) / pose.z),
      y: rubber(pose.y, to.y, to.y, (0.25 * H) / pose.z),
      z: pose.z,
    }
  }

  function write() {
    // The view: the camera, leaning towards the pointer, and breathed out
    // around the grabbed point while a drag is on.
    const shown = cam.z * (1 - PRESS_ZOOM * press)
    const keep = 1 / cam.z - 1 / shown
    const viewX = cam.x + look.x / cam.z + (pressAt.x - W / 2) * keep
    const viewY = cam.y + look.y / cam.z + (pressAt.y - H / 2) * keep
    const tx = Number((W / 2 - viewX * shown).toFixed(2))
    const ty = Number((H / 2 - viewY * shown).toFixed(2))
    const transform = `translate3d(${tx}px,${ty}px,0) scale(${shown.toFixed(4)})`
    if (transform === written) return
    written = transform
    movedAt = performance.now()
    if (!moving) {
      moving = true
      root.setAttribute('data-moving', '')
    }
    const nowFar = far ? cam.z < FAR_OUT : cam.z < FAR_IN
    if (nowFar !== far) {
      far = nowFar
      // Zoomed out works like the overview: sections are zoom targets.
      root.toggleAttribute('data-far', far)
      onZoom?.(far)
    }
    world.style.transform = transform
    world.lensScale = shown
    // (Where the world's origin is on screen: the lens reads it from here
    // rather than measuring the world every frame.)
    world.lensOrigin = { x: tx, y: ty, scale: shown }
    // The cluster nearest the middle of the screen.
    let best = -1
    let bestDistance = Infinity
    clusters.forEach((el, index) => {
      const box = boxes.get(el)
      const dx = Math.max(box.x - cam.x, 0, cam.x - box.x - box.w)
      const dy = Math.max(box.y - cam.y, 0, cam.y - box.y - box.h)
      const distance = Math.hypot(dx, dy)
      if (distance < bestDistance) {
        bestDistance = distance
        best = index
      }
    })
    if (best !== nearest) {
      nearest = best
      onNearest?.(best, clusters[best])
    }
  }

  function tick() {
    const dt = Math.min(gsap.ticker.deltaRatio() / 60, 0.05)
    if (keys.size && !flight) {
      const dx = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0)
      const dy = (keys.has('ArrowDown') ? 1 : 0) - (keys.has('ArrowUp') ? 1 : 0)
      Object.assign(cam, inside({ ...cam, x: cam.x + (dx * PAN_SPEED * dt) / cam.z, y: cam.y + (dy * PAN_SPEED * dt) / cam.z }))
    }
    // The lean eases towards where the pointer is; none while dragging (the
    // drag stays 1:1), with the pointer away, or under a project page.
    if (pointer) {
      const follow = 1 - Math.exp(-dt / EYE_EASE)
      eye = eye ? { x: eye.x + (pointer.x - eye.x) * follow, y: eye.y + (pointer.y - eye.y) * follow } : { ...pointer }
      // Close enough is there: lets the board come to rest instead of
      // creeping for seconds after the pointer stops.
      if (Math.abs(pointer.x - eye.x) + Math.abs(pointer.y - eye.y) < LOOK_REST) eye = { ...pointer }
    } else eye = null
    let lookX = 0
    let lookY = 0
    if (eye && !drag?.moving && !focused && !root.hasAttribute('data-view')) {
      const share = overview ? LOOK_OVERVIEW : 1
      lookX = clamp((eye.x - W / 2) / (W / 2), -1, 1) * LOOK_X * W * share
      lookY = clamp((eye.y - H / 2) / (H / 2), -1, 1) * LOOK_Y * H * share
    }
    // A section just flown to: the lean keeps its content inside the glass.
    if (FLIGHT_LEAN_GUARD && framed) {
      const pad = FRAME_PAD * W
      const left = (framed.x0 - cam.x) * cam.z + W / 2 - insets.left - pad
      const right = W - insets.right - pad - ((framed.x1 - cam.x) * cam.z + W / 2)
      lookX = clamp(lookX, -Math.max(0, right), Math.max(0, left))
    }
    const ease = 1 - Math.exp(-dt / LOOK_EASE)
    look.x = Math.abs(lookX - look.x) < LOOK_REST ? lookX : look.x + (lookX - look.x) * ease
    look.y = Math.abs(lookY - look.y) < LOOK_REST ? lookY : look.y + (lookY - look.y) * ease

    // Breathe out while dragging or coasting; back in, smoothly, after.
    if (drag?.moving || vel.x || vel.y) {
      pressBack = null
      press += (1 - press) * (1 - Math.exp(-dt / PRESS_IN))
    } else if (press > 0) {
      pressBack ??= { from: press, t: 0 }
      pressBack.t += dt
      const k = Math.min(1, pressBack.t / PRESS_OUT)
      press = pressBack.from * (1 - k * k * (3 - 2 * k))
      if (k >= 1) {
        press = 0
        pressBack = null
      }
    }

    if (!drag?.moving && !free && !flight) {
      // A fling coasts and slows.
      if (vel.x || vel.y) {
        cam.x += vel.x * dt
        cam.y += vel.y * dt
        const keep = Math.exp(-dt / FRICTION)
        vel.x *= keep
        vel.y *= keep
        if (Math.hypot(vel.x, vel.y) * cam.z < 12) {
          vel.x = vel.y = 0
          settle()
        }
      }
      // Past the edge it springs back.
      const target = inside(cam)
      const pull = 1 - Math.exp(-dt / 0.12)
      for (const axis of ['x', 'y']) {
        if (Math.abs(target[axis] - cam[axis]) < 0.5) cam[axis] = target[axis]
        else {
          cam[axis] += (target[axis] - cam[axis]) * pull
          vel[axis] = 0
        }
      }
    }
    write()
    if (moving && performance.now() - movedAt > MOVING_MS) {
      moving = false
      root.removeAttribute('data-moving')
    }
  }

  function stop() {
    framed = null
    flight?.kill()
    flight = null
    root.removeAttribute('data-flying')
    vel.x = vel.y = 0
    window.clearTimeout(settleTimer)
  }

  /** Flies to `pose` (x, y, z), hopping out on long trips. `busy` shows the hourglass meanwhile. */
  function flyTo(pose, { duration = 1.1, ease = 'power3.inOut', instant = false, busy = false, maxZoom = MAX_ZOOM, hop = true } = {}) {
    stop()
    free = null
    const to = inside({ ...pose, z: clamp(pose.z ?? cam.z, MIN_ZOOM / 2, maxZoom) })
    if (instant) {
      Object.assign(cam, to)
      write()
      return
    }
    const from = { ...cam }
    const far = hop && Math.hypot(to.x - from.x, to.y - from.y) * Math.min(from.z, to.z) > W
    const progress = { t: 0 }
    if (busy) root.setAttribute('data-flying', '')
    flight = gsap.to(progress, {
      t: 1,
      duration,
      ease,
      onUpdate() {
        const t = progress.t
        const level = lerp(from.z, to.z, t)
        cam.x = lerp(from.x, to.x, t)
        cam.y = lerp(from.y, to.y, t)
        cam.z = far ? level - (level - Math.min(level, HOP_ZOOM)) * Math.sin(Math.PI * t) : level
      },
      onComplete() {
        flight = null
        root.removeAttribute('data-flying')
      },
    })
  }

  // The pose that frames `el` (a cluster, or something inside one): the
  // cluster's column, and as close to `el` as the cluster's height allows.
  function poseFor(el) {
    const cluster = el.closest('[data-cluster-key]')
    const box = cluster && boxes.get(cluster)
    if (!box) return null
    const half = H / 2
    let y = box.y + half
    if (el !== cluster) {
      // (On screen it is drawn with the lean; take that back out.)
      const rect = el.getBoundingClientRect()
      y = cam.y + (look.y + rect.top + rect.height / 2 - H / 2) / cam.z
    }
    // Zoomed out just enough that its content fits inside what the glass
    // shows (FRAME_PAD to spare), never in.
    const x = box.x + box.w / 2
    const content = contentOf(cluster)
    const reach = content ? Math.max(x - content.x0, content.x1 - x) : 0
    const room = W / 2 - Math.max(insets.left, insets.right) - FRAME_PAD * W
    const z = reach > room ? clamp(room / reach, MIN_ZOOM, 1) : 1
    const shown = H / (2 * z)
    y = box.h > H / z ? clamp(y, box.y + shown, box.y + box.h - shown) : box.y + box.h / 2
    return { x, y, z }
  }

  // The horizontal extent of a cluster's content (its lens blocks), board px.
  function contentOf(cluster) {
    let x0 = Infinity
    let x1 = -Infinity
    for (const el of cluster.querySelectorAll('[data-lens]')) {
      if (!el.offsetWidth) continue
      let x = 0
      let node = el
      while (node && node !== world) {
        x += node.offsetLeft
        node = node.offsetParent
      }
      if (node !== world) continue
      x0 = Math.min(x0, x)
      x1 = Math.max(x1, x + el.offsetWidth)
    }
    return x1 > x0 ? { x0, x1 } : null
  }

  function flyToElement(el, options) {
    const pose = poseFor(el)
    if (!pose) return
    setOverview(false, { fly: false })
    flyTo(pose, options)
    framed = contentOf(el.closest('[data-cluster-key]'))
    // (Where it lands, so that section's entrances can play on the way:
    // useReveals.)
    window.dispatchEvent(new CustomEvent('board:flight', { detail: { target: el.closest('[data-cluster-key]'), duration: options?.duration ?? 1.1 } }))
  }

  /**
   * Flies so `box` ({ x, y, w, h } in board px) fills the screen and holds the
   * board still (no drag, wheel or lean) until release(). For opening a
   * project in place.
   */
  function focusBox(box, { duration = 1 } = {}) {
    focused ??= { ...cam }
    setOverview(false, { fly: false })
    const inset = glassInsets(W, H)
    const z = clamp(Math.min(((W - inset.left - inset.right) * 0.98) / box.w, ((H - inset.top - inset.bottom) * 0.98) / box.h), MIN_ZOOM, MAX_ZOOM)
    flyTo({ x: box.x + box.w / 2, y: box.y + box.h / 2, z }, { duration, ease: 'power3.inOut' })
  }

  /**
   * Opening something (a project, a certificate, a document): the whole
   * picture zooms in on `el` until it nearly fills the glass, past the
   * board's usual zoom, and the board holds still until release().
   */
  function focusOn(el, { duration = 0.75 } = {}) {
    let x = 0
    let y = 0
    let node = el
    while (node && node !== world) {
      x += node.offsetLeft
      y += node.offsetTop
      node = node.offsetParent
    }
    if (node !== world) return
    focused ??= { ...cam }
    setOverview(false, { fly: false })
    const box = { x, y, w: el.offsetWidth, h: el.offsetHeight }
    // (Within what the glass shows: its magnified middle hides a band along each side.)
    const inset = glassInsets(W, H)
    const z = clamp(Math.min(((W - inset.left - inset.right) * 0.92) / box.w, ((H - inset.top - inset.bottom) * 0.92) / box.h), MIN_ZOOM, FOCUS_ZOOM)
    flyTo({ x: box.x + box.w / 2, y: box.y + box.h / 2, z }, { duration, ease: 'power2.inOut', maxZoom: FOCUS_ZOOM, hop: false })
  }

  /** Lets the board go again and flies back to where it was before focus(). */
  function release({ duration = 0.9 } = {}) {
    const back = focused
    focused = null
    releasedAt = performance.now()
    // (Wherever the pointer went over the view, the board settles back
    // unleaned, until the pointer moves over it again.)
    pointer = null
    if (back) flyTo(back, { duration, ease: 'power3.out', maxZoom: FOCUS_ZOOM, hop: false })
  }

  // A gesture has ended. The board stays where it was left (no magnet); only
  // past the outer edge does it spring back, in tick().
  function settle() {
    free = null
  }

  function settleSoon(delay) {
    window.clearTimeout(settleTimer)
    settleTimer = window.setTimeout(settle, delay)
  }

  function setOverview(open, { fly = true } = {}) {
    if (Boolean(overview) === open) return
    if (open) {
      overview = { ...cam }
      const z = clamp(Math.min(W / ((bounds.right - bounds.left) * 1.08), H / ((bounds.bottom - bounds.top) * 1.08)), 0.08, OVERVIEW_MAX)
      if (fly) flyTo({ x: (bounds.left + bounds.right) / 2, y: (bounds.top + bounds.bottom) / 2, z }, { busy: true })
    } else {
      const back = overview
      overview = null
      if (fly) flyTo(back, { busy: true })
    }
    root.toggleAttribute('data-overview', open)
    onOverview?.(open)
  }

  function zoomAt(clientX, clientY, factor) {
    const z = clamp(cam.z * factor, overview ? Math.min(MIN_ZOOM, cam.z) : MIN_ZOOM, MAX_ZOOM)
    const wx = cam.x + (clientX - W / 2) / cam.z
    const wy = cam.y + (clientY - H / 2) / cam.z
    cam.x = wx - (clientX - W / 2) / z
    cam.y = wy - (clientY - H / 2) / z
    cam.z = z
    if (overview && z > OVERVIEW_MAX + 0.05) {
      overview = null
      root.removeAttribute('data-overview')
      onOverview?.(false)
    }
  }

  const blocked = target => target.closest?.('[role="dialog"], .hud')

  // ---- pointer drag ----
  const down = event => {
    if (event.button !== 0 || event.pointerType === 'touch' || blocked(event.target) || focused) return
    drag = { x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY, moving: false }
  }
  const move = event => {
    // (Pointer jitter under LOOK_JITTER px doesn't move the lean. Over something to
    // click the lean holds where the pointer arrived on it, so the target
    // can't slide from under the pointer. A hand arrives from just beside it,
    // so the lean has all but caught up already.)
    const target = drag ? null : event.target.closest?.('a, button, [data-beam-host], [tabindex]:not([tabindex="-1"]), .chess__sq') ?? null
    const holding = target && target === heldOver
    heldOver = target
    if (!holding && event.pointerType !== 'touch' && (!pointer || Math.abs(event.clientX - pointer.x) + Math.abs(event.clientY - pointer.y) >= LOOK_JITTER)) pointer = { x: event.clientX, y: event.clientY }
    if (!drag) return
    if (!drag.moving) {
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < DRAG_START) return
      drag.moving = true
      stop()
      // Keep where the board is drawn: fold the lean into the camera, so the
      // board doesn't drift under the hand as the lean lets go.
      cam.x += look.x / cam.z
      cam.y += look.y / cam.z
      look.x = look.y = 0
      // The view breathes out around the point that was grabbed (kept from
      // the last drag while it is still breathing back in, so nothing jumps).
      if (press < 0.01) pressAt = { x: drag.x, y: drag.y }
      free = { ...cam }
      samples.length = 0
      root.setAttribute('data-dragging', '')
      // (Only when there is one: clearing an empty selection still costs a
      // full selection update.)
      const selection = window.getSelection()
      if (selection && !selection.isCollapsed) selection.removeAllRanges()
    }
    free.x -= (event.clientX - drag.lastX) / cam.z
    free.y -= (event.clientY - drag.lastY) / cam.z
    drag.lastX = event.clientX
    drag.lastY = event.clientY
    Object.assign(cam, rubbered(free))
    const now = performance.now()
    samples.push({ t: now, x: cam.x, y: cam.y })
    while (samples.length && now - samples[0].t > 90) samples.shift()
  }
  // The pointer left the window: the lean settles back.
  const away = event => { if (!event.relatedTarget) pointer = null }
  const swallow = event => {
    event.preventDefault()
    event.stopPropagation()
  }
  const up = () => {
    if (!drag) return
    const moved = drag.moving
    drag = null
    if (!moved) return
    root.removeAttribute('data-dragging')
    free = null
    // The click that ends a drag is not a click.
    window.addEventListener('click', swallow, { capture: true, once: true })
    window.setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 60)
    const first = samples[0]
    const last = samples[samples.length - 1]
    const span = first && last ? (last.t - first.t) / 1000 : 0
    if (span > 0.016 && performance.now() - last.t < 60) {
      vel.x = (last.x - first.x) / span
      vel.y = (last.y - first.y) / span
    }
    if (!vel.x && !vel.y) settleSoon(120)
  }

  // ---- wheel: pan, or zoom with Ctrl (trackpad pinch arrives as Ctrl+wheel) ----
  const wheel = event => {
    if (blocked(event.target)) return
    event.preventDefault()
    if (focused) return
    stop()
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? H : 1
    if (event.ctrlKey) {
      free = null
      zoomAt(event.clientX, event.clientY, Math.exp(-event.deltaY * unit * 0.0025))
    } else {
      free ??= { ...cam }
      free.x += (event.deltaX * unit) / cam.z
      free.y += (event.deltaY * unit) / cam.z
      Object.assign(cam, rubbered(free))
    }
    settleSoon(180)
  }

  // ---- keys ----
  const typing = target => /^(input|textarea|select)$/i.test(target.tagName) || target.isContentEditable
  const keydown = event => {
    // (A key something on the board has used already: a toolkit board's ← →.)
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || typing(event.target) || root.hasAttribute('data-view')) return
    if (event.key.startsWith('Arrow')) {
      event.preventDefault()
      stop()
      keys.add(event.key)
    } else if (event.key === '+' || event.key === '=') zoomAt(W / 2, H / 2, 1.25)
    else if (event.key === '-' || event.key === '_') zoomAt(W / 2, H / 2, 0.8)
    else if (event.key === '0' || event.key === 'Home') {
      setOverview(false, { fly: false })
      flyTo(home, { busy: true })
    } else if (event.key === 'm' || event.key === 'M') setOverview(!overview)
    else if (event.key === 'Escape') setOverview(false)
    else if (/^[1-9]$/.test(event.key) && clusters[Number(event.key) - 1]) flyToElement(clusters[Number(event.key) - 1], { busy: true })
  }
  const keyup = event => {
    if (keys.delete(event.key) && !keys.size) settleSoon(150)
  }

  // ---- links and focus fly the camera ----
  const link = event => {
    if (event.defaultPrevented) return
    const anchor = event.target.closest?.('a[href^="#"]')
    if (!anchor) return
    const id = decodeURIComponent(anchor.getAttribute('href').slice(1))
    // #overview: the whole board at once.
    if (id === 'overview') {
      event.preventDefault()
      setOverview(true)
      return
    }
    const target = id && document.getElementById(id)
    if (!target || !world.contains(target)) return
    event.preventDefault()
    window.history.replaceState(null, '', `#${id}`)
    if (id === 'top') {
      setOverview(false, { fly: false })
      flyTo(home, { busy: true })
    } else flyToElement(target, { busy: true })
  }
  // In the overview, or zoomed out, a click on a cluster flies into it.
  const pick = event => {
    if (!overview && !far) return
    const cluster = event.target.closest?.('[data-cluster-key]')
    if (!cluster) return
    swallow(event)
    flyToElement(cluster, { busy: true })
  }
  const focus = event => {
    // (Focus handed back to what opened a view, as it closes: the board is
    // already flying back to where it was.)
    if (!event.target.matches?.(':focus-visible') || focused || performance.now() - releasedAt < 1500) return
    const rect = event.target.getBoundingClientRect()
    if (rect.top > H * 0.08 && rect.bottom < H * 0.92 && rect.left > W * 0.05 && rect.right < W * 0.95) return
    flyToElement(event.target, { duration: 0.6 })
  }

  // ---- size ----
  const relayout = () => {
    window.clearTimeout(layoutTimer)
    layoutTimer = window.setTimeout(() => {
      const cluster = clusters[nearest]
      const before = cluster && boxes.get(cluster)
      const offset = before && { x: cam.x - before.x, y: cam.y - before.y }
      layout()
      const after = cluster && boxes.get(cluster)
      if (after && offset) Object.assign(cam, inside({ ...cam, x: after.x + offset.x * (W / before.w), y: after.y + offset.y }))
    }, 120)
  }
  const sizes = new ResizeObserver(relayout)

  layout()
  // Every visit starts at home, whatever the address says.
  flyTo(home, { instant: true })
  document.fonts?.ready.then(relayout)
  for (const el of clusters) sizes.observe(el)
  // Sections that arrive later (App mounts them one by one) join the layout.
  const arrivals = new MutationObserver(() => {
    const now = [...world.querySelectorAll('[data-cluster-key]')]
    if (now.length === clusters.length && now.every((el, i) => el === clusters[i])) return
    for (const el of now) sizes.observe(el)
    // (Still at home, untouched: home again in the new layout. Moved: kept.)
    const atHome = Math.abs(cam.x - home.x) + Math.abs(cam.y - home.y) < 1 && Math.abs(cam.z - home.z) < 0.01
    layout()
    if (atHome) flyTo(home, { instant: true })
  })
  arrivals.observe(world, { childList: true, subtree: true })
  root.setAttribute('data-board', '')
  // First in each frame, so the lens (warp.js) bends blocks and traces the
  // section fields from where the camera is now, not a frame behind.
  gsap.ticker.add(tick, false, true)
  window.addEventListener('pointerdown', down)
  window.addEventListener('pointermove', move, { passive: true })
  document.addEventListener('pointerout', away)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', up)
  window.addEventListener('wheel', wheel, { passive: false })
  window.addEventListener('keydown', keydown)
  window.addEventListener('keyup', keyup)
  window.addEventListener('resize', relayout)
  document.addEventListener('click', link)
  world.addEventListener('click', pick, true)
  world.addEventListener('focusin', focus)

  return {
    flyTo,
    flyToElement,
    focus: focusBox,
    focusOn,
    release,
    goHome: () => {
      setOverview(false, { fly: false })
      flyTo(home)
    },
    toggleOverview: () => setOverview(!overview),
    get pose() { return { ...cam } },
    destroy() {
      stop()
      gsap.ticker.remove(tick)
      window.clearTimeout(layoutTimer)
      sizes.disconnect()
      window.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      document.removeEventListener('pointerout', away)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      window.removeEventListener('wheel', wheel)
      window.removeEventListener('keydown', keydown)
      window.removeEventListener('keyup', keyup)
      window.removeEventListener('resize', relayout)
      arrivals.disconnect()
      window.removeEventListener('click', swallow, { capture: true })
      document.removeEventListener('click', link)
      world.removeEventListener('click', pick, true)
      world.removeEventListener('focusin', focus)
      for (const name of ['data-board', 'data-dragging', 'data-overview', 'data-far', 'data-flying', 'data-moving']) root.removeAttribute(name)
      world.style.transform = ''
      world.lensScale = 1
      delete world.lensOrigin
      for (const el of clusters) {
        el.style.left = ''
        el.style.top = ''
      }
    },
  }
}
