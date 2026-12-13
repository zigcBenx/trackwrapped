import { inPoints, ordinal, points, shortDate, type CombinedSeason, type SeasonResult, type WrapStats } from './stats'
import { SEASON } from '../config/season'
import { fieldRulesFor, metresOf, type EventKind } from './events'
import { hasGuess } from './guess'

/*
 * The season told as the race: each gate is a chapter, in calendar order, so running the 100m
 * replays the year from the first gun to the last. Chapters carry a mood: the highs flash and glow,
 * the lows drain the stadium of colour, the quiet stretches go dark. Two chapters always close it:
 * the whole season in one line, then the nemesis, the final boss before the line.
 *
 * A chapter has three layers: the gate carries one big thing you can read at a glance, and the
 * narrator caption below tells why it matters. *Starred* words are highlighted.
 */

export type ChapterKind =
  | 'opener'
  | 'win'
  | 'indoor'
  | 'champs'
  | 'gap'
  | 'heartbreak'
  | 'bestday'
  | 'low'
  | 'curve'
  | 'seconds'
  | 'nemesis'
  | 'field'
  | 'legs'

/** high: a peak, flashes and glows. low: the stadium drains to grey, red accents. quiet: lights down */
export type Mood = 'high' | 'low' | 'quiet' | 'calm'

export interface SeasonCurve {
  discipline: string
  points: Array<{ date: string; value: number; mark: string }>
  best: number
  worst: number
  /** Jumps and throws: bigger is better (and plots higher) */
  higherIsBetter?: boolean
}

export interface Chapter {
  kind: ChapterKind
  mood: Mood
  /** Small line above: when and where */
  eyebrow: string
  /** The one big thing (empty when the gate draws a chart instead) */
  hero: string
  /** Line under the hero */
  tag: string
  /** Narrator caption; *word* is highlighted */
  story: string
  curve?: SeasonCurve
}

const upper = (text: string | null | undefined) => (text ?? '').toUpperCase()
const when = (date: string, city: string | null) => [shortDate(date), city].filter(Boolean).join(' · ').toUpperCase()
const dayOf = (date: string | null | undefined) => (date ?? '').slice(0, 10)
const firstName = (name: string) => name.split(' ')[0] ?? name
/** A mark as a number: seconds ("1:02.34" too) or metres. Null for DNF, DQ, NM, fouls */
const seconds = (mark: string | null | undefined) => {
  const clean = (mark ?? '').trim()
  if (!/^(\d+:)?\d+(\.\d+)?$/.test(clean)) return null
  return clean.split(':').reduce((total, part) => total * 60 + Number.parseFloat(part), 0)
}

/*
 * The words and the direction of "better" per kind of event. Runs: lower times, hundredths, races.
 * Jumps and throws: longer marks, centimetres, competitions. Set once per story (buildStory).
 */
interface Terms {
  kind: EventKind
  /** How much worse `mark` is than `reference` (positive = worse) */
  behind(mark: number, reference: number): number
  /** A gap as people say it: "0.12s", "8 cm", "1.20 m" */
  gap(value: number): string
  /** A mark as shown big: "11.03", "7.45m" */
  show(mark: string | null | undefined): string
  race: string
  races: string
  fastest: string
  people: string
  first: string
  finale: string
  ghostWhere: string
  aheadWord: string
  /** "further", "higher" */
  better: string
  /** Where it goes wrong: "on the runway", "in the circle" */
  where: string
  /** A combined event: scored in points (higher wins), its last leg raced */
  points?: boolean
  /** Combined events: "ten" (events) */
  legs?: string
}

const metresGap = (value: number) => (value < 1 ? `${Math.max(1, Math.round(value * 100))} cm` : `${value.toFixed(2)} m`)

const LEG_COUNT: Record<string, number> = { decathlon: 10, heptathlon: 7, pentathlon: 5, octathlon: 8 }

