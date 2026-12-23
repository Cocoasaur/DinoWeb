// How quickly the screen answers, in one place. Everything here starts
// moving on the frame after the press and spends its time landing, never
// setting off: a slow start reads as lag however smooth it is.

/** A flight between sections, seconds. */
export const FLIGHT = 0.7

/**
 * A flight's ease: under way within two or three frames (a screen's flight
 * has moved 8 px in about 20 ms), 95% there at three quarters of its time,
 * then a soft landing. Both ends start and stop at rest, with no jolt.
 */
export const flightEase = (t: number): number => 1 - (1 - t ** 1.6) ** 3.2

/** A project or a certificate, from its card to its full-screen place… */
export const OPEN = 0.8
/** …riding the card as the camera zooms in, for this share of it… */
export const OPEN_HOLD = 0.2
/** …and back onto its card. */
export const CLOSE = 0.6

/** The board's zoom in on what is being opened, and back out, seconds. */
export const ZOOM_IN = 0.63
export const ZOOM_OUT = 0.55
