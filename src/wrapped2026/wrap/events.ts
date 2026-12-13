import type { HurdleSpec } from '../intro/scenes/race'
import { seniorEvent } from './support'

/*
 * Every event the wrap can stage, keyed by the short discipline label the wrap API returns.
 * Runs reuse the race engine (straight or full lap, with or without hurdles); the jump and the
 * throw have scenes of their own (the high jump shares the vault's bar, the shot and the hammer the discus's circle). Keep `PLAYABLE_DISCIPLINES` in support.ts and PLAYABLE in
 * api/_lib/wrap.js in step with this list.
 */

export type EventKind = 'run' | 'jump' | 'throw'

/** Which scene stages a jump or a throw */
export type FieldStyle = 'longJump' | 'tripleJump' | 'highJump' | 'vault' | 'javelin' | 'discus' | 'shot' | 'hammer'

/** The steeplechase: barriers every lap, one of them the water jump */
export interface SteepleSpec {
  /** Barrier height, metres */
  height: number
}

export interface WrapEvent {
  /** Short label, as the API returns it: "100m", "400mH", "Long Jump" */
  key: string
  kind: EventKind
  /** Jumps and throws: which scene stages it */
  style?: FieldStyle
  /** The title card: "400MH", "LONG JUMP" */
  title: string
  /** Metres run (runs), the run-up (field), the walk to the circle (discus) */
  distance: number
  bend?: boolean
  hurdles?: HurdleSpec
  steeple?: SteepleSpec
  /** Seconds of race time from the gun (or the first stride) to the line, the board or the release */
  runTime: number
  /** A combined event: the season told in points */
  combined?: { name: string }
  /**
   * A combined event's medley: this run (out of the blocks, then a flight of hurdles) cuts to the runway
   * for this jump, which ends it
   */
  medley?: WrapEvent
}

/** Past one lap: the early laps fly by, the last one's run for real (see the race scene) */
export const isDistance = (event: Pick<WrapEvent, 'kind' | 'distance'>) => event.kind === 'run' && event.distance > 400

/**
 * Metres in a running event's label: "800m" → 800, "10,000m" → 10000, "One Mile" → 1609, "60mH" → 60.
 * Null when there's no distance in it.
 */
export function metresOf(label: string | null | undefined) {
  const name = String(label ?? '')
  if (/mile/i.test(name)) return /two|2/i.test(name) ? 3219 : 1609
  const match = /^(\d{1,3}(?:,\d{3})+|\d+)/.exec(name.trim())
  return match ? Number(match[1]!.replace(/,/g, '')) : null
}

/** A distance race: compressed so the last lap is about six seconds, and the laps before it fly */
function distanceRace(key: string, title: string, distance: number, runTime: number, steeple?: SteepleSpec): WrapEvent {
  return { key, kind: 'run', title, distance, bend: true, runTime, ...(steeple ? { steeple } : {}) }
}

/**
 * A combined event plays as a medley of it: the gun and the sprint, a flight of hurdles in the second
 * half of the straight, then a cut to the long jump runway, where the take-off ends it
 */
function combinedMedley(key: string, title: string, women: boolean): WrapEvent {
  return {
    key,
    kind: 'run',
    title,
    distance: 100,
    hurdles: women ? { count: 5, first: 42, spacing: 8.5, height: 0.838 } : { count: 5, first: 42, spacing: 9.14, height: 1.067 },
    runTime: 3.9,
    combined: { name: key },
    medley: { key: 'Long Jump', kind: 'jump', style: 'longJump', title: 'LONG JUMP', distance: 48, runTime: 3.2 },
  }
}

const hurdles = (count: number, first: number, spacing: number, height: number): HurdleSpec => ({ count, first, spacing, height })