function termsFor(kind: EventKind, discipline?: string): Terms {
  if (discipline && inPoints({ discipline })) {
    const name = discipline.toLowerCase()
    const legs = LEG_COUNT[name.split(/\s/)[0]!] ?? 10
    return {
      kind,
      points: true,
      legs: count(legs),
      behind: (mark, reference) => reference - mark,
      gap: (value) => `${Math.round(value)} pts`,
      show: (mark) => (mark && seconds(mark) !== null ? `${points(mark)} pts` : (mark ?? '')),
      race: name,
      races: `${name}s`,
      fastest: 'best',
      people: name.replace(/on$/, 'etes'),
      first: name,
      finale: "One jump left. *Hit the board.*",
      ghostWhere: 'in lane 3',
      aheadWord: 'ahead',
      better: 'higher',
      where: 'somewhere in the ' + count(legs) + ' events',
    }
  }
  if (kind === 'run') {
    return {
      kind,
      behind: (mark, reference) => mark - reference,
      gap: (value) => `${value.toFixed(2)}s`,
      show: (mark) => mark ?? '',
      race: 'race',
      races: 'races',
      fastest: 'fastest',
      people: 'runners',
      first: 'gun',
      finale: "Lane 6. Rematch at the line. *Don't miss the dip.*",
      ghostWhere: 'in lane 3',
      aheadWord: 'ahead',
      better: 'faster',
      where: 'out of the blocks',
    }
  }
  const rules = fieldRulesFor(discipline, kind)
  return {
    kind,
    behind: (mark, reference) => reference - mark,
    gap: metresGap,
    show: (mark) => (mark && seconds(mark) !== null ? `${mark}m` : (mark ?? '')),
    race: 'competition',
    races: 'competitions',
    fastest: rules.best,
    people: rules.people,
    first: rules.first,
    finale: rules.finale,
    ghostWhere: 'beside you',
    aheadWord: rules.better,
    better: rules.better,
    where: rules.where,
  }
}

let terms = termsFor('run')
const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
const count = (n: number) => NUMBER_WORDS[n] ?? String(n)
const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const windText = (wind: number | null) => (wind === null ? null : `${wind >= 0 ? '+' : ''}${wind.toFixed(1)} wind`)
const isHeat = (race: SeasonResult) => /^(h|q|r)/i.test(race.round ?? '') && !race.isFinal
const isChampionship = (race: SeasonResult) => /championship|champs/i.test(race.competition ?? '') && !/team/i.test(race.competition ?? '')
const shortCompetition = (race: SeasonResult) => (race.competition && race.competition.length <= 34 ? race.competition : null)

/** "0.01s" as something you can picture, at the athlete's own speed */
function marginInSpace(margin: number, metresPerSecond: number) {
  const cm = Math.max(1, Math.round(margin * metresPerSecond * 100))
  if (terms.kind !== 'run') return cm <= 12 ? 'about the width of your hand.' : cm <= 30 ? 'less than a shoe.' : `one bad step ${terms.where}.`
  if (cm <= 28) return `*${cm} cm*. Shorter than your spike.`
  if (cm <= 110) return `*${cm} cm*. Less than half a stride.`
  return `*${(cm / 100).toFixed(1)} metres*. About a stride.`
}

/** Average speed in an event, for turning time gaps into distance */
function speedOf(stats: WrapStats, discipline: string) {
  const metres = metresOf(discipline)
  const best = stats.bests?.find((b) => b.discipline === discipline)?.mark ?? (discipline === stats.discipline ? stats.seasonBest : null)
  const time = seconds(best)
  return metres && time ? metres / time : 9
}

const bestIn = (stats: WrapStats, discipline: string) =>
  seconds(stats.bests?.find((b) => b.discipline === discipline)?.mark ?? (discipline === stats.discipline ? stats.seasonBest : null))

// ---- Chapters

function opener(stats: WrapStats, race: SeasonResult): Chapter {
  const first = seconds(race.mark)
  const sb = bestIn(stats, race.discipline)
  const gain = first && sb && race.legal ? terms.behind(first, sb) : 0
  const start = terms.points
    ? `Where it all started. The first ${terms.race} of *${SEASON}*: ${terms.legs} events, one score.`
    : race.indoor
      ? 'Where it all started. Indoors, winter still in your legs.'
      : `Where it all started. The first ${terms.first} of *${SEASON}*.`
  const then =
    race.place === 1
      ? 'And you *won* it. Statement made.'
      : gain >= (terms.points ? 20 : 0.01)
        ? `Somewhere in there was *${terms.gap(gain)}* more. You'd find it.`
        : 'Not a bad way to open.'
  return {
    kind: 'opener',
    mood: race.place === 1 ? 'high' : 'calm',
    eyebrow: when(race.date, race.city),
    hero: race.mark ? terms.show(race.mark) : upper(race.discipline),
    tag: ['Season opener', race.discipline, race.place && ordinal(race.place)].filter(Boolean).join(' · ').toUpperCase(),
    story: `${start} ${then}`,
  }
}

