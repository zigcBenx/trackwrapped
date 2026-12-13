// The season numbers the interactive wrap stages. For the MVP they come from a demo fixture;
// later they will be computed from World Athletics results like the 2025 stats modules.

export interface WrapStats {
  athleteId?: number
  athleteName: string
  country?: string
  /** Main discipline, short form: "100m", "Long Jump" */
  discipline: string
  /** Runs are timed; jumps and throws are measured (bigger is better) */
  kind?: 'run' | 'jump' | 'throw'
  sex?: 'M' | 'W' | null
  /** Jumps and throws: every mark added up, in metres */
  totalDistance?: number | null
  seasonBest: string
  seasonBestAt?: { competition: string | null; date: string; wind: number | null } | null
  /** Season best per discipline raced */
  bests?: Array<{ discipline: string; mark: string; races: number }>
  races: number
  wins: number
  personalBests: number
  /** Races per month, January first */
  racesPerMonth: number[]
  countries: string[]
  cities: string[]
  /** Different athletes faced across all heats and finals */
  opponents: number
  /** Opponents beaten at least once */
  beatenAtLeastOnce?: number
  /** Who beat them most often; null when nobody did so repeatedly. Gaps: seconds they were ahead, per race */
  nemesis: { name: string; beatYou: number; youBeat: number; races?: number; gaps?: number[]; lastMet?: string | null } | null
  /** Every race added up: the whole season on the clock */
  secondsRaced?: number
  bestDay?: {
    mark: string
    discipline: string
    date: string
    city: string | null
    competition: string | null
    wind: number | null
    place: number | null
  } | null
  /** Smallest margin to the runner just ahead */
  closestCall?: {
    margin: number
    place: number
    isFinal: boolean
    ahead: string
    date: string
    city: string | null
    competition: string | null
    discipline: string
  } | null
  /** One stop per meet */
  tour?: Array<{ date: string; city: string | null; country: string | null; competition: string | null }>
  /** Real opponents for the start list, most relevant first */
  field?: Array<{ name: string; country: string | null; tag: string }>
  /** All-time best from an earlier season, when this season didn't beat it */
  pastSelf?: { mark: string; year: number; gap: number; city: string | null } | null
  /** Every race in date order */
  results?: SeasonResult[]
  archetype: { title: string; line: string }
  /** Best reaction time from a race with official reaction times (championships, series meets) */
  raceReaction?: { seconds: number; competition: string }
  /** Decathlon, heptathlon…: told in points, its last leg raced */
  combined?: CombinedSeason | null
}

export interface CombinedLeg {
  /** "100m", "Long Jump", "110mH" */
  event: string
  mark: string | null
  /** Null when the legs couldn't be scored to add up to the official total */
  points: number | null
}

export interface CombinedSeason {
  event: string
  /** The legs in the order they're contested */
  order: string[]
  /** The season-best one, rebuilt leg by leg */
  best: { total: string; competition: string | null; city: string | null; date: string; place: number | null; legs: CombinedLeg[] }
  /** The best mark in each leg, across all of them */
  legBests: CombinedLeg[]
  /** Legs contested this season */
  events: number
  totalPoints: number
  days: number
  /** What a point is worth: per cm in their long jump, per second in their last run */
  rates: {
    jump: { per: string; points: number } | null
    final: { event: string; per: string; points: number } | null
  }
}

/** Told in points (a decathlon, a heptathlon…) rather than in seconds or metres */
export const inPoints = (stats: Pick<WrapStats, 'combined' | 'discipline'>) =>
  Boolean(stats.combined) || /^(decathlon|heptathlon|pentathlon|octathlon)/i.test(stats.discipline)

/** "8730" → "8,730" */
export const points = (mark: string | number | null | undefined) => {
  const value = Number(String(mark ?? '').replace(/[^0-9]/g, ''))
  return Number.isFinite(value) && String(mark ?? '').trim() ? value.toLocaleString('en-US') : String(mark ?? '')
}

/** The season best as people say it: "10.38", "7.45", "8,730 pts" */
export const sbText = (stats: Pick<WrapStats, 'combined' | 'discipline' | 'seasonBest'>) =>
  inPoints(stats) ? `${points(stats.seasonBest)} pts` : stats.seasonBest

export interface SeasonResult {
  date: string
  city: string | null
  country: string | null
  indoor: boolean
  competition: string | null
  discipline: string
  mark: string | null
  place: number | null
  wind: number | null
  legal: boolean
  /** "H1", "F"… as World Athletics lists the round */
  round?: string | null
  isFinal?: boolean
  /** Finishers in that race */
  field?: number | null
}

/** Typical reaction of a world-class sprinter in a final */
export const WORLD_CLASS_REACTION = 0.14

