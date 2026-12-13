import type { Performance } from '../services/worldAthletics'

/*
 * Who can play yet: every individual track event from 50m to 10,000m (flat, hurdles and steeple), the long,
 * triple and high jump, the vault, all four throws, and the combined events. Everyone else gets a
 * "coming soon" with a taste of their own season and a way to be told when it's ready.
 */

/** World Athletics discipline names the wrap plays today (see events.ts for how each is staged) */
export const PLAYABLE_DISCIPLINES = [
  '60 Metres',
  '50 Metres',
  '55 Metres',
  '100 Metres',
  '200 Metres',
  '150 Metres',
  '400 Metres',
  '300 Metres',
  '500 Metres',
  '60 Metres Hurdles',
  '55 Metres Hurdles',
  '100 Metres Hurdles',
  '110 Metres Hurdles',
  '400 Metres Hurdles',
  '300 Metres Hurdles',
  '600 Metres',
  '800 Metres',
  '1000 Metres',
  '1500 Metres',
  'One Mile',
  'Two Miles',
  '2 Miles',
  '2000 Metres',
  '3000 Metres',
  '5000 Metres',
  '10,000 Metres',
  '2000 Metres Steeplechase',
  '3000 Metres Steeplechase',
  'Long Jump',
  'Triple Jump',
  'High Jump',
  'Pole Vault',
  'Javelin Throw',
  'Discus Throw',
  'Shot Put',
  'Hammer Throw',
  'Decathlon',
  'Heptathlon',
  'Pentathlon',
  'Octathlon',
]

/**
 * The senior event behind a youth or junior one, which plays the same: "Shot Put (5kg)" → "Shot Put",
 * "110mH (91.4cm)" → "110mH"
 */
export function seniorEvent(name: string) {
  return name
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/\s+\d+(?:[.,]\d+)?\s*(?:kg|g|cm)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
}
const isPlayable = (name: string) => PLAYABLE_DISCIPLINES.includes(seniorEvent(name))

/** "100 Metres" → "100m", "60 Metres Hurdles" → "60mH", "Long Jump" stays */
export function shortDiscipline(name: string) {
  return name
    .replace(/\s*Metres\s*Hurdles/i, 'mH')
    .replace(/\s*Metres/i, 'm')
    .replace(/\s+/g, ' ')
    .trim()
}

export interface SeasonCheck {
  /** Nothing this season at all */
  empty: boolean
  playable: boolean
  /** The event their wrap stages: the playable one they did most */
  playableLabel: string | null
  /** Where they competed most (World Athletics name) */
  main: string | null
  mainLabel: string | null
  /** Season best in the main discipline */
  best: string | null
  competitions: number
  results: number
  countries: number
  cities: number
}

export function checkSeason(all: Performance[]): SeasonCheck {
  // Relays are a team's result: the wrap only tells individual events
  const results = all.filter((r) => !/relay/i.test(r.discipline))
  const groups = new Map<string, Performance[]>()
  for (const result of results) {
    const group = groups.get(result.discipline) ?? []
    group.push(result)
    groups.set(result.discipline, group)
  }
  // Ranked the way the wrap picks its event (api/_lib/wrap.js): a combined event counts four times, the
  // legs inside one (rounds "CE", "CE1"…) don't count as that event on its own, outdoors wins ties
  const isCombined = (name: string) => /^(Decathlon|Heptathlon|Pentathlon|Octathlon)\b/i.test(name)
  const weight = ([name, group]: [string, Performance[]]) =>
    group.filter((r) => isCombined(name) || !/^CE/i.test(r.race ?? '')).length * (isCombined(name) ? 4 : 1) +
    (group.filter((r) => !r.location?.indoor).length / group.length > 0.5 ? 0.5 : 0)
  const ranked = [...groups.entries()].sort((a, b) => weight(b) - weight(a))
  const main = ranked[0]
  let best: string | null = null
  if (main) {
    const legal = main[1].filter((r) => r.legal && r.performanceValue)
    // Times: lower is better; distances and heights: higher
    const sorted = legal.sort((a, b) => (a.isTechnical ? b.performanceValue! - a.performanceValue! : a.performanceValue! - b.performanceValue!))
    best = sorted[0]?.mark ?? null
  }
  return {
    empty: results.length === 0,
    playable: results.some((r) => isPlayable(r.discipline)),
    playableLabel: (() => {
      const playable = ranked.find(([name]) => isPlayable(name))
      return playable ? shortDiscipline(playable[0]) : null
    })(),
    main: main?.[0] ?? null,
    mainLabel: main ? shortDiscipline(main[0]) : null,
    best,
    competitions: new Set(results.map((r) => r.competitionId ?? `${r.date}:${r.competition}`)).size,
    results: results.length,
    countries: new Set(results.map((r) => r.location?.country).filter(Boolean)).size,
    cities: new Set(results.map((r) => r.location?.city).filter(Boolean)).size,
  }
}
