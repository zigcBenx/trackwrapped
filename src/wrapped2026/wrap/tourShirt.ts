import { fitFont, NEON_CSS, setFont } from './draw'
import { sbText, shortDate, type WrapStats } from './stats'
import { SEASON } from '../config/season'

/*
 * The season as a band's tour shirt: the back of a black tee with the surname arched across the
 * shoulders, "WORLD* TOUR" and every meet as a tour date. The print is drawn on its own transparent
 * canvas, so the same artwork could later go to a print-on-demand service at full resolution.
 */

const PRINT_W = 600
const PRINT_H = 860
/** Countries needed before the world tour needs no footnote */
const REAL_WORLD_TOUR = 5

type Stop = NonNullable<WrapStats['tour']>[number]

/** Deterministic noise, so the same season prints the same shirt */
function seeded(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function seedOf(text: string) {
  let h = 2166136261
  for (const char of text) h = Math.imul(h ^ char.charCodeAt(0), 16777619)
  return h
}

/** Indoor season (Nov–Mar) and outdoor season, like the legs of a tour */
function legs(stops: Stop[]) {
  const indoor = (stop: Stop) => {
    const month = new Date(stop.date).getUTCMonth()
    return month <= 2 || month >= 10
  }
  return [
    { title: 'INDOOR LEG', stops: stops.filter(indoor) },
    { title: 'OUTDOOR LEG', stops: stops.filter((stop) => !indoor(stop)) },
  ].filter((leg) => leg.stops.length)
}

/**
 * The two boasts either side of the year: countries when there are several, otherwise cities,
 * and shows. Nobody's tour is small: a one-city season is a residency.
 */
export function tourReach(stats: WrapStats, shows: number): [string, string] {
  const countries = stats.countries.length
  const cities = stats.cities.length
  const showsText = `${shows} ${shows === 1 ? 'SHOW' : 'SHOWS'}`
  if (countries >= 2) return [`${countries} COUNTRIES`, cities > countries ? `${cities} CITIES` : showsText]
  if (cities >= 2) return [`${cities} CITIES`, showsText]
  return ['RESIDENCY', showsText]
}

/** Text along an arc that bows upwards, centred on x; `y` is the apex baseline */
function arcText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, radius: number) {
  const chars = [...text]
  const widths = chars.map((char) => ctx.measureText(char).width)
  const total = widths.reduce((sum, w) => sum + w, 0)
  let angle = -total / 2 / radius
  ctx.save()
  ctx.textAlign = 'center'
  chars.forEach((char, i) => {
    const half = widths[i]! / 2 / radius
    angle += half
    ctx.save()
    ctx.translate(x + Math.sin(angle) * radius, y + radius - Math.cos(angle) * radius)
    ctx.rotate(angle)
    ctx.fillText(char, 0, 0)
    ctx.restore()
    angle += half
  })
  ctx.restore()
}

