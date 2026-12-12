import { describe, expect, it } from 'vitest'
import {
  calcOptotypeHeightPx,
  checkRowEarlyOutcome,
  decideNextStaircaseStep,
  logMarToDecimal,
  logMarToSnellen,
} from './optotype'
import { matchLetterCommand } from './vocabMatcher'

describe('Kiosk optotype & staircase clinical math', () => {
  it('computes accurate physical optotype pixel size for 11-inch iPad A16 at 1.5m and 2m', () => {
    const pxAt1500Row0 = calcOptotypeHeightPx(0.0, 1500, 5.2)
    expect(pxAt1500Row0).toBeGreaterThan(10.5)
    expect(pxAt1500Row0).toBeLessThan(12.5)
    const pxAt1500Row09 = calcOptotypeHeightPx(0.9, 1500, 5.2)
    expect(pxAt1500Row09).toBeGreaterThan(85)
    expect(pxAt1500Row09).toBeLessThan(95)
    expect(logMarToDecimal(0.0)).toBe(1.0)
    expect(logMarToSnellen(0.0)).toBe('6/6')
  })

  it('passes or fails row early after 3 clear trials', () => {
    expect(checkRowEarlyOutcome(3, 3)).toBe('pass')
    expect(checkRowEarlyOutcome(0, 3)).toBe('fail')
    expect(checkRowEarlyOutcome(2, 3)).toBe('continue')
  })

  it('stops staircase cleanly after consecutive failure or floor', () => {
    expect(decideNextStaircaseStep(0, false, true)).toEqual({
      nextRowIndex: 0,
      finished: true,
      finalLogMar: 1.0,
    })
    const stop = decideNextStaircaseStep(6, false, true)
    expect(stop.finished).toBe(true)
    expect(stop.nextRowIndex).toBe(5)
  })
})

describe('Kiosk multilingual voice command matcher', () => {
  it('maps Uzbek and Russian spoken letters cleanly without cross-letter ambiguity', () => {
    expect(matchLetterCommand('ka')).toEqual({ type: 'letter', letter: 'K' })
    expect(matchLetterCommand('te')).toEqual({ type: 'letter', letter: 'T' })
    expect(matchLetterCommand('de')).toEqual({ type: 'letter', letter: 'D' })
    expect(matchLetterCommand('zet')).toEqual({ type: 'letter', letter: 'Z' })
    expect(matchLetterCommand('альфа')).toEqual({ type: 'letter', letter: 'A' })
    expect(matchLetterCommand('дмитрий')).toEqual({ type: 'letter', letter: 'D' })
    expect(matchLetterCommand('ша', 'sivtsev')).toEqual({ type: 'letter', letter: 'Ш' })
    expect(matchLetterCommand('бэ', 'sivtsev')).toEqual({ type: 'letter', letter: 'Б' })
    expect(matchLetterCommand('эм', 'sivtsev')).toEqual({ type: 'letter', letter: 'М' })
    expect(matchLetterCommand('эн', 'sivtsev')).toEqual({ type: 'letter', letter: 'Н' })
    expect(matchLetterCommand('ы', 'sivtsev')).toEqual({ type: 'letter', letter: 'Ы' })
    expect(matchLetterCommand("ko'rinmayapti")).toEqual({
      type: 'control',
      command: 'CANNOT_SEE',
    })
    expect(matchLetterCommand('unknown')).toEqual({
      type: 'control',
      command: 'CANNOT_SEE',
    })
    expect(matchLetterCommand('не вижу')).toEqual({
      type: 'control',
      command: 'CANNOT_SEE',
    })
  })
})
