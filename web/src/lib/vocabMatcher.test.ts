import { describe, expect, it } from 'vitest'
import { matchVocab, normalizeText } from './vocabMatcher'

describe('Uzbek/Russian closed-vocab matcher', () => {
  it('normalizes apostrophes and Cyrillic', () => {
    expect(normalizeText('O‘ngga!')).toBe("o'ngga")
    expect(normalizeText('Тепа')).toBe('tepa')
  })

  it('matches spoken letters in Uzbek Latin, Cyrillic, and phonetics', () => {
    expect(matchVocab('ka', 'letters').label).toBe('K')
    expect(matchVocab('0', 'letters').label).toBe('O')
    expect(matchVocab('A harfi', 'letters').label).toBe('A')
    expect(matchVocab('буква эл', 'letters').label).toBe('L')
    expect(matchVocab('kay', 'letters').label).toBe('K')
    expect(matchVocab('эл', 'letters').label).toBe('L')
    expect(matchVocab('zet', 'letters').label).toBe('Z')
    expect(matchVocab('er', 'letters').label).toBe('R')
    expect(matchVocab('tea', 'letters').label).toBe('T')
    expect(matchVocab('dee', 'letters').label).toBe('D')
    expect(matchVocab('bilmayman', 'letters').label).toBe('unknown')
    expect(matchVocab('Thank you.', 'letters').label).toBeNull()
  })

  it('does not grade ambiguous or unrelated speech as a letter', () => {
    expect(matchVocab('ok', 'letters').label).toBeNull()
    expect(matchVocab('day', 'letters').label).toBeNull()
    expect(matchVocab('A D', 'letters').label).toBeNull()
    expect(matchVocab('men A dedim', 'letters').label).toBeNull()
  })

  it('matches directions and digits', () => {
    expect(matchVocab("o'ngga", 'directions').label).toBe('right')
    expect(matchVocab('чап', 'directions').label).toBe('left')
    expect(matchVocab("to'rt", 'digits').label).toBe('4')
    expect(matchVocab('7', 'digits').label).toBe('7')
  })
})

