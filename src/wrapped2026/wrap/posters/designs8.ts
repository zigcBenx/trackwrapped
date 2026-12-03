import { drawLogo } from '../../brand/logo'
import { SPORT, eventName, footer, sport } from './designs5'
import { H, NEON, W, drawCover, fit, mono, seeded, upper, type PosterData, type Photo, type Song } from './kit'

/*
 * 30 Walk-out song: the song you raced to, as a record. The album sleeve (Spotify's cover art) with
 * the vinyl sliding out of it, your photo as the record's label with your name and season best
 * printed round it, the title huge, and a player underneath whose waveform glows neon up to "now".
 */

/** The design vote has no song: it shows the first suggestion */
const STAND_IN: Song = { title: 'Eye of the Tiger', artist: 'Survivor', cover: null }

/** The photo, blurred soft by shrinking it right down and scaling it back up */
function blurred(photo: Photo) {
  let source: CanvasImageSource & { width: number; height: number } = photo
  for (const [w, h] of [
    [216, 384],
    [54, 96],
    [27, 48],
  ] as const) {
    const step = document.createElement('canvas')
    step.width = w
    step.height = h
    const s = step.getContext('2d')!
    s.imageSmoothingQuality = 'high'
    drawCover(s, source, 0, 0, w, h, 0.3)
    source = step
  }
  return source
}

/** Text round a circle, clockwise from the top, repeated to close the ring */
function ringText(ctx: CanvasRenderingContext2D, text: string, cx: number, cy: number, radius: number, spacing: number) {
  const chars = [...text]
  const widths = chars.map((ch) => ctx.measureText(ch).width + spacing)
  const total = widths.reduce((a, b) => a + b, 0)
  const times = Math.max(1, Math.floor((Math.PI * 2 * radius) / total))
  const stretch = (Math.PI * 2 * radius) / (total * times)
  ctx.textAlign = 'center'
  let angle = -Math.PI / 2
  for (let t = 0; t < times; t++) {
    chars.forEach((ch, i) => {
      const step = (widths[i]! * stretch) / radius
      ctx.save()
      ctx.translate(cx, cy)
      ctx.rotate(angle + step / 2 + Math.PI / 2)
      ctx.fillText(ch, 0, -radius)
      ctx.restore()
      angle += step
    })
  }
}

function vinyl(ctx: CanvasRenderingContext2D, d: PosterData, photo: Photo, cx: number, cy: number, r: number) {
  // The disc
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.8)'
  ctx.shadowBlur = 50
  ctx.fillStyle = '#070707'
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
  // Grooves, with a wider gap now and then like tracks on a side
  for (let rr = r * 0.44; rr < r * 0.97; rr += 4) {
    ctx.strokeStyle = `rgba(255,255,255,${(rr / 4) % 9 < 1 ? 0.02 : 0.055})`
    ctx.lineWidth = 1.4
    ctx.beginPath()
    ctx.arc(cx, cy, rr, 0, Math.PI * 2)
    ctx.stroke()
  }
  // Light catching the grooves in two wedges
  if ('createConicGradient' in ctx) {
    const sheen = ctx.createConicGradient(-0.9, cx, cy)
    sheen.addColorStop(0, 'rgba(255,255,255,0)')
    sheen.addColorStop(0.07, 'rgba(255,255,255,0.16)')
    sheen.addColorStop(0.14, 'rgba(255,255,255,0)')
    sheen.addColorStop(0.5, 'rgba(255,255,255,0)')
    sheen.addColorStop(0.57, 'rgba(125,255,30,0.14)')
    sheen.addColorStop(0.64, 'rgba(255,255,255,0)')
    sheen.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = sheen
    ctx.beginPath()
    ctx.arc(cx, cy, r * 0.98, 0, Math.PI * 2)
    ctx.arc(cx, cy, r * 0.38, 0, Math.PI * 2, true)
    ctx.fill()
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.14)'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.arc(cx, cy, r - 2, 0, Math.PI * 2)
  ctx.stroke()

  // The label: the athlete, in black and white washed neon
  const lr = r * 0.36
  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, lr, 0, Math.PI * 2)
  ctx.clip()
  drawCover(ctx, mono(photo, 1.3), cx - lr, cy - lr, lr * 2, lr * 2, 0.25)
  ctx.globalCompositeOperation = 'multiply'
  ctx.fillStyle = NEON
  ctx.fillRect(cx - lr, cy - lr, lr * 2, lr * 2)
  ctx.restore()
  ctx.strokeStyle = NEON
  ctx.lineWidth = 5
  ctx.beginPath()
  ctx.arc(cx, cy, lr, 0, Math.PI * 2)
  ctx.stroke()
  // The spindle hole
  ctx.fillStyle = '#000'
  ctx.beginPath()
  ctx.arc(cx, cy, r * 0.028, 0, Math.PI * 2)
  ctx.fill()

  // Name and season best round the label
  ctx.fillStyle = 'rgba(255,255,255,0.8)'
  sport(ctx, 22, 700, false, 0)
  ringText(ctx, `${upper(d.name)} · ${d.sbUnit} · ${d.year} · `, cx, cy, lr + 30, 4)
}

