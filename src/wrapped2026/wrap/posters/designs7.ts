import { drawLogo } from '../../brand/logo'
import { backdrop, eventName, footer, neonFill, sport, stats, streak, trio } from './designs5'
import { W, fit, upper, type PosterData, type Photo } from './kit'

/*
 * 29 Headliner: your name, huge, in the heavy italic sports face. The surname in neon, echoed
 * upwards in outline like a stadium screen, the first name under it.
 *
 * Names come in every length, so the surname is sized to the card: as big as fits across it, and
 * when even that is too small to hit hard (a long or double-barrelled name) it splits over two lines.
 * Sizes are measured on the glyphs themselves, italic overhang and accents included.
 */

const MARGIN = 64
const ROOM = W - MARGIN * 2
/** The biggest the surname gets, and the smallest it may be on one line before it splits */
const BIGGEST = 340
const ONE_LINE_MIN = 210

interface Box {
  width: number
  left: number
  ascent: number
}

function setName(ctx: CanvasRenderingContext2D, size: number) {
  sport(ctx, size, 900, true, -size * 0.012)
}

/** The glyphs' own extent at `size` (measureText's width misses the italic overhang) */
function box(ctx: CanvasRenderingContext2D, text: string, size: number): Box {
  setName(ctx, size)
  // The bounds are relative to the alignment point, so measure as it's drawn: from the left
  ctx.textAlign = 'left'
  const m = ctx.measureText(text)
  return { width: m.actualBoundingBoxLeft + m.actualBoundingBoxRight, left: m.actualBoundingBoxLeft, ascent: m.actualBoundingBoxAscent }
}

/** The biggest size, up to `max`, at which every line fits the card */
function sizeFor(ctx: CanvasRenderingContext2D, lines: string[], max: number) {
  let size = max
  while (size > 24 && lines.some((line) => box(ctx, line, size).width > ROOM)) size -= 4
  return size
}

/** Every way to break the surname in two: at a space, or after a hyphen */
function splits(name: string): Array<[string, string]> {
  const out: Array<[string, string]> = []
  for (let i = 1; i < name.length - 1; i++) {
    if (name[i] === ' ') out.push([name.slice(0, i), name.slice(i + 1)])
    else if (name[i - 1] === '-') out.push([name.slice(0, i), name.slice(i)])
  }
  return out
}

/** The surname as one line or two, and the size it's set at */
export function nameLayout(ctx: CanvasRenderingContext2D, surname: string): { lines: string[]; size: number } {
  const single = sizeFor(ctx, [surname], BIGGEST)
  if (single >= ONE_LINE_MIN) return { lines: [surname], size: single }
  let best = { lines: [surname], size: single }
  for (const pair of splits(surname)) {
    const size = sizeFor(ctx, pair, BIGGEST * 0.82)
    if (size > best.size) best = { lines: pair, size }
  }
  return best
}

/**
 * First name and surname. World Athletics writes the surname in capitals ("Žiga BENKO", "Maria
 * Fernanda MURILLO"), so the capitalised words are the surname; otherwise the last word is.
 */
export function splitName(name: string): { first: string; last: string } {
  const parts = name.trim().split(/\s+/)
  const caps = parts.filter((p) => /\p{Lu}.*\p{Lu}/u.test(p) && p === p.toLocaleUpperCase())
  if (caps.length && caps.length < parts.length) return { first: parts.filter((p) => !caps.includes(p)).join(' '), last: caps.join(' ') }
  if (parts.length < 2) return { first: '', last: parts[0] ?? '' }
  return { first: parts.slice(0, -1).join(' '), last: parts[parts.length - 1]! }
}

/** One line of the surname, centred on its glyphs (italic leans right, so textAlign centre sits off) */
function drawLine(ctx: CanvasRenderingContext2D, text: string, size: number, y: number, mode: 'fill' | 'stroke') {
  const b = box(ctx, text, size)
  const x = W / 2 - b.width / 2 + b.left
  if (mode === 'fill') ctx.fillText(text, x, y)
  else ctx.strokeText(text, x, y)
}

