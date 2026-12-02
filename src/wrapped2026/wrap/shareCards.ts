import { fitFont, NEON_CSS, setFont, wrapText } from './draw'
import { nemesisTrend, plural, reactionTier, type WrapStats } from './stats'
import { SEASON } from '../config/season'
import { drawTourShirt } from './tourShirt'
import { drawLogo } from '../brand/logo'
import { fieldRulesFor } from './events'

/*
 * Instagram-story cards (1080x1920). Everything important sits between y=260 and y=1580:
 * Instagram covers the top ~250px with the progress bar and profile, the bottom ~340px with reply UI.
 * Each card is one feeling: the poetic one (seconds), the funny one (tour), the rivalry (nemesis),
 * the challenge (reaction) and the identity (athlete type).
 */

export type CardKind = 'photofinish' | 'seconds' | 'tour' | 'nemesis' | 'reaction' | 'archetype'

export interface CardInput {
  stats: WrapStats
  reaction: number | null
  /** The final stadium frame, used as the backdrop */
  background: HTMLCanvasElement | null
  /** The photo-finish print, when the player raced with the camera */
  photo?: HTMLCanvasElement | null
  /** Jumps and throws: how the takeoff or release went, in place of the reaction */
  skill?: { label: string; value: string; tier: string } | null
}

const W = 1080
const H = 1920
const SITE = 'trackwrapped.com'
const MUTED = 'rgba(255,255,255,0.75)'

function backdrop(ctx: CanvasRenderingContext2D, background: HTMLCanvasElement | null, darkness = 0.45) {
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, W, H)
  if (background) {
    // Cover-fit the stadium frame
    const scale = Math.max(W / background.width, H / background.height)
    const w = background.width * scale
    const h = background.height * scale
    ctx.drawImage(background, (W - w) / 2, (H - h) / 2, w, h)
  }
  const shade = ctx.createLinearGradient(0, 0, 0, H)
  shade.addColorStop(0, 'rgba(0,0,0,0.88)')
  shade.addColorStop(0.45, `rgba(0,0,0,${darkness})`)
  shade.addColorStop(0.75, `rgba(0,0,0,${darkness * 0.6})`)
  shade.addColorStop(1, 'rgba(0,0,0,0.9)')
  ctx.fillStyle = shade
  ctx.fillRect(0, 0, W, H)
}

function frame(ctx: CanvasRenderingContext2D, stats: WrapStats) {
  drawLogo(ctx, W / 2, 316, 51, { align: 'center' })
  ctx.textAlign = 'center'
  setFont(ctx, 700, 22, 10)
  ctx.fillStyle = 'rgba(255,255,255,0.6)'
  ctx.fillText(String(SEASON), W / 2, 372)
  setFont(ctx, 600, 32, 4, false)
  ctx.fillStyle = MUTED
  ctx.fillText(`${stats.athleteName}  ·  ${stats.discipline.toUpperCase()}`, W / 2, 1500)
  setFont(ctx, 700, 30, 6)
  ctx.fillStyle = NEON_CSS
  ctx.fillText(SITE.toUpperCase(), W / 2, 1555)
}

function eyebrow(ctx: CanvasRenderingContext2D, text: string, y: number) {
  setFont(ctx, 700, 44, 10)
  ctx.fillStyle = 'rgba(255,255,255,0.88)'
  ctx.fillText(text.toUpperCase(), W / 2, y)
}

function glow(ctx: CanvasRenderingContext2D, on: boolean) {
  ctx.shadowColor = on ? 'rgba(125,255,30,0.6)' : 'transparent'
  ctx.shadowBlur = on ? 40 : 0
}

function statRow(ctx: CanvasRenderingContext2D, items: Array<[string, string]>, y: number) {
  const width = 900 / items.length
  items.forEach(([value, label], i) => {
    const x = 90 + width * i + width / 2
    ctx.fillStyle = '#fff'
    fitFont(ctx, value, 900, 96, width - 20, 40, -2)
    ctx.fillText(value, x, y)
    setFont(ctx, 700, 26, 5)
    ctx.fillStyle = NEON_CSS
    ctx.fillText(label.toUpperCase(), x, y + 50)
  })
}

