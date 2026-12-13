// Combined events (decathlon, heptathlon, pentathlon, octathlon): the legs of each one, scored with
// World Athletics' scoring tables. World Athletics lists every leg as its own result at the same meet,
// in a "CE" round ("CE", "CE1", "CE2"…), so a decathlon can be rebuilt from the athlete's results.

const COMBINED = /^(Decathlon|Heptathlon|Pentathlon|Octathlon)\b/i

/** "Decathlon", "Heptathlon (U20)"… */
export const isCombined = (name) => COMBINED.test(String(name ?? '').trim())

/** The legs in the order they're contested. Indoors the men's heptathlon; outdoors the women's. */
export function legOrder(event, sex) {
  const name = String(event).toLowerCase()
  const women = sex === 'W'
  if (name.startsWith('decathlon')) {
    return women
      ? ['100m', 'Discus Throw', 'Pole Vault', 'Javelin Throw', '400m', '100mH', 'Long Jump', 'Shot Put', 'High Jump', '1500m']
      : ['100m', 'Long Jump', 'Shot Put', 'High Jump', '400m', '110mH', 'Discus Throw', 'Pole Vault', 'Javelin Throw', '1500m']
  }
  if (name.startsWith('heptathlon')) {
    return women
      ? ['100mH', 'High Jump', 'Shot Put', '200m', 'Long Jump', 'Javelin Throw', '800m']
      : ['60m', 'Long Jump', 'Shot Put', 'High Jump', '60mH', 'Pole Vault', '1000m']
  }
  if (name.startsWith('pentathlon')) return women ? ['60mH', 'High Jump', 'Shot Put', 'Long Jump', '800m'] : ['60mH', 'Long Jump', 'Shot Put', 'High Jump', '1000m']
  if (name.startsWith('octathlon')) return ['100m', 'Long Jump', 'Shot Put', '400m', '110mH', 'High Jump', 'Javelin Throw', '1000m']
  return []
}

/*
 * World Athletics scoring tables: track points = A·(B − T)^C with T in seconds, jumps A·(M − B)^C with M in
 * centimetres, throws the same in metres. Checked against official totals (Neugebauer's 8730 at Götzis,
 * Thiam's 6482 at Talence): exact.
 */
const run = (A, B, C) => ({ A, B, C, run: true })
const jump = (A, B, C) => ({ A, B, C, cm: true })
const throwing = (A, B, C) => ({ A, B, C })
const TABLES = {
  M: {
    '60m': run(58.015, 11.5, 1.81),
    '100m': run(25.4347, 18, 1.81),
    '400m': run(1.53775, 82, 1.81),
    '1000m': run(0.08713, 305.5, 1.85),
    '1500m': run(0.03768, 480, 1.85),
    '60mH': run(20.5173, 15.5, 1.92),
    '110mH': run(5.74352, 28.5, 1.92),
    'Long Jump': jump(0.14354, 220, 1.4),
    'High Jump': jump(0.8465, 75, 1.42),
    'Pole Vault': jump(0.2797, 100, 1.35),
    'Shot Put': throwing(51.39, 1.5, 1.05),
    'Discus Throw': throwing(12.91, 4, 1.1),
    'Javelin Throw': throwing(10.14, 7, 1.08),
  },
  W: {
    '100m': run(17.857, 21, 1.81),
    '200m': run(4.99087, 42.5, 1.81),
    '400m': run(1.34285, 91.7, 1.81),
    '800m': run(0.11193, 254, 1.88),
    '1500m': run(0.02883, 535, 1.88),
    '60mH': run(20.0479, 17, 1.835),
    '100mH': run(9.23076, 26.7, 1.835),
    'Long Jump': jump(0.188807, 210, 1.41),
    'High Jump': jump(1.84523, 75, 1.348),
    'Pole Vault': jump(0.44125, 100, 1.35),
    'Shot Put': throwing(56.0211, 1.5, 1.05),
    'Discus Throw': throwing(12.3311, 3, 1.1),
    'Javelin Throw': throwing(15.9803, 3.8, 1.04),
  },
}

