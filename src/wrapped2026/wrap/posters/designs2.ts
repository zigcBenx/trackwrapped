import { drawLogo } from '../../brand/logo'
import {
  H,
  MARKER,
  MONO,
  NEON,
  SAFE_BOTTOM,
  SAFE_TOP,
  W,
  barcode,
  brand,
  dateDots,
  dateShort,
  drawCover,
  fit,
  font,
  mono,
  roundRect,
  shade,
  upper,
  windText,
  type PosterData,
  type Photo,
} from './kit'

/*
 * 06 Receipt · 07 Results board · 08 Polaroid · 09 Swiss · 10 Caution tape
 */

/** 06: the season, itemised */
export function receipt(ctx: CanvasRenderingContext2D, d: PosterData, photo: Photo) {
  drawCover(ctx, photo, 0, 0, W, H, 0.2)
  shade(ctx, [
    [0, 0.25],
    [0.4, 0],
    [1, 0.5],
  ])
  brand(ctx, 70, SAFE_TOP + 50, 26)

  const rw = 640
  const top = 780
  const bottom = 1590
  const rx = W - rw - 70
  ctx.save()
  ctx.translate(rx + rw / 2, (top + bottom) / 2)
  ctx.rotate(0.03)
  ctx.translate(-(rx + rw / 2), -(top + bottom) / 2)
  // Paper, torn at both ends
  ctx.shadowColor = 'rgba(0,0,0,0.5)'
  ctx.shadowBlur = 36
  ctx.shadowOffsetY = 12
  ctx.fillStyle = '#f6f4ef'
  ctx.beginPath()
  const tooth = 16
  ctx.moveTo(rx, top)
  for (let x = rx; x < rx + rw; x += tooth) {
    ctx.lineTo(x + tooth / 2, top - 10)
    ctx.lineTo(x + tooth, top)
  }
  ctx.lineTo(rx + rw, bottom)
  for (let x = rx + rw; x > rx; x -= tooth) {
    ctx.lineTo(x - tooth / 2, bottom + 10)
    ctx.lineTo(x - tooth, bottom)
  }
  ctx.closePath()
  ctx.fill()
  ctx.shadowColor = 'transparent'

  const left = rx + 40
  const right = rx + rw - 40
  const ink = '#151515'
  let y = top + 70
  drawLogo(ctx, rx + rw / 2, y, 24, { align: 'center', accent: ink, ink })
  y += 58
  ctx.fillStyle = ink
  ctx.textAlign = 'center'
  font(ctx, 22, { family: MONO, weight: 400, spacing: 1 })
  ctx.fillText(`SEASON ${d.year} · ${upper(d.event)}`, rx + rw / 2, y)
  y += 32
  ctx.fillText(`ATHLETE: ${upper(d.name)}`, rx + rw / 2, y)
  const dash = () => {
    y += 26
    ctx.textAlign = 'left'
    ctx.fillText('-'.repeat(38), left, y)
    y += 14
  }
  dash()
  const row = (label: string, value: string, bold = false) => {
    y += 38
    font(ctx, bold ? 28 : 24, { family: MONO, weight: bold ? 700 : 400 })
    ctx.textAlign = 'left'
    ctx.fillText(label, left, y)
    ctx.textAlign = 'right'
    ctx.fillText(value, right, y)
  }
  row(upper(d.racesWord), String(d.races))
  row('MEETS', String(d.meets))
  row('WINS', String(d.wins))
  row('PODIUMS', String(d.podiums))
  if (!d.field) row('4TH PLACES', d.fourths ? `${d.fourths} (ouch)` : '0')
  row(d.countries > 1 ? 'COUNTRIES' : 'CITIES', String(d.countries > 1 ? d.countries : d.cities))
  row('RIVALS FACED', String(d.opponents))
  if (d.avgWind !== null && !d.field) row('AVG WIND', `${windText(d.avgWind)} m/s`)
  if (d.nemesis) row(`VS ${upper(d.nemesis.last).slice(0, 14)}`, d.nemesis.you >= d.nemesis.them ? `${d.nemesis.you}-${d.nemesis.them}` : 'TBC')
  ctx.font = `400 24px ${MONO}`
  dash()
  row('SEASON BEST', d.sbUnit, true)
  y += 10
  row('TOTAL', d.pbs ? `${d.pbs} PB, 0 REGRETS` : '1 SB, 0 REGRETS', true)
  dash()
  y += 30
  font(ctx, 22, { family: MONO, weight: 400 })
  ctx.textAlign = 'center'
  ctx.fillText('THANK YOU FOR RACING', rx + rw / 2, y)
  y += 26
  barcode(ctx, d.name + d.year, rx + 120, y, rw - 240, 60, ink)
  ctx.restore()
}