/** First win, folded together with an indoor best run the same day */
function firstWin(stats: WrapStats, win: SeasonResult, sameDayBest: SeasonResult | null): Chapter {
  const wins = stats.wins
  const heat = isHeat(win)
  // Small heats get the honesty they deserve
  const tiny =
    win.field && win.field <= 3 ? (win.field === 2 ? `It was you and one other ${terms.people.slice(0, -1)}. ` : `${sentence(count(win.field))} ${terms.people}. `) : ''
  const honest =
    wins === 1
      ? heat
        ? `Your only win of ${SEASON}, in a heat. ${tiny}*We're counting it.*`
        : `Your only win of ${SEASON}. *Frame it.*`
      : `The first of *${wins} wins*. The first one's always the sweetest.`
  if (sameDayBest && sameDayBest !== win) {
    const later = sameDayBest.isFinal ? `in the final${sameDayBest.place ? `, ${ordinal(sameDayBest.place)}` : ''}` : 'later that day'
    return {
      kind: 'win',
      mood: 'high',
      eyebrow: when(win.date, win.city),
      hero: terms.show(sameDayBest.mark),
      tag: `${sameDayBest.indoor ? 'INDOOR' : 'SEASON'} BEST · ${heat ? 'WON YOUR HEAT' : 'FIRST WIN'}`,
      story: `${heat ? 'Won your heat' : `Won the ${terms.race}`} ${terms.points ? 'with' : 'in'} *${terms.show(win.mark)}*. ${tiny && wins === 1 ? `${tiny}*Still counts.* ` : ''}Then *${terms.show(sameDayBest.mark)}* ${later}: your ${terms.fastest} ${sameDayBest.discipline} all ${sameDayBest.indoor ? 'winter' : 'year'}.`,
    }
  }
  return {
    kind: 'win',
    mood: 'high',
    eyebrow: when(win.date, win.city),
    hero: win.mark ? terms.show(win.mark) : '1ST',
    tag: `${heat ? 'WON YOUR HEAT' : 'FIRST WIN'} · ${upper(win.discipline)}`,
    story: honest,
  }
}

function indoorBest(race: SeasonResult): Chapter {
  const where = shortCompetition(race)
  return {
    kind: 'indoor',
    mood: 'high',
    eyebrow: when(race.date, race.city),
    hero: terms.show(race.mark),
    tag: `INDOOR BEST · ${upper(race.discipline)}`,
    story: `Your ${terms.fastest} *${race.discipline}* under a roof${where ? ` at the ${where}` : ''}. Winter, handled.`,
  }
}

function championship(race: SeasonResult, madeFinal: boolean): Chapter {
  const medal = race.isFinal && race.place && race.place <= 3 ? (['Gold', 'Silver', 'Bronze'] as const)[race.place - 1] : null
  const name = race.competition ?? 'the championships'
  if (medal) {
    return {
      kind: 'champs',
      mood: 'high',
      eyebrow: when(race.date, race.city),
      hero: medal.toUpperCase(),
      tag: `${upper(race.discipline)} · ${terms.show(race.mark)}`.trim(),
      story: `*${medal}* at the ${name}. A podium, a medal, your name on the results sheet *forever*.`,
    }
  }
  if (terms.points) {
    return {
      kind: 'champs',
      mood: race.place && race.place <= 8 ? 'high' : 'calm',
      eyebrow: when(race.date, race.city),
      hero: race.place ? ordinal(race.place).toUpperCase() : terms.show(race.mark),
      tag: `CHAMPIONSHIPS · ${terms.show(race.mark)}`.toUpperCase(),
      story: `The ${name}. ${sentence(terms.legs ?? 'ten')} events against the best${race.place ? `, and *${ordinal(race.place)} overall*` : ''}. ${race.place && race.place <= 5 ? 'So close to the podium you could smell it.' : 'Two days, every event, nothing left in the tank.'}`,
    }
  }
  const final = race.isFinal
  if (!final && !madeFinal) {
    return {
      kind: 'champs',
      mood: 'low',
      eyebrow: when(race.date, race.city),
      hero: terms.show(race.mark),
      tag:
        terms.kind === 'run'
          ? `${race.place ? `${ordinal(race.place).toUpperCase()} IN THE HEAT` : 'HEATS'} · NO FINAL`
          : 'QUALIFYING · NO FINAL',
      story: `The ${name}. The big one. *${terms.show(race.mark)}* in ${terms.kind === 'run' ? 'the heats' : 'qualifying'}, and the final went on *without you*.`,
    }
  }
  return {
    kind: 'champs',
    mood: final ? 'high' : 'calm',
    eyebrow: when(race.date, race.city),
    hero: race.place ? ordinal(race.place).toUpperCase() : terms.show(race.mark),
    tag: `${final ? 'CHAMPIONSHIP FINAL' : 'CHAMPIONSHIPS'} · ${terms.show(race.mark)}`,
    story: final
      ? `The ${name}. You made the *final*. ${race.place && race.place <= 5 ? 'So close to the podium you could smell it.' : terms.kind === 'run' ? 'Eight lanes, and one of them was yours.' : 'The best in the country, and you among them.'}`
      : `The ${name}. The big stage. *${terms.show(race.mark)}* when it counted.`,
  }
}

