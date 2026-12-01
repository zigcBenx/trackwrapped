import { drawLogo } from '../../brand/logo'
import {
  H,
  MARKER,
  NEON,
  SAFE_BOTTOM,
  SAFE_TOP,
  W,
  brand,
  drawCover,
  duotone,
  fit,
  font,
  grain,
  halftone,
  mono,
  rivalryLine,
  roundRect,
  seeded,
  shade,
  upper,
  type PosterData,
  type Photo,
} from './kit'

/*
 * 11 Neon · 12 Chrome · 13 Grit · 14 Duotone · 15 Fight night
 */

/** 11: a neon sign around you, the number in glass tubes */
export function neon(ctx: CanvasRenderingContext2D, d: PosterData, photo: Photo) {
  drawCover(ctx, photo, 0, 0, W, H, 0.3)
  // Night it down, a green cast
  ctx.fillStyle = 'rgba(0,12,0,0.5)'
  ctx.fillRect(0, 0, W, H)
  shade(ctx, [
    [0, 0.2],
    [0.5, 0],
    [1, 0.8],
  ])

  const tube = (draw: () => void, color: string, width: number) => {
    ctx.save()
    ctx.strokeStyle = color
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    for (const [blur, w, alpha] of [
      [60, width * 2.2, 0.5],
      [24, width * 1.3, 0.8],
      [0, width * 0.45, 1],
    ] as const) {
      ctx.shadowColor = color
      ctx.shadowBlur = blur
      ctx.lineWidth = w
      ctx.globalAlpha = alpha
      draw()
    }
    // The white-hot core
    ctx.shadowBlur = 0
    ctx.globalAlpha = 0.9
    ctx.strokeStyle = '#f4ffe8'
    ctx.lineWidth = width * 0.22
    draw()
    ctx.restore()
  }

  // A frame with a gap at the bottom for the number
  const inset = 64
  tube(
    () => {
      ctx.beginPath()
      ctx.moveTo(W / 2 - 330, SAFE_BOTTOM - 290)
      ctx.lineTo(inset + 40, SAFE_BOTTOM - 290)
      ctx.arcTo(inset, SAFE_BOTTOM - 290, inset, SAFE_BOTTOM - 330, 40)
      ctx.lineTo(inset, SAFE_TOP + 40)
      ctx.arcTo(inset, SAFE_TOP, inset + 40, SAFE_TOP, 40)
      ctx.lineTo(W - inset - 40, SAFE_TOP)
      ctx.arcTo(W - inset, SAFE_TOP, W - inset, SAFE_TOP + 40, 40)
      ctx.lineTo(W - inset, SAFE_BOTTOM - 330)
      ctx.arcTo(W - inset, SAFE_BOTTOM - 290, W - inset - 40, SAFE_BOTTOM - 290, 40)
      ctx.lineTo(W / 2 + 330, SAFE_BOTTOM - 290)
      ctx.stroke()
    },
    NEON,
    10,
  )

  ctx.textAlign = 'center'
  font(ctx, 260, { weight: 800, stretch: 'condensed', spacing: 4 })
  fit(ctx, d.sb, 260, 620, { weight: 800, stretch: 'condensed', spacing: 4 })
  tube(() => ctx.strokeText(d.sb, W / 2, SAFE_BOTTOM - 200), NEON, 7)

  font(ctx, 64, { family: MARKER, weight: 400 })
  tube(() => ctx.strokeText('season best', W / 2, SAFE_BOTTOM - 48), '#ff3df2', 3.4)

  drawLogo(ctx, W / 2, SAFE_TOP + 70, 26, { align: 'center' })
  ctx.fillStyle = 'rgba(255,255,255,0.85)'
  font(ctx, 24, { weight: 700, spacing: 7 })
  ctx.fillText(upper(`${d.name} · ${d.event}`), W / 2, SAFE_TOP + 140)
}

