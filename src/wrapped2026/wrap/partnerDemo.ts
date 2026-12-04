import freelap from '../brand/partners/freelap.png'
import top4running from '../brand/partners/top4running.svg'

/*
 * The brands a pitch can be previewed with (dev server only, see partner.ts). Logos as they appear
 * on each brand's own site, the versions made for dark backgrounds.
 */
export const DEMO_PARTNERS: Record<string, { name: string; logo: string; accent: string; role: string }> = {
  freelap: { name: 'Freelap', logo: freelap, accent: '#ffd60a', role: 'Official timing' },
  top4running: { name: 'Top4Running', logo: top4running, accent: '#13a1de', role: 'Official partner' },
}
