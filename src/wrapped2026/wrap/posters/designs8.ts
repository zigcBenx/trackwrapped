import { drawLogo } from '../../brand/logo'
import { SPORT, backdrop, eventName, footer, glass, neonFill, sport, streak } from './designs5'
import { NEON, W, drawCover, fit, mono, note, seeded, upper, type PosterData, type Photo, type Song } from './kit'

/*
 * 30 Walk-out song: you, and the song you raced to. Your photo full-bleed with your name and your
 * season best big over it, and underneath a "now playing" panel: the album sleeve (Spotify's cover
 * art) with the vinyl sliding out of it (your photo as its label), the title, and a player whose
 * waveform glows neon up to "now".
 */

/** The design vote has no song: it shows the first suggestion */
const STAND_IN: Song = { title: 'Eye of the Tiger', artist: 'Survivor', cover: null }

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
  ctx.lineWidth = Math.max(2, r * 0.02)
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
  sport(ctx, Math.max(9, r * 0.084), 700, false, 0)
  ringText(ctx, `${upper(d.name)} · ${d.sbUnit} · ${d.year} · `, cx, cy, lr + r * 0.115, r * 0.015)
}

/** The sleeve: the cover art, or one made from the title when there isn't any */
function sleeve(ctx: CanvasRenderingContext2D, song: Song, x: number, y: number, size: number) {
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.75)'
  ctx.shadowBlur = size * 0.11
  ctx.shadowOffsetY = size * 0.04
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

function controls(ctx: CanvasRenderingContext2D, y: number, scale = 1) {
  ctx.save()
  ctx.translate(W / 2, y)
  ctx.scale(scale, scale)
  ctx.translate(-W / 2, -y)
  drawControls(ctx, y)
  ctx.restore()
}

function drawControls(ctx: CanvasRenderingContext2D, y: number) {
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

/** The waveform, neon up to "now", with the playhead */
function waveform(ctx: CanvasRenderingContext2D, song: Song, left: number, mid: number, span: number, height: number, bars: number) {
  const random = seeded([...song.title].reduce((a, c) => a + c.charCodeAt(0), 0))
  const played = 0.64
  const gap = Math.max(3, (span / bars) * 0.28)
  for (let i = 0; i < bars; i++) {
    const t = i / (bars - 1)
    const h = height * (0.2 + 0.8 * (0.35 + 0.65 * Math.abs(Math.sin(t * 7.3 + 1.1)) * (0.5 + 0.5 * random())))
    ctx.fillStyle = t <= played ? NEON : 'rgba(255,255,255,0.28)'
    ctx.fillRect(left + (span / bars) * i, mid - h / 2, span / bars - gap, h)
  }
  ctx.fillStyle = '#fff'
  ctx.beginPath()
  ctx.arc(left + span * played, mid, height * 0.17, 0, Math.PI * 2)
  ctx.fill()
}

export function walkOut(ctx: CanvasRenderingContext2D, d: PosterData, photo: Photo) {
  const song = d.song ?? STAND_IN

  // You, full-bleed, graded like the pro set; darker low down where the panel sits
  backdrop(ctx, photo, 'centre')
  const low = ctx.createLinearGradient(0, 760, 0, 1700)
  low.addColorStop(0, 'rgba(0,0,0,0)')
  low.addColorStop(0.45, 'rgba(0,0,0,0.55)')
  low.addColorStop(1, 'rgba(0,0,0,0.85)')
  ctx.fillStyle = low
  ctx.fillRect(0, 760, W, 1160)
  streak(ctx, -40, 980, 600, 420, 2)
  streak(ctx, 640, 1260, 1120, 860, 2)

  drawLogo(ctx, W / 2, 206, 54, { align: 'center', plate: false })
  const eyebrow = `MY ${d.year} WALK-OUT SONG`
  ctx.textAlign = 'center'
  ctx.fillStyle = NEON
  sport(ctx, 30, 700, true, 14)
  const half = ctx.measureText(eyebrow).width / 2
  ctx.fillText(eyebrow, W / 2 + 22, 306)
  note(ctx, W / 2 - half - 26, 308, 32)

  // The athlete and the season: name, then the best mark huge in neon
  const x = 80
  ctx.textAlign = 'left'
  ctx.fillStyle = '#fff'
  const name = upper(d.name)
  fit(ctx, name, 104, W - 2 * x, { family: SPORT, weight: 900, italic: true, spacing: -1 })
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.7)'
  ctx.shadowBlur = 24
  ctx.fillText(name, x - 4, 930)
  ctx.restore()

  ctx.save()
  const size = fit(ctx, d.sb, 230, 640, { family: SPORT, weight: 900, italic: true, spacing: -4 })
  ctx.fillStyle = neonFill(ctx, x, x + 600)
  ctx.shadowColor = 'rgba(125,255,30,0.55)'
  ctx.shadowBlur = 36
  ctx.fillText(d.sb, x - 8, 1140)
  const markW = ctx.measureText(d.sb).width
  ctx.restore()
  ctx.fillStyle = '#fff'
  sport(ctx, size * 0.28, 800, true)
  ctx.fillText(d.unit, x + markW + 6, 1140)
  ctx.fillStyle = 'rgba(255,255,255,0.9)'
  const what = `${d.sbIsPb ? 'NEW PERSONAL BEST' : 'SEASON BEST'}  ·  ${eventName(d)}`
  fit(ctx, what, 36, W - 2 * x, { family: SPORT, weight: 600, italic: true, spacing: 9 })
  ctx.fillText(what, x, 1200)

  // Now playing: the record sliding out of its sleeve, the song, the player
  const top = 1262
  glass(ctx, 56, top, W - 112, 318, 36)
  const sleeveSize = 176
  const sx = 88
  const sy = top + 30
  vinyl(ctx, d, photo, sx + sleeveSize + 4, sy + sleeveSize / 2, 84)
  sleeve(ctx, song, sx, sy, sleeveSize)

  const tx = 400
  const room = W - 96 - tx
  ctx.textAlign = 'left'
  ctx.fillStyle = 'rgba(255,255,255,0.6)'
  sport(ctx, 22, 600, false, 6)
  ctx.fillText('NOW PLAYING', tx, top + 62)
  ctx.fillStyle = '#fff'
  fit(ctx, song.title, 60, room, { family: SPORT, weight: 900, italic: true, spacing: -1 })
  ctx.fillText(song.title, tx, top + 124)
  if (song.artist) {
    ctx.fillStyle = NEON
    fit(ctx, upper(song.artist), 28, room, { family: SPORT, weight: 600, italic: true, spacing: 8 })
    ctx.fillText(upper(song.artist), tx + 2, top + 168)
  }
  waveform(ctx, song, tx, top + 210, room, 40, 30)
  controls(ctx, top + 268, 0.55)

  footer(ctx, 1660, true)
}
