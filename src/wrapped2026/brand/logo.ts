import { FONT, NEON_CSS } from '../wrap/draw'

/*
 * The TrackWrapped mark: a running track seen from above (two lanes of an oval), slanted forward like
 * italic type, with a white finish line across the top straight. Next to it the wordmark,
 * TRACK in white and WRAPPED in neon, heavy and wide, leaning the same way.
 *
 * Drawn in code so it stays sharp at any size: on the share cards, on the stadium flags and (as SVG,
 * from the same geometry) on the search screen.
 */

/** Forward lean, as a skew: x += y * SLANT (y up is negative on screen) */
export const SLANT = -0.2

export interface LogoColors {
  /** The track and WRAPPED */
  accent?: string
  /** TRACK and the finish line */
  ink?: string
}

/** The oval, h tall, its box starting at (x, y). Returns its width. */
export function drawMark(ctx: CanvasRenderingContext2D, x: number, y: number, h: number, { accent = NEON_CSS, ink = '#fff' }: LogoColors = {}) {
  const w = h * 1.72
  const band = h * 0.15
  ctx.save()
  // Slant around the mark's vertical centre so it stays in its box
  ctx.transform(1, 0, SLANT, 1, -SLANT * (y + h / 2), 0)
  ctx.lineJoin = 'round'
  // Outer and inner lane lines
  ctx.strokeStyle = accent
  ctx.lineWidth = band
  roundedTrack(ctx, x + band / 2, y + band / 2, w - band, h - band)
  ctx.stroke()
  ctx.lineWidth = band * 0.42
  roundedTrack(ctx, x + band * 1.75, y + band * 1.75, w - band * 3.5, h - band * 3.5)
  ctx.stroke()
  // The finish line, across both lanes at the end of the top straight
  // (from just outside the outer line to just inside the inner one)
  const fx = x + w * 0.66
  const over = h * 0.07
  const inner = band * 1.75 + band * 0.21
  ctx.fillStyle = ink
  ctx.fillRect(fx, y - over, band * 0.62, inner + 2 * over)
  ctx.restore()
  return w
}

function roundedTrack(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const r = h / 2
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.arc(x + w - r, y + r, r, -Math.PI / 2, Math.PI / 2)
  ctx.lineTo(x + r, y + h)
  ctx.arc(x + r, y + r, r, Math.PI / 2, (Math.PI * 3) / 2)
  ctx.closePath()
}

export interface LogoOptions extends LogoColors {
  /** Where x is: the logo's left edge, centre or right edge */
  align?: 'left' | 'center' | 'right'
  /** Mark only, or the wordmark only */
  show?: 'both' | 'mark' | 'word'
  /** A second line under the wordmark, e.g. "2026" (drawn small, spaced) */
  tag?: string
}

/**
 * The full logo, h tall (the mark's height; the wordmark's cap height matches it), vertically
 * centred on y. Returns the drawn width.
 */
export function drawLogo(ctx: CanvasRenderingContext2D, x: number, y: number, h: number, options: LogoOptions = {}) {
  const { accent = NEON_CSS, ink = '#fff', align = 'left', show = 'both', tag } = options
  ctx.save()
  const size = h * 1.05
  ctx.font = `expanded 900 ${size}px ${FONT}`
  if ('fontStretch' in ctx) ctx.fontStretch = 'expanded'
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${-size * 0.02}px`
  const track = ctx.measureText('TRACK').width
  const wrapped = ctx.measureText('WRAPPED').width
  const markW = show === 'word' ? 0 : h * 1.72
  const gap = show === 'both' ? h * 0.32 : 0
  const wordW = show === 'mark' ? 0 : track + wrapped + size * 0.04
  const total = markW + gap + wordW
  const left = align === 'left' ? x : align === 'center' ? x - total / 2 : x - total
  const top = y - h / 2

  if (show !== 'word') drawMark(ctx, left, top, h, { accent, ink })
  if (show !== 'mark') {
    const textX = left + markW + gap
    // Caps sit on the mark's baseline; leaned like the mark
    const baseline = top + h * 0.86
    ctx.transform(1, 0, SLANT, 1, -SLANT * baseline, 0)
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.fillStyle = ink
    ctx.fillText('TRACK', textX, baseline)
    ctx.fillStyle = accent
    ctx.fillText('WRAPPED', textX + track + size * 0.04, baseline)
    if (tag) {
      const tagSize = h * 0.3
      ctx.font = `expanded 700 ${tagSize}px ${FONT}`
      if ('letterSpacing' in ctx) ctx.letterSpacing = `${tagSize * 0.5}px`
      ctx.fillStyle = ink
      ctx.textAlign = 'right'
      ctx.fillText(tag, textX + wordW + tagSize * 0.5, baseline + tagSize * 1.45)
    }
  }
  ctx.restore()
  return total
}
