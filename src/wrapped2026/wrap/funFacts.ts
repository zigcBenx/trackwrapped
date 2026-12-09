import { fieldStyleOf, isHeight } from './events'
import { hasGuess } from './guess'
import { ordinal, type WrapStats } from './stats'

/*
 * The broadcast "athlete profile" the camera stops on in the start list: three stats from the
 * real season with a commentator's quip each. Always affectionate, never mean.
 */

export interface FunFact {
  label: string
  value: string
  quip: string
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** "100m" → 100, "60mH" → 60; relays and field events → null */
function metres(discipline: string) {
  if (/x/i.test(discipline)) return null
  // "10,000m": the comma groups thousands
  const match = /^(\d+(?:[.,]\d+)?)\s*(k?m)/i.exec(discipline.replace(/\s+/g, '').replace(/(\d),(\d{3})/g, '$1$2'))
  if (!match) return null
  const value = Number.parseFloat(match[1]!.replace(',', '.'))
  return match[2]!.toLowerCase() === 'km' ? value * 1000 : value
}

const surname = (name: string) => {
  const parts = name.trim().split(/\s+/)
  return (parts.length > 1 ? parts[parts.length - 1]! : parts[0]!).toUpperCase()
}

export function funFacts(stats: WrapStats, count = 3): FunFact[] {
  const results = stats.results ?? []
  const field = stats.kind === 'jump' || stats.kind === 'throw'
  const races = field ? 'competitions' : 'races'
  const candidates: Array<FunFact & { score: number }> = []
  const add = (score: number, fact: FunFact) => candidates.push({ ...fact, score })

  // Distance raced against the warm-ups it took
  const track = results.map((r) => metres(r.discipline)).filter((m): m is number => m !== null)
  const total = track.reduce((sum, m) => sum + m, 0)
  // Not when it's the guess before the card pack
  if (field && stats.totalDistance && !hasGuess(stats)) {
    const metres = Math.round(stats.totalDistance)
    const jump = stats.kind === 'jump'
    const vault = isHeight(fieldStyleOf(stats.discipline))
    const quip = vault
      ? `Every bar you cleared, stacked up. ${metres >= 93 ? 'Taller than the Statue of Liberty' : metres >= 60 ? 'Taller than a 20-storey block' : metres >= 30 ? 'Taller than a 10-storey block' : 'Taller than a 5-storey block'}.`
      : jump
      ? metres < 100
        ? 'All your jumps end to end. Still shorter than a 100m.'
        : 'All your jumps end to end. Longer than the 100m.'
      : metres > 400
        ? 'Every throw end to end: more than a lap of the track.'
        : 'Every throw end to end. Nearly a lap of the track.'
    add(9, { label: vault ? 'Height cleared' : jump ? 'Distance jumped' : 'Distance thrown', value: `${metres} m`, quip })
  }
  if (!field && track.length >= 3 && total > 0) {
    const value = total >= 1000 ? `${(total / 1000).toFixed(1)} km` : `${Math.round(total)} m`
    const quip =
      total < 1500
        ? 'All season. Your warm-up jog was longer.'
        : total < 5000
          ? 'Not even a parkrun. Every metre of it flat out.'
          : 'That’s basically a distance runner. Don’t tell anyone.'
    add(9, { label: 'Distance raced', value, quip })
  }

  // Places: the silver collector, the podium's neighbour, the winner
  const places = results.map((r) => r.place).filter((p): p is number => p !== null && p > 0)
  const seconds = places.filter((p) => p === 2).length
  const fourths = places.filter((p) => p === 4).length
  if (stats.wins >= 3) add(8, { label: 'Wins', value: `${stats.wins}`, quip: 'Getting used to the view from the front.' })
  else if (seconds >= 2) add(8, { label: 'Second place', value: `${seconds}×`, quip: 'Close enough to smell the gold. Every time.' })
  else if (fourths >= 2) add(7, { label: 'Fourth place', value: `${fourths}×`, quip: 'The podium’s favourite neighbour.' })
  else if (stats.wins === 0 && stats.races >= 4) add(7, { label: 'Wins', value: '0', quip: 'Still undefeated at showing up.' })
  else if (stats.wins > 0) add(4, { label: 'Wins', value: `${stats.wins}`, quip: stats.wins === 1 ? 'Just the one. It counts double.' : 'Proof the legs work.' })

  // The wind, averaged over every race that had a gauge
  const winds = results.map((r) => r.wind).filter((w): w is number => w !== null && Number.isFinite(w))
  if (winds.length >= 3) {
    const average = winds.reduce((sum, w) => sum + w, 0) / winds.length
    const value = `${average >= 0 ? '+' : '−'}${Math.abs(average).toFixed(1)} m/s`
    if (average <= -0.3) add(7, { label: 'Average wind', value, quip: 'Headwind magnet. Nature has beef with you.' })
    else if (average >= 0.5) add(7, { label: 'Average wind', value, quip: 'Tailwind magnet. The weather likes you.' })
    else add(3, { label: 'Average wind', value, quip: 'Perfectly calm. Suspiciously calm.' })
  }

  // Favourite race day, counted per meet
  const days = [...new Set(results.map((r) => r.date.slice(0, 10)))]
  if (days.length >= 3) {
    const perDay = new Array<number>(7).fill(0)
    for (const day of days) perDay[new Date(`${day}T12:00:00Z`).getUTCDay()]!++
    const top = perDay.indexOf(Math.max(...perDay))
    const n = perDay[top]!
    if (n >= 3 && n / days.length >= 0.4) {
      const quip = top === 6 ? 'Weekend warrior.' : top === 0 ? 'Sunday best. Literally.' : `Who races on a ${WEEKDAYS[top]}? You do.`
      add(6, { label: 'Favourite day', value: WEEKDAYS[top]!, quip: `${n} of ${days.length} meets. ${quip}` })
    }
  }

  // Most familiar face on the start line
  const nemesis = stats.nemesis
  if (nemesis?.races && nemesis.races >= 3) {
    add(5, { label: 'Most seen rival', value: surname(nemesis.name), quip: `${nemesis.races} ${races} together. Basically a relationship.` })
  }

  if (stats.opponents >= 10) {
    const beaten = stats.beatenAtLeastOnce
    add(4, {
      label: 'Rivals faced',
      value: String(stats.opponents),
      quip: beaten ? `Beat ${beaten} of them at least once.` : 'A whole contact list of fast people.',
    })
  }

  // The busiest month
  const perMonth = stats.racesPerMonth ?? []
  const busiest = Math.max(0, ...perMonth)
  if (busiest >= 3) {
    const month = perMonth.indexOf(busiest)
    add(3, { label: 'Busiest month', value: MONTHS[month]!, quip: `${busiest} ${races}. Your legs remember ${MONTHS[month]}.` })
  }

  // The best placing, as a fallback for very short seasons
  if (places.length) {
    const best = Math.min(...places)
    add(1, { label: 'Best finish', value: ordinal(best), quip: best === 1 ? 'Top of the sheet.' : 'And the season’s not over till it’s over.' })
  }

  return candidates
    .sort((a, b) => b.score - a.score)
    .slice(0, count)
    .map(({ label, value, quip }) => ({ label, value, quip }))
}
