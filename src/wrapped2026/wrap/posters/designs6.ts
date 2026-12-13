import { drawLogo } from '../../brand/logo'
import { FONT } from '../draw'
import {
  H,
  MARKER,
  MONO,
  NEON,
  SAFE_BOTTOM,
  SAFE_TOP,
  SERIF,
  SITE,
  W,
  dateShort,
  drawCover,
  duotone,
  fit,
  font,
  grain,
  mono,
  properName,
  roundRect,
  seeded,
  shade,
  upper,
  windText,
  type PosterData,
  type Photo,
} from './kit'

/*
 * Five with their own personalities, each built on a different slice of the season:
 *
 *   24 Top five     the charts: your five best marks, ranked, black on neon (the one light card)
 *   25 The grind    the data nerd: a terminal, your photo in ASCII, the season month by month
 *   26 Glow up      the motivator: split before/after, first mark against best mark
 *   27 Film still   the romantic: your best day as a frame from a film, with subtitles
 *   28 Hot takes    the comedian: the season's roasts as stickers slapped over your photo
 */

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`

/** Best first: lower times, higher distances */
/** Best first; `legalOnly` leaves out wind-aided marks (for anything called a best) */
function ranked(d: PosterData, legalOnly = false) {
  return d.marks.filter((m) => !legalOnly || m.legal).sort((a, b) => (d.field ? b.value - a.value : a.value - b.value))
}

/** "10 July" */
function dateLong(iso: string | null) {
  if (!iso) return ''
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '' : `${date.getUTCDate()} ${MONTH_NAMES[date.getUTCMonth()]}`
}

// ---- 24: Top five

export function topFive(ctx: CanvasRenderingContext2D, d: PosterData, photo: Photo) {
  ctx.fillStyle = NEON
  ctx.fillRect(0, 0, W, H)
  // A faint stripe pattern, like a printed chart sleeve
  ctx.fillStyle = 'rgba(0,0,0,0.05)'
  for (let y = 0; y < H; y += 24) ctx.fillRect(0, y, W, 10)

  // The photo in a black-ringed circle, top right
  const cx = W - 230
  const cy = SAFE_TOP + 150
  const r = 165
  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.clip()
  drawCover(ctx, mono(photo, 1.4), cx - r, cy - r, r * 2, r * 2, 0.25)
  ctx.restore()
  ctx.lineWidth = 12
  ctx.strokeStyle = '#000'
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.stroke()

  // Whose five: the name under the photo
  ctx.fillStyle = '#000'
  ctx.textAlign = 'center'
  fit(ctx, upper(d.name), 40, 2 * r + 40, { weight: 900, stretch: 'expanded', spacing: 4 })
  ctx.fillText(upper(d.name), cx, cy + r + 58)

  drawLogo(ctx, 70, SAFE_TOP - 40, 44)
  ctx.fillStyle = '#000'
  ctx.textAlign = 'left'
  font(ctx, 34, { weight: 800, stretch: 'expanded', spacing: 6 })
  ctx.fillText(`MY ${d.year}`, 74, SAFE_TOP + 90)
  font(ctx, 150, { weight: 900, stretch: 'condensed', spacing: -4 })
  ctx.fillText('TOP', 66, SAFE_TOP + 235)
  ctx.fillText('FIVE', 66, SAFE_TOP + 375)

  const rows = ranked(d).slice(0, 5)
  const top = SAFE_TOP + 470
  const step = 158
  rows.forEach((m, i) => {
    const y = top + i * step
    // The rank, huge and outlined
    ctx.textAlign = 'left'
    ctx.lineWidth = 4
    ctx.strokeStyle = '#000'
    font(ctx, 132, { weight: 900, stretch: 'condensed' })
    if (i === 0) {
      ctx.fillStyle = '#000'
      ctx.fillText(String(i + 1), 66, y + 112)
    } else ctx.strokeText(String(i + 1), 66, y + 112)
    // The mark and where
    ctx.fillStyle = '#000'
    font(ctx, 84, { weight: 900, stretch: 'normal', spacing: -2 })
    ctx.fillText(m.mark, 200, y + 78)
    font(ctx, 28, { weight: 700, stretch: 'expanded', spacing: 3 })
    ctx.fillStyle = 'rgba(0,0,0,0.72)'
    ctx.fillText(upper([m.city, dateShort(m.date)].filter(Boolean).join(' · ')), 204, y + 122)
    // The finish, as a black pill
    if (m.place) {
      const label = upper(ordinal(m.place))
      font(ctx, 30, { weight: 900, stretch: 'expanded', spacing: 2 })
      const w = ctx.measureText(label).width + 44
      ctx.fillStyle = '#000'
      roundRect(ctx, W - 70 - w, y + 40, w, 60, 30)
      ctx.fill()
      ctx.fillStyle = NEON
      ctx.textAlign = 'center'
      ctx.fillText(label, W - 70 - w / 2, y + 81)
    }
    if (i < rows.length - 1) {
      ctx.fillStyle = 'rgba(0,0,0,0.25)'
      ctx.fillRect(66, y + step - 8, W - 132, 3)
    }
  })

  ctx.textAlign = 'left'
  ctx.fillStyle = '#000'
  const foot = upper(`${d.event} · ${d.races} ${d.racesWord} · ${SITE}`)
  fit(ctx, foot, 30, W - 140, { weight: 800, stretch: 'expanded', spacing: 4 })
  ctx.fillText(foot, 70, SAFE_BOTTOM - 10)
}

// ---- 25: The grind

/** The photo as ASCII art: brightness to characters, in phosphor green */
function ascii(ctx: CanvasRenderingContext2D, photo: Photo, x: number, y: number, cols: number, rows: number, cell: number) {
  const sample = document.createElement('canvas')
  sample.width = cols
  sample.height = rows
  const s = sample.getContext('2d', { willReadFrequently: true })!
  drawCover(s, photo, 0, 0, cols, rows, 0.3)
  const data = s.getImageData(0, 0, cols, rows).data
  const ramp = ' .:-=+*#%@'
  font(ctx, cell * 1.05, { family: MONO, weight: 700 })
  ctx.textAlign = 'left'
  for (let r = 0; r < rows; r++) {
    let line = ''
    for (let c = 0; c < cols; c++) {
      const i = (r * cols + c) * 4
      const lum = (0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!) / 255
      // Contrast up, so the figure reads
      const v = Math.max(0, Math.min(0.999, (lum - 0.5) * 1.6 + 0.5))
      line += ramp[Math.floor(v * ramp.length)]
    }
    ctx.fillStyle = `rgba(125,255,30,${0.55 + 0.45 * (1 - r / rows)})`
    ctx.fillText(line, x, y + r * cell * 1.02)
  }
}

export function theGrind(ctx: CanvasRenderingContext2D, d: PosterData, photo: Photo) {
  ctx.fillStyle = '#030703'
  ctx.fillRect(0, 0, W, H)
  const x = 70
  ctx.textAlign = 'left'
  ctx.fillStyle = 'rgba(125,255,30,0.85)'
  font(ctx, 30, { family: MONO, weight: 700 })
  const handle = d.last.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '') || 'athlete'
  const command = `${handle}@trackwrapped:~$ wrap "${properName(d.name)}" ${d.year}`
  fit(ctx, command, 30, W - 200, { family: MONO, weight: 700 })
  ctx.fillText(command, x, SAFE_TOP - 20)

  // The portrait, in characters
  ascii(ctx, photo, x, SAFE_TOP + 40, 62, 40, 15.5)

  // The season, month by month, as block bars
  const busiest = d.perMonth.indexOf(Math.max(...d.perMonth))
  const most = Math.max(1, ...d.perMonth)
  const chartTop = SAFE_TOP + 720
  ctx.fillStyle = '#fff'
  font(ctx, 30, { family: MONO, weight: 700 })
  ctx.fillText('> races_per_month', x, chartTop)
  const barW = 64
  const barMax = 260
  d.perMonth.forEach((n, i) => {
    const bx = x + i * (barW + 14)
    const h = (n / most) * barMax
    const base = chartTop + 50 + barMax
    // Stacked blocks, like a terminal histogram
    for (let b = 0; b < Math.round(h / 22); b++) {
      ctx.fillStyle = i === busiest ? NEON : 'rgba(125,255,30,0.45)'
      ctx.fillRect(bx, base - (b + 1) * 22 + 3, barW, 18)
    }
    ctx.fillStyle = i === busiest ? NEON : 'rgba(255,255,255,0.5)'
    font(ctx, 20, { family: MONO, weight: 700 })
    ctx.textAlign = 'center'
    ctx.fillText(MONTHS[i]!, bx + barW / 2, base + 34)
    if (n) ctx.fillText(String(n), bx + barW / 2, base - Math.round(h / 22) * 22 - 10)
  })

  // The readout
  const dates = d.marks.map((m) => new Date(m.date).getTime()).filter((t) => !Number.isNaN(t)).sort((a, b) => a - b)
  let gap = 0
  for (let i = 1; i < dates.length; i++) gap = Math.max(gap, Math.round((dates[i]! - dates[i - 1]!) / 86400000))
  const lines: Array<[string, string]> = [
    ['busiest_month', d.perMonth[busiest] ? `${MONTH_NAMES[busiest]!.toLowerCase()} (${d.perMonth[busiest]})` : '-'],
    [d.field ? 'competitions' : 'races', String(d.races)],
    d.song ? ['now_playing', d.song.title.toLowerCase().slice(0, 30)] : ['longest_break', gap ? `${gap} days` : '-'],
    ['season_best', d.sbUnit],
  ]
  ctx.textAlign = 'left'
  let y = chartTop + 420
  for (const [key, value] of lines) {
    font(ctx, 30, { family: MONO, weight: 400 })
    ctx.fillStyle = 'rgba(255,255,255,0.55)'
    ctx.fillText(`${key.padEnd(14, ' ')}`, x, y)
    ctx.fillStyle = key === 'season_best' ? NEON : '#fff'
    font(ctx, 30, { family: MONO, weight: 700 })
    ctx.fillText(value, x + 300, y)
    y += 46
  }
  ctx.fillStyle = NEON
  font(ctx, 30, { family: MONO, weight: 700 })
  ctx.fillText(`> exit 0  // ${SITE}`, x, y + 20)
  // Scan lines over everything
  ctx.fillStyle = 'rgba(0,0,0,0.22)'
  for (let sy = 0; sy < H; sy += 4) ctx.fillRect(0, sy, W, 1)
  drawLogo(ctx, W - 70, SAFE_TOP - 30, 36, { align: 'right', show: 'mark' })
}

