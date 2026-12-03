import { drawLogo } from '../../brand/logo'
import { FONT } from '../draw'
import {
  H,
  MONO,
  NEON,
  SAFE_BOTTOM,
  SAFE_TOP,
  SERIF,
  W,
  brand,
  dateShort,
  drawCover,
  fit,
  font,
  grain,
  roundRect,
  seeded,
  shade,
  upper,
  windText,
  type PosterData,
  type Photo,
} from './kit'

/*
 * 16 Progression · 17 Passport · 18 Tarot · 19 Stadium clock · 20 Movie poster
 */

/** 16: the season as one line, first race to the best one */
export function progression(ctx: CanvasRenderingContext2D, d: PosterData, photo: Photo) {
  drawCover(ctx, photo, 0, 0, W, H, 0.25)
  shade(ctx, [
    [0, 0.35],
    [0.3, 0],
    [0.5, 0.35],
    [1, 0.92],
  ])
  brand(ctx, 70, SAFE_TOP + 50, 39)

  ctx.textAlign = 'left'
  const x = 70
  if (d.progress) {
    ctx.fillStyle = NEON
    fit(ctx, d.progress.delta, 220, W - 140, { weight: 900, stretch: 'expanded', spacing: -8 })
    ctx.fillText(d.progress.delta, x - 6, 1010)
    ctx.fillStyle = '#fff'
    font(ctx, 34, { weight: 700, spacing: 3 })
    ctx.fillText(`${d.progress.first} → ${d.progress.best}`, x, 1070)
    ctx.fillStyle = 'rgba(255,255,255,0.7)'
    font(ctx, 26, { weight: 700, spacing: 6 })
    ctx.fillText(upper(`From first ${d.field ? 'comp' : 'race'} to season best`), x, 1115)
  } else {
    ctx.fillStyle = NEON
    fit(ctx, d.sbUnit, 220, W - 140, { weight: 900, stretch: 'expanded', spacing: -8 })
    ctx.fillText(d.sbUnit, x - 6, 1010)
    ctx.fillStyle = 'rgba(255,255,255,0.75)'
    font(ctx, 26, { weight: 700, spacing: 6 })
    ctx.fillText(upper(`Season best · ${d.races} ${d.racesWord}`), x, 1070)
  }

  // The chart
  const marks = d.marks
  const cx = x
  const cw = W - 2 * x
  const cy = 1190
  const ch = 300
  ctx.strokeStyle = 'rgba(255,255,255,0.18)'
  ctx.lineWidth = 2
  for (let i = 0; i <= 3; i++) {
    ctx.beginPath()
    ctx.moveTo(cx, cy + (ch * i) / 3)
    ctx.lineTo(cx + cw, cy + (ch * i) / 3)
    ctx.stroke()
  }
  if (marks.length >= 2) {
    const values = marks.map((m) => m.value)
    const lo = Math.min(...values)
    const hi = Math.max(...values)
    const span = hi - lo || 1
    // Better is higher on the chart, for runs and throws alike
    const yOf = (v: number) => (d.field ? cy + ch - ((v - lo) / span) * ch : cy + ((v - lo) / span) * ch)
    const xOf = (i: number) => cx + (i / (marks.length - 1)) * cw
    ctx.beginPath()
    marks.forEach((m, i) => (i ? ctx.lineTo(xOf(i), yOf(m.value)) : ctx.moveTo(xOf(i), yOf(m.value))))
    ctx.strokeStyle = NEON
    ctx.lineWidth = 7
    ctx.lineJoin = 'round'
    ctx.shadowColor = NEON
    ctx.shadowBlur = 24
    ctx.stroke()
    ctx.shadowBlur = 0
    // The season best is the best legal mark (a wind-aided one shows, but doesn't count)
    const legalValues = marks.filter((m) => m.legal).map((m) => m.value)
    const bestValue = legalValues.length ? (d.field ? Math.max(...legalValues) : Math.min(...legalValues)) : d.field ? hi : lo
    marks.forEach((m, i) => {
      const best = m.value === bestValue
      ctx.fillStyle = best ? NEON : '#fff'
      ctx.beginPath()
      ctx.arc(xOf(i), yOf(m.value), best ? 14 : 8, 0, Math.PI * 2)
      ctx.fill()
      if (best) {
        ctx.fillStyle = '#000'
        roundRect(ctx, Math.min(cx + cw - 170, Math.max(cx, xOf(i) - 80)), yOf(m.value) - 82, 160, 54, 27)
        ctx.fillStyle = NEON
        ctx.fill()
        ctx.fillStyle = '#000'
        ctx.textAlign = 'center'
        font(ctx, 30, { weight: 900, stretch: 'expanded' })
        ctx.fillText(m.mark, Math.min(cx + cw - 90, Math.max(cx + 80, xOf(i))), yOf(m.value) - 44)
      }
    })
    ctx.textAlign = 'left'
    ctx.fillStyle = 'rgba(255,255,255,0.65)'
    font(ctx, 22, { weight: 700, spacing: 4 })
    ctx.fillText(dateShort(marks[0]!.date), cx, cy + ch + 44)
    ctx.textAlign = 'right'
    ctx.fillText(dateShort(marks[marks.length - 1]!.date), cx + cw, cy + ch + 44)
  }
  ctx.textAlign = 'left'
  ctx.fillStyle = '#fff'
  font(ctx, 28, { weight: 800, stretch: 'expanded', spacing: 4 })
  ctx.fillText(upper(`${d.name} · ${d.event}`), x, SAFE_BOTTOM - 10)
}