/** 12: chrome lettering, Y2K sparkles */
export function chrome(ctx: CanvasRenderingContext2D, d: PosterData, photo: Photo) {
  drawCover(ctx, mono(photo, 1.2), 0, 0, W, H, 0.3)
  ctx.fillStyle = 'rgba(20,24,40,0.35)'
  ctx.fillRect(0, 0, W, H)
  shade(ctx, [
    [0, 0.3],
    [0.45, 0],
    [1, 0.85],
  ])

  const metal = (y0: number, y1: number) => {
    const g = ctx.createLinearGradient(0, y0, 0, y1)
    g.addColorStop(0, '#ffffff')
    g.addColorStop(0.32, '#c9d3e2')
    g.addColorStop(0.5, '#3b4250')
    g.addColorStop(0.53, '#f3f6ff')
    g.addColorStop(0.75, '#9aa6ba')
    g.addColorStop(1, '#ffffff')
    return g
  }
  ctx.textAlign = 'center'
  const size = fit(ctx, d.sb, 330, W - 120, { weight: 900, stretch: 'expanded', spacing: -10 })
  const base = 1300
  ctx.lineJoin = 'round'
  // Dark rim, then the polished face, then a thin highlight
  ctx.lineWidth = 18
  ctx.strokeStyle = '#0d0f14'
  ctx.strokeText(d.sb, W / 2, base)
  ctx.fillStyle = metal(base - size * 0.78, base)
  ctx.shadowColor = 'rgba(160,200,255,0.5)'
  ctx.shadowBlur = 30
  ctx.fillText(d.sb, W / 2, base)
  ctx.shadowBlur = 0
  ctx.lineWidth = 2
  ctx.strokeStyle = 'rgba(255,255,255,0.8)'
  ctx.strokeText(d.sb, W / 2, base)

  font(ctx, 54, { weight: 900, stretch: 'expanded', spacing: 10 })
  ctx.fillStyle = metal(1360, 1410)
  ctx.fillText('SEASON BEST', W / 2, 1410)
  font(ctx, 28, { weight: 700, spacing: 8 })
  ctx.fillStyle = 'rgba(230,236,255,0.85)'
  ctx.fillText(upper(`${d.name} · ${d.event} · ${d.year}`), W / 2, 1480)

  // Four-point sparkles
  const star = (x: number, y: number, r: number) => {
    ctx.save()
    ctx.translate(x, y)
    ctx.fillStyle = '#fff'
    ctx.shadowColor = '#bfe0ff'
    ctx.shadowBlur = 20
    ctx.beginPath()
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4
      const rr = i % 2 ? r * 0.18 : r
      ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr)
    }
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }
  star(160, base - size * 0.8, 46)
  star(W - 130, base - 40, 34)
  star(W - 230, base - size * 0.95, 22)
  star(120, 1450, 20)
  drawLogo(ctx, W / 2, SAFE_TOP + 50, 26, { align: 'center', accent: '#dfe7f5', ink: '#fff' })
}

/** 13: 90s photocopy. Halftone, paint stroke, scribbles */
export function grit(ctx: CanvasRenderingContext2D, d: PosterData, photo: Photo) {
  const paper = '#ece6d6'
  ctx.fillStyle = paper
  ctx.fillRect(0, 0, W, H)
  halftone(ctx, mono(photo, 1.8), 0, 0, W, 1250, '#141414', 13, 0.3)
  // Torn edge where the photo ends
  const random = seeded(7)
  ctx.fillStyle = paper
  ctx.beginPath()
  ctx.moveTo(0, H)
  ctx.lineTo(0, 1180)
  for (let x = 0; x <= W; x += 24) ctx.lineTo(x, 1180 + random() * 50)
  ctx.lineTo(W, H)
  ctx.closePath()
  ctx.fill()

  // A rough neon brush stroke under the number
  ctx.save()
  ctx.translate(80, 1260)
  ctx.rotate(-0.04)
  ctx.fillStyle = NEON
  ctx.beginPath()
  ctx.moveTo(0, 30)
  for (let x = 0; x <= 880; x += 20) ctx.lineTo(x, 10 + random() * 26)
  for (let x = 880; x >= 0; x -= 20) ctx.lineTo(x, 230 + random() * 26)
  ctx.closePath()
  ctx.fill()
  ctx.restore()

  ctx.fillStyle = '#121212'
  ctx.textAlign = 'left'
  fit(ctx, d.sb, 280, 840, { weight: 900, stretch: 'extra-condensed', spacing: -4 })
  ctx.fillText(d.sb, 110, 1480)
  font(ctx, 44, { weight: 900, stretch: 'condensed', spacing: 2 })
  ctx.fillText(upper(`Season best · ${d.event}`), 90, 1250)

  ctx.save()
  ctx.translate(700, 1550)
  ctx.rotate(-0.08)
  ctx.fillStyle = '#d4145a'
  font(ctx, 52, { family: MARKER, weight: 400 })
  ctx.fillText(d.wins ? `${d.wins}× W` : `${d.races} races`, 0, 0)
  ctx.restore()

  ctx.fillStyle = '#121212'
  font(ctx, 30, { family: MARKER, weight: 400 })
  ctx.fillText(upper(d.name), 90, 1560)
  drawLogo(ctx, 70, SAFE_TOP + 50, 26, { accent: '#141414', ink: '#141414' })
  grain(ctx, 0.16)
}

