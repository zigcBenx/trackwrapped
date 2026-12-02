import markUrl from './tw-mark.png'

/*
 * The TrackWrapped logo, as on trackwrapped.com: the T⚡W mark (white T, neon bolt and W) with a soft
 * neon glow, then TRACKWRAPPED in Instrument Sans bold, tight, white fading to grey.
 * It always sits on black: drawn on a black plate, which disappears on black backgrounds and reads
 * as a badge on photos and light cards.
 */

const mark = new Image()
mark.src = markUrl
/** Resolves once the mark can be drawn (it is inlined, so this is near-instant) */
export const logoReady: Promise<void> = mark.decode().catch(() => undefined)

const MARK_ASPECT = 259 / 200
const WORD_FONT = '"Instrument Sans", "Archivo", system-ui, sans-serif'

export interface LogoOptions {
  /** Where x is: the logo's left edge, centre or right edge */
  align?: 'left' | 'center' | 'right'
  /** Mark only, or the wordmark only */
  show?: 'both' | 'mark' | 'word'
  /** After the wordmark, e.g. "2026" (neon, spaced) */
  tag?: string
  /** The black plate behind it (on by default) */
  plate?: boolean
}

/** Draws the T⚡W mark, h tall, its box starting at (x, y). Returns its width. */
export function drawMark(ctx: CanvasRenderingContext2D, x: number, y: number, h: number) {
  const w = h * MARK_ASPECT
  if (!mark.complete || !mark.naturalWidth) return w
  ctx.save()
  ctx.shadowColor = 'rgba(163,230,53,0.5)'
  ctx.shadowBlur = h * 0.2
  ctx.drawImage(mark, x, y, w, h)
  ctx.restore()
  return w
}

function wordFont(ctx: CanvasRenderingContext2D, size: number) {
  ctx.font = `700 ${size}px ${WORD_FONT}`
  if ('fontStretch' in ctx) ctx.fontStretch = 'normal'
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${-size * 0.05}px`
}

/**
 * The full logo, h tall (the mark's height; the wordmark is half that, as on the site), vertically
 * centred on y. Returns the drawn width, plate included.
 */
export function drawLogo(ctx: CanvasRenderingContext2D, x: number, y: number, h: number, options: LogoOptions = {}) {
  const { align = 'left', show = 'both', tag, plate = true } = options
  ctx.save()
  const size = h * 0.5
  wordFont(ctx, size)
  const word = ctx.measureText('TRACKWRAPPED').width
  let tagW = 0
  const tagSize = size * 0.78
  if (tag && show !== 'mark') {
    ctx.font = `700 ${tagSize}px ${WORD_FONT}`
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${tagSize * 0.18}px`
    tagW = ctx.measureText(tag).width + size * 0.45
  }
  const markW = show === 'word' ? 0 : h * MARK_ASPECT
  const gap = show === 'both' ? h * 0.2 : 0
  const wordW = show === 'mark' ? 0 : word + tagW
  const pad = plate ? h * 0.3 : 0
  const total = markW + gap + wordW + pad * 2
  const left = align === 'left' ? x : align === 'center' ? x - total / 2 : x - total

  if (plate) {
    const plateH = (show === 'word' ? size * 1.3 : h) + pad * 1.4
    ctx.fillStyle = '#000'
    ctx.beginPath()
    ctx.roundRect(left, y - plateH / 2, total, plateH, Math.min(plateH * 0.3, h * 0.32))
    ctx.fill()
  }
  const inner = left + pad
  if (show !== 'word') drawMark(ctx, inner, y - h / 2, h)
  if (show !== 'mark') {
    const textX = inner + markW + gap
    const baseline = y + size * 0.36
    wordFont(ctx, size)
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    const fade = ctx.createLinearGradient(textX, 0, textX + word, 0)
    fade.addColorStop(0, '#ffffff')
    fade.addColorStop(1, '#9ca3af')
    ctx.fillStyle = fade
    ctx.fillText('TRACKWRAPPED', textX, baseline)
    if (tag) {
      ctx.font = `700 ${tagSize}px ${WORD_FONT}`
      if ('letterSpacing' in ctx) ctx.letterSpacing = `${tagSize * 0.18}px`
      ctx.fillStyle = '#d7f409'
      ctx.fillText(tag, textX + word + size * 0.45, baseline)
    }
  }
  ctx.restore()
  return total
}