/** 07: the stadium results board, your season as the start list */
export function resultsBoard(ctx: CanvasRenderingContext2D, d: PosterData, photo: Photo) {
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, W, H)
  drawCover(ctx, photo, 0, 0, W, 980, 0.3)
  shade(ctx, [
    [0, 0.4],
    [0.25, 0],
    [0.8, 0.2],
    [1, 1],
  ], '0,0,0', 0, 980)
  brand(ctx, 70, SAFE_TOP + 50, 26)

  // Board housing
  const bx = 50
  const by = 900
  const bw = W - 100
  const bh = 660
  roundRect(ctx, bx, by, bw, bh, 18)
  ctx.fillStyle = '#0a0c0a'
  ctx.fill()
  ctx.strokeStyle = '#2b2f2b'
  ctx.lineWidth = 6
  ctx.stroke()

  const amber = '#ffb02e'
  const glowText = (text: string, x: number, y: number, color: string) => {
    ctx.fillStyle = color
    ctx.shadowColor = color
    ctx.shadowBlur = 14
    ctx.fillText(text, x, y)
    ctx.shadowBlur = 0
  }
  font(ctx, 30, { family: MONO, weight: 700, spacing: 2 })
  ctx.textAlign = 'left'
  glowText(upper(`${d.event} · SEASON ${d.year}`), bx + 40, by + 70, amber)
  ctx.textAlign = 'right'
  glowText(upper(d.last).slice(0, 14), bx + bw - 40, by + 70, NEON)

  // Best races first
  const best = [...d.marks]
    .sort((a, b) => (d.field ? b.value - a.value : a.value - b.value))
    .slice(0, 6)
  const cols = [bx + 40, bx + 130, bx + 450, bx + 700, bx + bw - 40]
  font(ctx, 22, { family: MONO, weight: 700, spacing: 3 })
  ctx.textAlign = 'left'
  ctx.fillStyle = 'rgba(255,176,46,0.6)'
  ctx.fillText('RK', cols[0]!, by + 130)
  ctx.fillText('DATE', cols[1]!, by + 130)
  ctx.fillText(d.field ? 'MARK' : 'TIME', cols[2]!, by + 130)
  ctx.fillText('PL', cols[3]!, by + 130)
  ctx.textAlign = 'right'
  if (!d.field) ctx.fillText('WIND', cols[4]!, by + 130)
  best.forEach((m, i) => {
    const y = by + 200 + i * 66
    if (i === 0) {
      ctx.fillStyle = 'rgba(125,255,30,0.16)'
      ctx.fillRect(bx + 20, y - 46, bw - 40, 62)
    }
    const color = i === 0 ? NEON : amber
    font(ctx, 36, { family: MONO, weight: 700 })
    ctx.textAlign = 'left'
    glowText(String(i + 1), cols[0]!, y, color)
    glowText(dateShort(m.date), cols[1]!, y, color)
    glowText(m.mark, cols[2]!, y, color)
    glowText(m.place ? String(m.place) : '-', cols[3]!, y, color)
    ctx.textAlign = 'right'
    if (!d.field) glowText(windText(m.wind) || '-', cols[4]!, y, color)
  })
  // LED dot screen
  ctx.fillStyle = 'rgba(0,0,0,0.35)'
  for (let y = by + 10; y < by + bh - 10; y += 6) ctx.fillRect(bx + 10, y, bw - 20, 2)
}

