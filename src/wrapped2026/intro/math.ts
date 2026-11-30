// Small timing helpers shared by the intro scenes. Everything is a pure function of time,
// so the intro can be replayed, skipped or scrubbed by seeking to any point.

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x))

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/** 0 → 1 as t goes from start to end, clamped */
export const progress = (t: number, start: number, end: number) => clamp01((t - start) / (end - start))

export const easeInQuad = (x: number) => x * x
export const easeOutCubic = (x: number) => 1 - Math.pow(1 - x, 3)
export const easeInOutCubic = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)
export const easeOutExpo = (x: number) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x))

/** Deterministic pseudo random in [0, 1) */
export function hash(n: number) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

/**
 * Brightness of a neon tube / floodlight switched on at `start`:
 * 0 before, a short stuttering flicker, then steady at 1.
 */
export function ignite(t: number, start: number, seed = 0, flickerFor = 0.28) {
  const dt = t - start
  if (dt < 0) return 0
  if (dt >= flickerFor) return 1
  const frame = Math.floor(dt * 32)
  const on = hash(frame + seed * 17.3) > 0.45 ? 1 : 0.08
  return on * lerp(0.35, 1, dt / flickerFor)
}

/** Fade in over `inFor` from `start`, hold, fade out over `outFor` ending at `end` */
export function fadeWindow(t: number, start: number, end: number, inFor = 0.2, outFor = 0.2) {
  return Math.min(progress(t, start, start + inFor), 1 - progress(t, end - outFor, end))
}
