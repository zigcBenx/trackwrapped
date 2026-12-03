import { FONT } from '../draw'
import { drawLogo } from '../../brand/logo'
import {
  H,
  NEON,
  SAFE_BOTTOM,
  SAFE_TOP,
  SERIF,
  W,
  barcode,
  brand,
  dateShort,
  drawCover,
  fit,
  font,
  grain,
  mono,
  count,
  note,
  roundRect,
  shade,
  upper,
  windText,
  type PosterData,
  type Photo,
} from './kit'

/*
 * 01 Sticker · 02 Giant number · 03 Cover · 04 Trading card · 05 Bib
 */

/** 01: the photo is the post, the stats a small transparent sticker (Strava-style) */
/** The walk-out song as a dark pill, right-aligned at x, centred on y */
function songPill(ctx: CanvasRenderingContext2D, title: string, x: number, y: number) {
  const text = upper(title)
  fit(ctx, text, 26, 420, { weight: 800, stretch: 'expanded', spacing: 3 })
  const w = ctx.measureText(text).width + 96
  ctx.fillStyle = 'rgba(0,0,0,0.6)'
  roundRect(ctx, x - w, y - 30, w, 60, 30)
  ctx.fill()
  ctx.fillStyle = NEON
  note(ctx, x - w + 24, y + 13, 26)
  ctx.fillStyle = '#fff'
  ctx.textAlign = 'right'
  ctx.fillText(text, x - 26, y + 10)
}

export function sticker(ctx: CanvasRenderingContext2D, d: PosterData, photo: Photo) {
  drawCover(ctx, photo, 0, 0, W, H)
  shade(ctx, [
    [0, 0.35],
    [0.18, 0],
    [0.55, 0],
    [0.86, 0.72],
    [1, 0.85],
  ])
  brand(ctx, 70, SAFE_TOP + 50, 39)
  if (d.song) songPill(ctx, d.song.title, W - 70, SAFE_TOP + 30)

  const x = 76
  ctx.textAlign = 'left'
  ctx.save()
  ctx.fillStyle = '#fff'
  ctx.shadowColor = 'rgba(0,0,0,0.7)'
  ctx.shadowBlur = 18
  fit(ctx, upper(d.name), 64, W - 160, { weight: 900, stretch: 'expanded', spacing: 2 })
  ctx.fillText(upper(d.name), x, 1090)
  ctx.restore()
  ctx.fillStyle = NEON
  font(ctx, 30, { weight: 800, stretch: 'expanded', spacing: 7 })
  ctx.fillText(upper(`${d.event} · Season best`), x, 1150)
  ctx.fillStyle = '#fff'
  fit(ctx, d.sb, 250, W - 160, { weight: 900, stretch: 'expanded', spacing: -8 })
  ctx.fillText(d.sb, x - 8, 1370)
  font(ctx, 30, { weight: 600, spacing: 2 })
  ctx.fillStyle = 'rgba(255,255,255,0.78)'
  const where = [d.sbCity, dateShort(d.sbDate), d.sbWind !== null ? `wind ${windText(d.sbWind)}` : ''].filter(Boolean).join('  ·  ')
  ctx.fillText(upper(where), x, 1425)

  ctx.fillStyle = 'rgba(255,255,255,0.35)'
  ctx.fillRect(x, 1460, W - 2 * x, 2)
  const items: Array<[string, string]> = [
    [String(d.races), d.racesWord],
    [String(d.wins), d.wins === 1 ? 'win' : 'wins'],
    [String(d.podiums), 'podiums'],
    [String(d.countries > 1 ? d.countries : d.cities), d.countries > 1 ? 'countries' : d.cities === 1 ? 'city' : 'cities'],
  ]
  const col = (W - 2 * x) / items.length
  items.forEach(([value, label], i) => {
    ctx.fillStyle = '#fff'
    font(ctx, 58, { weight: 900, stretch: 'expanded' })
    ctx.fillText(value, x + i * col, 1530)
    ctx.fillStyle = 'rgba(255,255,255,0.65)'
    font(ctx, 22, { weight: 700, spacing: 4 })
    ctx.fillText(upper(label), x + i * col, 1565)
  })
}