/** The screen print alone, on transparent background, PRINT_W x PRINT_H at `scale` */
export function renderTourPrint(stats: WrapStats, scale = 1) {
  const canvas = document.createElement('canvas')
  canvas.width = PRINT_W * scale
  canvas.height = PRINT_H * scale
  const ctx = canvas.getContext('2d')!
  ctx.scale(scale, scale)
  const cx = PRINT_W / 2
  const stops = stats.tour ?? []
  const words = stats.athleteName.trim().split(/\s+/)
  const surname = (words.length > 1 ? words[words.length - 1]! : words[0]!).toUpperCase()
  const footnote = stats.countries.length < REAL_WORLD_TOUR
  const bestDate = stats.bestDay?.date.slice(0, 10)

  // 1. The name, arched across the shoulders, two-colour print with a neon offset
  ctx.textBaseline = 'alphabetic'
  const nameSize = fitFont(ctx, surname, 900, 200, 560, 36, 2, 'extra-condensed')
  setFont(ctx, 900, nameSize, 2, 'extra-condensed')
  // A gentle bow, flatter for short names
  const radius = 1150
  ctx.fillStyle = NEON_CSS
  arcText(ctx, surname, cx + 6, 178 + 6, radius)
  ctx.fillStyle = '#fff'
  arcText(ctx, surname, cx, 178, radius)

  // 2. WORLD* TOUR
  ctx.textAlign = 'center'
  const tour = footnote ? 'WORLD* TOUR' : 'WORLD TOUR'
  ctx.fillStyle = NEON_CSS
  fitFont(ctx, tour, 900, 112, 560, 50, 1, 'condensed')
  ctx.fillText(tour, cx, 288)

  // 3. Year band, flanked by the reach of the tour: countries, or cities for a home tour
  setFont(ctx, 800, 36, 6, 'normal')
  ctx.fillStyle = '#fff'
  const year = `★ ${SEASON} ★`
  ctx.fillText(year, cx + 3, 340)
  const yearW = ctx.measureText(year).width
  const [leftStat, rightStat] = tourReach(stats, stops.length)
  const sideW = cx - yearW / 2 - 24
  ctx.fillStyle = NEON_CSS
  ctx.textAlign = 'center'
  // Both sides at the same size, as big as the longer one allows
  const sideSize = Math.min(
    fitFont(ctx, leftStat, 900, 40, sideW - 8, 16, 1, 'condensed'),
    fitFont(ctx, rightStat, 900, 40, sideW - 8, 16, 1, 'condensed'),
  )
  setFont(ctx, 900, sideSize, 1, 'condensed')
  ctx.fillText(leftStat, 12 + sideW / 2, 341)
  ctx.fillText(rightStat, PRINT_W - 12 - sideW / 2, 341)

  // 4. The lanes, ignited towards the season best
  const vanishY = 372
  const baseY = 488
  ctx.strokeStyle = NEON_CSS
  ctx.lineWidth = 4
  for (let k = -4; k <= 4; k++) {
    ctx.beginPath()
    ctx.moveTo(cx + k * 10, vanishY)
    ctx.lineTo(cx + k * 66, baseY)
    ctx.stroke()
  }
  ctx.fillStyle = '#fff'
  ctx.fillRect(cx - 4 * 66, baseY - 2, 8 * 66, 6)
  // Knock out a plate for the time
  setFont(ctx, 900, 64, 0, 'condensed')
  const sb = `SB ${sbText(stats).toUpperCase()}`
  const sbW = ctx.measureText(sb).width + 40
  ctx.globalCompositeOperation = 'destination-out'
  ctx.fillRect(cx - sbW / 2, 400, sbW, 70)
  ctx.globalCompositeOperation = 'source-over'
  ctx.fillStyle = '#fff'
  ctx.fillText(sb, cx, 459)

  // 5. Tour dates, one column per leg
  const shownLegs = legs(stops)
  const columns = shownLegs.length
  const columnW = columns > 1 ? 290 : 420
  const maxRows = 7
  const rows = Math.min(maxRows, Math.max(...shownLegs.map((leg) => leg.stops.length), 1))
  const rowH = rows > 5 ? 36 : 42
  const top = 548
  setFont(ctx, 700, 22, 1, 'condensed')
  const dateW = Math.max(...stops.map((stop) => ctx.measureText(shortDate(stop.date).toUpperCase()).width), 0) + 14
  let listBottom = top
  shownLegs.forEach((leg, c) => {
    const left = columns > 1 ? c * (PRINT_W - columnW) : (PRINT_W - columnW) / 2
    ctx.textAlign = 'left'
    setFont(ctx, 800, 22, 6, 'normal')
    ctx.fillStyle = NEON_CSS
    ctx.fillText(leg.title, left, top)
    ctx.fillRect(left, top + 9, columnW, 2)
    const shown = leg.stops.slice(0, leg.stops.length > maxRows ? maxRows - 1 : maxRows)
    shown.forEach((stop, i) => {
      const y = top + 46 + i * rowH
      const best = stop.date.slice(0, 10) === bestDate
      ctx.textAlign = 'left'
      setFont(ctx, 700, 22, 1, 'condensed')
      ctx.fillStyle = NEON_CSS
      ctx.fillText(shortDate(stop.date).toUpperCase(), left, y)
      const city = `${(stop.city ?? stop.competition ?? '').toUpperCase()}${best ? ' ★' : ''}`
      ctx.fillStyle = '#fff'
      fitFont(ctx, city, 800, 26, columnW - dateW - 52, 16, 0, 'condensed')
      ctx.fillText(city, left + dateW, y)
      ctx.textAlign = 'right'
      setFont(ctx, 600, 20, 2, 'normal')
      ctx.fillStyle = 'rgba(255,255,255,0.65)'
      ctx.fillText(stop.country ?? '', left + columnW, y)
    })
    if (shown.length < leg.stops.length) {
      ctx.textAlign = 'left'
      setFont(ctx, 700, 20, 3, 'normal')
      ctx.fillStyle = 'rgba(255,255,255,0.65)'
      ctx.fillText(`+ ${leg.stops.length - shown.length} MORE DATES`, left, top + 46 + shown.length * rowH)
    }
    listBottom = Math.max(listBottom, top + 46 + (leg.stops.length > shown.length ? shown.length : shown.length - 1) * rowH)
  })

  // 6. The small print
  ctx.textAlign = 'center'
  ctx.fillStyle = 'rgba(255,255,255,0.8)'
  const small = [
    footnote ? `*${stats.countries.join(' + ') || 'HOME'} ONLY` : `${stats.countries.length} COUNTRIES`,
    `${stops.length} ${stops.length === 1 ? 'SHOW' : 'SHOWS'}`,
    stats.bestDay ? `★ SB ${sbText(stats).toUpperCase()}` : null,
  ]
    .filter(Boolean)
    .join('  ·  ')
  fitFont(ctx, small, 700, 22, 560, 14, 3, 'normal')
  ctx.fillText(small, cx, Math.min(PRINT_H - 14, listBottom + 76))

  // Worn-in print: speckles and cracks knocked out of the ink
  const random = seeded(seedOf(stats.athleteName + SEASON))
  ctx.globalCompositeOperation = 'destination-out'
  for (let i = 0; i < 2600; i++) {
    ctx.globalAlpha = 0.3 + random() * 0.7
    const size = 0.6 + random() * 2.2
    ctx.fillRect(random() * PRINT_W, random() * PRINT_H, size, size)
  }
  ctx.lineWidth = 1.2
  for (let i = 0; i < 90; i++) {
    ctx.globalAlpha = 0.35 + random() * 0.5
    const x = random() * PRINT_W
    const y = random() * PRINT_H
    const length = 6 + random() * 30
    const angle = (random() - 0.5) * 0.9
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length)
    ctx.stroke()
  }
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  return canvas
}