function quietMonths(before: SeasonResult, after: SeasonResult, days: number): Chapter {
  const from = new Date(before.date).getUTCMonth()
  const to = new Date(after.date).getUTCMonth()
  const span = from === to ? MONTHS[from]! : `${MONTHS[from]!.slice(0, 3)} – ${MONTHS[to]!.slice(0, 3)}`
  return {
    kind: 'gap',
    mood: 'quiet',
    eyebrow: span.toUpperCase(),
    hero: `${days} DAYS`,
    tag: `WITHOUT A ${upper(terms.race)}`,
    story: `No ${terms.races}. No crowd. Just the track, the cold, and *the work nobody sees*. This is where seasons are made.`,
  }
}

function heartbreak(stats: WrapStats, call: NonNullable<WrapStats['closestCall']>): Chapter {
  const stake = call.isFinal && call.place === 2 ? ' *From the win.*' : call.isFinal && call.place === 4 ? ' *From the podium.*' : ''
  return {
    kind: 'heartbreak',
    mood: 'low',
    eyebrow: when(call.date, call.city),
    hero: call.margin === 0 ? (terms.points ? 'SAME SCORE' : 'SAME MARK') : terms.gap(call.margin),
    tag: `${ordinal(call.place).toUpperCase()} · BEHIND ${upper(call.ahead)}`,
    story: terms.points
      ? `The one that got away.${stake} *${terms.gap(call.margin)}* over ${terms.legs} events. ${pointsInSpace(call.margin, stats.combined)}`
      : terms.kind === 'run'
        ? `The one that got away.${stake} At your speed, ${call.margin.toFixed(2)}s is ${marginInSpace(call.margin, speedOf(stats, call.discipline))}`
        : call.margin === 0
          ? `The one that got away.${stake} The *exact same mark*, and they still went ahead on the countback. Cruel.`
          : `The one that got away.${stake} *${terms.gap(call.margin)}*: ${marginInSpace(call.margin, 1)}`,
  }
}

function bestDay(stats: WrapStats, day: NonNullable<WrapStats['bestDay']>): Chapter {
  const wind = day.wind ?? null
  const feel =
    wind !== null && wind >= 1.5
      ? 'Wind at your back, legs on fire.'
      : wind !== null && wind < 0
        ? 'Into a headwind, no less.'
        : terms.points
          ? `${sentence(terms.legs ?? 'ten')} events, two days, and everything clicked.`
          : terms.kind === 'throw'
          ? 'Everything clicked. Arm, hips, release.'
          : 'Everything clicked.'
  const coda = stats.pastSelf
    ? `See the silver ghost ${terms.ghostWhere}? That's *${stats.pastSelf.year} you*. Still *${terms.gap(stats.pastSelf.gap)}* ${terms.aheadWord}.`
    : stats.personalBests > 0
      ? `A personal best. *Nobody* has ever seen you ${terms.points ? 'score higher' : terms.kind === 'run' ? 'run faster' : `${terms.first} ${terms.better}`}.`
      : `Your ${terms.fastest} *${day.discipline}* of ${SEASON}.`
  return {
    kind: 'bestday',
    mood: 'high',
    eyebrow: when(day.date, day.city),
    hero: terms.show(day.mark),
    tag: ['Season best', windText(wind), day.place ? ordinal(day.place) : null].filter(Boolean).join(' · ').toUpperCase(),
    story: `${feel} *This* is the one. ${coda}`,
  }
}

