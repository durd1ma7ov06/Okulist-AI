import type { VocabType } from '../types'

const CYRILLIC_TO_LATIN: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo',
  ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm',
  н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u',
  ф: 'f', х: 'x', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sh',
  ъ: '', ы: 'i', ь: '', э: 'e', ю: 'yu', я: 'ya',
  ў: "o'", қ: 'q', ғ: "g'", ҳ: 'h',
}

const HALLUCINATION_PHRASES = [
  'thank you',
  'thanks for watching',
  'subscribe',
  'subtitles by',
  'amara org',
  'spasibo za prosmotr',
  'podpisivaytes',
]

const VOCAB_SYNONYMS: Record<VocabType, Record<string, string[]>> = {
  directions: {
    up: ['tepa', 'tepaga', 'yuqori', 'yuqoriga', 'vverx', 'verx', 'top', 'up'],
    down: ['past', 'pastga', 'quyi', 'vniz', 'niz', 'bottom', 'down'],
    right: ["o'ng", 'ong', "o'ngga", 'ongga', 'pravo', 'napravo', 'sprava', 'right'],
    left: ['chap', 'chapga', 'levo', 'nalevo', 'sleva', 'left'],
    unknown: ['bilmayman', "ko'rmayman", 'korolmayman', 'ne vizhu', 'ne znayu', 'skip'],
  },
  digits: {
    '0': ['0', 'nol', "no'l", 'nul', 'zero'],
    '1': ['1', 'bir', 'odin', 'raz', 'one'],
    '2': ['2', 'ikki', 'iki', 'dva', 'two'],
    '3': ['3', 'uch', 'tri', 'three'],
    '4': ['4', "to'rt", 'tort', 'chetire', 'chetyre', 'four'],
    '5': ['5', 'besh', 'pyat', 'five'],
    '6': ['6', 'olti', 'shest', 'six'],
    '7': ['7', 'yetti', 'yeti', 'sem', 'seven'],
    '8': ['8', 'sakkiz', 'sakiz', 'vosem', 'eight'],
    '9': ['9', "to'qqiz", 'toqqiz', 'devyat', 'nine'],
    unknown: ['bilmayman', "ko'rmayman", 'korolmayman', 'ne vizhu'],
  },
  letters: {
    A: ['a', 'aa', 'ah', 'ey', 'а', 'аа', 'ах'],
    O: ['o', 'oo', 'oh', 'ou', 'о', 'оо', '0'],
    U: ['u', 'uu', 'ooh', 'у', 'ю'],
    K: ['k', 'ka', 'kay', 'car', 'ok', 'okay', 'ка', 'кей', 'к', 'окей'],
    L: ['l', 'el', 'ell', 'al', 'эл', 'эль', 'л'],
    T: ['t', 'te', 'tea', 'tay', 'ti', 'tee', 'т', 'тэ', 'те', 'ти', 'ты'],
    Z: ['z', 'zet', 'zed', 'ze', 'zi', 'з', 'зет', 'зэт', 'зе'],
    R: ['r', 'er', 'air', 'are', 'ar', 'err', 'р', 'эр', 'ар', 'ир'],
    N: ['n', 'en', 'end', 'enn', 'н', 'эн', 'ен'],
    D: ['d', 'de', 'dee', 'day', 'di', 'д', 'дэ', 'де', 'ди'],
    unknown: ['bilmayman', "ko'rmadim", 'kormadim', "ko'rmayman", 'korolmayman', 'ne vizhu', 'keyingi', 'skip'],
  },
}

export function normalizeText(raw: string): string {
  const lowered = raw
    .trim()
    .toLowerCase()
    .replace(/[‘’ʻʼ`´]/g, "'")

  let out = ''
  for (const ch of lowered) {
    out += CYRILLIC_TO_LATIN[ch] ?? ch
  }
  return out
    .replace(/[^a-z0-9'\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function phoneticKey(token: string): string {
  return token
    .replace(/'/g, '')
    .replace(/q/g, 'k')
    .replace(/x/g, 'h')
    .replace(/(.)\1+/g, '$1')
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  if (!a) return b.length
  if (!b) return a.length
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const curr = [i]
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      curr.push(Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost))
    }
    prev = curr
  }
  return prev[b.length]
}

export function matchVocab(
  transcript: string,
  vocabType: VocabType,
): { label: string | null; confidence: number } {
  const vocab = VOCAB_SYNONYMS[vocabType]
  const norm = normalizeText(transcript)
  if (!norm) return { label: null, confidence: 0 }

  if (HALLUCINATION_PHRASES.some((p) => norm.includes(p))) {
    return { label: null, confidence: 0 }
  }

  const tokens = norm
    .split(' ')
    .filter((t) => !['harf', 'harfi', 'bukva', 'bu', 'eto'].includes(t))
  if (tokens.length === 0) return { label: null, confidence: 0 }
  if (tokens.length > 3) {
    const unk = (vocab.unknown ?? []).some((syn) => norm.includes(normalizeText(syn)))
    return unk ? { label: 'unknown', confidence: 0.88 } : { label: null, confidence: 0 }
  }

  const cleanedPhrase = tokens.join(' ')
  const candidates = [cleanedPhrase, ...tokens.slice().reverse()]

  for (const cand of candidates) {
    for (const [label, syns] of Object.entries(vocab)) {
      if (syns.some((syn) => cand === normalizeText(syn))) {
        return { label, confidence: 0.96 }
      }
    }
  }

  for (const cand of candidates) {
    const pk = phoneticKey(cand)
    if (!pk) continue
    for (const [label, syns] of Object.entries(vocab)) {
      if (syns.some((syn) => pk === phoneticKey(normalizeText(syn)))) {
        return { label, confidence: 0.88 }
      }
    }
  }

  for (const cand of candidates) {
    if (cand.length < 2) continue
    for (const [label, syns] of Object.entries(vocab)) {
      if (
        syns.some((syn) => {
          const ns = normalizeText(syn)
          return ns.length >= 2 && levenshtein(cand, ns) <= 1
        })
      ) {
        return { label, confidence: 0.78 }
      }
    }
  }

  return { label: null, confidence: 0 }
}