/** Back of a tee, centred on cx with the collar top at y0; about 940 x 1000 */
function shirtPath(cx: number, y0: number) {
  const path = new Path2D()
  path.moveTo(cx - 108, y0)
  path.quadraticCurveTo(cx, y0 + 30, cx + 108, y0)
  path.quadraticCurveTo(cx + 210, y0 + 14, cx + 300, y0 + 48)
  path.quadraticCurveTo(cx + 400, y0 + 150, cx + 470, y0 + 300)
  path.lineTo(cx + 362, y0 + 372)
  path.quadraticCurveTo(cx + 330, y0 + 330, cx + 306, y0 + 292)
  path.quadraticCurveTo(cx + 300, y0 + 640, cx + 320, y0 + 990)
  path.quadraticCurveTo(cx, y0 + 1006, cx - 320, y0 + 990)
  path.quadraticCurveTo(cx - 300, y0 + 640, cx - 306, y0 + 292)
  path.quadraticCurveTo(cx - 330, y0 + 330, cx - 362, y0 + 372)
  path.lineTo(cx - 470, y0 + 300)
  path.quadraticCurveTo(cx - 400, y0 + 150, cx - 300, y0 + 48)
  path.quadraticCurveTo(cx - 210, y0 + 14, cx - 108, y0)
  path.closePath()
  return path
}

