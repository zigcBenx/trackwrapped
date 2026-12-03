import { SEASON } from '../../config/season'
import { drawLogo, logoReady } from '../../brand/logo'
import { FONT, NEON_CSS } from '../draw'
import { funFacts } from '../funFacts'
import type { WrapStats } from '../stats'

/*
 * Shared kit for the photo posters: the season boiled down to the lines a poster needs, the photo
 * (yours, or the stadium when you haven't added one) and the drawing tricks the designs share.
 *
 * Instagram covers the top ~250px and the bottom ~340px of a story: anything that must be read
 * sits between SAFE_TOP and SAFE_BOTTOM. The photo itself goes edge to edge.
 */

export const W = 1080
export const H = 1920
export const SAFE_TOP = 260
export const SAFE_BOTTOM = 1580
export const NEON = NEON_CSS
export const SITE = 'trackwrapped.com'

export const SERIF = '"DM Serif Display", Georgia, serif'
export const MONO = '"Space Mono", "Courier New", monospace'
export const MARKER = '"Permanent Marker", "Comic Sans MS", cursive'

// ---- The season, as poster copy

/** A song as the cards show it: Spotify's title, the artist when known, the cover art when it loaded */
export interface Song {
  title: string
  artist: string
  cover: (CanvasImageSource & { width: number; height: number }) | null
}

export interface PosterData {
  year: number
  name: string
  first: string
  last: string
  country: string
  event: string
  /** "11.03" for runs, "7.85" for jumps and throws */
  sb: string
  /** "11.03s", "7.85m" */
  sbUnit: string
  unit: 's' | 'm'
  field: boolean
  sbCity: string | null
  sbDate: string | null
  sbMeet: string | null
  sbWind: number | null
  /** The season best is also an all-time best */
  sbIsPb: boolean
  /** The all-time best from an earlier season, when this one didn't beat it */
  pastBest: { mark: string; year: number } | null
  /** Races per month, January first */
  perMonth: number[]
  /** The competition the season best came at, and where they finished there */
  sbPlace: number | null
  races: number
  /** "races" or "comps" */
  racesWord: string
  meets: number
  wins: number
  podiums: number
  fourths: number
  pbs: number
  countries: number
  cities: number
  countryCodes: string[]
  cityNames: string[]
  opponents: number
  beaten: number
  archetype: { title: string; line: string }
  /** Main event marks in date order (for charts) and the season's first → best */
  marks: Array<{ value: number; mark: string; date: string; place: number | null; wind: number | null; city: string | null; legal: boolean }>
  progress: { first: string; best: string; delta: string } | null
  /** Short honest lines about the season ("4th ×3: medal-adjacent") */
  roasts: Array<{ label: string; value: string; quip: string }>
  /** The meets, in order */
  tour: Array<{ date: string; city: string; country: string; meet: string }>
  reaction: number | null
  /** The walk-out song, when one was picked (set by the wrap; the design vote shows a stand-in) */
  song?: Song | null
  avgWind: number | null
}