/** 17: passport stamps from every city you raced in */
export function passport(ctx: CanvasRenderingContext2D, d: PosterData, photo: Photo) {
  drawCover(ctx, photo, 0, 0, W, H, 0.25)
  shade(ctx, [
    [0, 0.35],
    [0.35, 0],
    [0.55, 0.25],
    [1, 0.75],
  ])
  brand(ctx, 70, SAFE_TOP + 50, 39)
  ctx.textAlign = 'left'
  ctx.fillStyle = '#fff'
  font(ctx, 28, { weight: 800, stretch: 'expanded', spacing: 8 })
  ctx.fillText(`PASSPORT ${d.year}`, 70, 860)
  font(ctx, 80, { weight: 900, stretch: 'condensed' })
  const reach = d.countries > 1 ? `${d.countries} COUNTRIES` : `${d.cities} ${d.cities === 1 ? 'CITY' : 'CITIES'}`
  ctx.fillText(reach, 66, 950)

  const inks = ['#ff4d6d', '#4da3ff', NEON, '#c77dff', '#ffd166', '#ff8c42']
  const random = seeded(d.races + d.cities)
  const stops = d.tour.length ? d.tour : d.cityNames.map((city) => ({ city, country: d.country, date: '', meet: '' }))
  const slots = [
    [250, 1120],
    [700, 1080],
    [470, 1300],
    [870, 1300],
    [210, 1440],
    [680, 1480],
  ]
  // One stamp per city, the first visit's date
  const seen = new Set<string>()
  const unique = stops.filter((s) => s.city && !seen.has(s.city) && seen.add(s.city))
  unique.slice(0, slots.length).forEach((stop, i) => {
    const [sx, sy] = slots[i]!
    // Each stamp on its own sheet, so the worn-ink specks don't punch through the photo
    const sheet = document.createElement('canvas')
    sheet.width = sheet.height = 340
    const s = sheet.getContext('2d')!
    s.translate(170, 170)
    const ink = inks[i % inks.length]!
    s.strokeStyle = ink
    s.fillStyle = ink
    const round = i % 2 === 0
    if (round) {
      s.lineWidth = 6
      s.beginPath()
      s.arc(0, 0, 118, 0, Math.PI * 2)
      s.stroke()
      s.lineWidth = 3
      s.beginPath()
      s.arc(0, 0, 100, 0, Math.PI * 2)
      s.stroke()
    } else {
      s.lineWidth = 6
      roundRect(s, -150, -84, 300, 168, 14)
      s.stroke()
      s.lineWidth = 3
      roundRect(s, -138, -72, 276, 144, 8)
      s.stroke()
    }
    s.textAlign = 'center'
    fit(s, upper(stop.city), 48, round ? 176 : 250, { weight: 900, stretch: 'condensed' })
    s.fillText(upper(stop.city), 0, 10)
    font(s, 22, { family: MONO, weight: 700, spacing: 2 })
    s.fillText(stop.country, 0, -36)
    s.fillText(stop.date ? dateShort(stop.date) : String(d.year), 0, 50)
    s.globalCompositeOperation = 'destination-out'
    for (let k = 0; k < 90; k++) {
      s.globalAlpha = random() * 0.8
      s.beginPath()
      s.arc((random() - 0.5) * 300, (random() - 0.5) * 240, random() * 4 + 1, 0, Math.PI * 2)
      s.fill()
    }
    ctx.save()
    ctx.translate(sx!, sy!)
    ctx.rotate((random() - 0.5) * 0.5)
    ctx.globalAlpha = 0.9
    ctx.drawImage(sheet, -170, -170)
    ctx.restore()
  })
  ctx.textAlign = 'left'
  ctx.fillStyle = '#fff'
  font(ctx, 26, { weight: 700, spacing: 6 })
  ctx.fillText(upper(`${d.name} · ${d.meets} meets · ${d.event}`), 70, SAFE_BOTTOM - 4)
}