export function headliner(ctx: CanvasRenderingContext2D, d: PosterData, photo: Photo) {
  backdrop(ctx, photo, 'centre')
  // Darker where the name sits, so neon on a bright photo still reads
  const low = ctx.createLinearGradient(0, 700, 0, 1600)
  low.addColorStop(0, 'rgba(0,0,0,0)')
  low.addColorStop(0.5, 'rgba(0,0,0,0.45)')
  low.addColorStop(1, 'rgba(0,0,0,0.6)')
  ctx.fillStyle = low
  ctx.fillRect(0, 700, W, 900)
  streak(ctx, -40, 1060, 640, 380, 2)
  streak(ctx, 520, 1640, 1120, 1080, 3)

  drawLogo(ctx, W / 2, 206, 54, { align: 'center', plate: false })
  ctx.textAlign = 'center'
  ctx.fillStyle = 'rgba(255,255,255,0.82)'
  sport(ctx, 30, 500, true, 14)
  ctx.fillText(`${d.year} SEASON · STARRING`, W / 2, 306)

  // The surname: bottom line on a fixed baseline, the others stacked above it
  const name = splitName(d.name)
  const surname = upper(name.last)
  const { lines, size } = nameLayout(ctx, surname)
  const base = 1180
  const baselines: number[] = []
  let y = base
  for (let i = lines.length - 1; i >= 0; i--) {
    baselines[i] = y
    // Each line sits just clear of the accents on the one below
    y -= box(ctx, lines[i]!, size).ascent + size * 0.1
  }

  // The echoes: the top line repeated upwards in fading outline, as far as there's room
  const top = lines[0]!
  const step = box(ctx, top, size).ascent + size * 0.1
  const echoes = lines.length === 1 ? 3 : 1
  ctx.save()
  setName(ctx, size)
  ctx.lineWidth = Math.max(2, size * 0.008)
  for (let k = 1; k <= echoes; k++) {
    const ey = baselines[0]! - step * k
    if (ey - box(ctx, top, size).ascent < 360) break
    ctx.strokeStyle = `rgba(125,255,30,${[0, 0.6, 0.32, 0.16][k]})`
    drawLine(ctx, top, size, ey, 'stroke')
  }
  ctx.restore()

  // The surname itself, neon and glowing
  ctx.save()
  setName(ctx, size)
  ctx.fillStyle = neonFill(ctx, MARGIN, W - MARGIN)
  ctx.shadowColor = 'rgba(125,255,30,0.6)'
  ctx.shadowBlur = 40
  lines.forEach((line, i) => drawLine(ctx, line, size, baselines[i]!, 'fill'))
  ctx.shadowBlur = 0
  lines.forEach((line, i) => drawLine(ctx, line, size, baselines[i]!, 'fill'))
  ctx.restore()

  // The first name under it, spaced wide between two neon dashes
  const first = upper(name.first)
  if (first) {
    ctx.fillStyle = '#fff'
    const firstSize = fit(ctx, first, 76, ROOM - 240, { family: '"Saira", "Archivo", system-ui, sans-serif', weight: 800, italic: true, spacing: 22 })
    ctx.textAlign = 'center'
    const fy = base + 30 + firstSize
    ctx.fillText(first, W / 2 + 11, fy)
    const half = ctx.measureText(first).width / 2
    ctx.fillStyle = 'rgba(125,255,30,0.9)'
    ctx.fillRect(W / 2 - half - 90, fy - firstSize * 0.36, 60, 6)
    ctx.fillRect(W / 2 + half + 30, fy - firstSize * 0.36, 60, 6)
  }

  // The event and the season, under the name
  ctx.textAlign = 'center'
  ctx.fillStyle = 'rgba(255,255,255,0.88)'
  const event = [eventName(d), d.country].filter(Boolean).join('  ·  ')
  fit(ctx, event, 40, ROOM, { family: '"Saira", "Archivo", system-ui, sans-serif', weight: 500, italic: true, spacing: 10 })
  ctx.fillText(event, W / 2, 1376)

  stats(ctx, [['Season best', d.sbUnit], ...trio(d).slice(0, 2)], 60, W - 60, 1450)

  footer(ctx, 1650, true)
}