// ---- 26: Glow up

export function glowUp(ctx: CanvasRenderingContext2D, d: PosterData, photo: Photo) {
  const best = ranked(d, true)[0]
  const first = d.marks.find((m) => m.legal)
  // Before: cold black and white. After: in colour with the neon in it.
  const split = W / 2
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(split + 60, 0)
  ctx.lineTo(split - 60, H)
  ctx.lineTo(0, H)
  ctx.closePath()
  ctx.clip()
  drawCover(ctx, mono(photo, 1.2), 0, 0, W, H, 0.3)
  ctx.fillStyle = 'rgba(10,14,20,0.55)'
  ctx.fillRect(0, 0, W, H)
  ctx.restore()
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(split + 60, 0)
  ctx.lineTo(W, 0)
  ctx.lineTo(W, H)
  ctx.lineTo(split - 60, H)
  ctx.closePath()
  ctx.clip()
  drawCover(ctx, photo, 0, 0, W, H, 0.3)
  ctx.globalCompositeOperation = 'screen'
  const tint = ctx.createLinearGradient(split, 0, W, H)
  tint.addColorStop(0, 'rgba(125,255,30,0.28)')
  tint.addColorStop(1, 'rgba(125,255,30,0.05)')
  ctx.fillStyle = tint
  ctx.fillRect(0, 0, W, H)
  ctx.restore()
  shade(ctx, [
    [0, 0.8],
    [0.25, 0.15],
    [0.6, 0.2],
    [1, 0.9],
  ])
  // The seam
  ctx.save()
  ctx.strokeStyle = NEON
  ctx.lineWidth = 8
  ctx.shadowColor = NEON
  ctx.shadowBlur = 30
  ctx.beginPath()
  ctx.moveTo(split + 60, 0)
  ctx.lineTo(split - 60, H)
  ctx.stroke()
  ctx.restore()

  drawLogo(ctx, W / 2, SAFE_TOP - 50, 44, { align: 'center' })
  ctx.textAlign = 'center'
  ctx.fillStyle = '#fff'
  fit(ctx, 'THE GLOW UP', 170, W - 120, { weight: 900, stretch: 'expanded', spacing: -2 })
  ctx.fillText('THE GLOW UP', W / 2, SAFE_TOP + 150)
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.8)'
  ctx.shadowBlur = 16
  fit(ctx, upper(d.name), 44, W - 240, { weight: 800, stretch: 'expanded', spacing: 12 })
  ctx.fillText(upper(d.name), W / 2, SAFE_TOP + 225)
  ctx.restore()

  // The numbers: then, the jump, now
  const then = d.progress ? first : null
  const leftMark = d.progress ? d.progress.first : d.pastBest ? d.pastBest.mark : (first?.mark ?? d.sb)
  const leftWhen = then ? upper(dateShort(then.date)) : d.pastBest ? `ALL-TIME · ${d.pastBest.year}` : 'FIRST OUT'
  const rightWhen = best ? upper(dateShort(best.date)) : String(d.year)
  ctx.textAlign = 'left'
  ctx.fillStyle = 'rgba(255,255,255,0.65)'
  font(ctx, 30, { weight: 800, stretch: 'expanded', spacing: 6 })
  ctx.fillText(d.pastBest && !d.progress ? 'THE ONE TO BEAT' : 'BEFORE', 70, SAFE_BOTTOM - 260)
  ctx.fillStyle = 'rgba(255,255,255,0.75)'
  fit(ctx, leftMark, 120, 420, { weight: 900, stretch: 'condensed' })
  ctx.fillText(leftMark, 66, SAFE_BOTTOM - 140)
  font(ctx, 28, { weight: 700, stretch: 'expanded', spacing: 4 })
  ctx.fillText(leftWhen, 70, SAFE_BOTTOM - 90)

  ctx.textAlign = 'right'
  ctx.fillStyle = NEON
  font(ctx, 30, { weight: 800, stretch: 'expanded', spacing: 6 })
  ctx.fillText('AFTER', W - 70, SAFE_BOTTOM - 260)
  ctx.save()
  ctx.shadowColor = 'rgba(125,255,30,0.7)'
  ctx.shadowBlur = 30
  fit(ctx, d.sb, 170, 480, { weight: 900, stretch: 'condensed' })
  ctx.fillText(d.sb, W - 64, SAFE_BOTTOM - 120)
  ctx.restore()
  ctx.fillStyle = '#fff'
  font(ctx, 28, { weight: 700, stretch: 'expanded', spacing: 4 })
  ctx.fillText(rightWhen, W - 70, SAFE_BOTTOM - 70)

  // The gain, in a pill riding the seam
  const gain = d.progress ? d.progress.delta : d.pastBest ? 'STILL CHASING' : upper(d.event)
  font(ctx, 54, { weight: 900, stretch: 'expanded' })
  const w = ctx.measureText(gain).width + 70
  ctx.fillStyle = NEON
  roundRect(ctx, W / 2 - w / 2, H * 0.52 - 50, w, 100, 50)
  ctx.fill()
  ctx.fillStyle = '#000'
  ctx.textAlign = 'center'
  ctx.fillText(gain, W / 2, H * 0.52 + 19)
  grain(ctx, 0.05)
}