/** 18: your archetype as a tarot card */
export function tarot(ctx: CanvasRenderingContext2D, d: PosterData, photo: Photo) {
  const gold = '#e9cf8f'
  ctx.fillStyle = '#0c0a12'
  ctx.fillRect(0, 0, W, H)
  // Stars
  const random = seeded(d.races * 13 + 5)
  ctx.fillStyle = 'rgba(233,207,143,0.6)'
  for (let i = 0; i < 140; i++) {
    ctx.beginPath()
    ctx.arc(random() * W, random() * H, random() * 2.4, 0, Math.PI * 2)
    ctx.fill()
  }

  const cw = 800
  const ch = 1170
  const cx = (W - cw) / 2
  const cy = 330
  ctx.fillStyle = '#15111f'
  roundRect(ctx, cx, cy, cw, ch, 28)
  ctx.fill()
  ctx.strokeStyle = gold
  ctx.lineWidth = 5
  roundRect(ctx, cx + 18, cy + 18, cw - 36, ch - 36, 18)
  ctx.stroke()
  ctx.lineWidth = 2
  roundRect(ctx, cx + 32, cy + 32, cw - 64, ch - 64, 12)
  ctx.stroke()

  // Numeral from the race count
  const roman = toRoman(Math.max(1, Math.min(39, d.races)))
  ctx.fillStyle = gold
  ctx.textAlign = 'center'
  font(ctx, 64, { family: SERIF, weight: 400 })
  ctx.fillText(roman, W / 2, cy + 120)

  // Arched window with the photo
  const ax = cx + 90
  const ay = cy + 170
  const aw = cw - 180
  const ah = 700
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(ax, ay + ah)
  ctx.lineTo(ax, ay + aw / 2)
  ctx.arc(ax + aw / 2, ay + aw / 2, aw / 2, Math.PI, 0)
  ctx.lineTo(ax + aw, ay + ah)
  ctx.closePath()
  ctx.clip()
  drawCover(ctx, photo, ax, ay, aw, ah, 0.3)
  ctx.fillStyle = 'rgba(40,20,60,0.18)'
  ctx.fillRect(ax, ay, aw, ah)
  ctx.restore()
  ctx.strokeStyle = gold
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.moveTo(ax, ay + ah)
  ctx.lineTo(ax, ay + aw / 2)
  ctx.arc(ax + aw / 2, ay + aw / 2, aw / 2, Math.PI, 0)
  ctx.lineTo(ax + aw, ay + ah)
  ctx.closePath()
  ctx.stroke()
  // A sun on the arch
  ctx.save()
  ctx.translate(W / 2, ay)
  for (let i = 0; i < 16; i++) {
    ctx.rotate(Math.PI / 8)
    ctx.beginPath()
    ctx.moveTo(0, -30)
    ctx.lineTo(0, -48 - (i % 2) * 10)
    ctx.stroke()
  }
  ctx.fillStyle = '#15111f'
  ctx.beginPath()
  ctx.arc(0, 0, 26, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.restore()

  const title = upper(d.archetype.title)
  ctx.fillStyle = gold
  fit(ctx, title, 76, cw - 140, { family: SERIF, weight: 400, spacing: 2 })
  ctx.fillText(title, W / 2, cy + 970)
  ctx.fillStyle = 'rgba(233,207,143,0.85)'
  font(ctx, 30, { family: SERIF, weight: 400, italic: true })
  wrapCentre(ctx, d.archetype.line, W / 2, cy + 1030, cw - 180, 38, 3)
  drawLogo(ctx, W / 2, SAFE_TOP + 12, 30, { align: 'center' })
  ctx.fillStyle = 'rgba(233,207,143,0.7)'
  font(ctx, 24, { weight: 700, spacing: 8 })
  ctx.fillText(upper(`${d.name} · SB ${d.sbUnit}`), W / 2, cy + ch + 56)
}

function wrapCentre(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number, maxLines: number) {
  const words = text.split(' ')
  let line = ''
  let lines = 0
  for (const word of words) {
    const next = line ? `${line} ${word}` : word
    if (ctx.measureText(next).width > maxWidth && line) {
      ctx.fillText(line, x, y)
      y += lineHeight
      line = word
      if (++lines >= maxLines) return
    } else line = next
  }
  if (line) ctx.fillText(line, x, y)
}

function toRoman(n: number) {
  const table: Array<[number, string]> = [
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ]
  let out = ''
  for (const [value, letters] of table) {
    while (n >= value) {
      out += letters
      n -= value
    }
  }
  return out
}

/** Seven-segment digits, like the trackside clock */
function segments(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, h: number, on: string, off: string) {
  const map: Record<string, string> = {
    '0': 'abcdef',
    '1': 'bc',
    '2': 'abged',
    '3': 'abgcd',
    '4': 'fgbc',
    '5': 'afgcd',
    '6': 'afgedc',
    '7': 'abc',
    '8': 'abcdefg',
    '9': 'abcdfg',
    '-': 'g',
  }
  const w = h * 0.52
  const t = h * 0.11
  const gap = h * 0.16
  const seg = (name: string, ox: number) => {
    const half = h / 2
    const r: Record<string, [number, number, number, number]> = {
      a: [ox + t, y, w - 2 * t, t],
      b: [ox + w - t, y + t, t, half - 1.5 * t],
      c: [ox + w - t, y + half + t / 2, t, half - 1.5 * t],
      d: [ox + t, y + h - t, w - 2 * t, t],
      e: [ox, y + half + t / 2, t, half - 1.5 * t],
      f: [ox, y + t, t, half - 1.5 * t],
      g: [ox + t, y + half - t / 2, w - 2 * t, t],
    }
    return r[name]!
  }
  let at = x
  for (const ch of text) {
    if (ch === '.' || ch === ':') {
      ctx.fillStyle = on
      ctx.shadowColor = on
      ctx.shadowBlur = 30
      ctx.beginPath()
      ctx.arc(at + t * 0.6, y + h - t / 2, t * 0.6, 0, Math.PI * 2)
      if (ch === ':') ctx.arc(at + t * 0.6, y + h * 0.3, t * 0.6, 0, Math.PI * 2)
      ctx.fill()
      at += t * 1.2 + gap
      continue
    }
    const lit = map[ch] ?? ''
    for (const name of 'abcdefg') {
      const [sx, sy, sw, sh] = seg(name, at)
      const isOn = lit.includes(name)
      ctx.fillStyle = isOn ? on : off
      ctx.shadowColor = isOn ? on : 'transparent'
      ctx.shadowBlur = isOn ? 30 : 0
      ctx.beginPath()
      ctx.roundRect(sx, sy, sw, sh, t / 2)
      ctx.fill()
    }
    at += w + gap
  }
  ctx.shadowBlur = 0
  return at - gap - x
}

/** 19: the trackside timing clock, stopped on your best */
export function stadiumClock(ctx: CanvasRenderingContext2D, d: PosterData, photo: Photo) {
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, W, H)
  drawCover(ctx, photo, 0, 0, W, 1100, 0.25)
  shade(ctx, [
    [0, 0.4],
    [0.3, 0],
    [0.8, 0.3],
    [1, 1],
  ], '0,0,0', 0, 1100)
  brand(ctx, 70, SAFE_TOP + 50, 39)

  const bx = 60
  const by = 1000
  const bw = W - 120
  const bh = 520
  ctx.fillStyle = '#121212'
  roundRect(ctx, bx, by, bw, bh, 20)
  ctx.fill()
  ctx.strokeStyle = '#2c2c2c'
  ctx.lineWidth = 8
  ctx.stroke()
  ctx.fillStyle = '#050505'
  roundRect(ctx, bx + 30, by + 110, bw - 60, 300, 10)
  ctx.fill()

  const red = '#ff3b1f'
  ctx.textAlign = 'left'
  font(ctx, 30, { family: MONO, weight: 700, spacing: 3 })
  ctx.fillStyle = '#d9d9d9'
  ctx.fillText(upper(d.event), bx + 40, by + 72)
  ctx.textAlign = 'right'
  ctx.fillText(d.sbWind !== null && !d.field ? `WIND ${windText(d.sbWind)}` : 'SEASON BEST', bx + bw - 40, by + 72)

  // Fit the digits into the window
  const text = d.sb
  const h = 230
  const probe = document.createElement('canvas').getContext('2d')!
  const width = segments(probe, text, 0, 0, h, '#000', '#000')
  const scale = Math.min(1, (bw - 120) / width)
  ctx.save()
  ctx.translate(W / 2 - (width * scale) / 2, by + 260 - (h * scale) / 2)
  ctx.scale(scale, scale)
  segments(ctx, text, 0, 0, h, d.field ? NEON : red, 'rgba(255,255,255,0.05)')
  ctx.restore()

  ctx.textAlign = 'left'
  ctx.fillStyle = NEON
  font(ctx, 32, { weight: 900, stretch: 'expanded', spacing: 4 })
  ctx.fillText(upper(d.last), bx + 40, by + 470)
  ctx.textAlign = 'right'
  ctx.fillStyle = '#d9d9d9'
  font(ctx, 26, { family: MONO, weight: 700, spacing: 2 })
  ctx.fillText(upper([d.sbCity, dateShort(d.sbDate)].filter(Boolean).join(' · ')), bx + bw - 40, by + 470)
}

