// A frame meter for development: add ?perf to the address. Shows the median
// and 95th-percentile frame time over the last 120 frames, the frames over
// 50 ms (long), and the quality tier, in a corner above the glass. Never in
// a production build (main.jsx imports it only in development).

export function startPerfMeter(): void {
  const box = document.createElement('div')
  box.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:100;padding:6px 8px;font:11px/1.35 ui-monospace,monospace;color:#9f9;background:rgba(0,0,0,.72);pointer-events:none;white-space:pre'
  document.body.append(box)
  const times: number[] = []
  let last = 0
  let long = 0
  let shownAt = 0
  const loop = (now: number) => {
    if (last) {
      const dt = now - last
      times.push(dt)
      if (times.length > 120) times.shift()
      if (dt > 50) long++
    }
    last = now
    if (now - shownAt > 500 && times.length > 10) {
      shownAt = now
      const sorted = [...times].sort((a, b) => a - b)
      const median = sorted[sorted.length >> 1]
      const p95 = sorted[Math.floor(sorted.length * 0.95)]
      box.textContent = `frame ${median.toFixed(1)} ms (p95 ${p95.toFixed(1)})\nfps ${(1000 / median).toFixed(0)}  long ${long}\ntier ${document.documentElement.dataset.quality}${document.documentElement.hasAttribute('data-moving') ? '  moving' : ''}`
    }
    requestAnimationFrame(loop)
  }
  requestAnimationFrame(loop)
}