/** The sleeve: the cover art, or one made from the title when there isn't any */
function sleeve(ctx: CanvasRenderingContext2D, song: Song, x: number, y: number, size: number) {
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.75)'
  ctx.shadowBlur = 60
  ctx.shadowOffsetY = 20
  ctx.fillStyle = '#0b0b0b'
  ctx.fillRect(x, y, size, size)
  ctx.restore()
  if (song.cover) {
    drawCover(ctx, song.cover, x, y, size, size, 0.5)
  } else {
    // Big stacked title, bottom left, like a sleeve designed for it
    ctx.fillStyle = NEON
    ctx.textAlign = 'left'
    const words = upper(song.title).split(/\s+/)
    let size2 = 140
    for (; size2 > 40; size2 -= 4) {
      sport(ctx, size2, 900, true, -2)
      if (words.every((w) => ctx.measureText(w).width < size - 80) && words.length * size2 * 0.92 < size - 80) break
    }
    words.forEach((w, i) => ctx.fillText(w, x + 40, y + size - 44 - (words.length - 1 - i) * size2 * 0.92))
  }
  // Worn edges and a faint shine across the sleeve
  const shine = ctx.createLinearGradient(x, y, x + size, y + size)
  shine.addColorStop(0, 'rgba(255,255,255,0.14)')
  shine.addColorStop(0.35, 'rgba(255,255,255,0)')
  shine.addColorStop(1, 'rgba(0,0,0,0.25)')
  ctx.fillStyle = shine
  ctx.fillRect(x, y, size, size)
  ctx.strokeStyle = 'rgba(255,255,255,0.18)'
  ctx.lineWidth = 2
  ctx.strokeRect(x + 1, y + 1, size - 2, size - 2)
}

/** The title on one line, or two when one would be too small */
function titleLines(ctx: CanvasRenderingContext2D, title: string, room: number) {
  const options = { family: SPORT, weight: 900, italic: true, spacing: -2 }
  const one = fit(ctx, title, 124, room, options)
  if (one >= 88) return { lines: [title], size: one }
  const words = title.split(/\s+/)
  let best = { lines: [title], size: one }
  for (let i = 1; i < words.length; i++) {
    const pair = [words.slice(0, i).join(' '), words.slice(i).join(' ')]
    const size = Math.min(...pair.map((line) => fit(ctx, line, 112, room, options)))
    if (size > best.size) best = { lines: pair, size }
  }
  return best
}