/** 02: the season best as a shape, too big for the frame, over a hard black-and-white photo */
export function giantNumber(ctx: CanvasRenderingContext2D, d: PosterData, photo: Photo) {
  drawCover(ctx, mono(photo, 1.5), 0, 0, W, H)
  shade(ctx, [
    [0, 0.2],
    [0.55, 0.15],
    [0.8, 0.6],
    [1, 0.85],
  ])
  // Up the right-hand edge, running off the frame
  ctx.save()
  ctx.translate(W - 30, SAFE_BOTTOM - 40)
  ctx.rotate(-Math.PI / 2)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  font(ctx, 520, { weight: 900, stretch: 'extra-condensed', spacing: -10 })
  ctx.fillStyle = NEON
  ctx.globalAlpha = 0.94
  ctx.fillText(d.sb, 0, 0)
  ctx.restore()

  brand(ctx, 70, SAFE_TOP + 50, 39)
  ctx.textAlign = 'left'
  ctx.fillStyle = NEON
  font(ctx, 30, { weight: 800, stretch: 'expanded', spacing: 8 })
  ctx.fillText('SEASON BEST', 70, 1330)
  ctx.fillStyle = '#fff'
  fit(ctx, upper(d.first), 96, 560, { weight: 900, stretch: 'condensed' })
  ctx.fillText(upper(d.first), 66, 1430)
  fit(ctx, upper(d.last), 96, 560, { weight: 900, stretch: 'condensed' })
  ctx.fillText(upper(d.last), 66, 1520)
  font(ctx, 26, { weight: 700, spacing: 6 })
  ctx.fillStyle = 'rgba(255,255,255,0.75)'
  ctx.fillText(upper(`${d.event} · ${d.country} · ${d.year}`), 70, 1570)
}

/** 03: a magazine cover. Masthead, cover lines, barcode */
export function cover(ctx: CanvasRenderingContext2D, d: PosterData, photo: Photo) {
  drawCover(ctx, photo, 0, 0, W, H, 0.3)
  shade(ctx, [
    [0, 0.7],
    [0.28, 0.05],
    [0.6, 0.05],
    [1, 0.8],
  ])
  ctx.textAlign = 'center'
  ctx.fillStyle = '#fff'
  font(ctx, 24, { weight: 700, spacing: 8 })
  ctx.fillText(`THE SEASON ISSUE  ·  ${d.year}  ·  Nº ${String(d.races).padStart(2, '0')}`, W / 2, SAFE_TOP + 40)
  // Masthead: the wordmark set in a fashion serif, edge to edge
  fit(ctx, 'TrackWrapped', 230, W - 80, { family: SERIF, weight: 400, spacing: -6 })
  ctx.fillText('TrackWrapped', W / 2, SAFE_TOP + 230)

  ctx.textAlign = 'left'
  const x = 64
  // The lead: the number
  ctx.fillStyle = NEON
  font(ctx, 150, { weight: 900, stretch: 'condensed', spacing: -4 })
  ctx.fillText(d.sb, x, 760)
  ctx.fillStyle = '#fff'
  font(ctx, 40, { family: SERIF, weight: 400, italic: true })
  ctx.fillText(`The ${d.sb} issue`, x, 815)

  const lines: Array<[string, string]> = []
  lines.push([`${d.meets} MEETS`, d.countries > 1 ? `${d.countries} countries, one suitcase` : `${d.cities} ${d.cities === 1 ? 'city' : 'cities'}, zero excuses`])
  const roast = d.roasts.find((r) => r.label && r.quip)
  if (roast) lines.push([upper(`${roast.value} · ${roast.label}`), roast.quip])
  let y = 900
  for (const [head, sub] of lines.slice(0, 3)) {
    ctx.fillStyle = '#fff'
    fit(ctx, head, 54, 470, { weight: 900, stretch: 'condensed' })
    ctx.fillText(head, x, y)
    ctx.fillStyle = 'rgba(255,255,255,0.85)'
    font(ctx, 28, { family: SERIF, weight: 400, italic: true })
    wrapLeft(ctx, sub, x, y + 40, 440, 32, 2)
    y += 150
  }

  // The name, big, and the barcode in the corner
  ctx.fillStyle = '#fff'
  fit(ctx, d.name, 120, W - 330, { family: SERIF, weight: 400, italic: true })
  ctx.fillText(d.name, x, 1460)
  font(ctx, 26, { weight: 700, spacing: 6 })
  ctx.fillStyle = NEON
  ctx.fillText(upper(`${d.event} · ${d.country}`), x, 1510)
  ctx.fillStyle = '#fff'
  ctx.fillRect(W - 250, 1440, 186, 110)
  barcode(ctx, d.name, W - 238, 1452, 162, 66)
  ctx.fillStyle = '#000'
  font(ctx, 16, { family: FONT, weight: 700, spacing: 2 })
  ctx.textAlign = 'center'
  ctx.fillText(`${d.year} · TRACKWRAPPED`, W - 157, 1538)
}

function wrapLeft(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number, maxLines = 3) {
  const words = text.split(' ')
  let line = ''
  let lines = 0
  for (const word of words) {
    const next = line ? `${line} ${word}` : word
    if (ctx.measureText(next).width > maxWidth && line) {
      ctx.fillText(line, x, y)
      y += lineHeight
      line = word
      if (++lines >= maxLines - 1) break
    } else line = next
  }
  if (line) ctx.fillText(line, x, y)
  return y + lineHeight
}