export const demoStats: WrapStats = {
  athleteName: 'Alex Demo',
  discipline: '100m',
  seasonBest: '10.38',
  races: 23,
  wins: 9,
  personalBests: 3,
  racesPerMonth: [0, 1, 2, 1, 3, 4, 5, 4, 2, 1, 0, 0],
  countries: ['SLO', 'CRO', 'ITA', 'AUT', 'HUN', 'SUI'],
  cities: ['Maribor', 'Zagreb', 'Rome', 'Graz', 'Budapest', 'Bellinzona'],
  opponents: 61,
  beatenAtLeastOnce: 38,
  nemesis: { name: 'Jonas Kirr', beatYou: 4, youBeat: 1, races: 5, gaps: [0.21, 0.12, 0.09, -0.02, 0.04], lastMet: '2026-09-12T00:00:00.000Z' },
  secondsRaced: 241.6,
  bestDay: { mark: '10.38', discipline: '100m', date: '2026-07-04T00:00:00.000Z', city: 'Rome', competition: 'Demo Grand Prix', wind: 1.1, place: 1 },
  closestCall: {
    margin: 0.01,
    place: 4,
    isFinal: true,
    ahead: 'Jonas Kirr',
    date: '2026-06-12T00:00:00.000Z',
    city: 'Graz',
    competition: 'Demo Meeting',
    discipline: '100m',
  },
  field: [
    { name: 'Jonas Kirr', country: 'GER', tag: 'Beat you 4×' },
    { name: 'Marco Bellini', country: 'ITA', tag: 'Beat you by 0.01' },
    { name: 'Luka Horvat', country: 'CRO', tag: 'Raced 6×' },
    { name: 'Tom Weber', country: 'AUT', tag: 'You lead 3–1' },
    { name: 'Adam Novak', country: 'SLO', tag: 'You lead 2–0' },
    { name: 'Pál Kovács', country: 'HUN', tag: '2–1 to them' },
    { name: 'Nico Brunner', country: 'SUI', tag: 'You beat them' },
  ],
  pastSelf: { mark: '10.31', year: 2024, gap: 0.07, city: 'Graz' },
  results: [
    { date: '2026-02-07T00:00:00.000Z', city: 'Maribor', country: 'SLO', indoor: true, competition: 'Indoor Meeting', discipline: '60m', mark: '6.84', place: 2, wind: null, legal: true },
    { date: '2026-05-20T00:00:00.000Z', city: 'Zagreb', country: 'CRO', indoor: false, competition: 'Spring Open', discipline: '100m', mark: '10.61', place: 3, wind: -0.4, legal: true },
    { date: '2026-06-12T00:00:00.000Z', city: 'Graz', country: 'AUT', indoor: false, competition: 'Demo Meeting', discipline: '100m', mark: '10.49', place: 4, wind: 0.6, legal: true },
    { date: '2026-07-04T00:00:00.000Z', city: 'Rome', country: 'ITA', indoor: false, competition: 'Demo Grand Prix', discipline: '100m', mark: '10.38', place: 1, wind: 1.1, legal: true },
    { date: '2026-09-12T00:00:00.000Z', city: 'Bellinzona', country: 'SUI', indoor: false, competition: 'Galà dei Castelli', discipline: '100m', mark: '10.52', place: 5, wind: -0.8, legal: true },
  ],
  tour: [
    { date: '2026-02-07T00:00:00.000Z', city: 'Maribor', country: 'SLO', competition: 'Indoor Meeting' },
    { date: '2026-05-20T00:00:00.000Z', city: 'Zagreb', country: 'CRO', competition: 'Spring Open' },
    { date: '2026-06-12T00:00:00.000Z', city: 'Graz', country: 'AUT', competition: 'Demo Meeting' },
    { date: '2026-07-04T00:00:00.000Z', city: 'Rome', country: 'ITA', competition: 'Demo Grand Prix' },
  ],
  archetype: { title: 'The Globetrotter', line: 'Raced in 6 countries. Your passport is in better shape than your hamstrings.' },
  raceReaction: { seconds: 0.152, competition: 'Demo Open, Zagreb' },
}

/** "1 win", "3 wins" */
export const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "Jul 10" */
export function shortDate(iso: string) {
  const date = new Date(iso)
  return `${MONTHS_SHORT[date.getUTCMonth()]} ${date.getUTCDate()}`
}

export function ordinal(n: number) {
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')
  return `${n}${suffix}`
}

/** What the closest call cost: the win, the podium, or a place */
export function closestCallStake(call: NonNullable<WrapStats['closestCall']>) {
  if (call.isFinal && call.place === 2) return 'from the win'
  if (call.isFinal && call.place === 4) return 'from the podium'
  return `behind ${call.ahead}`
}

/** The ghost you race at the line: your nemesis, or your own season best when there is none */
export const ghostName = (stats: WrapStats) => stats.nemesis?.name ?? `SB ${sbText(stats)}`

export type ReactionTier = 'Elite' | 'Pro' | 'Quick' | 'Decent' | 'Sleepy'

/**
 * Tiers are generous: a phone adds touch and display latency that a starting block doesn't.
 * Anything under 0.100s is a false start, as in the rulebook.
 */
export function reactionTier(seconds: number): ReactionTier {
  if (seconds < 0.13) return 'Elite'
  if (seconds < 0.17) return 'Pro'
  if (seconds < 0.22) return 'Quick'
  if (seconds < 0.3) return 'Decent'
  return 'Sleepy'
}
