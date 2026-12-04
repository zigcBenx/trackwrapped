import { shallowRef } from 'vue'
import top4running from '../brand/partners/top4running.svg'

/*
 * Partner preview, for pitching brands: their logo where it would sit in the real thing.
 *   Partner:       the stadium: LED boards, the big screen, and the broadcast bug during the race
 *   Main partner:  the boards, plus "Presented by" on every share card and on the card pack
 * Top4Running is the main partner, everywhere by default. On the dev server, other brands can be
 * previewed for a pitch: add ?partner=freelap (main partner) or ?partner=freelap&tier=partner to any
 * page, ?partner=off for none. It sticks for the tab.
 */

/** The live partner */
const LIVE = { id: 'top4running', name: 'Top4Running', logo: top4running, accent: '#13a1de', role: 'Official partner' }

export type PartnerTier = 'partner' | 'main'

export interface Partner {
  id: string
  name: string
  tier: PartnerTier
  /** For <img> */
  logoUrl: string
  /** Decoded, for drawing onto canvases */
  logo: HTMLImageElement
  /** The brand's colour, for the LED boards' trim */
  accent: string
  /** "Official timing": on the broadcast bug during the race and on the big screen */
  role: string
}

export const partner = shallowRef<Partner | null>(null)

/** The partner only if they're the main partner (the share cards and the pack) */
export const mainPartner = () => (partner.value?.tier === 'main' ? partner.value : null)

function requested(): { id: string; tier: PartnerTier } | null {
  const KEY = 'tw-partner'
  const params = new URLSearchParams(location.search)
  const id = params.get('partner')
  try {
    if (id === 'off') {
      sessionStorage.removeItem(KEY)
      return null
    }
    if (id) {
      const ask = { id, tier: params.get('tier') === 'partner' ? 'partner' : 'main' } as const
      sessionStorage.setItem(KEY, JSON.stringify(ask))
      return ask
    }
    const saved = sessionStorage.getItem(KEY)
    return saved ? JSON.parse(saved) : null
  } catch {
    return id && id !== 'off' ? { id, tier: params.get('tier') === 'partner' ? 'partner' : 'main' } : null
  }
}

async function load(id: string, tier: PartnerTier, spec: { name: string; logo: string; accent: string; role: string }) {
  const logo = new Image()
  logo.src = spec.logo
  try {
    await logo.decode()
  } catch {
    return
  }
  partner.value = { id, name: spec.name, tier, logoUrl: spec.logo, logo, accent: spec.accent, role: spec.role }
}

if (import.meta.env.DEV) {
  const ask = requested() ?? (new URLSearchParams(location.search).get('partner') === 'off' ? null : { id: LIVE.id, tier: 'main' as const })
  if (ask) {
    void import('./partnerDemo').then(({ DEMO_PARTNERS }) => {
      const spec = DEMO_PARTNERS[ask.id]
      if (!spec) return console.warn(`[partner] unknown partner "${ask.id}"; try ${Object.keys(DEMO_PARTNERS).join(', ')}`)
      return load(ask.id, ask.tier, spec)
    })
  }
} else {
  void load(LIVE.id, 'main', LIVE)
}

/** The logo fitted into a box, centred: aspect kept */
export function drawPartnerLogo(ctx: CanvasRenderingContext2D, logo: HTMLImageElement, cx: number, cy: number, maxW: number, maxH: number) {
  const ratio = logo.naturalWidth / logo.naturalHeight || 1
  const w = Math.min(maxW, maxH * ratio)
  const h = w / ratio
  ctx.drawImage(logo, cx - w / 2, cy - h / 2, w, h)
  return { w, h }
}

/** On a share card (1080x1920): a small dark chip under every design's footer, the same on all */
export function drawPresentedBy(ctx: CanvasRenderingContext2D, width = 1080, y = 1752) {
  const main = mainPartner()
  if (!main) return
  ctx.save()
  const label = 'PRESENTED BY'
  ctx.font = `700 19px 'Archivo', 'Instrument Sans', sans-serif`
  ctx.letterSpacing = '4px'
  const labelW = ctx.measureText(label).width
  const logoH = 44
  const ratio = main.logo.naturalWidth / main.logo.naturalHeight || 1
  const logoW = Math.min(250, logoH * ratio)
  const gap = 22
  const padX = 30
  const chipW = padX * 2 + labelW + gap + logoW
  const chipH = 78
  const x = (width - chipW) / 2
  ctx.fillStyle = 'rgba(0,0,0,0.62)'
  ctx.beginPath()
  ctx.roundRect(x, y - chipH / 2, chipW, chipH, chipH / 2)
  ctx.fill()
  ctx.strokeStyle = 'rgba(255,255,255,0.16)'
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.fillStyle = 'rgba(255,255,255,0.78)'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(label, x + padX, y + 1)
  drawPartnerLogo(ctx, main.logo, x + padX + labelW + gap + logoW / 2, y, logoW, logoH)
  ctx.restore()
}