function controls(ctx: CanvasRenderingContext2D, y: number) {
  const cx = W / 2
  // Play/pause, big and neon
  ctx.save()
  ctx.shadowColor = 'rgba(125,255,30,0.6)'
  ctx.shadowBlur = 30
  ctx.fillStyle = NEON
  ctx.beginPath()
  ctx.arc(cx, y, 64, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
  ctx.fillStyle = '#000'
  ctx.fillRect(cx - 20, y - 24, 13, 48)
  ctx.fillRect(cx + 7, y - 24, 13, 48)
  // Back and forward
  ctx.fillStyle = '#fff'
  for (const dir of [-1, 1]) {
    const x = cx + dir * 190
    ctx.beginPath()
    ctx.moveTo(x - dir * 22, y - 24)
    ctx.lineTo(x + dir * 14, y)
    ctx.lineTo(x - dir * 22, y + 24)
    ctx.closePath()
    ctx.fill()
    ctx.fillRect(x + dir * 14 - (dir > 0 ? 0 : 7), y - 24, 7, 48)
  }
  // Liked
  const hx = 120
  ctx.fillStyle = NEON
  ctx.beginPath()
  ctx.moveTo(hx, y + 20)
  ctx.bezierCurveTo(hx - 40, y - 6, hx - 22, y - 34, hx, y - 14)
  ctx.bezierCurveTo(hx + 22, y - 34, hx + 40, y - 6, hx, y + 20)
  ctx.fill()
  // On repeat
  const rx = W - 120
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 5
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.arc(rx, y, 22, Math.PI * 0.15, Math.PI * 1.85)
  ctx.stroke()
  ctx.fillStyle = '#fff'
  ctx.beginPath()
  ctx.moveTo(rx + 30, y - 16)
  ctx.lineTo(rx + 14, y - 22)
  ctx.lineTo(rx + 24, y - 2)
  ctx.closePath()
  ctx.fill()
}

export function walkOut(ctx: CanvasRenderingContext2D, d: PosterData, photo: Photo) {
  const song = d.song ?? STAND_IN

  // The photo, soft and dark, with a neon glow where the record sits
  ctx.save()
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(blurred(photo), 0, 0, W, H)
  ctx.restore()
  ctx.fillStyle = 'rgba(0,0,0,0.62)'
  ctx.fillRect(0, 0, W, H)
  const glow = ctx.createRadialGradient(W * 0.62, 700, 40, W * 0.62, 700, 620)
  glow.addColorStop(0, 'rgba(125,255,30,0.28)')
  glow.addColorStop(1, 'rgba(125,255,30,0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, W, H)
  const low = ctx.createLinearGradient(0, 1000, 0, H)
  low.addColorStop(0, 'rgba(0,0,0,0)')
  low.addColorStop(1, 'rgba(0,0,0,0.7)')
  ctx.fillStyle = low
  ctx.fillRect(0, 1000, W, H - 1000)

  drawLogo(ctx, W / 2, 206, 54, { align: 'center', plate: false })
  ctx.textAlign = 'center'
  ctx.fillStyle = NEON
  sport(ctx, 30, 700, true, 14)
  ctx.fillText(`MY ${d.year} WALK-OUT SONG`, W / 2, 306)

  // The record sliding out of its sleeve
  const size = 520
  const sx = 90
  const sy = 410
  vinyl(ctx, d, photo, sx + size + 90, sy + size / 2, 262)
  sleeve(ctx, song, sx, sy, size)

  // The song
  const room = W - 160
  const { lines, size: titleSize } = titleLines(ctx, song.title, room)
  ctx.textAlign = 'left'
  ctx.fillStyle = '#fff'
  sport(ctx, titleSize, 900, true, -2 * (titleSize / 124))
  let y = 1050 + titleSize * 0.75
  for (const line of lines) {
    ctx.fillText(line, 80, y)
    y += titleSize * 0.95
  }
  if (song.artist) {
    ctx.fillStyle = NEON
    fit(ctx, upper(song.artist), 40, room, { family: SPORT, weight: 600, italic: true, spacing: 10 })
    ctx.fillText(upper(song.artist), 82, y - titleSize * 0.95 + 64)
  }

  // The waveform, neon up to "now"
  const top = 1290
  const bars = 52
  const left = 80
  const span = W - 160
  const random = seeded([...song.title].reduce((a, c) => a + c.charCodeAt(0), 0))
  const played = 0.64
  for (let i = 0; i < bars; i++) {
    const t = i / (bars - 1)
    const h = 14 + (0.35 + 0.65 * Math.abs(Math.sin(t * 7.3 + 1.1)) * (0.5 + 0.5 * random())) * 66
    const x = left + (span / bars) * i
    ctx.fillStyle = t <= played ? NEON : 'rgba(255,255,255,0.28)'
    ctx.fillRect(x, top - h / 2, span / bars - 6, h)
  }
  ctx.fillStyle = '#fff'
  ctx.beginPath()
  ctx.arc(left + span * played, top, 14, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = 'rgba(255,255,255,0.7)'
  sport(ctx, 26, 600, false, 3)
  ctx.textAlign = 'left'
  ctx.fillText(`SB ${d.sbUnit}`, left, top + 78)
  ctx.textAlign = 'right'
  ctx.fillText(String(d.year), left + span, top + 78)

  controls(ctx, 1470)

  ctx.textAlign = 'center'
  ctx.fillStyle = 'rgba(255,255,255,0.9)'
  const who = `${upper(d.name)}  ·  ${eventName(d)}`
  fit(ctx, who, 34, W - 200, { family: SPORT, weight: 700, italic: true, spacing: 10 })
  ctx.fillText(who, W / 2, 1590)

  footer(ctx, 1660, true)
}