function lowPoint(stats: WrapStats, race: SeasonResult, isLast: boolean): Chapter {
  const time = seconds(race.mark)
  const sb = bestIn(stats, race.discipline)
  const off = time && sb ? terms.behind(time, sb) : null
  const lastPlace = race.place && race.field && race.place === race.field
  const why = !time
    ? terms.points
      ? `*${race.mark ?? 'DNF'}*. ${sentence(terms.legs ?? 'ten')} events is a long way, and this one didn't make it to the end.`
      : terms.kind === 'run'
      ? `*${race.mark ?? 'DNF'}*. No time, no place, nothing to show for it.`
      : `*${race.mark ?? 'NM'}*. No mark. Every attempt a red flag.`
    : [
        off && off >= (terms.points ? 100 : terms.kind === 'run' ? 0.05 : 0.1) ? `*${terms.gap(off)}* off your best` : null,
        race.wind !== null && race.wind < -0.5 ? 'into a headwind' : null,
        lastPlace ? (terms.points ? '*last* in the standings' : terms.kind === 'run' ? '*last* across the line' : '*last* in the field') : null,
      ]
        .filter(Boolean)
        .join(', ')
  const ending = isLast ? "And that's how the season ended. Some years don't finish on a high." : 'Everyone has one of these. *Not everyone gets back up.*'
  return {
    kind: 'low',
    mood: 'low',
    eyebrow: when(race.date, race.city),
    hero: race.mark ? terms.show(race.mark) : terms.kind === 'run' ? 'DNF' : 'NM',
    tag: [race.place ? `${ordinal(race.place)}${race.field ? ` of ${race.field}` : ''}` : null, windText(race.wind), race.discipline]
      .filter(Boolean)
      .join(' · ')
      .toUpperCase(),
    story: `The low point. ${sentence(why || 'Just not your day')}. ${ending}`,
  }
}

function curveChapter(stats: WrapStats, curve: SeasonCurve): Chapter {
  const points = curve.points
  const bestPoint = points[curve.best]!
  const last = points[points.length - 1]!
  const first = points[0]!
  const month = (date: string) => MONTHS[new Date(date).getUTCMonth()]
  const worseBy = (a: number, b: number) => terms.behind(a, b)
  const shape =
    curve.best === points.length - 1
      ? `${terms.points ? 'Higher and higher' : terms.kind === 'run' ? 'Faster and faster' : terms.better === 'higher' ? 'Higher and higher' : 'Further and further'}. *Peaking right on time.*`
      : worseBy(last.value, bestPoint.value) > (terms.points ? 150 : terms.kind === 'run' ? 0.08 : 0.3)
        ? `Up to *${bestPoint.mark}* in ${month(bestPoint.date)}, then the tank ran dry.`
        : worseBy(first.value, bestPoint.value) >= (terms.points ? 200 : terms.kind === 'run' ? 0.1 : 0.4)
          ? `From *${first.mark}* to *${bestPoint.mark}*. Ups, downs, and up again.`
          : `Ups, downs, and *${bestPoint.mark}* at the top.`
  // The total is the guess before the card pack: the race keeps it to itself
  const secret = hasGuess(stats)
  if (terms.kind !== 'run') {
    const metres = secret ? null : stats.totalDistance
    const verb = terms.kind === 'jump' ? 'jumped' : 'thrown'
    return {
      kind: 'curve',
      mood: 'calm',
      eyebrow: `YOUR SEASON · ${points.length} ${upper(terms.races)}`,
      hero: '',
      tag: metres ? `${Math.round(metres)} M ${upper(verb)}, ALL YEAR` : 'THE SEASON IN ONE LINE',
      story: `${shape}${metres ? ` Every mark added up: *${Math.round(metres)} metres* ${verb}.` : ''}`,
      curve,
    }
  }
  const total = secret ? null : stats.secondsRaced
  return {
    kind: 'curve',
    mood: 'calm',
    eyebrow: `YOUR ${upper(curve.discipline)} SEASON · ${points.length} ${upper(terms.races)}`,
    hero: '',
    tag: total ? `${total.toFixed(1)} SECONDS OF RACING, ALL YEAR` : 'THE SEASON IN ONE LINE',
    story: `${shape}${total ? ` Every race back to back: *${total.toFixed(1)} seconds*. A whole year of training for that.` : ''}`,
    curve,
  }
}

