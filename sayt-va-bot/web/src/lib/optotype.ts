import type { Direction, LetterAlphabet, OptotypeLetter, SivtsevLetter } from '../types'

/** Standard ISO/IEC 7810 ID-1 bank card width in mm */
export const BANK_CARD_WIDTH_MM = 85.6

/** Clean 8-step clinical logMAR progression covering all screening thresholds */
export const LOGMAR_ROWS = [1.0, 0.8, 0.6, 0.4, 0.3, 0.2, 0.1, 0.0] as const

export const START_ROW_INDEX = 1 // logMAR 0.8
export const MAX_TRIALS_PER_ROW = 3
export const PASS_THRESHOLD = 2
export const TRIAL_TIMEOUT_SECONDS = 10

export const ALL_DIRECTIONS: Direction[] = ['up', 'down', 'right', 'left']

/** Phonetically distinct letters for Uzbek/Russian voice recognition (Spec 4.2) */
export const OPTOTYPE_LETTERS: OptotypeLetter[] = [
  'A', 'O', 'U', 'K', 'L', 'T', 'Z', 'R', 'N', 'D',
]

/** Classic 6 Sivtsev-Golovin Cyrillic clinical optotypes */
export const SIVTSEV_LETTERS: SivtsevLetter[] = ['Ш', 'Б', 'М', 'Н', 'К', 'Ы']

export interface AutoViewingProfile {
  deviceKind: 'mobile' | 'tablet' | 'desktop'
  pxPerMm: number
  distanceMm: number
}

export function detectOptimalViewingProfile(): AutoViewingProfile {
  if (typeof window === 'undefined') {
    return { deviceKind: 'desktop', pxPerMm: 3.78, distanceMm: 1000 }
  }
  const width = window.innerWidth
  const coarsePointer =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches

  if (width <= 540 || (coarsePointer && width <= 760)) {
    return { deviceKind: 'mobile', pxPerMm: 6.2, distanceMm: 600 }
  }
  if (coarsePointer || width <= 1024) {
    return { deviceKind: 'tablet', pxPerMm: 5.0, distanceMm: 700 }
  }
  return { deviceKind: 'desktop', pxPerMm: 3.78, distanceMm: 1000 }
}

export function calcPxPerMm(rectWidthCssPx: number): number {
  if (rectWidthCssPx <= 0) {
    throw new Error('rectWidthCssPx must be positive')
  }
  return rectWidthCssPx / BANK_CARD_WIDTH_MM
}

export function calcOptotypeHeightMm(logMar: number, distanceMm: number): number {
  if (distanceMm <= 0) {
    throw new Error('distanceMm must be positive')
  }
  const thetaArcmin = 5 * Math.pow(10, logMar)
  const halfAngleRad = ((thetaArcmin / 60) * (Math.PI / 180)) / 2
  return 2 * distanceMm * Math.tan(halfAngleRad)
}

export function calcOptotypeHeightPx(
  logMar: number,
  distanceMm: number,
  pxPerMm: number,
): number {
  return calcOptotypeHeightMm(logMar, distanceMm) * pxPerMm
}

export function assessOptotypeRenderability(heightPx: number): {
  usable: boolean
  lowDetailWarning: boolean
} {
  return {
    usable: heightPx >= 4,
    lowDetailWarning: heightPx < 7.5,
  }
}

export function logMarToDecimal(logMar: number): number {
  return Math.round(Math.pow(10, -logMar) * 100) / 100
}

export function logMarToSnellen(logMar: number): string {
  const denom = Math.round(6 * Math.pow(10, logMar))
  return `6/${denom}`
}

export function generateRowDirections(
  count: number = MAX_TRIALS_PER_ROW,
  rng: () => number = Math.random,
): Direction[] {
  const result: Direction[] = []
  for (let i = 0; i < count; i++) {
    const prev = i > 0 ? result[i - 1] : null
    const candidates = prev
      ? ALL_DIRECTIONS.filter((d) => d !== prev)
      : ALL_DIRECTIONS
    result.push(candidates[Math.floor(rng() * candidates.length)])
  }
  return result
}

export function generateRowLetters(
  count: number = MAX_TRIALS_PER_ROW,
  rng: () => number = Math.random,
  alphabet: LetterAlphabet = 'latin',
): OptotypeLetter[] {
  const poolSource: OptotypeLetter[] =
    alphabet === 'sivtsev' ? SIVTSEV_LETTERS : OPTOTYPE_LETTERS
  const result: OptotypeLetter[] = []
  for (let i = 0; i < count; i++) {
    const prev = i > 0 ? result[i - 1] : null
    const candidates = prev
      ? poolSource.filter((l) => l !== prev)
      : poolSource
    result.push(candidates[Math.floor(rng() * candidates.length)])
  }
  return result
}

/**
 * Evaluate mid-row status for fast 2-of-3 clinical progression:
 * - 2 correct -> immediate 'pass' (no 3rd question needed!)
 * - 2 wrong   -> immediate 'fail' (no 3rd question needed!)
 * - 1 correct + 1 wrong -> 'continue' (ask 3rd tie-breaker)
 */
export function checkRowEarlyOutcome(
  trials: { correct: boolean }[],
): 'pass' | 'fail' | 'continue' {
  const correctCount = trials.filter((t) => t.correct).length
  const wrongCount = trials.length - correctCount
  if (correctCount >= PASS_THRESHOLD) return 'pass'
  if (wrongCount >= PASS_THRESHOLD) return 'fail'
  if (trials.length >= MAX_TRIALS_PER_ROW) {
    return correctCount >= PASS_THRESHOLD ? 'pass' : 'fail'
  }
  return 'continue'
}

export interface StaircaseDecision {
  done: boolean
  nextRowIndex: number | null
  bestLogMar: number
}

export function decideNextStaircaseStep(
  currentRowIndex: number,
  passed: boolean,
  completedRows: { logmar: number; passed: boolean }[],
): StaircaseDecision {
  const passedRows = completedRows.filter((r) => r.passed)
  const smallestPassed =
    passedRows.length > 0
      ? Math.min(...passedRows.map((r) => r.logmar))
      : 1.1

  if (passed) {
    const alreadyFailedSmaller = completedRows.some(
      (r) => !r.passed && r.logmar < LOGMAR_ROWS[currentRowIndex],
    )
    if (alreadyFailedSmaller) {
      return { done: true, nextRowIndex: null, bestLogMar: LOGMAR_ROWS[currentRowIndex] }
    }
    const nextIdx = currentRowIndex + 1
    if (nextIdx >= LOGMAR_ROWS.length) {
      return { done: true, nextRowIndex: null, bestLogMar: LOGMAR_ROWS[currentRowIndex] }
    }
    return { done: false, nextRowIndex: nextIdx, bestLogMar: smallestPassed }
  }

  if (currentRowIndex === START_ROW_INDEX && completedRows.length === 1) {
    return { done: false, nextRowIndex: 0, bestLogMar: 1.1 }
  }

  return {
    done: true,
    nextRowIndex: null,
    bestLogMar: smallestPassed,
  }
}
