import { drawLogo } from '../../brand/logo'
import { H, NEON, SITE, W, dateShort, drawCover, fit, font, grain, mono, note, roundRect, upper, type PosterData, type Photo } from './kit'

/*
 * 21 Track your year · 22 Track Wrapped · 23 In numbers
 *
 * The "pro" set: a dark, dramatic photo (yours, or the stadium) with the season set over it in a
 * heavy italic sports face, one huge number, three stats split by hairlines, and a glass badge.
 * Everything that must be read sits between Instagram's top and bottom bars.
 */

export const SPORT = '"Saira", "Archivo", system-ui, sans-serif'
export const sport = (ctx: CanvasRenderingContext2D, size: number, weight = 900, italic = true, spacing = 0) =>
  font(ctx, size, { family: SPORT, weight, italic, spacing })

/** "100m" → "100 METRES", "110m Hurdles" → "110 METRES HURDLES", "Long Jump" → "LONG JUMP" */
export function eventName(d: PosterData) {
  return upper(d.event.replace(/^(\d+)\s*m\b/i, '$1 metres').replace(/\bmH\b/, ' metres hurdles'))
}

/** "YOU RAN", "YOU JUMPED", "YOU THREW", "YOU CLEARED" */
function verb(d: PosterData) {
  const event = d.event.toLowerCase()
  if (!d.field) return 'You ran'
  if (event.includes('vault') || event.includes('high')) return 'You cleared'
  if (event.includes('jump')) return 'You jumped'
  return 'You threw'
}

/** The three numbers under the mark: always races and podiums, then wins (or PBs, or countries) */
export function trio(d: PosterData): Array<[string, string]> {
  const third: [string, string] = d.wins ? ['Wins', String(d.wins)] : d.pbs ? ['PBs', String(d.pbs)] : ['Countries', String(d.countries)]
  return [[d.field ? 'Comps' : 'Races', String(d.races)], third, ['Podiums', String(d.podiums)]]
}

// ---- The look they share

/**
 * The photo, graded dark and moody: mostly black and white with a little colour left in, crushed
 * where the type goes, a neon glow bleeding in from the corners, thin neon light streaks, grain.
 */