/** Cheap blur that works everywhere (canvas filters don't on Safari): down, then up */
function blurred(photo: Photo, amount = 24) {
  const small = document.createElement('canvas')
  small.width = Math.max(1, Math.round(photo.width / amount))
  small.height = Math.max(1, Math.round(photo.height / amount))
  const s = small.getContext('2d')!
  s.imageSmoothingQuality = 'high'
  s.drawImage(photo, 0, 0, small.width, small.height)
  return small
}

/** 04: a collectible card, holo edge and all */
export function tradingCard(ctx: CanvasRenderingContext2D, d: PosterData, photo: Photo) {
  ctx.imageSmoothingQuality = 'high'
  drawCover(ctx, blurred(photo), 0, 0, W, H)
  ctx.fillStyle = 'rgba(0,0,0,0.6)'
  ctx.fillRect(0, 0, W, H)

  const cw = 820
  const ch = 1180
  const cx = (W - cw) / 2
  const cy = 330
  // Holographic edge
  const holo = ctx.createLinearGradient(cx, cy, cx + cw, cy + ch)
  ;['#7dff1a', '#1ae0ff', '#c86bff', '#ffe14d', '#7dff1a', '#1ae0ff'].forEach((c, i, all) => holo.addColorStop(i / (all.length - 1), c))
  ctx.shadowColor = 'rgba(125,255,30,0.45)'
  ctx.shadowBlur = 60
  roundRect(ctx, cx, cy, cw, ch, 40)
  ctx.fillStyle = holo
  ctx.fill()
  ctx.shadowBlur = 0
  roundRect(ctx, cx + 18, cy + 18, cw - 36, ch - 36, 26)
  ctx.fillStyle = '#0b0b0b'
  ctx.fill()

  // The photo window
  const px = cx + 34
  const py = cy + 34
  const pw = cw - 68
  const ph = 720
  ctx.save()
  roundRect(ctx, px, py, pw, ph, 18)
  ctx.clip()
  drawCover(ctx, photo, px, py, pw, ph, 0.3)
  const fade = ctx.createLinearGradient(0, py + ph * 0.55, 0, py + ph)
  fade.addColorStop(0, 'rgba(11,11,11,0)')
  fade.addColorStop(1, 'rgba(11,11,11,0.95)')
  ctx.fillStyle = fade
  ctx.fillRect(px, py, pw, ph)
  ctx.restore()

  // Rating corner, like a player card
  ctx.textAlign = 'left'
  ctx.fillStyle = '#fff'
  ctx.shadowColor = 'rgba(0,0,0,0.7)'
  ctx.shadowBlur = 16
  fit(ctx, d.sb, 120, 330, { weight: 900, stretch: 'condensed', spacing: -2 })
  ctx.fillText(d.sb, px + 30, py + 130)
  ctx.fillStyle = NEON
  font(ctx, 30, { weight: 800, stretch: 'expanded', spacing: 5 })
  ctx.fillText(upper(d.event), px + 34, py + 175)
  ctx.fillStyle = '#fff'
  font(ctx, 26, { weight: 700, spacing: 4 })
  ctx.fillText(d.country, px + 34, py + 212)
  ctx.shadowBlur = 0

  // Name plate
  ctx.textAlign = 'center'
  ctx.fillStyle = '#fff'
  fit(ctx, upper(d.name), 72, pw - 60, { weight: 900, stretch: 'expanded', spacing: -1 })
  ctx.fillText(upper(d.name), W / 2, py + ph - 30)

  // Stats, two rows of three
  const stats: Array<[string, string]> = [
    [String(d.races), d.racesWord],
    [String(d.wins), d.wins === 1 ? 'win' : 'wins'],
    [String(d.podiums), d.podiums === 1 ? 'podium' : 'podiums'],
    d.pbs > 0 ? [String(d.pbs), d.pbs === 1 ? 'PB' : 'PBs'] : [String(d.meets), 'meets'],
    [String(d.beaten), 'beaten'],
    [String(d.countries > 1 ? d.countries : d.cities), d.countries > 1 ? 'countries' : 'cities'],
  ]
  const gx = px + 20
  const gy = py + ph + 50
  const colW = (pw - 40) / 3
  stats.forEach(([value, label], i) => {
    const x = gx + (i % 3) * colW + colW / 2
    const y = gy + Math.floor(i / 3) * 130
    ctx.fillStyle = '#fff'
    font(ctx, 64, { weight: 900, stretch: 'expanded' })
    ctx.fillText(value, x, y + 50)
    ctx.fillStyle = NEON
    font(ctx, 22, { weight: 700, spacing: 5 })
    ctx.fillText(upper(label), x, y + 86)
  })
  ctx.fillStyle = 'rgba(255,255,255,0.18)'
  ctx.fillRect(px + 20, gy + 112, pw - 40, 2)

  // Footer: edition and rarity
  // Every card is at least rare
  const rarity = d.wins >= 5 ? 'LEGENDARY' : d.wins >= 2 || d.pbs > 0 ? 'EPIC' : 'RARE'
  font(ctx, 20, { weight: 700, spacing: 4 })
  ctx.textAlign = 'left'
  ctx.fillStyle = 'rgba(255,255,255,0.6)'
  ctx.fillText(`Nº 001 / ${d.year}`, cx + 50, cy + ch - 46)
  ctx.textAlign = 'right'
  ctx.fillStyle = NEON
  ctx.fillText(`◆ ${rarity}`, cx + cw - 50, cy + ch - 46)
  drawLogo(ctx, W / 2, cy + ch - 54, 24, { align: 'center' })

  // A sheen across the card
  ctx.save()
  roundRect(ctx, cx, cy, cw, ch, 40)
  ctx.clip()
  const sheen = ctx.createLinearGradient(cx, cy, cx + cw, cy + ch * 0.6)
  sheen.addColorStop(0.35, 'rgba(255,255,255,0)')
  sheen.addColorStop(0.45, 'rgba(255,255,255,0.13)')
  sheen.addColorStop(0.55, 'rgba(255,255,255,0)')
  ctx.fillStyle = sheen
  ctx.fillRect(cx, cy, cw, ch)
  ctx.restore()
}