/** "1 win", "3 wins" */
export const count = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`

/** "10.38" → 10.38, "1:52.31" → 112.31, "7.85" → 7.85; DNF/DQ → null */
export function markValue(mark: string | null | undefined) {
  if (!mark) return null
  const clean = mark.replace(/[^\d:.]/g, '')
  if (!clean) return null
  const parts = clean.split(':').map(Number)
  if (parts.some(Number.isNaN)) return null
  return parts.reduce((total, part) => total * 60 + part, 0)
}

export function posterData(stats: WrapStats, reaction: number | null = null): PosterData {
  const parts = stats.athleteName.trim().split(/\s+/)
  const first = parts[0] ?? stats.athleteName
  const last = parts.length > 1 ? parts.slice(1).join(' ') : first
  const field = stats.kind === 'jump' || stats.kind === 'throw'
  const results = stats.results ?? []
  const main = results.filter((r) => r.discipline === stats.discipline)
  // A wind-aided mark (over +2.0 m/s) is shown, as "15.72w", but never counts as a best
  const marks = main
    .map((r) => ({
      value: markValue(r.mark),
      mark: `${r.mark ?? ''}${!r.legal && r.wind !== null && r.wind > 2 ? 'w' : ''}`,
      date: r.date,
      place: r.place,
      wind: r.wind,
      city: r.city,
      legal: r.legal !== false,
    }))
    .filter((m): m is PosterData['marks'][number] => m.value !== null)
  const legal = marks.filter((m) => m.legal)
  let progress: PosterData['progress'] = null
  if (legal.length >= 2) {
    const firstMark = legal[0]!
    const best = field ? Math.max(...legal.map((m) => m.value)) : Math.min(...legal.map((m) => m.value))
    const gain = field ? best - firstMark.value : firstMark.value - best
    if (gain > 0.001) {
      progress = {
        first: firstMark.mark,
        best: legal.find((m) => m.value === best)!.mark,
        delta: field ? `+${gain.toFixed(2)}m` : `−${gain.toFixed(2)}s`,
      }
    }
  }
  const winds = main.map((r) => r.wind).filter((w): w is number => w !== null)
  const tour = (stats.tour ?? []).map((stop) => ({
    date: stop.date,
    city: stop.city ?? '',
    country: stop.country ?? '',
    meet: stop.competition ?? '',
  }))
  return {
    year: SEASON,
    name: stats.athleteName,
    first,
    last,
    country: stats.country ?? '',
    event: stats.discipline,
    sb: stats.seasonBest,
    sbUnit: `${stats.seasonBest}${field ? 'm' : 's'}`,
    unit: field ? 'm' : 's',
    field,
    sbCity: stats.bestDay?.city ?? null,
    sbDate: stats.seasonBestAt?.date ?? stats.bestDay?.date ?? null,
    sbMeet: stats.seasonBestAt?.competition ?? stats.bestDay?.competition ?? null,
    sbWind: stats.seasonBestAt?.wind ?? stats.bestDay?.wind ?? null,
    sbIsPb: !stats.pastSelf && stats.personalBests > 0,
    pastBest: stats.pastSelf ? { mark: stats.pastSelf.mark, year: stats.pastSelf.year } : null,
    perMonth: stats.racesPerMonth?.length === 12 ? stats.racesPerMonth : new Array<number>(12).fill(0),
    sbPlace: stats.bestDay?.place ?? null,
    races: stats.races,
    racesWord: field ? 'comps' : 'races',
    meets: stats.tour?.length ?? stats.races,
    wins: stats.wins,
    podiums: results.filter((r) => r.place !== null && r.place <= 3).length,
    fourths: results.filter((r) => r.place === 4).length,
    pbs: stats.personalBests,
    countries: stats.countries.length,
    cities: stats.cities.length,
    countryCodes: stats.countries,
    cityNames: stats.cities,
    opponents: stats.opponents,
    beaten: stats.beatenAtLeastOnce ?? 0,
    archetype: stats.archetype,
    marks,
    progress,
    // Not the rival: they get one card of their own, not a cameo on the posters
    roasts: funFacts(stats, 5).filter((fact) => !/rival/i.test(fact.label)).slice(0, 4),
    tour,
    reaction: reaction ?? stats.raceReaction?.seconds ?? null,
    avgWind: winds.length ? winds.reduce((a, b) => a + b, 0) / winds.length : null,
  }
}

// ---- Type

/** Any family; Archivo gets its width axis (62–125%) */
export function font(
  ctx: CanvasRenderingContext2D,
  size: number,
  { family = FONT, weight = 900, stretch = 'normal', spacing = 0, italic = false }: { family?: string; weight?: number; stretch?: string; spacing?: number; italic?: boolean } = {},
) {
  ctx.font = `${italic ? 'italic ' : ''}${family === FONT ? `${stretch} ` : ''}${weight} ${size}px ${family}`
  if ('fontStretch' in ctx) ctx.fontStretch = (family === FONT ? stretch : 'normal') as CanvasFontStretch
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`
}

/** Largest size (≤ max) at which text fits maxWidth, set on ctx; returns it */
export function fit(ctx: CanvasRenderingContext2D, text: string, max: number, maxWidth: number, options: Parameters<typeof font>[2] = {}, min = 16) {
  let size = max
  for (; size > min; size -= 2) {
    font(ctx, size, { ...options, spacing: ((options.spacing ?? 0) * size) / max })
    if (ctx.measureText(text).width <= maxWidth) break
  }
  return size
}

/** Text with a slant, like italic, for fonts without one */
export function slanted(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, slant = -0.18) {
  ctx.save()
  ctx.transform(1, 0, slant, 1, -slant * y, 0)
  ctx.fillText(text, x, y)
  ctx.restore()
}

// ---- The photo

export type Photo = HTMLCanvasElement

