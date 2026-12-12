import type { LetterAlphabet, OptotypeLetter, SivtsevLetter } from '../types'

/** 10 LogMAR levels from 0.9 (~0.13) down to 0.0 (1.0) in 0.1 steps. */
export const LOGMAR_ROWS: number[] = [0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1, 0.0]

export const OPTOTYPE_LETTERS: OptotypeLetter[] = ['A', 'O', 'U', 'K', 'L', 'T', 'Z', 'R', 'N', 'D']
export const SIVTSEV_LETTERS: SivtsevLetter[] = ['Ш', 'Б', 'М', 'Н', 'К', 'Ы']

export const MAX_TRIALS_PER_ROW = 5
export const START_ROW_INDEX = 2 // logMAR 0.7 (~0.2 decimal) -> clearly large start shrinking down to 0.0 (1.0)
export const TRIAL_TIMEOUT_SECONDS = 12

const ARC_MINUTE_RADIANS = Math.PI / (180 * 60)

export function logMarToDecimal(logMar: number): number {
  return Number(Math.pow(10, -logMar).toFixed(2))
}

export function logMarToSnellen(logMar: number): string {
  const denom = Math.round(6 * Math.pow(10, logMar))
  return `6/${denom}`
}

/** Compute exact physical optotype height in CSS pixels for calibrated distance and pxPerMm. */
export function calcOptotypeHeightPx(
  logMar: number,
  distanceMm: number,
  pxPerMm: number,
): number {
  const marArcMin = Math.pow(10, logMar)
  const heightMm = 5 * distanceMm * Math.tan(marArcMin * ARC_MINUTE_RADIANS)
  return heightMm * pxPerMm
}

export function assessOptotypeRenderability(sizePx: number): {
  renderable: boolean
  reason?: string
} {
  if (!Number.isFinite(sizePx) || sizePx < 5) {
    return {
      renderable: false,
      reason: 'Ekran piksel zichligi bu qatorni aniq chizish uchun juda kichik.',
    }
  }
  return { renderable: true }
}

export function generateRowLetters(
  count: number = MAX_TRIALS_PER_ROW,
  excludePrev?: OptotypeLetter,
  alphabet: LetterAlphabet = 'latin',
): OptotypeLetter[] {
  const sourcePool: OptotypeLetter[] =
    alphabet === 'sivtsev' ? SIVTSEV_LETTERS : OPTOTYPE_LETTERS
  const out: OptotypeLetter[] = []
  let prev: OptotypeLetter | undefined = excludePrev
  for (let i = 0; i < count; i++) {
    const pool = prev ? sourcePool.filter((c) => c !== prev) : sourcePool
    const pick = pool[Math.floor(Math.random() * pool.length)]
    out.push(pick)
    prev = pick
  }
  return out
}

export function checkRowEarlyOutcome(
  correctSoFar: number,
  shownSoFar: number,
  maxTrials: number = MAX_TRIALS_PER_ROW,
): 'pass' | 'fail' | 'continue' {
  const remaining = maxTrials - shownSoFar
  const mistakes = shownSoFar - correctSoFar
  if (correctSoFar >= 3) return 'pass'
  if (mistakes > 2 || correctSoFar + remaining < 3) return 'fail'
  return 'continue'
}

export interface StaircaseResult {
  nextRowIndex: number
  finished: boolean
  finalLogMar: number
}

export function decideNextStaircaseStep(
  currentRowIndex: number,
  rowPassed: boolean,
  consecutiveFail: boolean,
): StaircaseResult {
  if (rowPassed) {
    if (currentRowIndex >= LOGMAR_ROWS.length - 1) {
      return {
        nextRowIndex: currentRowIndex,
        finished: true,
        finalLogMar: LOGMAR_ROWS[currentRowIndex],
      }
    }
    return {
      nextRowIndex: currentRowIndex + 1,
      finished: false,
      finalLogMar: LOGMAR_ROWS[currentRowIndex],
    }
  }

  if (currentRowIndex === 0) {
    return {
      nextRowIndex: 0,
      finished: true,
      finalLogMar: 1.0,
    }
  }

  if (consecutiveFail) {
    const bestPassedIdx = Math.max(0, currentRowIndex - 1)
    return {
      nextRowIndex: bestPassedIdx,
      finished: true,
      finalLogMar: LOGMAR_ROWS[bestPassedIdx],
    }
  }

  return {
    nextRowIndex: currentRowIndex - 1,
    finished: false,
    finalLogMar: LOGMAR_ROWS[currentRowIndex - 1],
  }
}