/** A soft fold: an elliptical highlight (light > 0) or crease shadow (light < 0) */
function fold(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rotation: number, light: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(rotation)
  ctx.scale(rx, ry)
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
  const color = light > 0 ? '255,255,255' : '0,0,0'
  gradient.addColorStop(0, `rgba(${color},${Math.abs(light)})`)
  gradient.addColorStop(1, `rgba(${color},0)`)
  ctx.fillStyle = gradient
  ctx.beginPath()
  ctx.arc(0, 0, 1, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

/** The tee on a hanger under a spotlight, drawn into a card-sized context */
export function drawTourShirt(ctx: CanvasRenderingContext2D, stats: WrapStats, cx: number, y0: number) {
  const { width, height } = ctx.canvas

  // Merch-stand spotlight
  const spot = ctx.createRadialGradient(cx, y0 + 260, 40, cx, y0 + 420, 820)
  spot.addColorStop(0, 'rgba(255,255,255,0.13)')
  spot.addColorStop(0.5, 'rgba(125,255,30,0.05)')
  spot.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = spot
  ctx.fillRect(0, 0, width, height)

  // Hanger hook
  ctx.strokeStyle = '#9a9a9a'
  ctx.lineWidth = 7
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(cx, y0 + 8)
  ctx.lineTo(cx, y0 - 36)
  ctx.arc(cx + 26, y0 - 36, 26, Math.PI, Math.PI * 1.95)
  ctx.stroke()

  // The shirt on its own layer, so print and folds stay inside the fabric
  const layer = document.createElement('canvas')
  layer.width = width
  layer.height = height
  const shirt = layer.getContext('2d')!
  const outline = shirtPath(cx, y0)
  const fabric = shirt.createLinearGradient(0, y0, 0, y0 + 1000)
  fabric.addColorStop(0, '#2a2a2a')
  fabric.addColorStop(0.35, '#1c1c1c')
  fabric.addColorStop(1, '#101010')
  shirt.fillStyle = fabric
  shirt.fill(outline)

  // Inside of the front, seen through the neck, then the ribbed back collar
  shirt.fillStyle = '#070707'
  shirt.beginPath()
  shirt.moveTo(cx - 108, y0)
  shirt.quadraticCurveTo(cx, y0 + 30, cx + 108, y0)
  shirt.quadraticCurveTo(cx, y0 - 26, cx - 108, y0)
  shirt.fill()
  shirt.strokeStyle = '#2e2e2e'
  shirt.lineWidth = 18
  shirt.beginPath()
  shirt.moveTo(cx - 104, y0 + 6)
  shirt.quadraticCurveTo(cx, y0 + 38, cx + 104, y0 + 6)
  shirt.stroke()

  // Hem and cuff stitching
  shirt.save()
  shirt.clip(outline)
  shirt.strokeStyle = 'rgba(255,255,255,0.07)'
  shirt.lineWidth = 2
  shirt.setLineDash([7, 6])
  shirt.beginPath()
  shirt.moveTo(cx - 330, y0 + 966)
  shirt.quadraticCurveTo(cx, y0 + 982, cx + 330, y0 + 966)
  shirt.moveTo(cx + 452, y0 + 288)
  shirt.lineTo(cx + 350, y0 + 352)
  shirt.moveTo(cx - 452, y0 + 288)
  shirt.lineTo(cx - 350, y0 + 352)
  shirt.stroke()
  shirt.setLineDash([])
  shirt.restore()

  // The print, slightly soaked into the cotton
  shirt.globalCompositeOperation = 'source-atop'
  shirt.globalAlpha = 0.94
  shirt.drawImage(renderTourPrint(stats, 2), cx - PRINT_W / 2, y0 + 92, PRINT_W, PRINT_H)
  shirt.globalAlpha = 1

  // Drape: highlights on the shoulders, creases from the armpits and at the hem
  fold(shirt, cx - 180, y0 + 120, 210, 70, 0.25, 0.06)
  fold(shirt, cx + 180, y0 + 120, 210, 70, -0.25, 0.06)
  fold(shirt, cx - 230, y0 + 420, 220, 26, 0.9, -0.35)
  fold(shirt, cx + 230, y0 + 420, 220, 26, -0.9, -0.35)
  fold(shirt, cx - 200, y0 + 470, 200, 22, 0.95, 0.07)
  fold(shirt, cx + 200, y0 + 470, 200, 22, -0.95, 0.07)
  fold(shirt, cx - 130, y0 + 860, 26, 170, 0.05, -0.3)
  fold(shirt, cx + 150, y0 + 840, 24, 190, -0.06, -0.28)
  fold(shirt, cx - 95, y0 + 850, 18, 150, 0.05, 0.05)
  fold(shirt, cx + 10, y0 + 640, 330, 380, 0, -0.18)
  fold(shirt, cx + 410, y0 + 250, 60, 120, -0.6, -0.25)
  fold(shirt, cx - 410, y0 + 250, 60, 120, 0.6, -0.25)

  // Cotton grain
  const random = seeded(7)
  for (let i = 0; i < 9000; i++) {
    shirt.fillStyle = random() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.12)'
    shirt.fillRect(cx - 470 + random() * 940, y0 + random() * 1000, 1.5, 1.5)
  }
  shirt.globalCompositeOperation = 'source-over'

  // Onto the card, lifted off the background by a faint neon rim
  ctx.save()
  ctx.shadowColor = 'rgba(125,255,30,0.22)'
  ctx.shadowBlur = 70
  ctx.drawImage(layer, 0, 0)
  ctx.restore()

  // Size tag hanging off the right sleeve
  const tagX = cx + 418
  const tagY = y0 + 440
  ctx.strokeStyle = 'rgba(255,255,255,0.6)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(cx + 404, y0 + 340)
  ctx.quadraticCurveTo(cx + 420, y0 + 390, tagX, tagY)
  ctx.stroke()
  ctx.save()
  ctx.translate(tagX, tagY)
  ctx.rotate(0.12)
  ctx.fillStyle = '#f2f2ec'
  ctx.beginPath()
  ctx.roundRect(-64, 0, 128, 150, 8)
  ctx.fill()
  ctx.fillStyle = '#000'
  ctx.beginPath()
  ctx.arc(0, 16, 6, 0, Math.PI * 2)
  ctx.fill()
  ctx.textAlign = 'center'
  setFont(ctx, 700, 16, 4, 'normal')
  ctx.fillText('SIZE', 0, 56)
  ctx.fillStyle = '#000'
  fitFont(ctx, stats.discipline.toUpperCase(), 900, 46, 112, 20, 0, 'condensed')
  ctx.fillText(stats.discipline.toUpperCase(), 0, 102)
  setFont(ctx, 700, 13, 2, 'normal')
  ctx.fillStyle = '#444'
  ctx.fillText('TOUR MERCH', 0, 132)
  ctx.restore()
}
