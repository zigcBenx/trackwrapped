import { SEASON } from '../config/season'
import { fallbackMark, fieldStyleOf, isHeight, metresOf } from './events'
import type { WrapStats } from './stats'

/*
 * One quick guess before the card pack: the whole season added up. Runs: every race back to back,
 * on the clock. Jumps and throws: every mark end to end (pole vault: every bar stacked up).
 * You slide to your guess, then the real number slides in next to it.
 * The slider's range comes from the event: about forty races at your own season best, so a 100m
 * slider tops out at minutes and a 1500m one at hours. The race's story keeps the number to itself.
 */

export interface Guess {
  question: string
  /** The real number, in `unit` */
  value: number
  /** The slider runs from 0 to max, in steps of step */
  max: number
  step: number
  unit: 'seconds' | 'minutes' | 'metres'
  /** The unit after a number on the slider: "s", "min", "m" */
  short: string
  /** Decimals for the real number as it counts up */
  decimals: number
  /** Close enough to call it spot on */
  close: number
  /** What the number is like */
  line: string
}

/** Is there a number worth guessing (two races at least) */
export function hasGuess(stats: WrapStats) {
  if (stats.races < 2) return false
  const field = stats.kind === 'jump' || stats.kind === 'throw'
  return field ? (stats.totalDistance ?? 0) > 0 : (stats.secondsRaced ?? 0) >= 15
}

/** "10.85" → 10.85, "1:52.34" → 112.34, "15.56" → 15.56 */
function markValue(mark: string | null | undefined) {
  const parts = String(mark ?? '').replace(/[^\d:.]/g, '').split(':').map(Number)
  if (!parts.length || parts.some((n) => !Number.isFinite(n))) return null
  const value = parts.reduce((sum, n) => sum * 60 + n, 0)
  return value > 0 ? value : null
}

/** Rounded up to a number a slider can end on: 432 → 500, 0.9 → 1, 2800 → 3000 */
function niceCeil(value: number) {
  const power = 10 ** Math.floor(Math.log10(value))
  const step = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((s) => s * power >= value) ?? 10
  return step * power
}

/** The top of the slider: about forty outings at your own level, with room above the truth */
function range(perOuting: number, truth: number) {
  return niceCeil(Math.max(perOuting * 40, truth * 1.4))
}

export function guessFor(stats: WrapStats): Guess | null {
  if (!hasGuess(stats)) return null
  const field = stats.kind === 'jump' || stats.kind === 'throw'

  if (!field) {
    const total = stats.secondsRaced!
    const metres = metresOf(stats.discipline) ?? 0
    const perRace = markValue(stats.seasonBest) ?? (metres > 0 ? metres / 8 : 12)
    const line =
      total < 200
        ? 'Shorter than one song. A whole year of training for it.'
        : total < 420
          ? 'About two songs long. A whole year of training for it.'
          : `${Math.round(total / 60)} minutes of racing. A whole year of training for it.`
    const question = `Every race of ${SEASON}, back to back. How long?`
    const top = range(perRace, total)
    // Past half an hour, seconds are too fine to slide through: minutes
    if (top > 1800) {
      const max = range(perRace / 60, total / 60)
      return { question, value: total / 60, max, step: 1, unit: 'minutes', short: 'min', decimals: 0, close: Math.max(1, (total / 60) * 0.1), line }
    }
    return { question, value: total, max: top, step: 1, unit: 'seconds', short: 's', decimals: 1, close: Math.max(3, total * 0.1), line }
  }

  const metres = stats.totalDistance!
  const style = fieldStyleOf(stats.discipline)
  const vault = isHeight(style)
  const jump = stats.kind === 'jump'
  const perComp = markValue(stats.seasonBest) ?? fallbackMark(style, stats.kind ?? 'throw')
  const max = range(perComp, metres)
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
      : `Your best ${jump ? 'jumps' : 'throws'} of ${SEASON}, end to end. How far?`,
    value: metres,
    max,
    step: max > 1500 ? 10 : 1,
    unit: 'metres',
    short: 'm',
    decimals: 0,
    close: Math.max(2, metres * 0.1),
    line,
  }
}