export function eventFor(discipline: string, sex: 'M' | 'W' | null | undefined): WrapEvent | null {
  const women = sex === 'W'
  // Youth and junior events play as the senior one ("Shot Put (5kg)", "110mH (91.4cm)")
  switch (seniorEvent(discipline)) {
    // The indoor short sprints run on the 60m's straight
    case '50m':
      return { key: '50m', kind: 'run', title: '50M', distance: 50, runTime: 2.8 }
    case '55m':
      return { key: '55m', kind: 'run', title: '55M', distance: 55, runTime: 2.9 }
    case '60m':
      return { key: '60m', kind: 'run', title: '60M', distance: 60, runTime: 3.0 }
    case '100m':
      return { key: '100m', kind: 'run', title: '100M', distance: 100, runTime: 3.4 }
    case '200m':
      return { key: '200m', kind: 'run', title: '200M', distance: 200, bend: true, runTime: 4.8 }
    case '150m':
      // Off a staggered start on the bend, into the home straight
      return { key: '150m', kind: 'run', title: '150M', distance: 150, bend: true, runTime: 4.2 }
    case '300m':
      return { key: '300m', kind: 'run', title: '300M', distance: 300, bend: true, runTime: 6.2 }
    case '400m':
      return { key: '400m', kind: 'run', title: '400M', distance: 400, bend: true, runTime: 7.2 }
    case '60mH':
      return {
        key: '60mH',
        kind: 'run',
        title: '60MH',
        distance: 60,
        hurdles: women ? hurdles(5, 13, 8.5, 0.838) : hurdles(5, 13.72, 9.14, 1.067),
        runTime: 3.2,
      }
    case '55mH':
      return {
        key: '55mH',
        kind: 'run',
        title: '55MH',
        distance: 55,
        hurdles: women ? hurdles(5, 13, 8.5, 0.838) : hurdles(5, 13.72, 9.14, 1.067),
        runTime: 3.0,
      }
    case '100mH':
      return { key: '100mH', kind: 'run', title: '100MH', distance: 100, hurdles: hurdles(10, 13, 8.5, 0.838), runTime: 3.8 }
    case '110mH':
      return { key: '110mH', kind: 'run', title: '110MH', distance: 110, hurdles: hurdles(10, 13.72, 9.14, 1.067), runTime: 4.0 }
    case '400mH':
      return {
        key: '400mH',
        kind: 'run',
        title: '400MH',
        distance: 400,
        bend: true,
        hurdles: hurdles(10, 45, 35, women ? 0.762 : 0.914),
        runTime: 7.6,
      }
    case 'Long Jump':
      return { key: 'Long Jump', kind: 'jump', style: 'longJump', title: 'LONG JUMP', distance: 48, runTime: 3.2 }
    case 'Triple Jump':
      // The long jump's runway, with the board far back: hop, step and jump come after the one tap
      return { key: 'Triple Jump', kind: 'jump', style: 'tripleJump', title: 'TRIPLE JUMP', distance: 48, runTime: 3.2 }
    case '300mH':
      // The 400m hurdles' last seven flights: 50m to the first, 35m between
      return {
        key: '300mH',
        kind: 'run',
        title: '300MH',
        distance: 300,
        bend: true,
        hurdles: hurdles(7, 50, 35, women ? 0.762 : 0.914),
        runTime: 6.6,
      }
    case '500m':
      return distanceRace('500m', '500M', 500, 7.8)
    case '600m':
      return distanceRace('600m', '600M', 600, 8.0)
    case '800m':
      return distanceRace('800m', '800M', 800, 8.6)
    case '1000m':
      return distanceRace('1000m', '1000M', 1000, 9.2)
    case '1500m':
      return distanceRace('1500m', '1500M', 1500, 10.0)
    case 'One Mile':
    case 'Mile':
      return distanceRace('Mile', 'THE MILE', 1609, 10.0)
    case 'Two Miles':
    case '2 Miles':
      return distanceRace('Two Miles', 'TWO MILES', 3219, 11.2)
    case '2000m':
      return distanceRace('2000m', '2000M', 2000, 10.4)
    case '3000m':
      return distanceRace('3000m', '3000M', 3000, 11.0)
    case '5000m':
      return distanceRace('5000m', '5000M', 5000, 12.0)
    case '10,000m':
    case '10000m':
      return distanceRace('10,000m', '10,000M', 10000, 13.0)
    case '3000m Steeplechase':
      return distanceRace('3000m Steeplechase', 'STEEPLE', 3000, 12.0, { height: women ? 0.762 : 0.914 })
    case '2000m Steeplechase':
      return distanceRace('2000m Steeplechase', 'STEEPLE', 2000, 11.4, { height: women ? 0.762 : 0.914 })
    case 'High Jump':
      // The run-up (longer than a real one, for the story stops), the takeoff a stride from the bar,
      // then the flop over it
      return { key: 'High Jump', kind: 'jump', style: 'highJump', title: 'HIGH JUMP', distance: 40, runTime: 3.1 }
    case 'Pole Vault':
      return { key: 'Pole Vault', kind: 'jump', style: 'vault', title: 'POLE VAULT', distance: 44, runTime: 3.3 }
    case 'Javelin Throw':
      return { key: 'Javelin Throw', kind: 'throw', style: 'javelin', title: 'JAVELIN', distance: 34, runTime: 3.0 }
    case 'Discus Throw':
      // A few steps into the circle, the turn to face the back, the wind-up, then a slow turn and a half
      // with a story stop at each stage of it
      return { key: 'Discus Throw', kind: 'throw', style: 'discus', title: 'DISCUS', distance: 5, runTime: 7.3 }
    case 'Shot Put':
      // The discus's walk in and spin, in a smaller circle, the shot at the neck
      return { key: 'Shot Put', kind: 'throw', style: 'shot', title: 'SHOT PUT', distance: 5, runTime: 7.3 }
    // Combined events race their last leg: the decathlon's 1500m, the heptathlon's 800m (indoors, the men's 1000m)
    case 'Decathlon':
      return combinedMedley('Decathlon', 'DECATHLON', women)
    case 'Heptathlon':
      return combinedMedley('Heptathlon', 'HEPTATHLON', women)
    case 'Pentathlon':
      return combinedMedley('Pentathlon', 'PENTATHLON', women)
    case 'Octathlon':
      return combinedMedley('Octathlon', 'OCTATHLON', women)
    case 'Hammer Throw':
      // The same walk in and spin, the hammer swinging round in front of you
      return { key: 'Hammer Throw', kind: 'throw', style: 'hammer', title: 'HAMMER', distance: 5, runTime: 7.3 }
    default:
      return null
  }
}

