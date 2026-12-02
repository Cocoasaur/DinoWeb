/** The "leaves this page" arrow, drawn so no platform swaps in an emoji. */
export function Arrow() {
  return (
    <svg className="arrow" viewBox="0 0 10 10" aria-hidden="true">
      <path d="M1.5 8.5 8.5 1.5M3 1.5h5.5V7" fill="none" stroke="currentColor" strokeWidth="1.3" />
    </svg>
  )
}