/** 20: a movie poster. Tagline, title, the billing block */
export function moviePoster(ctx: CanvasRenderingContext2D, d: PosterData, photo: Photo) {
  drawCover(ctx, photo, 0, 0, W, H, 0.3)
  // Teal shadows, warm highlights, vignette
  ctx.save()
  ctx.globalCompositeOperation = 'soft-light'
  ctx.fillStyle = '#0b5866'
  ctx.fillRect(0, 0, W, H)
  ctx.restore()
  const vignette = ctx.createRadialGradient(W / 2, H * 0.4, H * 0.2, W / 2, H * 0.45, H * 0.75)
  vignette.addColorStop(0, 'rgba(0,0,0,0)')
  vignette.addColorStop(1, 'rgba(0,0,0,0.75)')
  ctx.fillStyle = vignette
  ctx.fillRect(0, 0, W, H)
  shade(ctx, [
    [0, 0.5],
    [0.25, 0],
    [0.6, 0.1],
    [1, 0.95],
  ])

  ctx.textAlign = 'center'
  ctx.fillStyle = '#fff'
  font(ctx, 34, { family: SERIF, weight: 400, italic: true })
  ctx.fillText(`${d.races} ${d.field ? 'competitions' : 'races'}. ${d.countries > 1 ? `${d.countries} countries` : `${d.cities} ${d.cities === 1 ? 'city' : 'cities'}`}. One ${d.sbUnit}.`, W / 2, SAFE_TOP + 40)

  ctx.fillStyle = '#fff'
  font(ctx, 30, { weight: 700, spacing: 14 })
  ctx.fillText(upper(d.name), W / 2, 1150)
  fit(ctx, 'SEASON BEST', 190, W - 100, { family: SERIF, weight: 400, spacing: 4 })
  ctx.shadowColor = 'rgba(0,0,0,0.6)'
  ctx.shadowBlur = 30
  ctx.fillText('SEASON BEST', W / 2, 1320)
  ctx.shadowBlur = 0
  ctx.fillStyle = NEON
  font(ctx, 28, { weight: 700, spacing: 12 })
  ctx.fillText(`IN STADIUMS ${d.year}`, W / 2, 1385)

  // The billing block: tall, condensed, very much a movie poster
  const billing = [
    `TRACKWRAPPED PICTURES PRESENTS A ${upper(d.last)} PRODUCTION`,
    `${upper(d.name)} "SEASON BEST" WITH ${/vault|high jump/i.test(d.event) ? 'THE BAR' : d.field ? 'THE TAPE MEASURE' : 'THE CLOCK'} AS ITSELF`,
    `FILMED ON LOCATION IN ${upper(d.cityNames.slice(0, 4).join(', ') || d.country)} · ${d.opponents} RIVALS · ${upper(d.event)} · RATED ${d.wins ? 'W' : 'PB'}`,
    ...(d.song ? [`ORIGINAL SOUNDTRACK "${upper(d.song.title)}"${d.song.artist && !/^(playlist|album|artist|podcast)$/i.test(d.song.artist) ? ` BY ${upper(d.song.artist)}` : ''}`] : []),
  ]
  ctx.fillStyle = 'rgba(255,255,255,0.8)'
  ctx.save()
  ctx.translate(W / 2, 1440)
  ctx.scale(1, 1.7)
  billing.forEach((line, i) => {
    fit(ctx, line, 22, W - 160, { family: FONT, weight: 500, stretch: 'extra-condensed', spacing: 1 })
    ctx.fillText(line, 0, i * 22)
  })
  ctx.restore()
  drawLogo(ctx, W / 2, SAFE_BOTTOM + 30, 30, { align: 'center' })
  grain(ctx, 0.07)
}