/** 08: an instant photo, taped up, captioned by hand */
export function polaroid(ctx: CanvasRenderingContext2D, d: PosterData, photo: Photo) {
  // Dark table, the photo blurred into it
  const small = document.createElement('canvas')
  small.width = 54
  small.height = 96
  small.getContext('2d')!.drawImage(photo, 0, 0, 54, 96)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(small, 0, 0, W, H)
  ctx.fillStyle = 'rgba(10,10,10,0.72)'
  ctx.fillRect(0, 0, W, H)

  const frame = (cx: number, cy: number, angle: number, img: HTMLCanvasElement | Photo, caption: string | null, sub: string | null, scale = 1) => {
    const fw = 800 * scale
    const fh = 980 * scale
    const pad = 40 * scale
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(angle)
    ctx.shadowColor = 'rgba(0,0,0,0.6)'
    ctx.shadowBlur = 50
    ctx.shadowOffsetY = 18
    ctx.fillStyle = '#f7f5ef'
    ctx.fillRect(-fw / 2, -fh / 2, fw, fh)
    ctx.shadowColor = 'transparent'
    drawCover(ctx, img, -fw / 2 + pad, -fh / 2 + pad, fw - 2 * pad, fw - 2 * pad, 0.3)
    // A little fade, like a real print
    ctx.fillStyle = 'rgba(255,240,210,0.08)'
    ctx.fillRect(-fw / 2 + pad, -fh / 2 + pad, fw - 2 * pad, fw - 2 * pad)
    if (caption) {
      ctx.fillStyle = '#1b1b1b'
      ctx.textAlign = 'left'
      fit(ctx, caption, 96 * scale, fw - 2 * pad - 20, { family: MARKER, weight: 400 })
      ctx.fillText(caption, -fw / 2 + pad + 6, fh / 2 - 120 * scale)
    }
    if (sub) {
      ctx.fillStyle = '#3a3a3a'
      font(ctx, 38 * scale, { family: MARKER, weight: 400 })
      ctx.fillText(sub, -fw / 2 + pad + 8, fh / 2 - 46 * scale)
    }
    // Tape
    ctx.fillStyle = 'rgba(235,226,200,0.75)'
    ctx.save()
    ctx.translate(0, -fh / 2)
    ctx.rotate(-0.05)
    ctx.fillRect(-90 * scale, -26 * scale, 180 * scale, 56 * scale)
    ctx.restore()
    ctx.restore()
  }
  // One behind, in black and white, then the one on top
  frame(W / 2 + 90, 820, 0.1, mono(photo, 1.2), null, null, 0.92)
  const caption = `SB ${d.sbUnit}!!`
  const sub = [d.sbCity, dateShort(d.sbDate).toLowerCase()].filter(Boolean).join(', ')
  frame(W / 2 - 10, 900, -0.045, photo, caption, sub || d.event)

  // Logo on the table, under the photos
  drawLogo(ctx, W / 2, SAFE_BOTTOM - 40, 26, { align: 'center' })
  ctx.fillStyle = 'rgba(255,255,255,0.7)'
  ctx.textAlign = 'center'
  font(ctx, 24, { weight: 700, spacing: 6 })
  ctx.fillText(upper(`${d.name} · ${d.event} · ${d.year}`), W / 2, SAFE_TOP + 40)
}