const tableFor = (leg, sex) => TABLES[sex === 'W' ? 'W' : 'M'][leg] ?? null

/** "1:52.34" → 112.34, "7.97" → 7.97; null for DNF, NM… */
function markNumber(mark) {
  const clean = String(mark ?? '').trim()
  if (!/^(\d+:)?\d+(\.\d+)?$/.test(clean)) return null
  return clean.split(':').reduce((total, part) => total * 60 + Number(part), 0)
}

/** A leg's points, or null when it can't be scored */
export function legPoints(leg, mark, sex) {
  const table = tableFor(leg, sex)
  const value = markNumber(mark)
  if (!table || value === null) return null
  const x = table.run ? table.B - value : value * (table.cm ? 100 : 1) - table.B
  return x > 0 ? Math.floor(table.A * Math.pow(x, table.C)) : 0
}

/**
 * What points are worth in a leg, at the athlete's own level: points per centimetre (jumps), per metre
 * (throws) or per second (runs). For saying "38 points is 15 cm in your long jump".
 */
export function pointsRate(leg, mark, sex) {
  const table = tableFor(leg, sex)
  const value = markNumber(mark)
  if (!table || value === null) return null
  const step = table.run ? 0.5 : table.cm ? 0.05 : 0.5
  const a = legPoints(leg, String(table.run ? value - step : value + step), sex)
  const b = legPoints(leg, String(value), sex)
  if (a === null || b === null || a <= b) return null
  return { per: table.run ? 's' : table.cm ? 'cm' : 'm', points: (a - b) / (table.cm ? step * 100 : step) }
}

/** "110 Metres Hurdles (91.4cm)" → "110mH", "Shot Put (5kg)" → "Shot Put" */
export function legName(discipline) {
  return String(discipline ?? '')
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/\s+\d+(?:[.,]\d+)?\s*(?:kg|g|cm)\b/gi, '')
    .replace(/\s*Metres\s*Hurdles/i, 'mH')
    .replace(/\s*Metres/i, 'm')
    .replace(/\s+/g, ' ')
    .trim()
}

const DAY = 24 * 60 * 60 * 1000

/**
 * The legs of one combined event, in order, each with its points. Points only when they add up to the
 * official total (a hand time, a missing leg or an unknown table would make them lie).
 */
export function legsOf(result, allResults, sex) {
  const order = legOrder(legName(result.discipline), sex)
  const end = Date.parse(result.date)
  const legs = allResults
    .filter(
      (r) =>
        r !== result &&
        r.competitionId === result.competitionId &&
        /^CE/i.test(r.race ?? '') &&
        !isCombined(r.discipline) &&
        Date.parse(r.date) <= end + DAY &&
        Date.parse(r.date) >= end - 3 * DAY,
    )
    .map((r) => ({ event: legName(r.discipline), mark: r.mark ?? null, date: r.date }))
  // One per event (a re-run hurdles heat would double up): the first listed
  const unique = [...new Map(legs.map((leg) => [leg.event, leg])).values()]
  unique.sort((a, b) => {
    const ia = order.indexOf(a.event)
    const ib = order.indexOf(b.event)
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.date.localeCompare(b.date)
  })
  const scored = unique.map((leg) => ({ event: leg.event, mark: leg.mark, points: legPoints(leg.event, leg.mark, sex) }))
  const total = Number(String(result.mark ?? '').replace(/[^0-9]/g, ''))
  const sum = scored.reduce((s, leg) => s + (leg.points ?? 0), 0)
  const complete = order.length > 0 && scored.length === order.length && scored.every((leg) => leg.points !== null)
  const trusted = complete && Math.abs(sum - total) <= 1
  return scored.map((leg) => ({ event: leg.event, mark: leg.mark, points: trusted ? leg.points : null }))
}
