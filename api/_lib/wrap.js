// Season stats for the interactive 2026 wrap, computed from World Athletics results.
// Head-to-head records need every heat the athlete ran, so this runs server-side and is cached.

import { getAthlete, getAthleteResults, getCompetitionResults } from './worldAthletics.js'
import { isCombined, legOrder, legsOf, pointsRate } from './combined.js'

const HOUR = 60 * 60 * 1000
const cache = new Map()

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** "100 Metres" → "100m", "60 Metres Hurdles" → "60mH" */
function shortDiscipline(name) {
  return name
    .replace(/\s*Metres\s*Hurdles/i, 'mH')
    .replace(/\s*Metres/i, 'm')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * The senior event behind a youth or junior one, which plays the same: "Shot Put (5kg)" → "Shot Put",
 * "110 Metres Hurdles (91.4cm)" → "110 Metres Hurdles"
 */
function seniorEvent(name) {
  return String(name ?? '')
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/\s+\d+(?:[.,]\d+)?\s*(?:kg|g|cm)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
}
const playable = (name) => PLAYABLE.includes(seniorEvent(name))

const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`

/** "10.88" → 10.88, "1:52.34" → 112.34; null for non-times (DNF, DQ, distances) */
function toSeconds(mark) {
  const clean = String(mark ?? '').replace(/[^0-9:.]/g, '')
  if (!clean || !/\d/.test(clean)) return null
  const value = clean.split(':').reduce((total, part) => total * 60 + Number(part), 0)
  return Number.isFinite(value) && value > 0 ? value : null
}

const round2 = (n) => Math.round(n * 100) / 100

/** Disciplines the wrap's game plays today (keep in sync with src/wrapped2026/wrap/support.ts) */
const PLAYABLE = [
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
 * Runs are timed (lower wins); jumps and throws are measured (higher wins). Every comparison in
 * this file goes through `behind`: how much worse a mark is than another, positive when worse.
 */
function scoring(technical, points = false) {
  return {
    points,
    behind: (mark, reference) => (technical ? reference - mark : mark - reference),
    better: (a, b) => (technical ? b - a : a - b),
  }
}
let score = scoring(false)

/** Run promise-returning tasks with limited concurrency */
async function mapLimit(items, limit, fn) {
  const results = new Array(items.length)
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const index = next++
        results[index] = await fn(items[index]).catch(() => null)
      }
    }),
  )
  return results
}

/** Finds the race (heat/final) of a competition event that this result belongs to */
function findRace(competition, result, athleteId) {
  const event = competition?.events?.find((e) => e.eventId === result.eventId)
  if (!event) return null
  const candidates = event.races.filter((race) => race.results.some((r) => r.athletes.some((a) => a.id === athleteId)))
  // Heats and the final of one meet both contain the athlete: pick the one with this mark
  return (
    candidates.find((race) =>
      race.results.some((r) => r.athletes.some((a) => a.id === athleteId) && String(r.mark) === String(result.mark)),
    ) ??
    candidates.find((race) => race.results.some((r) => r.athletes.some((a) => a.id === athleteId) && r.place === result.place)) ??
    null
  )
}

function headToHead(results, competitions, athleteId) {
  const opponents = new Map()
  /** Every race we could match, with the full finishing order */
  const races = []
  for (const result of results) {
    const competition = competitions.get(`${result.competitionId}:${result.eventId}`)
    const race = findRace(competition, result, athleteId)
    if (!race) continue
    const mine = race.results.find((r) => r.athletes.some((a) => a.id === athleteId))
    if (!mine?.place) continue
    races.push({ result, race, mine })
    for (const other of race.results) {
      if (other === mine || !other.place || other.athletes.length !== 1) continue
      const opponent = other.athletes[0]
      const record = opponents.get(opponent.id) ?? {
        id: opponent.id,
        name: `${opponent.firstname} ${opponent.lastname}`.trim(),
        country: other.country ?? opponent.country ?? null,
        races: 0,
        beatYou: 0,
        youBeat: 0,
        gaps: [],
      }
      record.races++
      if (other.place < mine.place) record.beatYou++
      else if (other.place > mine.place) record.youBeat++
      const mineTime = toSeconds(mine.mark)
      const theirTime = toSeconds(other.mark)
      if (mineTime && theirTime) record.gaps.push({ date: result.date, gap: round2(score.behind(mineTime, theirTime)) })
      opponents.set(opponent.id, record)
    }
  }
  const all = [...opponents.values()]
  // The nemesis beat you the most; ties go to whoever you met more often
  const nemesis = all
    .filter((o) => o.beatYou >= 2 || (o.beatYou >= 1 && o.races >= 2))
    .sort((a, b) => b.beatYou - a.beatYou || b.races - a.races || a.youBeat - b.youBeat)[0]
  const rival = [...all].sort((a, b) => b.races - a.races || b.beatYou - a.beatYou)[0]
  return {
    opponents: all.length,
    beatenAtLeastOnce: all.filter((o) => o.youBeat > 0).length,
    nemesis: nemesis ?? null,
    rival: rival ?? null,
    races,
    all,
  }
}

/**
 * The start list for the wrap's opening shot: up to 7 real opponents, each with the reason they're there.
 * Order matters: the client puts the first ones in the lanes nearest the athlete.
 */
function startList({ all, nemesis, rival }, call) {
  const picks = []
  const add = (opponent, tag) => {
    if (opponent && !picks.some((p) => p.id === opponent.id)) picks.push({ id: opponent.id, name: opponent.name, country: opponent.country, tag })
  }
  add(nemesis, nemesis && `Beat you ${nemesis.beatYou}×`)
  if (call) add(all.find((o) => o.name === call.ahead), `Beat you by ${score.points ? `${Math.round(call.margin)} pts` : call.margin.toFixed(2)}`)
  add(rival, rival && `Raced ${rival.races}×`)
  const rest = [...all].sort((a, b) => b.races - a.races || b.youBeat - a.youBeat)
  for (const opponent of rest) {
    if (picks.length >= 7) break
    const record = opponent.youBeat > opponent.beatYou ? `You lead ${opponent.youBeat}–${opponent.beatYou}` : `${opponent.beatYou}–${opponent.youBeat} to them`
    add(opponent, opponent.races > 1 ? record : opponent.youBeat ? 'You beat them' : 'Beat you')
  }
  return picks.map(({ name, country, tag }) => ({ name, country, tag }))
}

/** The athlete's all-time best in the main discipline, if it is older than this season */
function pastSelf(personalBests, main, year) {
  const best = (personalBests ?? [])
    .filter((pb) => pb.discipline === main.name && pb.legal !== false && toSeconds(pb.mark))
    .sort((a, b) => score.better(toSeconds(a.mark), toSeconds(b.mark)))[0]
  if (!best || !main.best) return null
  const pbYear = new Date(best.date).getUTCFullYear()
  const sb = toSeconds(main.best.mark)
  if (pbYear >= year || !sb) return null
  return { mark: best.mark, year: pbYear, gap: round2(score.behind(sb, toSeconds(best.mark))), city: best.location?.city ?? null }
}

/** The closest you came to the runner just ahead of you */
function closestCall(races) {
  let best = null
  for (const { result, race, mine } of races) {
    if (mine.place <= 1) continue
    const ahead = race.results.find((r) => r.place === mine.place - 1 && r.athletes.length === 1)
    const mineTime = toSeconds(mine.mark)
    const aheadTime = toSeconds(ahead?.mark)
    if (!ahead || !mineTime || !aheadTime) continue
    const margin = round2(score.behind(mineTime, aheadTime))
    if (margin < 0) continue
    if (!best || margin < best.margin) {
      const isFinal = /^F/i.test(result.race ?? '') || /final/i.test(race.race ?? '')
      best = {
        margin,
        place: mine.place,
        isFinal,
        ahead: `${ahead.athletes[0].firstname} ${ahead.athletes[0].lastname}`.trim(),
        date: result.date,
        city: result.location?.city ?? null,
        competition: result.competition,
        discipline: shortDiscipline(result.discipline),
      }
    }
  }
  return best
}

function pickArchetype({ races, personalBests, countries, indoor, outdoor, main, sbMonth, technical }) {
  const word = score.points ? main.label.toLowerCase() : technical ? 'competition' : 'race'
  if (personalBests >= 2)
    return { title: 'The Breakthrough', line: `${plural(personalBests, 'personal best')}. Whatever you changed, keep doing it.` }
  if (countries.length >= 4)
    return {
      title: 'The Globetrotter',
      line: `Competed in ${countries.length} countries. Your passport is in better shape than your ${technical ? 'spikes' : 'hamstrings'}.`,
    }
  if (races >= 20)
    return { title: 'The Grinder', line: `${races} ${word}s. If there was a ${technical ? 'runway' : 'start line'}, you were on it.` }
  if (indoor >= 3 && outdoor >= 3)
    return { title: 'The Year-Rounder', line: `${indoor} ${word}s indoors, ${outdoor} outdoors. Off-season? Never heard of it.` }
  if (main.races >= 4 && main.spreadPercent <= (score.points ? 2 : technical ? 3 : 1.2))
    return {
      title: 'The Metronome',
      line: `Every ${main.label} within ${score.points ? `${Math.round(main.spread)} points` : `${(main.spread / (technical ? 100 : 1000)).toFixed(2)}${technical ? ' m' : 's'}`}. Boringly consistent. That’s a compliment.`,
    }
  if (sbMonth >= 6) return { title: 'The Late Bloomer', line: `Saved your best for ${MONTHS[sbMonth]}. Peaked exactly when it mattered.` }
  return { title: 'The Competitor', line: `${plural(races, word)}. Showed up, every single time.` }
}

const rateIn = (event, mark, sex) => {
  const rate = pointsRate(event, mark, sex)
  return rate ? { event, ...rate } : null
}

/**
 * A combined-event season: the best one rebuilt leg by leg (the scoreboard behind the blocks), the best
 * mark in each leg across all of them, and what a point is worth in their long jump and their last run
 */
function combinedSeason(main, results, allResults, sex) {
  const own = results.filter((r) => r.discipline === main.name)
  const best = main.best ?? own[0]
  if (!best) return null
  const order = legOrder(main.label, sex)
  const legs = legsOf(best, allResults, sex)
  const everyLeg = own.flatMap((r) => legsOf(r, allResults, sex))
  const legBests = order
    .map((event) => {
      const marks = everyLeg.filter((leg) => leg.event === event && leg.points !== null)
      return marks.sort((a, b) => b.points - a.points)[0] ?? null
    })
    .filter(Boolean)
  const finalLeg = order[order.length - 1] ?? null
  const finalMark = legBests.find((leg) => leg.event === finalLeg)?.mark ?? null
  const jumpMark = legBests.find((leg) => leg.event === 'Long Jump')?.mark ?? null
  return {
    event: main.label,
    order,
    best: {
      total: best.mark,
      competition: best.competition ?? null,
      city: best.location?.city ?? null,
      date: best.date,
      place: best.place ?? null,
      legs,
    },
    legBests,
    /** Every leg contested this season, in every combined event (finished ones) */
    events: results.reduce((sum, r) => sum + (legsOf(r, allResults, sex).length || legOrder(r.discipline, sex).length), 0),
    totalPoints: results.reduce((sum, r) => sum + (Number(String(r.mark ?? '').replace(/[^0-9]/g, '')) || 0), 0),
    /** Days spent competing in them: two per decathlon */
    days: new Set(
      results.flatMap((r) => [
        r.date.slice(0, 10),
        ...allResults.filter((x) => x.competitionId === r.competitionId && /^CE/i.test(x.race ?? '')).map((x) => x.date.slice(0, 10)),
      ]),
    ).size,
    rates: {
      jump: jumpMark ? pointsRate('Long Jump', jumpMark, sex) : null,
      final: finalLeg && finalMark ? rateIn(finalLeg, finalMark, sex) : null,
    },
  }
}

export async function getWrap(athleteId, year) {
  const key = `wrap:v9:${athleteId}:${year}`
  const hit = cache.get(key)
  if (hit && hit.expires > Date.now()) return hit.value

  const resultsOf = getAthleteResults(athleteId, year).then((results) => results ?? [])
  const athlete = await getAthlete(athleteId)
  if (!athlete) return null
  // Relays are a team's result, not yours: the wrap is individual events only
  const allResults = (await resultsOf).filter((r) => !/relay/i.test(r.discipline ?? ''))
  if (!allResults.length) return null

  // Main discipline: one the game plays when they did one, then where they competed most, outdoors winning ties.
  // The season is told from that side: runs for a runner, jumps and throws for a field athlete.
  // A decathlon is ten events in one: it outweighs the legs listed on their own (they're its legs)
  // (legs inside a combined event, rounds "CE1"…, don't count as competing in that event on its own)
  const weight = (name) => (isCombined(name) ? 4 : 1)
  const count = (name) => allResults.filter((r) => r.discipline === name && (isCombined(name) || !/^CE/i.test(r.race ?? ''))).length * weight(name)
  const preferred = [...new Set(allResults.map((r) => r.discipline))].sort(
    (a, b) => Number(playable(b)) - Number(playable(a)) || count(b) - count(a),
  )[0]
  // Combined events are told in points, from their own results (higher wins, like a field event)
  const combined = isCombined(preferred)
  const technical = combined || Boolean(allResults.find((r) => r.discipline === preferred)?.isTechnical)
  score = scoring(technical, combined)
  const results = allResults.filter((r) => (combined ? isCombined(r.discipline) : Boolean(r.isTechnical) === technical && !isCombined(r.discipline)))
  if (!results.length) return null

  const byDiscipline = new Map()
  for (const result of results) {
    const group = byDiscipline.get(result.discipline) ?? []
    group.push(result)
    byDiscipline.set(result.discipline, group)
  }
  const disciplines = [...byDiscipline.entries()].map(([name, group]) => {
    const legal = group.filter((r) => r.legal && r.performanceValue)
    const best = legal.sort((a, b) => score.better(a.performanceValue, b.performanceValue))[0] ?? null
    const values = group.filter((r) => r.performanceValue).map((r) => r.performanceValue)
    const outdoorShare = group.filter((r) => !r.location?.indoor).length / group.length
    return {
      name,
      label: shortDiscipline(name),
      races: group.length,
      best,
      spread: values.length ? Math.max(...values) - Math.min(...values) : 0,
      spreadPercent: values.length ? ((Math.max(...values) - Math.min(...values)) / Math.min(...values)) * 100 : 0,
      score: count(name) + (outdoorShare > 0.5 ? 0.5 : 0) + (playable(name) ? 1000 : 0),
    }
  })
  disciplines.sort((a, b) => b.score - a.score)
  const main = disciplines[0]

  const competitionKeys = [...new Set(results.map((r) => `${r.competitionId}:${r.eventId}`))]
  const fetched = await mapLimit(competitionKeys, 4, (pair) => {
    const [competitionId, eventId] = pair.split(':').map(Number)
    return getCompetitionResults(competitionId, { eventId })
  })
  const competitions = new Map(competitionKeys.map((pair, i) => [pair, fetched[i]]))
  const h2h = headToHead(results, competitions, athleteId)
  const { opponents, beatenAtLeastOnce, nemesis, rival, races: matchedRaces } = h2h
  const call = closestCall(matchedRaces)
  const raceOf = new Map(matchedRaces.map(({ result, race }) => [result, race]))

  const racesPerMonth = new Array(12).fill(0)
  for (const result of results) racesPerMonth[new Date(result.date).getUTCMonth()]++
  const countries = [...new Set(results.map((r) => r.location?.country).filter(Boolean))]
  const cities = [...new Set(results.map((r) => r.location?.city).filter(Boolean))]
  const indoor = results.filter((r) => r.location?.indoor).length
  const personalBests = (athlete.personalbests ?? []).filter((pb) => pb.date?.startsWith(String(year))).length
  const sbMonth = main.best ? new Date(main.best.date).getUTCMonth() : -1

  const wrap = {
    athleteId,
    athleteName: `${athlete.firstname} ${athlete.lastname}`,
    country: athlete.country,
    season: year,
    discipline: main.label,
    // A combined event plays its last leg, a run
    kind: combined ? 'run' : technical ? (/jump|vault/i.test(main.name) ? 'jump' : 'throw') : 'run',
    sex: athlete.sex ?? null,
    seasonBest: main.best?.mark ?? '—',
    seasonBestAt: main.best ? { competition: main.best.competition, date: main.best.date, wind: main.best.wind } : null,
    bests: disciplines.filter((d) => d.best).map((d) => ({ discipline: d.label, mark: d.best.mark, races: d.races })),
    races: results.length,
    wins: results.filter((r) => r.place === 1).length,
    personalBests,
    racesPerMonth,
    countries,
    cities,
    indoor,
    outdoor: results.length - indoor,
    opponents,
    nemesis: nemesis && {
      name: nemesis.name,
      country: nemesis.country,
      beatYou: nemesis.beatYou,
      youBeat: nemesis.youBeat,
      races: nemesis.races,
      // Positive gap: they were ahead by that much
      gaps: nemesis.gaps.sort((a, b) => a.date.localeCompare(b.date)).map((g) => g.gap),
      lastMet: nemesis.gaps[nemesis.gaps.length - 1]?.date ?? null,
    },
    rival: rival && { name: rival.name, races: rival.races, beatYou: rival.beatYou, youBeat: rival.youBeat },
    beatenAtLeastOnce,
    /** Every race added up: the whole season on the clock */
    secondsRaced: technical || combined ? null : round2(results.reduce((sum, r) => sum + (toSeconds(r.mark) ?? 0), 0)),
    /** Jumps and throws: every mark added up */
    totalDistance: technical && !combined ? round2(results.reduce((sum, r) => sum + (r.legal !== false ? (toSeconds(r.mark) ?? 0) : 0), 0)) : null,
    bestDay: main.best
      ? {
          mark: main.best.mark,
          discipline: main.label,
          date: main.best.date,
          city: main.best.location?.city ?? null,
          competition: main.best.competition,
          wind: main.best.wind,
          place: main.best.place,
        }
      : null,
    closestCall: call,
    field: startList(h2h, call),
    pastSelf: pastSelf(athlete.personalbests, main, year),
    /** The season as a tour: one stop per meet */
    tour: [...new Map(results.map((r) => [`${r.competitionId}`, r])).values()]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((r) => ({ date: r.date, city: r.location?.city ?? null, country: r.location?.country ?? null, competition: r.competition })),
    /** Every race in date order: the raw material for the story chapters */
    results: [...results]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((r) => ({
        round: r.race ?? null,
        isFinal: /^F/i.test(r.race ?? '') || /final/i.test(raceOf.get(r)?.race ?? ''),
        /** Finishers in that race, when the full results could be matched */
        field: raceOf.get(r)?.results.filter((x) => x.place).length ?? null,
        date: r.date,
        city: r.location?.city ?? null,
        country: r.location?.country ?? null,
        indoor: Boolean(r.location?.indoor),
        competition: r.competition,
        discipline: shortDiscipline(r.discipline),
        mark: r.mark ?? null,
        place: r.place ?? null,
        wind: r.wind ?? null,
        legal: r.legal !== false,
      })),
    combined: combined ? combinedSeason(main, results, allResults, athlete.sex) : null,
    archetype: pickArchetype({ races: results.length, personalBests, countries, indoor, outdoor: results.length - indoor, main, sbMonth, technical }),
  }

  cache.set(key, { value: wrap, expires: Date.now() + HOUR })
  return wrap
}