/** 09: Swiss poster. Grid, one red, one huge number */
export function swiss(ctx: CanvasRenderingContext2D, d: PosterData, photo: Photo) {
  const paper = '#efede8'
  const red = '#e3001b'
  const ink = '#111'
  ctx.fillStyle = paper
  ctx.fillRect(0, 0, W, H)
  drawCover(ctx, mono(photo, 1.4), 0, 0, W, 1120, 0.3)

  // Grid lines
  ctx.strokeStyle = 'rgba(17,17,17,0.18)'
  ctx.lineWidth = 2
  for (let x = 90; x < W; x += 180) {
    ctx.beginPath()
    ctx.moveTo(x, 1120)
    ctx.lineTo(x, H)
    ctx.stroke()
  }

  // The red block, crossing the photo's edge
  ctx.fillStyle = red
  ctx.fillRect(0, 960, 810, 330)
  ctx.fillStyle = '#fff'
  ctx.textAlign = 'left'
  fit(ctx, d.sb, 300, 740, { weight: 900, stretch: 'condensed', spacing: -8 })
  ctx.fillText(d.sb, 36, 1250)

  ctx.fillStyle = ink
  const col = (x: number, y: number, label: string, value: string) => {
    font(ctx, 24, { weight: 500, spacing: 0 })
    ctx.fillStyle = 'rgba(17,17,17,0.6)'
    ctx.fillText(label, x, y)
    ctx.fillStyle = ink
    font(ctx, 46, { weight: 800, stretch: 'semi-condensed' })
    ctx.fillText(value, x, y + 52)
  }
  col(90, 1370, 'Season best', d.sbUnit)
  col(450, 1370, d.field ? 'Competitions' : 'Races', String(d.races))
  col(810, 1370, 'Wins', String(d.wins))
  col(90, 1480, 'Where', d.sbCity ?? d.country)
  col(450, 1480, 'When', dateDots(d.sbDate) || String(d.year))
  col(810, 1480, d.countries > 1 ? 'Countries' : 'Cities', String(d.countries > 1 ? d.countries : d.cities))

  // Name, vertical on the right of the photo
  ctx.save()
  ctx.translate(W - 40, 960)
  ctx.rotate(-Math.PI / 2)
  ctx.fillStyle = paper
  ctx.textAlign = 'left'
  fit(ctx, upper(d.name), 64, 640, { weight: 800, stretch: 'semi-condensed', spacing: 2 })
  ctx.fillText(upper(d.name), 0, 0)
  ctx.restore()
  drawLogo(ctx, 90, SAFE_TOP + 40, 24, { accent: red, ink: paper })
  ctx.fillStyle = paper
  ctx.textAlign = 'right'
  font(ctx, 26, { weight: 600 })
  ctx.fillText(`${d.event} / ${d.year}`, W - 90, SAFE_TOP + 48)
}

/** 10: caution tape across the photo, the number on repeat */
export function cautionTape(ctx: CanvasRenderingContext2D, d: PosterData, photo: Photo) {
  drawCover(ctx, photo, 0, 0, W, H, 0.25)
  shade(ctx, [
    [0, 0.3],
    [0.3, 0],
    [1, 0.45],
  ])
  brand(ctx, 70, SAFE_TOP + 50, 26)

  const tape = (y: number, angle: number, fill: string, ink: string, text: string) => {
    ctx.save()
    ctx.translate(W / 2, y)
    ctx.rotate(angle)
    ctx.shadowColor = 'rgba(0,0,0,0.5)'
    ctx.shadowBlur = 24
    ctx.fillStyle = fill
    ctx.fillRect(-W, -62, W * 2, 124)
    ctx.shadowColor = 'transparent'
    ctx.fillStyle = ink
    font(ctx, 70, { weight: 900, stretch: 'condensed', spacing: 2 })
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    const unit = `${text}  ✦  `
    const step = ctx.measureText(unit).width
    for (let x = -W - ((y * 3) % step); x < W; x += step) ctx.fillText(unit, x, 4)
    ctx.restore()
  }
  tape(1180, -0.16, NEON, '#000', `SEASON BEST ${d.sbUnit}`)
  tape(1330, 0.11, '#0b0b0b', NEON, upper(`${d.name} · ${d.event} · ${d.year}`))

  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = '#fff'
  font(ctx, 30, { weight: 700, spacing: 5 })
  ctx.fillText(upper(`${d.races} ${d.racesWord} · ${d.wins} wins · ${d.podiums} podiums`), 70, 1540)
}

