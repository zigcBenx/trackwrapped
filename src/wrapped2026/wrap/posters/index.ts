import { bib, cover, giantNumber, sticker, tradingCard } from './designs1'
import { cautionTape, polaroid, receipt, resultsBoard, swiss } from './designs2'
import { chrome, duo, fightNight, grit, neon } from './designs3'
import { moviePoster, passport, progression, stadiumClock, tarot } from './designs4'
import { inNumbers, trackWrapped, trackYourYear } from './designs5'
import { filmStill, glowUp, hotTakes, theGrind, topFive } from './designs6'
import { headliner } from './designs7'
import { walkOut } from './designs8'
import { H, W, type PosterData, type Photo } from './kit'

export { ensurePosterFonts, loadPhoto, posterData, type PosterData, type Photo } from './kit'

/*
 * The photo posters: twenty looks for the same season, each over the athlete's own photo (or the
 * stadium when they haven't added one). Numbered so testers can vote: "07 and 13".
 */

export interface PosterDesign {
  /** "07" */
  no: string
  name: string
  draw: (ctx: CanvasRenderingContext2D, data: PosterData, photo: Photo) => void
  /** Dealt first, ahead of every other card, in this order (1 first) */
  featured?: number
}

const list: Array<[string, PosterDesign['draw']]> = [
  ['Sticker', sticker],
  ['Giant number', giantNumber],
  ['Magazine cover', cover],
  ['Trading card', tradingCard],
  ['Race bib', bib],
  ['Receipt', receipt],
  ['Results board', resultsBoard],
  ['Polaroid', polaroid],
  ['Swiss', swiss],
  ['Caution tape', cautionTape],
  ['Neon', neon],
  ['Chrome', chrome],
  ['90s grit', grit],
  ['Duotone', duo],
  ['Fight night', fightNight],
  ['Progression', progression],
  ['Passport', passport],
  ['Tarot', tarot],
  ['Stadium clock', stadiumClock],
  ['Movie poster', moviePoster],
  ['Track your year', trackYourYear],
  ['Track Wrapped', trackWrapped],
  ['In numbers', inNumbers],
  ['Top five', topFive],
  ['The grind', theGrind],
  ['Glow up', glowUp],
  ['Film still', filmStill],
  ['Hot takes', hotTakes],
  ['Headliner', headliner],
  ['Walk-out song', walkOut],
]
/** Dealt first: your name in lights, then the pro set alternating with the five with their own personalities */
const FEATURED = ['Headliner', 'Walk-out song', 'Track your year', 'Top five', 'Glow up', 'Film still', 'The grind', 'Hot takes', 'Track Wrapped', 'In numbers']

export const POSTERS: PosterDesign[] = list.map(([name, draw], i) => ({
  no: String(i + 1).padStart(2, '0'),
  name,
  draw,
  featured: FEATURED.includes(name) ? FEATURED.indexOf(name) + 1 : undefined,
}))

let standIn: HTMLCanvasElement | null = null

/**
 * When there's neither your photo nor a stadium frame (the design vote page): a night stadium drawn
 * in code. Floodlights, the stands as a dark band, neon lanes running to the horizon.
 */
function stadiumStandIn() {
  if (standIn) return standIn
  const w = 720
  const h = 1280
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  const horizon = h * 0.47
  const sky = ctx.createLinearGradient(0, 0, 0, horizon)
  sky.addColorStop(0, '#020402')
  sky.addColorStop(1, '#13240c')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, w, horizon)
  // Floodlight glows over the stands
  for (const [x, y, r] of [
    [w * 0.12, h * 0.2, 190],
    [w * 0.88, h * 0.2, 190],
    [w * 0.32, h * 0.31, 120],
    [w * 0.68, h * 0.31, 120],
  ] as const) {
    const glow = ctx.createRadialGradient(x, y, 0, x, y, r)
    glow.addColorStop(0, 'rgba(235,255,220,0.95)')
    glow.addColorStop(0.08, 'rgba(200,255,170,0.55)')
    glow.addColorStop(1, 'rgba(125,255,30,0)')
    ctx.fillStyle = glow
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  // The stands: a dark band speckled with the crowd
  ctx.fillStyle = '#0b120a'
  ctx.fillRect(0, horizon - 70, w, 70)
  for (let i = 0; i < 900; i++) {
    const x = (i * 97.3) % w
    const y = horizon - 66 + ((i * 53.7) % 62)
    ctx.fillStyle = `hsla(${(i * 47) % 360},45%,${30 + (i % 5) * 6}%,0.55)`
    ctx.fillRect(x, y, 3, 4)
  }
  // The track
  const track = ctx.createLinearGradient(0, horizon, 0, h)
  track.addColorStop(0, '#0c1608')
  track.addColorStop(1, '#1d3312')
  ctx.fillStyle = track
  ctx.fillRect(0, horizon, w, h - horizon)
  ctx.strokeStyle = 'rgba(160,255,90,0.75)'
  ctx.shadowColor = '#7dff1a'
  ctx.shadowBlur = 18
  for (let lane = -5; lane <= 5; lane++) {
    ctx.lineWidth = 2 + Math.abs(lane) * 0.4
    ctx.beginPath()
    ctx.moveTo(w / 2 + lane * 14, horizon)
    ctx.lineTo(w / 2 + lane * 210, h)
    ctx.stroke()
  }
  ctx.shadowBlur = 0
  // Haze where the lights meet the track
  const haze = ctx.createLinearGradient(0, horizon - 120, 0, horizon + 140)
  haze.addColorStop(0, 'rgba(125,255,30,0)')
  haze.addColorStop(0.5, 'rgba(125,255,30,0.12)')
  haze.addColorStop(1, 'rgba(125,255,30,0)')
  ctx.fillStyle = haze
  ctx.fillRect(0, horizon - 120, w, 260)
  standIn = canvas
  return canvas
}

export function renderPoster(design: PosterDesign, data: PosterData, photo: Photo | null) {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, W, H)
  ctx.save()
  design.draw(ctx, data, photo ?? stadiumStandIn())
  ctx.restore()
  return canvas
}

