import {
  H,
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
  roundRect,
  seeded,
  shade,
  upper,
  type PosterData,
  type Photo,
} from './kit'

/*
 * 16 Progression · 17 Passport · 18 Tarot · 19 Stadium clock · 20 Movie poster
 */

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

