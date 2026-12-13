import { drawLogo } from '../../brand/logo'
import {
  H,
  MARKER,
  MONO,
  NEON,
  SAFE_BOTTOM,
  SAFE_TOP,
  W,
  brand,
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
  brand(ctx, 70, SAFE_TOP + 50, 39)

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
  ctx.fillText(d.unit === 'pts' ? 'POINTS' : d.field ? 'MARK' : 'TIME', cols[2]!, by + 130)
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
  drawLogo(ctx, W / 2, SAFE_BOTTOM - 40, 39, { align: 'center' })
  ctx.fillStyle = 'rgba(255,255,255,0.7)'
  ctx.textAlign = 'center'
  font(ctx, 24, { weight: 700, spacing: 6 })
  ctx.fillText(upper(`${d.name} · ${d.event} · ${d.year}`), W / 2, SAFE_TOP + 40)
}