/** 05: the season pinned to your vest, a race bib */
export function bib(ctx: CanvasRenderingContext2D, d: PosterData, photo: Photo) {
  drawCover(ctx, photo, 0, 0, W, H, 0.25)
  shade(ctx, [
    [0, 0.3],
    [0.3, 0],
    [0.6, 0.15],
    [1, 0.6],
  ])
  brand(ctx, 70, SAFE_TOP + 50, 39)

  const bw = 880
  const bh = 640
  const bx = (W - bw) / 2
  const by = 900
  ctx.save()
  ctx.translate(W / 2, by + bh / 2)
  ctx.rotate(-0.035)
  ctx.translate(-W / 2, -(by + bh / 2))
  // Paper with a soft shadow
  ctx.shadowColor = 'rgba(0,0,0,0.55)'
  ctx.shadowBlur = 40
  ctx.shadowOffsetY = 16
  roundRect(ctx, bx, by, bw, bh, 14)
  ctx.fillStyle = '#f4f3ee'
  ctx.fill()
  ctx.shadowColor = 'transparent'
  // Sponsor strip
  ctx.save()
  roundRect(ctx, bx, by, bw, bh, 14)
  ctx.clip()
  ctx.fillStyle = NEON
  ctx.fillRect(bx, by, bw, 104)
  ctx.fillStyle = '#0b0b0b'
  ctx.fillRect(bx, by + bh - 92, bw, 92)
  ctx.restore()
  drawLogo(ctx, W / 2, by + 52, 60, { align: 'center' })

  // The number is the season best
  ctx.textAlign = 'center'
  ctx.fillStyle = '#0b0b0b'
  fit(ctx, d.sb, 360, bw - 90, { weight: 900, stretch: 'condensed', spacing: -6 })
  ctx.fillText(d.sb, W / 2, by + 430)
  font(ctx, 36, { weight: 800, stretch: 'expanded', spacing: 6 })
  ctx.fillText(upper(`${d.last} · ${d.event}`), W / 2, by + 500)
  ctx.fillStyle = NEON
  font(ctx, 28, { weight: 700, spacing: 6 })
  ctx.fillText(upper(`${d.races} ${d.racesWord}  ·  ${count(d.wins, 'win')}  ·  ${d.country}  ·  ${d.year}`), W / 2, by + bh - 34)

  // Safety pins in the corners
  for (const [px, py] of [
    [bx + 44, by + 140],
    [bx + bw - 44, by + 140],
    [bx + 44, by + bh - 130],
    [bx + bw - 44, by + bh - 130],
  ] as const) {
    ctx.fillStyle = 'rgba(0,0,0,0.25)'
    ctx.beginPath()
    ctx.arc(px, py, 9, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#b9bcc2'
    ctx.lineWidth = 5
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(px - 30, py - 8)
    ctx.lineTo(px + 26, py + 6)
    ctx.stroke()
    ctx.fillStyle = '#d7d9de'
    ctx.beginPath()
    ctx.arc(px + 30, py + 7, 8, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
  grain(ctx, 0.05)
}
