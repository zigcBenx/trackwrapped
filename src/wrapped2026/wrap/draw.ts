import { logoReady } from '../brand/logo'
// Canvas text helpers shared by the holographic gates and the share cards

export const NEON_CSS = '#7dff1a'
export const FONT = '"Archivo", "Arial Black", system-ui, sans-serif'

export type Stretch = 'extra-condensed' | 'condensed' | 'semi-condensed' | 'normal' | 'expanded'

/** `expanded` true/false picks the wide or normal cut; a keyword picks any width Archivo has (62–125%) */
export function setFont(
  ctx: CanvasRenderingContext2D,
  weight: number,
  size: number,
  spacing = 0,
  expanded: boolean | Stretch = true,
) {
  const stretch = typeof expanded === 'string' ? expanded : expanded ? 'expanded' : 'normal'
  // The keyword in the shorthand covers browsers without ctx.fontStretch
  ctx.font = `${stretch} ${weight} ${size}px ${FONT}`
  if ('fontStretch' in ctx) ctx.fontStretch = stretch
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`
}

/** Largest font size (down to `min`) at which `text` fits `maxWidth` */
export function fitFont(
  ctx: CanvasRenderingContext2D,
  text: string,
  weight: number,
  maxSize: number,
  maxWidth: number,
  min = 20,
  spacing = 0,
  stretch: boolean | Stretch = true,
) {
  let size = maxSize
  for (; size > min; size -= 4) {
    setFont(ctx, weight, size, spacing, stretch)
    if (ctx.measureText(text).width <= maxWidth) break
  }
  return size
}

/** Word-wrapped text, centred on x; returns the y below the last line */
export function wrapText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number) {
  const words = text.split(' ')
  let line = ''
  for (const word of words) {
    const next = line ? `${line} ${word}` : word
    if (ctx.measureText(next).width > maxWidth && line) {
      ctx.fillText(line, x, y)
      line = word
      y += lineHeight
    } else {
      line = next
    }
  }
  if (line) ctx.fillText(line, x, y)
  return y + lineHeight
}

/** Neon corner brackets around a rectangle, like a HUD frame */
export function cornerBrackets(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, length: number, width: number) {
  ctx.lineWidth = width
  ctx.beginPath()
  for (const [cx, cy, dx, dy] of [
    [x, y, 1, 1],
    [x + w, y, -1, 1],
    [x, y + h, 1, -1],
    [x + w, y + h, -1, -1],
  ] as const) {
    ctx.moveTo(cx + dx * length, cy)
    ctx.lineTo(cx, cy)
    ctx.lineTo(cx, cy + dy * length)
  }
  ctx.stroke()
}

/**
 * Canvas text only uses a web font once it is loaded. `document.fonts.load()` resolves empty if the
 * Google Fonts stylesheet hasn't been parsed yet, so wait for the faces to exist, then load each weight.
 */
export async function ensureFonts(timeoutMs = 3000) {
  const specs = [500, 600, 700, 800, 900].map((weight) => `${weight} 100px "Archivo"`)
  // The logo: its mark and its wordmark's font (not required: the logo falls back to Archivo)
  await Promise.all([logoReady, document.fonts.load('700 100px "Instrument Sans"').catch(() => [])])
  const deadline = performance.now() + timeoutMs
  while (performance.now() < deadline) {
    await document.fonts.ready
    const loaded = await Promise.all(specs.map((spec) => document.fonts.load(spec).catch(() => [])))
    if (loaded.every((faces) => faces.length > 0)) return true
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  return false
}
