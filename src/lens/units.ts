import { SplitText } from '../motion/gsap'
import { splitChars } from '../motion/text'

// A bend unit: a piece of a text block small enough that bending it on its
// own (warp.ts) follows the glass's curve, so a line arcs and a paragraph
// bows instead of tilting as one slab. Words, the letters of big display
// type, and the odd element that has no text to split (an arrow, a label
// whose text changes live).

// Display type bends letter by letter (it is big enough to show the curve
// within a word), as does text typed letter by letter (data-lens-chars).
const DISPLAY = '[data-r="chars"], .display, [data-lens-chars]'
// A few letters that React rewrites live (a clock, a count) stay whole; a
// line of them is a LiveText. (Text that types itself in splits like any
// other: the typing shows its pieces in turn.)
const WHOLE = '[data-lens-whole]'

// Blocks split since the warp last looked (warp.ts: its mutation observer
// lets the DOM changes of a split pass instead of measuring everything
// again). Anything that splits text inside a lens block notes it here.
const fresh = new Set<Element>()
// (No warp to take them, as on a page without the lens: never let it grow.)
const FRESH_MAX = 512

/** Notes that `block`'s text has just been split into pieces. */
export function noteSplit(block: Element): void {
  if (fresh.size > FRESH_MAX) fresh.clear()
  fresh.add(block)
}

/** The blocks split since the last call (and forgets them). */
export function takeFreshSplits(): Element[] {
  const blocks = [...fresh]
  fresh.clear()
  return blocks
}

// Blocks whose words were changed where they stand (LiveText.tsx): the same
// pieces with new text in them, so only they are measured again.
const changed = new Set<Element>()

/** Notes that the words of `block`, split already, have changed. */
export function reword(block: Element): void {
  if (changed.size > FRESH_MAX) changed.clear()
  changed.add(block)
  noteSplit(block)
}

/** The blocks reworded since the last call (and forgets them). */
export function takeReworded(): Element[] {
  if (!changed.size) return []
  const blocks = [...changed]
  changed.clear()
  return blocks
}

/**
 * Splits every not-yet-split `[data-lens="words"]` block in `root` (or
 * `root` itself) into bend units, each marked `.lens-unit`, and returns how
 * many it split. Idempotent. A block that isn't drawn (it, or a section
 * around it, display: none: as React keeps a section while a lazy one
 * beside it loads) is left for later: split then, whatever in it has no box
 * (a caret) would never become a unit.
 */
export function splitUnits(root: Element): number {
  // Innermost first: a block may hold words blocks of its own (text React
  // replaces, keyed so it arrives as a new element to split).
  const blocks = [...root.querySelectorAll('[data-lens="words"]')].reverse()
  if (root.matches('[data-lens="words"]')) blocks.push(root)
  let split = 0
  for (const block of blocks) {
    if (block.hasAttribute('data-split') || !block.isConnected || !block.getClientRects().length) continue
    block.setAttribute('data-split', '')
    split++
    noteSplit(block)
    const displays = block.matches(DISPLAY)
      ? [block]
      : [...block.querySelectorAll(DISPLAY)].filter(el => !el.parentElement?.closest(DISPLAY) && !el.closest(WHOLE))
    // (splitChars keeps its split, so letters split for an inner block stay.)
    for (const el of displays) {
      splitChars(el as HTMLElement)
      for (const mask of el.querySelectorAll('.split-char-mask')) mask.classList.add('lens-unit')
    }
    if (!block.matches(DISPLAY)) {
      const ignore = [...block.querySelectorAll(`${DISPLAY}, ${WHOLE}, [data-lens="words"]`)]
      SplitText.create(block, { type: 'words', wordsClass: 'lens-unit lens-word', aria: 'none', ...(ignore.length ? { ignore } : {}) })
    }
    // Whatever is left with no unit in or around it (an icon, a whole label)
    // is a unit of its own: the innermost such element (deepest first), so a
    // whole label inside a link is the unit, not the list item around it.
    for (const el of [...block.querySelectorAll('*')].reverse()) {
      if (el.tagName === 'BR' || el.closest('.lens-unit') || el.querySelector('.lens-unit')) continue
      // (An icon is one unit: its own shapes are not.)
      if (el.parentElement?.closest('svg')) continue
      if (!el.getClientRects().length) continue
      // (Something that moves by its own transform keeps it.)
      if (getComputedStyle(el).transform !== 'none') continue
      el.classList.add('lens-unit')
    }
  }
  return split
}

/** The units of a split block, outermost only. */
export function unitsOf(block: Element): HTMLElement[] {
  return [...block.querySelectorAll<HTMLElement>('.lens-unit')].filter(el => !el.parentElement?.closest('.lens-unit'))
}