// ---- 27: Film still

export function filmStill(ctx: CanvasRenderingContext2D, d: PosterData, photo: Photo) {
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, W, H)
  // The frame: wide, letterboxed, warm and a little faded
  const fy = 545
  const fh = 760
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, fy, W, fh)
  ctx.clip()
  drawCover(ctx, photo, 0, fy, W, fh, 0.3)
  ctx.globalCompositeOperation = 'soft-light'
  ctx.fillStyle = 'rgba(255,170,90,0.35)'
  ctx.fillRect(0, fy, W, fh)
  ctx.globalCompositeOperation = 'source-over'
  const vignette = ctx.createRadialGradient(W / 2, fy + fh / 2, fh * 0.3, W / 2, fy + fh / 2, fh * 0.95)
  vignette.addColorStop(0, 'rgba(0,0,0,0)')
  vignette.addColorStop(1, 'rgba(0,0,0,0.6)')
  ctx.fillStyle = vignette
  ctx.fillRect(0, fy, W, fh)
  // Subtitles, the way films do them
  const line1 = `${d.sbCity ?? d.country}, ${dateLong(d.sbDate) || d.year}.`
  const line2 = d.sbIsPb ? `${d.sbUnit}. ${d.field ? 'Better' : 'Faster'} than ever.` : `${d.sbUnit}. The day it all clicked.`
  ctx.textAlign = 'center'
  ctx.font = `italic 400 46px ${SERIF}`
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'
  ctx.lineWidth = 8
  ctx.strokeStyle = 'rgba(0,0,0,0.85)'
  ctx.fillStyle = '#fff6c8'
  for (const [text, y] of [
    [line1, fy + fh - 110],
    [line2, fy + fh - 52],
  ] as const) {
    ctx.strokeText(text, W / 2, y)
    ctx.fillText(text, W / 2, y)
  }
  // The timecode: the mark itself
  ctx.textAlign = 'left'
  font(ctx, 26, { family: MONO, weight: 700 })
  ctx.fillStyle = 'rgba(255,255,255,0.85)'
  const tc = d.sb.replace(/[^\d]/g, '').padStart(6, '0').slice(-6)
  ctx.fillText(`TC 00:${tc.slice(0, 2)}:${tc.slice(2, 4)}:${tc.slice(4, 6)}`, 40, fy + 50)
  ctx.textAlign = 'right'
  ctx.fillStyle = '#ff3b3b'
  ctx.beginPath()
  ctx.arc(W - 140, fy + 41, 10, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = 'rgba(255,255,255,0.85)'
  ctx.fillText('REC', W - 40, fy + 50)
  ctx.restore()

  // Top bar: the title card
  ctx.textAlign = 'center'
  ctx.fillStyle = 'rgba(255,255,255,0.55)'
  font(ctx, 24, { weight: 700, stretch: 'expanded', spacing: 12 })
  ctx.fillText('A TRACKWRAPPED FILM', W / 2, SAFE_TOP + 20)
  ctx.fillStyle = '#fff'
  ctx.font = `400 96px ${SERIF}`
  ctx.fillText('The day it', W / 2, SAFE_TOP + 140)
  ctx.font = `italic 400 112px ${SERIF}`
  ctx.fillStyle = NEON
  ctx.fillText('clicked.', W / 2, SAFE_TOP + 250)

  // Bottom bar: the credits
  const credits: Array<[string, string]> = [
    ['STARRING', upper(d.name)],
    ['EVENT', upper(d.event)],
    ['VENUE', upper(d.sbMeet ?? d.sbCity ?? '')],
    [d.sbPlace ? 'FINISHED' : 'SEASON', d.sbPlace ? upper(ordinal(d.sbPlace)) : `${d.races} ${upper(d.racesWord)}`],
  ]
  if (d.sbWind !== null && !d.field) credits.push(['WIND', `${windText(d.sbWind)} M/S`])
  if (d.song) credits.splice(3, 0, ['SOUNDTRACK', upper(d.song.title)])
  let y = fy + fh + 66
  for (const [role, who] of credits.slice(0, d.song ? 5 : 4)) {
    if (!who) continue
    ctx.textAlign = 'right'
    ctx.fillStyle = 'rgba(255,255,255,0.5)'
    font(ctx, 22, { weight: 600, stretch: 'expanded', spacing: 6 })
    ctx.fillText(role, W / 2 - 20, y)
    ctx.textAlign = 'left'
    ctx.fillStyle = '#fff'
    fit(ctx, who, 30, W / 2 - 90, { weight: 800, stretch: 'condensed', spacing: 2 })
    ctx.fillText(who, W / 2 + 20, y)
    y += 44
  }
  drawLogo(ctx, W / 2, y + 30, 34, { align: 'center' })
  grain(ctx, 0.09)
}

