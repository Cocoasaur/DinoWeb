// Decodes a picture and scales it to the width its texture needs, off the
// main thread (pictures.js): done there, a board of pictures held the page
// for most of a second on a phone. Answers { id, bitmap, width, height }
// (the picture's own size), or no bitmap if it couldn't.
self.onmessage = async ({ data: { id, url, width } }) => {
  try {
    const blob = await (await fetch(url)).blob()
    const full = await createImageBitmap(blob)
    const { width: naturalWidth, height: naturalHeight } = full
    let bitmap = full
    if (width < naturalWidth) {
      bitmap = await createImageBitmap(full, { resizeWidth: width, resizeHeight: Math.max(1, Math.round((naturalHeight * width) / naturalWidth)), resizeQuality: 'high' })
      full.close()
    }
    self.postMessage({ id, bitmap, width: naturalWidth, height: naturalHeight }, [bitmap])
  } catch {
    self.postMessage({ id, bitmap: null })
  }
}
