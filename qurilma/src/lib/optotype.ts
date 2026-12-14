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

/**
 * Ikki bosqichli zinapoya (eski decideNextStaircaseStep o'rniga).
 *
 * 1) Tez tushish: har qatorda BITTA harf. To'g'ri — darhol kichikroq qator. Bemor harflar
 *    kichrayib borayotganini ko'radi, aniq ko'radigan qatorlarda vaqt yo'qolmaydi.
 * 2) Aniqlash: birinchi xatodan keyin o'sha qatordan boshlab to'liq qator (5 harfdan 3 tasi).
 *    Natija FAQAT to'liq qatorlardan olinadi, shuning uchun tasodifiy topilgan harf natijaga ta'sir qilmaydi.
 *
 * Har bir qator to'liq rejimda ko'pi bilan bir marta tekshiriladi: test doim tugaydi
 * (eski qoidada "o'tdi → yiqildi → o'tdi" aylanishi cheksiz davom etishi mumkin edi).
 */
export type StaircasePhase = 'descent' | 'full'

export interface StaircaseState {
  rowIdx: number
  phase: StaircasePhase
  passedRows: number[]
  failedRows: number[]
}

export interface StaircaseStep {
  state: StaircaseState
  finished: boolean
  /** Faqat finished=true bo'lganda ma'noli. 1.0 — jadvalning eng katta qatori ham o'qilmadi. */
  finalLogMar: number
}

export const WORSE_THAN_CHART_LOGMAR = 1.0

export function initialStaircase(startRow: number = START_ROW_INDEX): StaircaseState {
  return { rowIdx: startRow, phase: 'descent', passedRows: [], failedRows: [] }
}

export function trialsForPhase(phase: StaircasePhase): number {
  return phase === 'descent' ? 1 : MAX_TRIALS_PER_ROW
}

export function advanceStaircase(state: StaircaseState, rowPassed: boolean): StaircaseStep {
  const last = LOGMAR_ROWS.length - 1
  const r = state.rowIdx
  const cont = (next: StaircaseState): StaircaseStep => ({ state: next, finished: false, finalLogMar: LOGMAR_ROWS[next.rowIdx] })
  const finish = (logMar: number, next: StaircaseState): StaircaseStep => ({ state: next, finished: true, finalLogMar: logMar })

  if (state.phase === 'descent') {
    if (rowPassed && r < last) return cont({ ...state, rowIdx: r + 1 })
    // Xato yoki eng kichik qatorga yetdi: shu qatorni to'liq tekshiramiz
    return cont({ ...state, phase: 'full' })
  }

  if (rowPassed) {
    const next = { ...state, passedRows: [...state.passedRows, r] }
    if (r >= last || state.failedRows.includes(r + 1)) return finish(LOGMAR_ROWS[r], next)
    return cont({ ...next, rowIdx: r + 1 })
  }

  const next = { ...state, failedRows: [...state.failedRows, r] }
  if (r === 0) return finish(WORSE_THAN_CHART_LOGMAR, next)
  if (state.passedRows.includes(r - 1)) return finish(LOGMAR_ROWS[r - 1], next)
  return cont({ ...next, rowIdx: r - 1 })
}