/** A picked file, scaled down once to poster size (and turned upright: browsers apply EXIF to <img>) */
export async function loadPhoto(file: File): Promise<Photo> {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.decoding = 'async'
    image.src = url
    await image.decode()
    const scale = Math.min(1, 2000 / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(image.naturalWidth * scale)
    canvas.height = Math.round(image.naturalHeight * scale)
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Cover-fit into a box; focusY 0 keeps the top, 1 the bottom (faces sit high in most photos) */
export function drawCover(ctx: CanvasRenderingContext2D, photo: CanvasImageSource & { width: number; height: number }, x: number, y: number, w: number, h: number, focusY = 0.35, zoom = 1) {
  const scale = Math.max(w / photo.width, h / photo.height) * zoom
  const sw = w / scale
  const sh = h / scale
  const sx = (photo.width - sw) / 2
  const sy = Math.max(0, Math.min(photo.height - sh, (photo.height - sh) * focusY))
  ctx.drawImage(photo, sx, sy, sw, sh, x, y, w, h)
}

const filtered = new WeakMap<Photo, Map<string, HTMLCanvasElement>>()

/** A recoloured copy of the photo, made once per look. Every look depends only on brightness, so it
 *  goes through a 256-entry table: no work per pixel beyond a lookup (phones print these mid-deck). */
function remap(photo: Photo, key: string, map: (lum: number) => [number, number, number]) {
  let cache = filtered.get(photo)
  if (!cache) filtered.set(photo, (cache = new Map()))
  const hit = cache.get(key)
  if (hit) return hit
  const canvas = document.createElement('canvas')
  canvas.width = photo.width
  canvas.height = photo.height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(photo, 0, 0)
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const d = image.data
  const table = new Uint8ClampedArray(256 * 3)
  for (let v = 0; v < 256; v++) table.set(map(v / 255), v * 3)
  for (let i = 0; i < d.length; i += 4) {
    // Luma in 0..255 with integer weights (77 + 150 + 29 = 256)
    const t = ((77 * d[i]! + 150 * d[i + 1]! + 29 * d[i + 2]!) >> 8) * 3
    d[i] = table[t]!
    d[i + 1] = table[t + 1]!
    d[i + 2] = table[t + 2]!
  }
  ctx.putImageData(image, 0, 0)
  cache.set(key, canvas)
  return canvas
}

/** Black and white with punch */
export const mono = (photo: Photo, contrast = 1.35) =>
  remap(photo, `mono${contrast}`, (lum) => {
    const v = Math.max(0, Math.min(1, (lum - 0.5) * contrast + 0.5)) * 255
    return [v, v, v]
  })

const hex = (color: string) => {
  const n = Number.parseInt(color.replace('#', ''), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255] as const
}

/** Two-colour print: shadows in `dark`, highlights in `light` */
export const duotone = (photo: Photo, dark: string, light: string, contrast = 1.3) => {
  const a = hex(dark)
  const b = hex(light)
  return remap(photo, `duo${dark}${light}${contrast}`, (lum) => {
    const t = Math.max(0, Math.min(1, (lum - 0.5) * contrast + 0.5))
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
  })
}

/** A vertical shade: [position 0..1, alpha] pairs of black */
export function shade(ctx: CanvasRenderingContext2D, stops: Array<[number, number]>, color = '0,0,0', y0 = 0, y1 = H) {
  const gradient = ctx.createLinearGradient(0, y0, 0, y1)
  for (const [at, alpha] of stops) gradient.addColorStop(at, `rgba(${color},${alpha})`)
  ctx.fillStyle = gradient
  ctx.fillRect(0, y0, W, y1 - y0)
}

let grainTile: HTMLCanvasElement | null = null
/** Film grain over everything */
export function grain(ctx: CanvasRenderingContext2D, amount = 0.08) {
  if (!grainTile) {
    grainTile = document.createElement('canvas')
    grainTile.width = grainTile.height = 256
    const g = grainTile.getContext('2d')!
    const image = g.createImageData(256, 256)
    for (let i = 0; i < image.data.length; i += 4) {
      const v = Math.random() * 255
      image.data[i] = image.data[i + 1] = image.data[i + 2] = v
      image.data[i + 3] = 255
    }
    g.putImageData(image, 0, 0)
  }
  ctx.save()
  ctx.globalAlpha = amount
  ctx.globalCompositeOperation = 'overlay'
  ctx.fillStyle = ctx.createPattern(grainTile, 'repeat')!
  ctx.fillRect(0, 0, W, H)
  ctx.restore()
}

/** Halftone dots of the photo's darkness, in `ink` on whatever is below */
export function halftone(ctx: CanvasRenderingContext2D, photo: Photo, x: number, y: number, w: number, h: number, ink: string, step = 14, focusY = 0.35) {
  const sample = document.createElement('canvas')
  const cols = Math.ceil(w / step)
  const rows = Math.ceil(h / step)
  sample.width = cols
  sample.height = rows
  const s = sample.getContext('2d', { willReadFrequently: true })!
  drawCover(s, photo, 0, 0, cols, rows, focusY)
  const data = s.getImageData(0, 0, cols, rows).data
  ctx.fillStyle = ink
  ctx.beginPath()
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = (r * cols + c) * 4
      const lum = (0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!) / 255
      const radius = (1 - lum) * step * 0.62
      if (radius < 0.6) continue
      const cx = x + c * step + step / 2 + (r % 2 ? step / 2 : 0)
      const cy = y + r * step + step / 2
      ctx.moveTo(cx + radius, cy)
      ctx.arc(cx, cy, radius, 0, Math.PI * 2)
    }
  }
  ctx.fill()
}