/** Clears a bar rather than reaching a distance */
export const isHeight = (style: FieldStyle | null | undefined) => style === 'vault' || style === 'highJump'
/** Spins in a circle: the discus, the shot, the hammer */
export const isCircle = (style: FieldStyle | null | undefined) => style === 'discus' || style === 'shot' || style === 'hammer'

/** A mark to stage when the season best can't be read */
export function fallbackMark(style: FieldStyle | null | undefined, kind: EventKind) {
  switch (style) {
    case 'vault':
      return 4.5
    case 'highJump':
      return 1.9
    case 'tripleJump':
      return 13.5
    case 'shot':
      return 14
    default:
      return kind === 'jump' ? 6.5 : 55
  }
}

/** The field style of a discipline, from its name ("Pole Vault", "Discus Throw") */
export function fieldStyleOf(discipline: string | null | undefined): FieldStyle | null {
  const name = (discipline ?? '').toLowerCase()
  if (name.includes('vault')) return 'vault'
  if (name.includes('discus')) return 'discus'
  if (name.includes('shot')) return 'shot'
  if (name.includes('hammer')) return 'hammer'
  if (name.includes('javelin') || name.includes('throw')) return 'javelin'
  if (name.includes('high')) return 'highJump'
  if (name.includes('triple')) return 'tripleJump'
  if (name.includes('jump')) return 'longJump'
  return null
}

/**
 * Everything that differs between the field events: the words on screen and how a tap's timing
 * turns into a mark. Errors are in seconds of scene time from the decisive moment (T.cross).
 */
export interface FieldRules {
  /** The prompt at the moment: "Jump!" */
  cue: string
  /** Before the first tap */
  start: string
  /** Under it: what the second tap does */
  note: string
  /** The two calls before you go */
  calls: [string, string]
  /** The share card's name for the moment: "Takeoff" */
  moment: string
  /** "takeoff": "Perfect takeoff" */
  word: string
  /** No tap at all */
  none: string
  /** Too late: a foul (or, in the vault, the bar comes down) */
  late: string
  /** Too early */
  early: string
  /** Mark gained for a perfect and a good tap, your rival's edge over your SB, and what an early tap costs */
  scale: { perfect: number; good: number; edge: number; rate: number; max: number }
  /** Where a foul still lands, as a fraction of the SB (the vault: the bar you knocked) */
  foulMark: number
  /** Marks go up in steps (bars in the vault) */
  step?: number
  /** The onboarding's one rule */
  rule: { title: [string, string]; text: string; warn: string; moment: string }
  /** Story and card words */
  better: string
  best: string
  people: string
  verb: string
  finale: string
  /** Where it happens: "on the runway", "in the circle" */
  where: string
  /** "Nobody has ever seen you jump higher": jump, vault, throw */
  first: string
}