function secondsChapter(stats: WrapStats): Chapter {
  if (terms.kind !== 'run') {
    const metres = Math.round(stats.totalDistance ?? 0)
    const verb = terms.kind === 'jump' ? 'jumped' : 'thrown'
    return {
      kind: 'seconds',
      mood: 'calm',
      eyebrow: 'THE WHOLE SEASON',
      hero: `${metres} M`,
      tag: `${upper(verb)}, EVERY MARK ADDED UP`,
      story: `Every mark of ${SEASON}, end to end: *${metres} metres* ${verb}. ${metres > 400 ? 'That’s more than a lap of the track.' : 'Nearly a lap of the track.'}`,
    }
  }
  const total = stats.secondsRaced ?? 0
  const human =
    total < 60 ? 'Less than a minute' : total < 120 ? `About ${Math.round(total / 30) / 2} minutes` : `About ${Math.round(total / 60)} minutes`
  return {
    kind: 'seconds',
    mood: 'calm',
    eyebrow: 'THE WHOLE SEASON',
    hero: `${total.toFixed(1)}s`,
    tag: 'EVERY RACE, ADDED UP',
    story: `Every race of ${SEASON}, back to back: *${total.toFixed(1)} seconds*. ${human} of racing for a whole year of training.`,
  }
}

/** Points as something a decathlete can feel: centimetres in their long jump, seconds in their last run */
function pointsInSpace(margin: number, combined: CombinedSeason | null | undefined) {
  const jump = combined?.rates.jump
  const final = combined?.rates.final
  const cm = jump?.points ? Math.max(1, Math.round(margin / jump.points)) : null
  const secs = final?.points ? margin / final.points : null
  const run = secs !== null && final ? `${secs < 1 ? 'under a second' : `*${secs < 10 ? secs.toFixed(1) : Math.round(secs)} seconds*`} in your ${final.event}` : null
  const leap = cm !== null ? `*${cm} cm* in your long jump` : null
  if (leap && run) return `That's ${leap}. Or ${run}.`
  if (leap || run) return `That's ${leap ?? run}.`
  return 'One better attempt, anywhere in there.'
}

/** The ten events in one gate: the one that carries you, and the one that costs you */
function legsChapter(combined: CombinedSeason): Chapter | null {
  const scored = combined.legBests.filter((leg) => leg.points !== null)
  if (scored.length < 3) return null
  const best = [...scored].sort((a, b) => b.points! - a.points!)[0]!
  const weak = [...scored].sort((a, b) => a.points! - b.points!)[0]!
  const final = combined.order[combined.order.length - 1]
  const best1000 = best.points! >= 1000 ? ' Four figures from *one event*.' : ''
  return {
    kind: 'legs',
    mood: 'high',
    eyebrow: `YOUR ${upper(terms.legs ?? 'ten')} EVENTS · THE BEST OF EACH`,
    hero: upper(best.event),
    tag: `${best.mark} · ${best.points} PTS · YOUR BEST EVENT`,
    story: `Your best of the ${terms.legs}: *${best.event}, ${best.mark}*. ${points(best.points)} points.${best1000} The one that hurts: *${weak.event}*, ${weak.points}. ${weak.event === final ? 'The last one, on empty legs.' : 'Everyone has one.'}`,
  }
}

/** The whole season in a combined event: every leg added up */
function combinedSeasonChapter(stats: WrapStats, combined: CombinedSeason): Chapter {
  const n = stats.races
  return {
    kind: 'seconds',
    mood: 'calm',
    eyebrow: 'THE WHOLE SEASON',
    hero: `${combined.events} EVENTS`,
    tag: `${n} ${upper(n === 1 ? terms.race : terms.races)} · ${points(combined.totalPoints)} PTS`,
    story: `${sentence(count(n))} ${n === 1 ? terms.race : terms.races}: *${combined.events} events* in *${combined.days} days*. Every point added up: *${points(combined.totalPoints)}*. Sprinters do one thing. You do *all of it*.`,
  }
}

