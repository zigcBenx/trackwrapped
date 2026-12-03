import { SEASON } from '../config/season'
import { fieldStyleOf } from './events'
import type { WrapStats } from './stats'

/*
 * One quick guess before the card pack: the whole season added up. Runs: every race back to back,
 * on the clock. Jumps and throws: every mark end to end (pole vault: every bar stacked up).
 * Three answers to tap, one of them right, then the real number counts up.
 * The race's story keeps this number to itself so the guess isn't spoiled.
 */

export interface Guess {
  question: string
  note: string
  options: Array<{ label: string; right: boolean }>
  /** The real number, as counted up on the answer */
  value: number
  decimals: number
  unit: string
  /** What the number is like */
  line: string
}

/** Is there a number worth guessing (two races at least) */
export function hasGuess(stats: WrapStats) {
  if (stats.races < 2) return false
  const field = stats.kind === 'jump' || stats.kind === 'throw'
  return field ? (stats.totalDistance ?? 0) > 0 : (stats.secondsRaced ?? 0) >= 15
}

/** Two significant figures: 241 → 240, 87 → 87, 1234 → 1200 */
function nice(value: number) {
  if (value < 10) return Math.max(1, Math.round(value))
  const step = 10 ** (Math.floor(Math.log10(value)) - 1)
  return Math.round(value / step) * step
}

/** The truth and two wrong answers that sound just as possible, smallest first */
function options(truth: number, label: (value: number) => string) {
  // Where the truth sits among the three: lowest, middle or highest
  const patterns = [
    [1, 2.1, 4],
    [0.45, 1, 2.2],
    [0.25, 0.5, 1],
  ]
  const pattern = patterns[Math.floor(Math.random() * patterns.length)]!
  const out = pattern.map((ratio) => ({ label: label(ratio === 1 ? truth : truth * ratio), right: ratio === 1 }))
  // Rounding can make two the same on tiny numbers: spread them apart
  return new Set(out.map((o) => o.label)).size === 3 ? out : [0.4, 1, 2.5].map((ratio) => ({ label: label(truth * ratio), right: ratio === 1 }))
}

export function guessFor(stats: WrapStats): Guess | null {
  if (!hasGuess(stats)) return null
  const field = stats.kind === 'jump' || stats.kind === 'throw'

  if (!field) {
    const total = stats.secondsRaced!
    // Minutes read better than seconds once it's more than a minute and a half
    const label = (seconds: number) => (total >= 90 ? `${nice(seconds / 60)} min` : `${nice(seconds)} sec`)
    const line =
      total < 200
        ? 'Shorter than one song. A whole year of training for it.'
        : total < 420
          ? 'About two songs long. A whole year of training for it.'
          : `${Math.round(total / 60)} minutes of racing. A whole year of training for it.`
    return {
      question: `Every race of ${SEASON}, back to back. How long?`,
      note: `${stats.races} races on the clock`,
      options: options(total, label),
      value: total,
      decimals: 1,
      unit: 'seconds',
      line,
    }
  }

  const metres = stats.totalDistance!
  const vault = fieldStyleOf(stats.discipline) === 'vault'
  const jump = stats.kind === 'jump'
  const line = vault
    ? metres >= 93
      ? 'Taller than the Statue of Liberty.'
      : metres >= 60
        ? 'Taller than a 20-storey block.'
        : metres >= 30
          ? 'Taller than a 10-storey block.'
          : 'Taller than a 5-storey block.'
    : jump && metres < 100
      ? 'Still shorter than a 100m.'
      : metres < 400
        ? 'Nearly a lap of the track.'
        : `${(metres / 400).toFixed(1)} laps of the track.`
  return {
    question: vault
      ? `Every bar you cleared in ${SEASON}, stacked up. How high?`
      : `Every ${jump ? 'jump' : 'throw'} of ${SEASON}, end to end. How far?`,
    note: `${stats.races} competitions, best mark of each`,
    options: options(metres, (value) => `${nice(value)} m`),
    value: metres,
    decimals: 0,
    unit: 'metres',
    line,
  }
}
