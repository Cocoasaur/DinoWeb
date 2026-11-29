// The display type's look (index.css .display), written to <html
// data-display-style>: 'solid' (ink letters thickened by an ink outline, a
// hard shadow in the section's accent) or 'outlined' (ntch's sticker look: a
// fill that stands off the screen, a dark outline and a dark hard shadow).
// The outline's and shadow's sizes are --display-stroke and
// --display-shadow-offset (index.css).
export const DISPLAY_STYLE = 'outlined'

if (typeof document !== 'undefined') document.documentElement.dataset.displayStyle = DISPLAY_STYLE