function nemesisChapter(nemesis: NonNullable<WrapStats['nemesis']>): Chapter {
  const name = firstName(nemesis.name)
  const races = nemesis.races ?? nemesis.beatYou + nemesis.youBeat
  const record =
    nemesis.youBeat === 0
      ? `*${name}* beat you all ${count(races)} times.`
      : `*${name}* won ${count(nemesis.beatYou)} of your ${count(races)} ${terms.races}. You took ${count(nemesis.youBeat)}.`
  const losses = (nemesis.gaps ?? []).filter((gap) => gap > 0)
  const closest = losses.length ? ` Closest you got: *${terms.gap(Math.min(...losses))}*.` : ''
  return {
    kind: 'nemesis',
    mood: 'calm',
    eyebrow: 'ONE LAST THING · YOUR NEMESIS',
    hero: `${nemesis.beatYou}–${nemesis.youBeat}`,
    tag: upper(nemesis.name),
    story: `${record}${closest} ${terms.finale}`,
  }
}

function field(stats: WrapStats): Chapter {
  return {
    kind: 'field',
    mood: 'calm',
    eyebrow: 'ONE LAST THING · YOU VS THE FIELD',
    hero: String(stats.opponents),
    tag: 'OPPONENTS FACED',
    story: `You beat *${stats.beatenAtLeastOnce ?? 0}* of them at least once, and nobody beat you twice. Last one standing: your *SB ${terms.show(stats.seasonBest)}*. ${terms.points ? 'Hit the board.' : terms.kind === 'run' ? 'Dip at the line.' : terms.kind === 'jump' ? 'Hit the board.' : 'Nail the release.'}`,
  }
}

// ---- Picking the story

/** The main event's season as points: needs a few timed races to be a line */
export function seasonCurve(stats: WrapStats): SeasonCurve | null {
  const races = (stats.results ?? []).filter((r) => r.discipline === stats.discipline && seconds(r.mark) !== null)
  if (races.length < 4) return null
  const points = races.map((r) => ({ date: r.date, value: seconds(r.mark)!, mark: r.mark! }))
  let best = 0
  let worst = 0
  points.forEach((p, i) => {
    if (terms.behind(p.value, points[best]!.value) < 0) best = i
    if (terms.behind(p.value, points[worst]!.value) >= 0) worst = i
  })
  return { discipline: stats.discipline, points, best, worst, higherIsBetter: terms.kind !== 'run' || Boolean(terms.points) }
}

/** The worst race of the year: a DNF/DQ, or the slowest run in the main event (last place counts extra) */
function pickLow(stats: WrapStats, results: SeasonResult[]) {
  const failed = results.find((r) => r.discipline === stats.discipline && !seconds(r.mark) && r.mark)
  if (failed) return failed
  const sb = bestIn(stats, stats.discipline)
  // A win is never the low point, however slow
  const timed = results.filter((r) => r.discipline === stats.discipline && seconds(r.mark) && r.legal && r.place !== 1)
  if (!sb || timed.length < 3) return null
  const lastBonus = terms.points ? 60 : terms.kind === 'run' ? 0.1 : 0.3
  const score = (r: SeasonResult) => terms.behind(seconds(r.mark)!, sb) + (r.place && r.field && r.place === r.field ? lastBonus : 0)
  const worst = [...timed].sort((a, b) => score(b) - score(a))[0]!
  return score(worst) >= (terms.points ? 100 : terms.kind === 'run' ? 0.08 : 0.25) ? worst : null
}

/** Chapters that fit on the straight: gates need ~10.5m of track each */
export const chaptersFor = (distance: number) => Math.max(3, Math.min(8, Math.floor((0.76 * distance) / 10.5) + 1))