export function backdrop(ctx: CanvasRenderingContext2D, photo: Photo, text: 'left' | 'centre') {
  drawCover(ctx, photo, 0, 0, W, H, 0.3)
  ctx.globalAlpha = 0.6
  drawCover(ctx, mono(photo, 1.25), 0, 0, W, H, 0.3)
  ctx.globalAlpha = 1
  ctx.fillStyle = 'rgba(0,0,0,0.34)'
  ctx.fillRect(0, 0, W, H)
  if (text === 'left') {
    const side = ctx.createLinearGradient(0, 0, W * 0.78, 0)
    side.addColorStop(0, 'rgba(0,0,0,0.82)')
    side.addColorStop(0.55, 'rgba(0,0,0,0.45)')
    side.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = side
    ctx.fillRect(0, 0, W, H)
  } else {
    const middle = ctx.createRadialGradient(W / 2, H * 0.62, 80, W / 2, H * 0.62, H * 0.6)
    middle.addColorStop(0, 'rgba(0,0,0,0.25)')
    middle.addColorStop(1, 'rgba(0,0,0,0.7)')
    ctx.fillStyle = middle
    ctx.fillRect(0, 0, W, H)
  }
  const ends = ctx.createLinearGradient(0, 0, 0, H)
  ends.addColorStop(0, 'rgba(0,0,0,0.85)')
  ends.addColorStop(0.2, 'rgba(0,0,0,0.1)')
  ends.addColorStop(0.62, 'rgba(0,0,0,0.25)')
  ends.addColorStop(1, 'rgba(0,0,0,0.92)')
  ctx.fillStyle = ends
  ctx.fillRect(0, 0, W, H)

  // Neon bleeding in from the corners
  ctx.save()
  ctx.globalCompositeOperation = 'screen'
  for (const [x, y, r, a] of [
    [W * 1.02, -40, 620, 0.26],
    [-60, H * 0.97, 560, 0.22],
  ] as const) {
    const glow = ctx.createRadialGradient(x, y, 0, x, y, r)
    glow.addColorStop(0, `rgba(125,255,30,${a})`)
    glow.addColorStop(1, 'rgba(125,255,30,0)')
    ctx.fillStyle = glow
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  ctx.restore()
  grain(ctx, 0.05)
}

/** A thin neon light streak from (x0,y0) to (x1,y1), bright in the middle and fading at both ends */
export function streak(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, width = 3) {
  const line = ctx.createLinearGradient(x0, y0, x1, y1)
  line.addColorStop(0, 'rgba(125,255,30,0)')
  line.addColorStop(0.5, 'rgba(160,255,80,0.9)')
  line.addColorStop(1, 'rgba(125,255,30,0)')
  ctx.save()
  ctx.strokeStyle = line
  ctx.lineWidth = width
  ctx.shadowColor = 'rgba(125,255,30,0.9)'
  ctx.shadowBlur = 18
  ctx.beginPath()
  ctx.moveTo(x0, y0)
  ctx.lineTo(x1, y1)
  ctx.stroke()
  ctx.restore()
}

/** Text filled white at the top fading to a soft silver, like the inspiration's chrome-ish caps */
function silver(ctx: CanvasRenderingContext2D, y: number, size: number) {
  const g = ctx.createLinearGradient(0, y - size * 0.8, 0, y)
  g.addColorStop(0, '#ffffff')
  g.addColorStop(1, '#c9cdc7')
  return g
}

export function neonFill(ctx: CanvasRenderingContext2D, x0: number, x1: number) {
  const g = ctx.createLinearGradient(x0, 0, x1, 0)
  g.addColorStop(0, '#b6ff3b')
  g.addColorStop(1, '#7dff1e')
  return g
}

/** The neon underline under the big number: solid, then fading out */
function underline(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, centred = false) {
  const g = ctx.createLinearGradient(centred ? x - w / 2 : x, 0, centred ? x + w / 2 : x + w, 0)
  if (centred) {
    g.addColorStop(0, 'rgba(125,255,30,0)')
    g.addColorStop(0.5, 'rgba(125,255,30,1)')
    g.addColorStop(1, 'rgba(125,255,30,0)')
  } else {
    g.addColorStop(0, 'rgba(125,255,30,1)')
    g.addColorStop(0.6, 'rgba(125,255,30,0.9)')
    g.addColorStop(1, 'rgba(125,255,30,0)')
  }
  ctx.save()
  ctx.fillStyle = g
  ctx.shadowColor = 'rgba(125,255,30,0.8)'
  ctx.shadowBlur = 12
  ctx.fillRect(centred ? x - w / 2 : x, y, w, 6)
  ctx.restore()
}

/** A trophy, drawn: cup, handles, stem, base. (cx, cy) is its middle, s its height. */
function trophy(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number) {
  ctx.save()
  ctx.translate(cx, cy)
  ctx.scale(s / 100, s / 100)
  ctx.fillStyle = NEON
  ctx.strokeStyle = NEON
  ctx.shadowColor = 'rgba(125,255,30,0.8)'
  ctx.shadowBlur = 16
  ctx.lineWidth = 9
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(-30, -44)
  ctx.lineTo(30, -44)
  ctx.lineTo(28, -8)
  ctx.quadraticCurveTo(24, 20, 0, 24)
  ctx.quadraticCurveTo(-24, 20, -28, -8)
  ctx.closePath()
  ctx.fill()
  for (const side of [-1, 1]) {
    ctx.beginPath()
    ctx.moveTo(side * 30, -34)
    ctx.quadraticCurveTo(side * 54, -34, side * 50, -12)
    ctx.quadraticCurveTo(side * 46, 4, side * 24, 8)
    ctx.stroke()
  }
  ctx.fillRect(-6, 22, 12, 16)
  ctx.beginPath()
  ctx.roundRect(-26, 36, 52, 12, 3)
  ctx.fill()
  // A star punched out of the cup
  ctx.globalCompositeOperation = 'destination-out'
  ctx.shadowBlur = 0
  ctx.beginPath()
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 5 : 12
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    ctx.lineTo(Math.cos(a) * r, -14 + Math.sin(a) * r)
  }
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

/** A lightning bolt, (cx, cy) its middle, s its height */
function bolt(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number) {
  const k = s / 100
  ctx.save()
  ctx.fillStyle = NEON
  ctx.shadowColor = 'rgba(125,255,30,0.9)'
  ctx.shadowBlur = 20
  ctx.beginPath()
  for (const [x, y] of [
    [12, -50],
    [-30, 6],
    [-2, 6],
    [-12, 50],
    [30, -8],
    [2, -8],
  ] as const)
    ctx.lineTo(cx + x * k, cy + y * k)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

/** The frosted glass panel: dark, faintly green, a neon edge fading round, diagonal sheen on the right */
export function glass(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r = 30) {
  ctx.save()
  roundRect(ctx, x, y, w, h, r)
  ctx.fillStyle = 'rgba(10,18,6,0.62)'
  ctx.shadowColor = 'rgba(125,255,30,0.35)'
  ctx.shadowBlur = 30
  ctx.fill()
  ctx.shadowBlur = 0
  ctx.clip()
  // Sheen: three soft diagonal bands near the right end
  ctx.fillStyle = 'rgba(160,255,80,0.05)'
  for (let i = 0; i < 3; i++) {
    const bx = x + w - 230 + i * 60
    ctx.beginPath()
    ctx.moveTo(bx, y + h)
    ctx.lineTo(bx + 34, y + h)
    ctx.lineTo(bx + 34 + h, y)
    ctx.lineTo(bx + h, y)
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()
  ctx.save()
  const edge = ctx.createLinearGradient(x, y, x + w, y + h)
  edge.addColorStop(0, 'rgba(125,255,30,0.95)')
  edge.addColorStop(0.5, 'rgba(125,255,30,0.25)')
  edge.addColorStop(1, 'rgba(125,255,30,0.7)')
  roundRect(ctx, x, y, w, h, r)
  ctx.strokeStyle = edge
  ctx.lineWidth = 2.5
  ctx.stroke()
  ctx.restore()
}

/** Three stats split by hairlines. Label above the value, or below with `valueFirst`. */
export function stats(ctx: CanvasRenderingContext2D, items: Array<[string, string]>, x0: number, x1: number, y: number, { valueFirst = false, italic = true, align = 'center' as CanvasTextAlign } = {}) {
  const step = (x1 - x0) / items.length
  items.forEach(([label, value], i) => {
    const cx = align === 'left' ? x0 + i * step + (i ? 34 : 0) : x0 + step * (i + 0.5)
    ctx.textAlign = align
    ctx.fillStyle = 'rgba(255,255,255,0.78)'
    sport(ctx, 28, 600, false, 4)
    ctx.fillText(upper(label), cx, valueFirst ? y + 62 : y)
    ctx.fillStyle = '#fff'
    sport(ctx, 78, italic ? 800 : 700, italic, 0)
    ctx.fillText(value, cx, valueFirst ? y : y + 84)
    if (i) {
      ctx.fillStyle = 'rgba(255,255,255,0.22)'
      ctx.fillRect(x0 + i * step, y - (valueFirst ? 70 : 30), 2, 130)
    }
  })
}

export function footer(ctx: CanvasRenderingContext2D, y = 1640, rules = false) {
  ctx.textAlign = 'center'
  ctx.fillStyle = 'rgba(255,255,255,0.7)'
  sport(ctx, 28, 500, false, 9)
  ctx.fillText(upper(SITE), W / 2, y)
  if (rules) {
    const half = ctx.measureText(upper(SITE)).width / 2
    ctx.fillStyle = 'rgba(255,255,255,0.25)'
    ctx.fillRect(W / 2 - half - 200, y - 10, 170, 2)
    ctx.fillRect(W / 2 + half + 30, y - 10, 170, 2)
  }
}

/** Badge text: the athlete type, and the season's best haul */
function badgeLines(d: PosterData): [string, string] {
  const haul = d.wins ? `${d.wins} ${d.wins === 1 ? 'win' : 'wins'}, ${d.podiums} podiums` : d.podiums ? `${d.podiums} ${d.podiums === 1 ? 'podium' : 'podiums'} this season` : `${d.meets} meets this season`
  return [upper(d.archetype.title.replace(/^the /i, '')), haul.charAt(0).toUpperCase() + haul.slice(1)]
}

// ---- 21: Track your year (left-aligned, the athlete on the right)

export function trackYourYear(ctx: CanvasRenderingContext2D, d: PosterData, photo: Photo) {
  backdrop(ctx, photo, 'left')
  streak(ctx, -40, 560, 520, -40, 3)
  streak(ctx, -40, 900, 300, 640, 2)
  streak(ctx, 760, 1560, 1120, 1260, 2)

  drawLogo(ctx, 80, 212, 54, { plate: false })
  ctx.textAlign = 'right'
  ctx.fillStyle = 'rgba(255,255,255,0.85)'
  if (d.song) {
    // The walk-out song in the corner, with a note before it
    const title = upper(d.song.title)
    ctx.fillStyle = NEON
    fit(ctx, title, 26, 440, { family: SPORT, weight: 700, italic: true, spacing: 6 })
    ctx.fillText(title, W - 80, 222)
    note(ctx, W - 80 - ctx.measureText(title).width - 44, 224, 32)
  } else {
    sport(ctx, 26, 500, false, 8)
    ctx.fillText(`YOUR ${d.year} SEASON`, W - 80, 222)
  }

  const x = 84
  ctx.textAlign = 'left'
  sport(ctx, 150, 900, true, -3)
  ctx.fillStyle = silver(ctx, 440, 150)
  ctx.fillText('TRACK', x, 440)
  ctx.fillStyle = silver(ctx, 565, 150)
  ctx.fillText('YOUR', x, 565)
  ctx.fillStyle = neonFill(ctx, x, x + 420)
  ctx.save()
  ctx.shadowColor = 'rgba(125,255,30,0.45)'
  ctx.shadowBlur = 24
  ctx.fillText('YEAR.', x, 690)
  ctx.restore()

  // Whose year: the name under the title
  ctx.fillStyle = '#fff'
  fit(ctx, upper(d.name), 56, 620, { family: SPORT, weight: 800, italic: true, spacing: 8 })
  ctx.fillText(upper(d.name), x, 790)
  ctx.fillStyle = NEON
  ctx.fillRect(x, 812, 90, 6)

  ctx.fillStyle = 'rgba(255,255,255,0.85)'
  sport(ctx, 40, 500, true, 14)
  ctx.fillText('YOUR BEST', x, 880)
  ctx.fillStyle = '#fff'
  fit(ctx, d.sb, 250, 620, { family: SPORT, weight: 900, italic: true, spacing: -4 })
  ctx.fillText(d.sb, x - 6, 1080)
  underline(ctx, x - 6, 1112, 470)
  ctx.fillStyle = 'rgba(255,255,255,0.9)'
  fit(ctx, eventName(d), 46, 620, { family: SPORT, weight: 500, italic: true, spacing: 11 })
  ctx.fillText(eventName(d), x, 1182)

  stats(ctx, trio(d), 70, W - 70, 1292)

  glass(ctx, 70, 1420, W - 140, 150)
  trophy(ctx, 168, 1495, 78)
  const [title, sub] = badgeLines(d)
  ctx.textAlign = 'left'
  ctx.fillStyle = '#fff'
  fit(ctx, title, 50, 680, { family: SPORT, weight: 600, spacing: 2 })
  ctx.fillText(title, 262, 1486)
  ctx.fillStyle = 'rgba(255,255,255,0.8)'
  fit(ctx, sub, 34, 680, { family: SPORT, weight: 400 })
  ctx.fillText(sub, 262, 1534)

  footer(ctx)
}

// ---- 22: Track Wrapped (the title across the top, "you ran" on the left, the progression below)

export function trackWrapped(ctx: CanvasRenderingContext2D, d: PosterData, photo: Photo) {
  backdrop(ctx, photo, 'left')
  streak(ctx, 700, -20, 1100, 380, 2)

  drawLogo(ctx, W / 2, 206, 54, { align: 'center', plate: false })
  ctx.textAlign = 'center'
  ctx.fillStyle = '#fff'
  const whose = `${upper(d.name)}  ·  ${d.year}`
  fit(ctx, whose, 40, W - 200, { family: SPORT, weight: 700, italic: true, spacing: 12 })
  ctx.fillText(whose, W / 2, 310)
  ctx.fillStyle = silver(ctx, 470, 175)
  fit(ctx, 'TRACK', 180, 760, { family: SPORT, weight: 900, italic: true, spacing: -3 })
  ctx.fillText('TRACK', W / 2, 470)
  ctx.save()
  fit(ctx, 'WRAPPED', 180, 900, { family: SPORT, weight: 900, italic: true, spacing: -3 })
  ctx.fillStyle = neonFill(ctx, 100, W - 100)
  ctx.shadowColor = 'rgba(125,255,30,0.5)'
  ctx.shadowBlur = 30
  ctx.fillText('WRAPPED', W / 2, 630)
  ctx.restore()

  const x = 80
  ctx.textAlign = 'left'
  ctx.fillStyle = 'rgba(255,255,255,0.85)'
  sport(ctx, 44, 500, true, 14)
  ctx.fillText(upper(verb(d)), x, 820)
  ctx.save()
  const size = fit(ctx, d.sb, 250, 560, { family: SPORT, weight: 900, italic: true, spacing: -4 })
  ctx.fillStyle = neonFill(ctx, x, x + 520)
  ctx.shadowColor = 'rgba(125,255,30,0.55)'
  ctx.shadowBlur = 34
  ctx.fillText(d.sb, x - 6, 1020)
  const width = ctx.measureText(d.sb).width
  ctx.restore()
  ctx.fillStyle = '#fff'
  sport(ctx, size * 0.3, 800, true)
  ctx.fillText(d.unit, x + width + 4, 1020)
  ctx.fillStyle = 'rgba(255,255,255,0.9)'
  fit(ctx, eventName(d), 46, 620, { family: SPORT, weight: 500, italic: true, spacing: 11 })
  ctx.fillText(eventName(d), x, 1090)
  underline(ctx, x, 1124, 430)
  trophy(ctx, x + 26, 1182, 50)
  ctx.textAlign = 'left'
  ctx.fillStyle = 'rgba(255,255,255,0.9)'
  sport(ctx, 32, 500, true, 9)
  ctx.fillText(d.sbIsPb ? 'NEW PERSONAL BEST' : 'SEASON BEST', x + 80, 1196)

  stats(ctx, trio(d), 60, W - 60, 1272, { italic: false })

  // The season's progression, in a panel
  glass(ctx, 60, 1400, W - 120, 170, 34)
  ctx.textAlign = 'left'
  ctx.fillStyle = 'rgba(255,255,255,0.7)'
  sport(ctx, 24, 500, false, 6)
  ctx.fillText(d.progress ? 'THIS SEASON' : 'TOP DISCIPLINE', 120, 1468)
  ctx.fillStyle = '#fff'
  fit(ctx, d.progress ? `${d.progress.first} → ${d.progress.best}` : eventName(d), 52, 420, { family: SPORT, weight: 800, italic: true })
  ctx.fillText(d.progress ? `${d.progress.first} → ${d.progress.best}` : eventName(d), 118, 1526)
  sparkline(ctx, d, 560, 1430, 330, 110)
  bolt(ctx, W - 130, 1485, 80)

  footer(ctx, 1650, true)
}

/** The season's marks as a rising neon line (for runs, faster is higher) */
function sparkline(ctx: CanvasRenderingContext2D, d: PosterData, x: number, y: number, w: number, h: number) {
  const values = d.marks.map((m) => m.value)
  if (values.length < 2) {
    // Not enough races for a line: a gentle rise
    values.splice(0, values.length, 0, 0.3, 0.25, 0.6, 1)
  }
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const span = hi - lo || 1
  const points = values.map((v, i) => {
    const good = d.field || values.length < 2 ? (v - lo) / span : (hi - v) / span
    return [x + (i / (values.length - 1)) * w, y + h - good * h] as const
  })
  ctx.save()
  const fade = ctx.createLinearGradient(x, 0, x + w, 0)
  fade.addColorStop(0, 'rgba(125,255,30,0.15)')
  fade.addColorStop(1, 'rgba(160,255,80,1)')
  ctx.strokeStyle = fade
  ctx.lineWidth = 4
  ctx.lineJoin = 'round'
  ctx.shadowColor = 'rgba(125,255,30,0.8)'
  ctx.shadowBlur = 14
  ctx.beginPath()
  for (const [px, py] of points) ctx.lineTo(px, py)
  ctx.stroke()
  const [lx, ly] = points[points.length - 1]!
  ctx.fillStyle = NEON
  ctx.beginPath()
  ctx.arc(lx, ly, 7, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

// ---- 23: In numbers (everything centred over the athlete)

export function inNumbers(ctx: CanvasRenderingContext2D, d: PosterData, photo: Photo) {
  backdrop(ctx, photo, 'centre')
  streak(ctx, -30, 300, 260, -30, 3)
  streak(ctx, 860, 1700, 1110, 1430, 3)

  drawLogo(ctx, W / 2, 206, 54, { align: 'center', plate: false })
  ctx.textAlign = 'center'
  ctx.fillStyle = '#fff'
  const whose = `${upper(d.name)}  ·  ${d.year}`
  fit(ctx, whose, 38, W - 200, { family: SPORT, weight: 700, spacing: 13 })
  ctx.fillText(whose, W / 2, 312)
  ctx.fillStyle = silver(ctx, 450, 140)
  fit(ctx, 'TRACK YEAR', 150, 920, { family: SPORT, weight: 900, italic: true, spacing: -3 })
  ctx.fillText('TRACK YEAR', W / 2, 450)
  // "IN NUMBERS." with the second word in neon
  const size = fit(ctx, 'IN NUMBERS.', 150, 920, { family: SPORT, weight: 900, italic: true, spacing: -3 })
  const total = ctx.measureText('IN NUMBERS.').width
  const inW = ctx.measureText('IN ').width
  const numW = ctx.measureText('NUMBERS').width
  const left = W / 2 - total / 2
  ctx.textAlign = 'left'
  ctx.fillStyle = silver(ctx, 590, size)
  ctx.fillText('IN ', left, 590)
  ctx.save()
  ctx.fillStyle = neonFill(ctx, left + inW, left + inW + numW)
  ctx.shadowColor = 'rgba(125,255,30,0.5)'
  ctx.shadowBlur = 26
  ctx.fillText('NUMBERS', left + inW, 590)
  ctx.restore()
  ctx.fillStyle = silver(ctx, 590, size)
  ctx.fillText('.', left + inW + numW, 590)

  ctx.textAlign = 'center'
  ctx.fillStyle = 'rgba(255,255,255,0.85)'
  sport(ctx, 34, 500, true, 9)
  ctx.fillText('YOUR TOP DISCIPLINE', W / 2, 890)
  ctx.fillStyle = '#fff'
  fit(ctx, eventName(d), 84, 820, { family: SPORT, weight: 800, italic: true, spacing: -1 })
  ctx.fillText(eventName(d), W / 2, 980)
  ctx.fillStyle = 'rgba(255,255,255,0.25)'
  ctx.fillRect(W / 2 - 300, 1004, 600, 2)
  ctx.save()
  fit(ctx, d.sb, 280, 800, { family: SPORT, weight: 900, italic: true, spacing: -4 })
  ctx.fillStyle = neonFill(ctx, W / 2 - 330, W / 2 + 330)
  ctx.shadowColor = 'rgba(125,255,30,0.6)'
  ctx.shadowBlur = 40
  ctx.fillText(d.sb, W / 2, 1232)
  ctx.restore()
  ctx.fillStyle = 'rgba(255,255,255,0.85)'
  sport(ctx, 38, 500, true, 11)
  const label = d.sbIsPb ? 'PERSONAL BEST' : 'SEASON BEST'
  ctx.fillText(label, W / 2, 1300)
  const half = ctx.measureText(label).width / 2
  ctx.fillStyle = 'rgba(255,255,255,0.3)'
  ctx.fillRect(W / 2 - half - 190, 1288, 160, 2)
  ctx.fillRect(W / 2 + half + 30, 1288, 160, 2)

  stats(ctx, trio(d), 120, W - 120, 1392, { valueFirst: true })

  // Where the best one happened
  glass(ctx, 150, 1470, W - 300, 140, 34)
  trophy(ctx, 242, 1540, 70)
  ctx.fillStyle = 'rgba(255,255,255,0.25)'
  ctx.fillRect(320, 1500, 2, 80)
  ctx.textAlign = 'left'
  ctx.fillStyle = 'rgba(255,255,255,0.7)'
  sport(ctx, 24, 500, false, 5)
  ctx.fillText('SET IN', 352, 1526)
  ctx.fillStyle = '#fff'
  const where = upper(d.sbCity ?? d.sbMeet ?? d.country ?? '')
  fit(ctx, where || eventName(d), 50, 380, { family: SPORT, weight: 800, italic: true })
  ctx.fillText(where || eventName(d), 350, 1580)
  const placeW = ctx.measureText(where || eventName(d)).width
  ctx.fillStyle = 'rgba(255,255,255,0.7)'
  sport(ctx, 26, 500, true, 3)
  if (d.sbDate) ctx.fillText(upper(dateShort(d.sbDate)), 350 + placeW + 22, 1578)

  footer(ctx, 1680)
}