// ---- 28: Hot takes

export function hotTakes(ctx: CanvasRenderingContext2D, d: PosterData, photo: Photo) {
  const pink = '#ff2f8e'
  drawCover(ctx, duotone(photo, '#1a0010', '#ff9ccb', 1.35), 0, 0, W, H, 0.3)
  ctx.fillStyle = 'rgba(20,0,10,0.35)'
  ctx.fillRect(0, 0, W, H)
  grain(ctx, 0.1)
  const rand = seeded(d.races * 7 + d.wins)

  // The headline, slapped on
  ctx.save()
  ctx.translate(W / 2, SAFE_TOP + 70)
  ctx.rotate(-0.05)
  ctx.fillStyle = '#ffe600'
  roundRect(ctx, -440, -70, 880, 140, 18)
  ctx.fill()
  ctx.fillStyle = '#000'
  ctx.textAlign = 'center'
  fit(ctx, `${d.year} HOT TAKES`, 96, 820, { weight: 900, stretch: 'condensed', spacing: -1 })
  ctx.fillText(`${d.year} HOT TAKES`, 0, 34)
  ctx.restore()

  // Scribbles on the photo: an arrow and "ME"
  ctx.save()
  ctx.strokeStyle = '#ffe600'
  ctx.fillStyle = '#ffe600'
  ctx.lineWidth = 9
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(180, SAFE_TOP + 330)
  ctx.quadraticCurveTo(260, SAFE_TOP + 250, 390, SAFE_TOP + 300)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(390, SAFE_TOP + 300)
  ctx.lineTo(352, SAFE_TOP + 270)
  ctx.moveTo(390, SAFE_TOP + 300)
  ctx.lineTo(350, SAFE_TOP + 322)
  ctx.stroke()
  ctx.font = `400 64px ${MARKER}`
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'
  ctx.textAlign = 'left'
  const me = `${properName(d.name) || 'me'} →`
  ctx.fillText(me, 70, SAFE_TOP + 400, W - 160)
  ctx.restore()

  // The takes, as stickers: number big, label, the quip in marker
  const takes = d.roasts.filter((r) => r.value && r.quip).slice(0, 3)
  if (!takes.length) takes.push({ label: d.racesWord, value: String(d.races), quip: 'Showed up. Every time.' })
  const colours = [
    ['#ffe600', '#000'],
    [pink, '#fff'],
    [NEON, '#000'],
  ] as const
  let y = SAFE_TOP + 500
  takes.forEach((take, i) => {
    const [bg, ink] = colours[i % colours.length]!
    const tilt = (rand() - 0.5) * 0.12
    const h = 228
    const w = W - 150
    ctx.save()
    ctx.translate(W / 2 + (i % 2 ? 30 : -30), y + h / 2)
    ctx.rotate(tilt)
    ctx.shadowColor = 'rgba(0,0,0,0.5)'
    ctx.shadowBlur = 30
    ctx.shadowOffsetY = 12
    ctx.fillStyle = bg
    roundRect(ctx, -w / 2, -h / 2, w, h, 26)
    ctx.fill()
    ctx.shadowColor = 'transparent'
    ctx.fillStyle = ink
    ctx.textAlign = 'left'
    fit(ctx, take.value, 110, 360, { weight: 900, stretch: 'condensed', spacing: -2 })
    ctx.fillText(take.value, -w / 2 + 40, -h / 2 + 108)
    font(ctx, 26, { weight: 800, stretch: 'expanded', spacing: 4 })
    ctx.fillText(upper(take.label), -w / 2 + 44, -h / 2 + 146)
    ctx.font = `400 30px ${MARKER}`
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px'
    // The quip, wrapped to two lines
    const words = take.quip.split(' ')
    const lines: string[] = ['']
    for (const word of words) {
      const next = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${word}` : word
      if (ctx.measureText(next).width > w - 90 && lines[lines.length - 1]) lines.push(word)
      else lines[lines.length - 1] = next
    }
    lines.slice(0, 2).forEach((line, k) => ctx.fillText(line, -w / 2 + 44, -h / 2 + 186 + k * 34))
    ctx.restore()
    y += h + 30
  })

  drawLogo(ctx, W / 2, SAFE_BOTTOM + 10, 38, { align: 'center' })
  ctx.textAlign = 'center'
  ctx.fillStyle = 'rgba(255,255,255,0.75)'
  font(ctx, 24, { family: FONT, weight: 700, stretch: 'expanded', spacing: 8 })
  ctx.fillText(upper(SITE), W / 2, SAFE_BOTTOM + 70)
}