export function buildStory(stats: WrapStats, maxChapters = 8, kind: EventKind = 'run'): Chapter[] {
  terms = termsFor(kind, stats.discipline)
  const results = stats.results ?? []
  const first = results[0]
  const best = stats.bestDay
  const used = new Set<string>()
  const pool: Array<{ date: string; priority: number; chapter: Chapter }> = []
  const add = (date: string, priority: number, chapter: Chapter) => {
    pool.push({ date, priority, chapter })
    used.add(dayOf(date))
  }

  if (best) add(best.date, 10, bestDay(stats, best))
  if (stats.closestCall && !used.has(dayOf(stats.closestCall.date))) add(stats.closestCall.date, 9, heartbreak(stats, stats.closestCall))
  const low = pickLow(stats, results)
  if (low && !used.has(dayOf(low.date))) add(low.date, 9, lowPoint(stats, low, low === results[results.length - 1]))

  const indoors = results.filter((r) => r.indoor && r.legal && seconds(r.mark))
  const indoorTop = indoors
    .filter((r) => r.discipline === indoors[0]?.discipline)
    .sort((a, b) => terms.behind(seconds(a.mark)!, seconds(b.mark)!))[0]
  const win = results.find((r) => r.place === 1)
  if (win && !used.has(dayOf(win.date))) {
    const sameDay = indoorTop && dayOf(indoorTop.date) === dayOf(win.date) ? indoorTop : null
    add(win.date, 8, firstWin(stats, win, sameDay))
  }

  // A championship: a medal, a final, or the heats that ended it
  const champs = results
    .filter((r) => isChampionship(r) && !used.has(dayOf(r.date)))
    .sort((a, b) => Number(b.isFinal) - Number(a.isFinal) || (a.place ?? 99) - (b.place ?? 99))[0]
  if (champs) {
    const madeFinal = results.some((r) => r.competition === champs.competition && r.discipline === champs.discipline && r.isFinal)
    add(champs.date, 7, championship(champs, madeFinal))
  }
  if (indoorTop && !used.has(dayOf(indoorTop.date))) add(indoorTop.date, 4, indoorBest(indoorTop))

  // The longest stretch without racing, when it's long enough to feel
  let gap: { before: SeasonResult; after: SeasonResult; days: number } | null = null
  for (let i = 1; i < results.length; i++) {
    const days = Math.round((Date.parse(results[i]!.date) - Date.parse(results[i - 1]!.date)) / 86400000)
    if (!gap || days > gap.days) gap = { before: results[i - 1]!, after: results[i]!, days }
  }
  if (gap && gap.days >= 35) {
    const middle = new Date((Date.parse(gap.before.date) + Date.parse(gap.after.date)) / 2).toISOString()
    add(middle, 6, quietMonths(gap.before, gap.after, gap.days))
  }

  if (first && !used.has(dayOf(first.date))) add(first.date, 5, opener(stats, first))
  // Combined events: the best of each event, told on the day of the best one
  const legs = stats.combined ? legsChapter(stats.combined) : null
  if (legs) pool.push({ date: `${stats.combined!.best.date.slice(0, 10)}T23:59:59Z`, priority: 9, chapter: legs })

  // Keep the strongest moments, then tell them in calendar order
  const room = maxChapters - 2
  const picked = [...pool].sort((a, b) => b.priority - a.priority).slice(0, Math.max(1, room))
  picked.sort((a, b) => a.date.localeCompare(b.date) || b.priority - a.priority)

  const curve = seasonCurve(stats)
  const chapters = picked.map((p) => p.chapter)
  if (curve) chapters.push(curveChapter(stats, curve))
  else if (stats.combined && stats.combined.events > 0) chapters.push(combinedSeasonChapter(stats, stats.combined))
  else if (!hasGuess(stats) && (kind === 'run' ? stats.secondsRaced : stats.totalDistance)) chapters.push(secondsChapter(stats))
  chapters.push(stats.nemesis ? nemesisChapter(stats.nemesis) : field(stats))
  return chapters.map((chapter) => ({ ...chapter, story: sentence(chapter.story.replace(/\s+/g, ' ').trim()) }))
}

/** Caption text split into plain and highlighted runs */
export function storyRuns(story: string) {
  return story
    .split(/(\*[^*]+\*)/)
    .filter(Boolean)
    .map((part) => (part.startsWith('*') ? { text: part.slice(1, -1), hi: true } : { text: part, hi: false }))
}

/** How long a stop holds: enough to read the caption at a relaxed pace */
export const readingMs = (story: string) => Math.min(13000, Math.max(6000, 3000 + story.split(/\s+/).length * 420))