// ---- Bits every poster uses

/** The logo, small: every poster carries it, never over the face */
export function brand(ctx: CanvasRenderingContext2D, x: number, y: number, h = 30, options: Parameters<typeof drawLogo>[4] = {}) {
  return drawLogo(ctx, x, y, h, options)
}

/** "JUL 4" */
export function dateShort(iso: string | null) {
  if (!iso) return ''
  const d = new Date(iso)
  return `${['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][d.getUTCMonth()]} ${d.getUTCDate()}`
}

/** "04.07.26" */
export function dateDots(iso: string | null) {
  if (!iso) return ''
  const d = new Date(iso)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${two(d.getUTCDate())}.${two(d.getUTCMonth() + 1)}.${String(d.getUTCFullYear()).slice(2)}`
}

export const windText = (wind: number | null | undefined) => (wind === null || wind === undefined ? '' : `${wind > 0 ? '+' : wind < 0 ? '−' : '±'}${Math.abs(wind).toFixed(1)}`)

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

/** Deterministic randomness per seed, so a poster looks the same every time */
export function seeded(seed: number) {
  let s = seed * 9301 + 49297
  return () => {
    s = (s * 9301 + 49297) % 233280
    return s / 233280
  }
}

/** A tiny barcode: thin and thick bars from the text */
export function barcode(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, w: number, h: number, ink = '#000') {
  const random = seeded([...text].reduce((a, c) => a + c.charCodeAt(0), 0))
  ctx.fillStyle = ink
  let at = x
  while (at < x + w) {
    const bar = random() < 0.5 ? 2 : random() < 0.7 ? 4 : 7
    if (at + bar > x + w) break
    ctx.fillRect(at, y, bar, h)
    at += bar + (random() < 0.5 ? 3 : 5)
  }
}

export const upper = (text: string) => text.toLocaleUpperCase()

/** A music note, drawn (fonts don't all have ♫), sitting on the baseline at x, `size` tall */
export function note(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const r = size * 0.2
  const stem = size * 0.06
  ctx.save()
  for (const [hx, hy] of [
    [x + r, y - r],
    [x + size * 0.62 + r, y - r - size * 0.12],
  ] as const) {
    ctx.beginPath()
    ctx.ellipse(hx, hy, r * 1.15, r * 0.85, -0.35, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillRect(hx + r - stem, hy - size * 0.82, stem, size * 0.82)
  }
  // The beam joining the two stems
  ctx.beginPath()
  ctx.moveTo(x + 2 * r - stem, y - r - size * 0.82)
  ctx.lineTo(x + size * 0.62 + 2 * r, y - r - size * 0.12 - size * 0.82)
  ctx.lineTo(x + size * 0.62 + 2 * r, y - r - size * 0.12 - size * 0.6)
  ctx.lineTo(x + 2 * r - stem, y - r - size * 0.6)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
  return size * 0.62 + 2 * r
}

/** "Žiga BENKO" as it's written in a sentence: "Žiga Benko" (World Athletics writes surnames in capitals) */
export function properName(name: string) {
  return name
    .trim()
    .split(/([\s-]+)/)
    .map((part) => (part.length > 1 && part === part.toLocaleUpperCase() && /\p{L}/u.test(part) ? part[0] + part.slice(1).toLocaleLowerCase() : part))
    .join('')
}

/** Text that pulls in every subset names need (Latin, then the accents: Ž, Ł, Ő, Ğ…) */
const SAMPLE = 'Aa1 ŽžŠšČčĆćĐđŁłŐőŰűĞğİıŞşÅåØøÆæÉéÑñÜüÖöÄäß'

/** The poster faces beyond Archivo; canvas only uses a web font once it's loaded */
export async function ensurePosterFonts() {
  const specs = ['400 40px "DM Serif Display"', 'italic 400 40px "DM Serif Display"', '400 40px "Space Mono"', '700 40px "Space Mono"', '400 40px "Permanent Marker"', '700 40px "Instrument Sans"', 'italic 900 40px "Saira"', 'italic 800 40px "Saira"', 'italic 500 40px "Saira"', '400 40px "Saira"', '500 40px "Saira"', '600 40px "Saira"', '700 40px "Saira"']
  await document.fonts.ready
  await Promise.all([logoReady, ...specs.map((spec) => document.fonts.load(spec, SAMPLE).catch(() => []))])
}
