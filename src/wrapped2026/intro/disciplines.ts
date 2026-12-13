import type { DisciplineScene } from './engine'
import { createLongJump } from './scenes/longJump'
import { createRace } from './scenes/race'
import { createExterior } from './scenes/exterior'

export interface DisciplineIntro {
  /** Big title on the final card; "\n" breaks lines, e.g. "LONG\nJUMP" */
  label: string
  tagline: string
  create(): DisciplineScene
}

const MEN_HURDLES = { count: 10, first: 13.72, spacing: 9.14, height: 1.067 }
const WOMEN_HURDLES = { count: 10, first: 13.0, spacing: 8.5, height: 0.838 }

// Keyed by URL slug. Disciplines without a dedicated intro yet fall back to the 100m.
const INTROS: Record<string, DisciplineIntro> = {
  '60m': { label: '60M', tagline: 'Sixty metres. One whole season.', create: () => createRace({ distance: 60 }) },
  '100m': { label: '100M', tagline: 'Ten seconds. One whole season.', create: () => createRace({ distance: 100 }) },
  '200m': {
    label: '200M',
    tagline: 'One bend. One whole season.',
    create: () => createRace({ distance: 200, bend: true }),
  },
  '110mh': {
    label: '110MH',
    tagline: 'Ten hurdles. One whole season.',
    create: () => createRace({ distance: 110, hurdles: MEN_HURDLES }),
  },
  '100mh': {
    label: '100MH',
    tagline: 'Ten hurdles. One whole season.',
    create: () => createRace({ distance: 100, hurdles: WOMEN_HURDLES }),
  },
  'long-jump': { label: 'LONG\nJUMP', tagline: 'One leap. One whole season.', create: createLongJump },
  '1500m': {
    label: '1500M',
    tagline: 'Three and three-quarter laps. One whole season.',
    create: () => createRace({ distance: 1500, bend: true, runTime: 10, profileHold: true }),
  },
  // The stadium from outside, as the wrap opens with it (preview only: /intro/outside?at=4)
  outside: {
    label: 'OUTSIDE',
    tagline: 'The stadium from outside.',
    create: () => ({
      ...createExterior({ event: '100M', sex: 'M', athlete: { name: 'Žiga Benko', country: 'SLO', mark: '10.38' } }),
      calls: [],
      titleAt: 1e9,
    }),
  },
  // Previews for the less common track events (same scene, other distances)
  '150m': { label: '150M', tagline: '', create: () => createRace({ distance: 150, bend: true, runTime: 4.2 }) },
  '300m': { label: '300M', tagline: '', create: () => createRace({ distance: 300, bend: true, runTime: 6.2 }) },
  '300mh': {
    label: '300MH',
    tagline: '',
    create: () => createRace({ distance: 300, bend: true, runTime: 6.6, hurdles: { count: 7, first: 50, spacing: 35, height: 0.914 } }),
  },
  '55mh': { label: '55MH', tagline: '', create: () => createRace({ distance: 55, runTime: 3, hurdles: { ...MEN_HURDLES, count: 5 } }) },
  steeple: {
    label: 'STEEPLE',
    tagline: 'Seven water jumps. One whole season.',
    create: () => createRace({ distance: 3000, bend: true, runTime: 12, profileHold: true, steeple: { height: 0.914 } }),
  },
}

const ALIASES: Record<string, string> = {
  '60': '60m',
  '100': '100m',
  '200': '200m',
  '110h': '110mh',
  '110hurdles': '110mh',
  '110mhurdles': '110mh',
  '100h': '100mh',
  '100hurdles': '100mh',
  '100mhurdles': '100mh',
  longjump: 'long-jump',
  lj: 'long-jump',
}

export const DEFAULT_INTRO = '100m'

/** Accepts a slug ("110mh"), a World Athletics name ("110 Metres Hurdles") or code ("100") */
export function resolveIntro(discipline: string | undefined): DisciplineIntro {
  const raw = (discipline ?? '').toLowerCase().trim()
  const key = raw.replace(/\s*metres?\s*/g, 'm').replace(/[\s.]+/g, '')
  const compact = key.replace(/-/g, '').replace(/m(?=hurdles)/, '')
  return INTROS[raw] ?? INTROS[key] ?? INTROS[ALIASES[compact] ?? ''] ?? INTROS[ALIASES[key] ?? ''] ?? INTROS[DEFAULT_INTRO]!
}

export const availableIntros = Object.keys(INTROS)
