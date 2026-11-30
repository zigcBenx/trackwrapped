import type { HurdleSpec } from '../intro/scenes/race'

/*
 * Every event the wrap can stage, keyed by the short discipline label the wrap API returns.
 * Runs reuse the race engine (straight or full lap, with or without hurdles); the jump and the
 * throw have scenes of their own. Keep `PLAYABLE_DISCIPLINES` in support.ts and PLAYABLE in
 * api/_lib/wrap.js in step with this list.
 */

export type EventKind = 'run' | 'jump' | 'throw'

export interface WrapEvent {
  /** Short label, as the API returns it: "100m", "400mH", "Long Jump" */
  key: string
  kind: EventKind
  /** The title card: "400MH", "LONG JUMP" */
  title: string
  /** Metres run (runs), the run-up (field) */
  distance: number
  bend?: boolean
  hurdles?: HurdleSpec
  /** Seconds of race time from the gun (or the first stride) to the line, the board or the release */
  runTime: number
}

const hurdles = (count: number, first: number, spacing: number, height: number): HurdleSpec => ({ count, first, spacing, height })

export function eventFor(discipline: string, sex: 'M' | 'W' | null | undefined): WrapEvent | null {
  const women = sex === 'W'
  switch (discipline) {
    case '60m':
      return { key: '60m', kind: 'run', title: '60M', distance: 60, runTime: 3.0 }
    case '100m':
      return { key: '100m', kind: 'run', title: '100M', distance: 100, runTime: 3.4 }
    case '200m':
      return { key: '200m', kind: 'run', title: '200M', distance: 200, bend: true, runTime: 4.8 }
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
      return { key: 'Long Jump', kind: 'jump', title: 'LONG JUMP', distance: 48, runTime: 3.2 }
    case 'Javelin Throw':
      return { key: 'Javelin Throw', kind: 'throw', title: 'JAVELIN', distance: 34, runTime: 3.0 }
    default:
      return null
  }
}

/** What the player does at the decisive moment, for prompts and results */
export const ACTION = {
  run: { cue: 'Dip!', start: 'Tap when the gun fires', skill: 'dip' },
  jump: { cue: 'Jump!', start: 'Tap to start your run-up', skill: 'takeoff' },
  throw: { cue: 'Throw!', start: 'Tap to start your run-up', skill: 'release' },
} as const