/** 14: two-colour print with the season's honest hot take, big */
export function duo(ctx: CanvasRenderingContext2D, d: PosterData, photo: Photo) {
  const dark = '#07130a'
  drawCover(ctx, duotone(photo, dark, '#7dff1a', 1.4), 0, 0, W, H, 0.3)
  shade(ctx, [
    [0, 0.35],
    [0.35, 0],
    [0.55, 0.3],
    [1, 0.92],
  ], '7,19,10')
  brand(ctx, 70, SAFE_TOP + 50, 26)

  const take = d.roasts[0] ?? { label: 'Season best', value: d.sbUnit, quip: 'The number that matters.' }
  ctx.textAlign = 'left'
  const x = 70
  // A label like a sticker
  font(ctx, 30, { weight: 800, stretch: 'expanded', spacing: 6 })
  const label = upper(`Hot take · ${take.label}`)
  const lw = ctx.measureText(label).width
  ctx.fillStyle = '#7dff1a'
  roundRect(ctx, x - 6, 1004, lw + 40, 56, 28)
  ctx.fill()
  ctx.fillStyle = dark
  ctx.fillText(label, x + 14, 1043)

  ctx.fillStyle = '#fff'
  fit(ctx, take.value, 250, W - 140, { weight: 900, stretch: 'expanded', spacing: -8 })
  ctx.fillText(take.value, x - 8, 1290)
  font(ctx, 50, { weight: 800, stretch: 'semi-condensed' })
  wrapLeft(ctx, take.quip, x, 1380, W - 150, 60, 3)
  ctx.fillStyle = 'rgba(255,255,255,0.7)'
  font(ctx, 26, { weight: 700, spacing: 6 })
  ctx.fillText(upper(`${d.name} · ${d.event} · SB ${d.sbUnit}`), x, SAFE_BOTTOM)
}

function wrapLeft(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number, maxLines: number) {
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

/** 15: a boxing poster, you against your nemesis (or the clock) */
export function fightNight(ctx: CanvasRenderingContext2D, d: PosterData, photo: Photo) {
  const red = '#e5262e'
  const cream = '#f3e9d2'
  ctx.fillStyle = '#0d0d0d'
  ctx.fillRect(0, 0, W, H)
  // The photo starts below a black band, so the billing never covers a face
  drawCover(ctx, mono(photo, 1.5), 0, 420, W, 730, 0.25)
  shade(ctx, [
    [0, 1],
    [0.12, 0.1],
    [0.7, 0.3],
    [1, 1],
  ], '13,13,13', 420, 1150)

  ctx.textAlign = 'center'
  brand(ctx, W / 2, SAFE_TOP + 40, 26, { align: 'center', accent: red, ink: cream })
  ctx.fillStyle = cream
  font(ctx, 24, { weight: 700, spacing: 12 })
  ctx.fillText('PRESENTS', W / 2, SAFE_TOP + 100)

  const them = d.nemesis ? upper(d.nemesis.last) : 'THE CLOCK'
  const record = d.nemesis ? rivalryLine(d.nemesis) : d.sbUnit
  ctx.fillStyle = cream
  fit(ctx, upper(d.last), 230, W - 100, { weight: 900, stretch: 'condensed', spacing: -2 })
  ctx.fillText(upper(d.last), W / 2, 1110)
  // VS on a red bar
  ctx.fillStyle = red
  ctx.fillRect(0, 1150, W, 120)
  ctx.fillStyle = cream
  font(ctx, 96, { family: '"DM Serif Display", serif', weight: 400, italic: true })
  ctx.fillText('vs', W / 2, 1240)
  fit(ctx, them, 200, W - 100, { weight: 900, stretch: 'condensed', spacing: -2 })
  ctx.fillStyle = red
  ctx.fillText(them, W / 2, 1450)

  ctx.fillStyle = cream
  font(ctx, 34, { weight: 800, stretch: 'expanded', spacing: 6 })
  const line = d.nemesis ? upper(`The ${d.year} series · ${record}`) : `SEASON BEST ${record}`
  ctx.fillText(line, W / 2, 1520)
  font(ctx, 24, { weight: 600, spacing: 6 })
  ctx.fillStyle = 'rgba(243,233,210,0.7)'
  ctx.fillText(upper(`${d.races} rounds · ${d.meets} venues · ${d.event}`), W / 2, 1570)
  grain(ctx, 0.08)
}