const RUNWAY: [string, string] = ['On the runway', 'Ready']

export const FIELD_RULES: Record<FieldStyle, FieldRules> = {
  longJump: {
    cue: 'Jump!',
    start: 'Tap to start your run-up',
    note: 'Then tap again right on the board',
    calls: RUNWAY,
    moment: 'Takeoff',
    word: 'takeoff',
    none: 'No jump',
    late: 'Over the board',
    early: 'Took off early',
    scale: { perfect: 0.06, good: 0.04, edge: 0.03, rate: 3, max: 0.8 },
    foulMark: 0.92,
    rule: {
      title: ['Tap to', 'run, then jump'],
      text: 'One tap starts your run-up. The run-up runs itself. Tap again right on the board.',
      warn: 'Too late and you’re over the board: red flag.',
      moment: 'take off',
    },
    better: 'further',
    best: 'longest',
    people: 'jumpers',
    verb: 'JUMPED',
    finale: 'Rematch on the runway. *Hit the board.*',
    where: 'on the runway',
    first: 'jump',
  },
  tripleJump: {
    cue: 'Jump!',
    start: 'Tap to start your run-up',
    note: 'Then tap again right on the board',
    calls: RUNWAY,
    moment: 'Takeoff',
    word: 'takeoff',
    none: 'No jump',
    late: 'Over the board',
    early: 'Took off early',
    scale: { perfect: 0.1, good: 0.06, edge: 0.05, rate: 5, max: 1.4 },
    foulMark: 0.92,
    rule: {
      title: ['Tap to', 'run, then jump'],
      text: 'One tap starts your run-up. The run-up runs itself. Tap again right on the board. Hop, step and jump do the rest.',
      warn: 'Too late and you’re over the board: red flag.',
      moment: 'take off',
    },
    better: 'further',
    best: 'longest',
    people: 'jumpers',
    verb: 'JUMPED',
    finale: 'Rematch on the runway. *Hit the board.*',
    where: 'on the runway',
    first: 'jump',
  },
  highJump: {
    cue: 'Jump!',
    start: 'Tap to start your run-up',
    note: 'Then tap again to take off at the bar',
    calls: ['On the apron', 'Ready'],
    moment: 'Takeoff',
    word: 'takeoff',
    none: 'No jump',
    late: 'Took off late',
    early: 'Took off early',
    scale: { perfect: 0.04, good: 0.02, edge: 0.02, rate: 0.6, max: 0.2 },
    foulMark: 1,
    step: 0.01,
    rule: {
      title: ['Tap to', 'run, then jump'],
      text: 'One tap starts your run-up. The run-up runs itself. Tap again to take off at the bar.',
      warn: 'Too late and the bar comes down.',
      moment: 'take off',
    },
    better: 'higher',
    best: 'highest',
    people: 'jumpers',
    verb: 'CLEARED',
    finale: 'Rematch at the bar. *Time your takeoff.*',
    where: 'at the bar',
    first: 'jump',
  },
  vault: {
    cue: 'Plant!',
    start: 'Tap to start your run-up',
    note: 'Then tap again to plant the pole in the box',
    calls: RUNWAY,
    moment: 'Plant',
    word: 'plant',
    none: 'No vault',
    late: 'Planted late',
    early: 'Planted early',
    scale: { perfect: 0.1, good: 0.05, edge: 0.03, rate: 1.6, max: 0.6 },
    foulMark: 1,
    step: 0.05,
    rule: {
      title: ['Tap to', 'run, then vault'],
      text: 'One tap starts your run-up. The run-up runs itself. Tap again as the pole hits the box.',
      warn: 'Too late and the bar comes down.',
      moment: 'plant',
    },
    better: 'higher',
    best: 'highest',
    people: 'vaulters',
    verb: 'CLEARED',
    finale: 'Rematch at the box. *Plant it.*',
    where: 'at the box',
    first: 'vault',
  },
  javelin: {
    cue: 'Throw!',
    start: 'Tap to start your run-up',
    note: 'Then tap again to release at the line',
    calls: RUNWAY,
    moment: 'Release',
    word: 'release',
    none: 'No throw',
    late: 'Over the line',
    early: 'Released early',
    scale: { perfect: 0.8, good: 0.5, edge: 0.3, rate: 40, max: 15 },
    foulMark: 0.88,
    rule: {
      title: ['Tap to', 'run, then throw'],
      text: 'One tap starts your run-up. The run-up runs itself. Tap again to release at the line.',
      warn: 'Too late and you’re over the line: red flag.',
      moment: 'let it fly',
    },
    better: 'further',
    best: 'farthest',
    people: 'throwers',
    verb: 'THROWN',
    finale: 'Rematch on the runway. *Nail the release.*',
    where: 'on the runway',
    first: 'throw',
  },
  discus: {
    cue: 'Throw!',
    start: 'Tap to step into the circle',
    note: 'Then tap again as you spin round to face the field',
    calls: ['In the circle', 'Ready'],
    moment: 'Release',
    word: 'release',
    none: 'No throw',
    late: 'Out of the sector',
    early: 'Released early',
    scale: { perfect: 1.2, good: 0.7, edge: 0.4, rate: 30, max: 10 },
    foulMark: 0.88,
    rule: {
      title: ['Tap to', 'spin, then throw'],
      text: 'One tap and you step into the circle. You spin by yourself. Tap again as you come round to face the field.',
      warn: 'Too late and it flies out of the sector: red flag.',
      moment: 'let it fly',
    },
    better: 'further',
    best: 'farthest',
    people: 'throwers',
    verb: 'THROWN',
    finale: 'Rematch in the circle. *Nail the release.*',
    where: 'in the circle',
    first: 'throw',
  },
  shot: {
    cue: 'Put!',
    start: 'Tap to step into the circle',
    note: 'Then tap again as you spin round to face the field',
    calls: ['In the circle', 'Ready'],
    moment: 'Release',
    word: 'release',
    none: 'No put',
    late: 'Out of the sector',
    early: 'Released early',
    scale: { perfect: 0.35, good: 0.2, edge: 0.15, rate: 8, max: 2.5 },
    foulMark: 0.88,
    rule: {
      title: ['Tap to', 'spin, then put'],
      text: 'One tap and you step into the circle. You spin by yourself. Tap again as you come round to face the field.',
      warn: 'Too late and it lands out of the sector: red flag.',
      moment: 'let it go',
    },
    better: 'further',
    best: 'farthest',
    people: 'throwers',
    verb: 'PUT',
    finale: 'Rematch in the circle. *Nail the release.*',
    where: 'in the circle',
    first: 'throw',
  },
  hammer: {
    cue: 'Throw!',
    start: 'Tap to step into the circle',
    note: 'Then tap again as you spin round to face the field',
    calls: ['In the circle', 'Ready'],
    moment: 'Release',
    word: 'release',
    none: 'No throw',
    late: 'Into the cage',
    early: 'Released early',
    scale: { perfect: 1.2, good: 0.7, edge: 0.4, rate: 30, max: 10 },
    foulMark: 0.88,
    rule: {
      title: ['Tap to', 'spin, then throw'],
      text: 'One tap and you step into the circle. The hammer swings, you spin by yourself. Tap again as you come round to face the field.',
      warn: 'Too late and it flies out of the sector: red flag.',
      moment: 'let it fly',
    },
    better: 'further',
    best: 'farthest',
    people: 'throwers',
    verb: 'THROWN',
    finale: 'Rematch in the circle. *Nail the release.*',
    where: 'in the circle',
    first: 'throw',
  },
}

/** The rules for a field discipline by name, falling back on its kind */
export function fieldRulesFor(discipline: string | null | undefined, kind: EventKind): FieldRules {
  return FIELD_RULES[fieldStyleOf(discipline) ?? (kind === 'jump' ? 'longJump' : 'javelin')]
}

/** What the player does at the decisive moment, for prompts and results */
export function actionFor(event: WrapEvent) {
  if (event.kind === 'run' || !event.style) return { cue: 'Dip!', start: 'Tap when the gun fires', note: 'Tap anywhere · too early is a false start' }
  const rules = FIELD_RULES[event.style]
  return { cue: rules.cue, start: rules.start, note: rules.note }
}
