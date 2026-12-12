import { describe, expect, it } from 'vitest'
import cases from './letterCases.json'
import { matchLetterCommand, type LetterAlphabet } from './letterMatcher'

describe("Harf tanish (qurilma va server bilan umumiy holatlar)", () => {
  for (const [raw, alphabet, expected] of cases.cases as Array<[string, LetterAlphabet, string | null]>) {
    it(`${alphabet}: ${JSON.stringify(raw)} -> ${expected}`, () => {
      const res = matchLetterCommand(raw, alphabet)
      const got = res === null ? null : res.type === 'letter' ? res.letter : `control:${res.command}`
      expect(got).toBe(expected)
    })
  }
})