export function renderCard(kind: CardKind, { stats, reaction, background, photo, skill }: CardInput) {
  const field = stats.kind === 'jump' || stats.kind === 'throw'
  const rules = fieldRulesFor(stats.discipline, stats.kind ?? 'run')
  const verb = rules.verb
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  backdrop(ctx, background, kind === 'tour' ? 0.82 : 0.45)
  frame(ctx, stats)

  if (kind === 'photofinish' && photo) {
    eyebrow(ctx, `My ${SEASON} photo finish`, 420)
    // Sized to end above the footer (y≈1470)
    const w = 760
    const h = (photo.height / photo.width) * w
    ctx.shadowColor = 'rgba(125,255,30,0.45)'
    ctx.shadowBlur = 50
    ctx.drawImage(photo, (W - w) / 2, 460, w, h)
    ctx.shadowBlur = 0
    ctx.strokeStyle = NEON_CSS
    ctx.lineWidth = 3
    ctx.strokeRect((W - w) / 2, 460, w, h)
  }

  if (kind === 'seconds' && field) {
    const metres = String(Math.round(stats.totalDistance ?? 0))
    eyebrow(ctx, `My ${SEASON} season`, 560)
    glow(ctx, true)
    ctx.fillStyle = NEON_CSS
    fitFont(ctx, metres, 900, 330, W - 80, 120, -10)
    ctx.fillText(metres, W / 2, 870)
    glow(ctx, false)
    ctx.fillStyle = '#fff'
    fitFont(ctx, `METRES ${verb}`, 900, 110, W - 100, 50, 8)
    ctx.fillText(`METRES ${verb}`, W / 2, 1010)
    setFont(ctx, 500, 46, 0, false)
    ctx.fillStyle = 'rgba(255,255,255,0.9)'
    ctx.fillText(rules.verb === 'CLEARED' ? 'Every bar of the year, stacked up.' : 'Every mark of the year, end to end.', W / 2, 1130)
    ctx.fillText(`${plural(stats.races, 'competition')} to show for it.`, W / 2, 1192)
    setFont(ctx, 800, 40, 6)
    ctx.fillStyle = NEON_CSS
    ctx.fillText(`SB ${stats.seasonBest} M  ·  ${plural(stats.wins, 'win')}`.toUpperCase(), W / 2, 1300)
  }

  if (kind === 'seconds' && !field) {
    const seconds = (stats.secondsRaced ?? 0).toFixed(1)
    eyebrow(ctx, `My ${SEASON} season lasted`, 560)
    glow(ctx, true)
    ctx.fillStyle = NEON_CSS
    fitFont(ctx, seconds, 900, 330, W - 80, 120, -10)
    ctx.fillText(seconds, W / 2, 870)
    glow(ctx, false)
    ctx.fillStyle = '#fff'
    setFont(ctx, 900, 120, 8)
    ctx.fillText('SECONDS', W / 2, 1010)
    setFont(ctx, 500, 46, 0, false)
    ctx.fillStyle = 'rgba(255,255,255,0.9)'
    ctx.fillText('A whole year of training.', W / 2, 1130)
    ctx.fillText(`${plural(stats.races, 'race')} to show for it.`, W / 2, 1192)
    setFont(ctx, 800, 40, 6)
    ctx.fillStyle = NEON_CSS
    ctx.fillText(`SB ${stats.seasonBest}  ·  ${plural(stats.wins, 'win')}`.toUpperCase(), W / 2, 1300)
  }

  if (kind === 'tour') drawTourShirt(ctx, stats, W / 2, 470)

  if (kind === 'nemesis' && stats.nemesis) {
    const nemesis = stats.nemesis
    eyebrow(ctx, `My ${SEASON} nemesis`, 560)
    ctx.fillStyle = '#fff'
    const name = nemesis.name.toUpperCase()
    const parts = name.split(' ')
    const lines = parts.length > 1 ? [parts.slice(0, -1).join(' '), parts[parts.length - 1]!] : [name]
    lines.forEach((line, i) => {
      fitFont(ctx, line, 900, 180, W - 100, 70, -4)
      ctx.fillText(line, W / 2, 750 + i * 180)
    })
    glow(ctx, true)
    ctx.fillStyle = NEON_CSS
    setFont(ctx, 900, 120, 0)
    ctx.fillText(`${nemesis.beatYou}–${nemesis.youBeat}`, W / 2, 1100)
    glow(ctx, false)
    const trend = nemesisTrend(nemesis.gaps)
    if (trend) {
      setFont(ctx, 800, 50, 2)
      ctx.fillStyle = '#fff'
      ctx.fillText(trend.line, W / 2, 1200)
    }
    setFont(ctx, 600, 46, 0, false)
    ctx.fillStyle = 'rgba(255,255,255,0.9)'
    ctx.fillText(nemesis.youBeat ? 'The rivalry is alive.' : `Not this year. See you in ${SEASON + 1}.`, W / 2, 1290)
  }

  if (kind === 'nemesis' && !stats.nemesis) {
    eyebrow(ctx, `My ${SEASON} in the blocks`, 600)
    glow(ctx, true)
    ctx.fillStyle = NEON_CSS
    setFont(ctx, 900, 300, -8)
    ctx.fillText(String(stats.opponents), W / 2, 920)
    glow(ctx, false)
    ctx.fillStyle = '#fff'
    setFont(ctx, 900, 90, 2)
    ctx.fillText('OPPONENTS FACED', W / 2, 1040)
    setFont(ctx, 600, 46, 2, false)
    ctx.fillStyle = 'rgba(255,255,255,0.9)'
    ctx.fillText(`Beat ${stats.beatenAtLeastOnce ?? 0} of them at least once.`, W / 2, 1130)
  }

  if (kind === 'reaction' && field) {
    eyebrow(ctx, skill?.label ?? `My ${rules.word}`, 600)
    glow(ctx, true)
    const value = skill?.value ?? 'ON IT'
    ctx.fillStyle = value === 'FOUL' || value === 'BAR DOWN' || value.startsWith('NO ') ? '#ff3b4f' : NEON_CSS
    fitFont(ctx, value, 900, 240, W - 100, 90, -6)
    ctx.fillText(value, W / 2, 860)
    glow(ctx, false)
    ctx.fillStyle = '#fff'
    setFont(ctx, 800, 60, 2)
    ctx.fillText((skill?.tier ?? '').toUpperCase(), W / 2, 1000)
    setFont(ctx, 600, 50, 0, false)
    ctx.fillStyle = 'rgba(255,255,255,0.9)'
    ctx.fillText(rules.dare, W / 2, 1180)
    setFont(ctx, 800, 50, 2)
    ctx.fillStyle = NEON_CSS
    ctx.fillText('TRY IT ON TRACKWRAPPED', W / 2, 1250)
  }

  if (kind === 'reaction' && !field) {
    eyebrow(ctx, 'My reaction to the gun', 600)
    glow(ctx, true)
    ctx.fillStyle = NEON_CSS
    setFont(ctx, 900, 260, -8)
    ctx.fillText(reaction !== null ? `${reaction.toFixed(3)}s` : 'DNS', W / 2, 860)
    glow(ctx, false)
    ctx.fillStyle = '#fff'
    setFont(ctx, 900, 120, 4)
    ctx.fillText(reaction !== null ? reactionTier(reaction).toUpperCase() : 'ASLEEP', W / 2, 1020)
    setFont(ctx, 600, 50, 0, false)
    ctx.fillStyle = 'rgba(255,255,255,0.9)'
    ctx.fillText('Think you’re faster?', W / 2, 1180)
    setFont(ctx, 800, 50, 2)
    ctx.fillStyle = NEON_CSS
    ctx.fillText('BEAT IT ON TRACKWRAPPED', W / 2, 1250)
  }

  if (kind === 'archetype') {
    eyebrow(ctx, 'My athlete type', 560)
    const words = stats.archetype.title.toUpperCase().split(' ')
    const last = words.pop() ?? ''
    if (words.length) {
      ctx.fillStyle = '#fff'
      setFont(ctx, 900, 130, -2)
      ctx.fillText(words.join(' '), W / 2, 720)
    }
    glow(ctx, true)
    ctx.fillStyle = NEON_CSS
    fitFont(ctx, last, 900, 230, W - 100, 80, -4)
    ctx.fillText(last, W / 2, words.length ? 920 : 820)
    glow(ctx, false)
    setFont(ctx, 500, 46, 0, false)
    ctx.fillStyle = 'rgba(255,255,255,0.9)'
    wrapText(ctx, stats.archetype.line, W / 2, 1050, 860, 62)
    statRow(ctx, [
      [String(stats.races), field ? 'comps' : 'races'],
      // One country reads small; the cities are the better boast then
      stats.countries.length > 1 || stats.cities.length < 2
        ? [String(stats.countries.length), stats.countries.length === 1 ? 'country' : 'countries']
        : [String(stats.cities.length), 'cities'],
      [stats.seasonBest, 'SB'],
    ], 1320)
  }

  return canvas
}

/** JPEG: several times faster to encode than PNG on phones (the glowing backgrounds compress badly as PNG) */
export function cardBlob(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not encode card'))), 'image/jpeg', 0.92),
  )
}

/** Opens the native share sheet with the image (Instagram is one tap away); downloads it elsewhere */
export async function shareCard(blob: Blob, name: string, text: string) {
  const file = new File([blob], `${name}.jpg`, { type: 'image/jpeg' })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text })
      return 'shared'
    } catch (error) {
      if ((error as Error).name === 'AbortError') return 'cancelled'
    }
  }
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
  return 'downloaded'
}

/** Every card in one share sheet (Instagram takes them as a run of story frames); downloads them elsewhere */
export async function shareCards(items: Array<{ blob: Blob; name: string }>, text: string) {
  const files = items.map(({ blob, name }) => new File([blob], `${name}.jpg`, { type: 'image/jpeg' }))
  if (navigator.canShare?.({ files })) {
    try {
      await navigator.share({ files, text })
      return 'shared'
    } catch (error) {
      if ((error as Error).name === 'AbortError') return 'cancelled'
    }
  }
  for (const file of files) {
    const url = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = url
    link.download = file.name
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
    // Browsers drop rapid-fire downloads
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  return 'downloaded'
}
