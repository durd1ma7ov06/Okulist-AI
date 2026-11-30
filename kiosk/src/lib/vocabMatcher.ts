import type { OptotypeLetter } from '../types'

export type ControlCommand = 'CANNOT_SEE' | 'REPEAT' | 'STOP'

export type LetterMatchResult =
  | { type: 'letter'; letter: OptotypeLetter }
  | { type: 'control'; command: ControlCommand }
  | null

const LETTER_ALIASES: Record<OptotypeLetter, string[]> = {
  A: ['a', 'aa', 'aaa', 'ah', 'ey', 'ay', 'ha', 'а', 'аа', 'ах', 'альфа', 'alfa', 'anor', 'olma'],
  O: ['o', 'oo', 'ooo', 'ou', 'о', 'оо', 'оу', '0', 'ноль', 'nol', 'ольга', 'olga', 'oltin'],
  U: ['u', 'uu', 'uuu', 'yu', 'у', 'уу', 'ю', 'ульяна', 'ulugbek', 'uy'],
  K: ['k', 'kk', 'ka', 'kaa', 'kah', 'kay', 'ke', 'key', 'car', 'ok', 'okay', 'ка', 'ке', 'кей', 'к', 'окей', 'константин', 'kilo', 'kitob'],
  L: ['l', 'll', 'el', 'ell', 'elle', 'al', 'la', 'le', 'эл', 'эль', 'ел', 'ель', 'л', 'ла', 'ле', 'леонид', 'lima', 'lola'],
  T: ['t', 'tt', 'te', 'tea', 'tay', 'ti', 'tee', 'ta', 'tv', 'т', 'тэ', 'те', 'ти', 'ты', 'та', 'татьяна', 'tango', 'tosh'],
  Z: ['z', 'zz', 'zet', 'zed', 'ze', 'zee', 'zi', 'za', 'з', 'зет', 'зэт', 'зе', 'зэ', 'зи', 'за', 'зинаида', 'zulu', 'zaytun'],
  R: ['r', 'rr', 'er', 'air', 'are', 'ar', 'err', 'ra', 're', 'р', 'эр', 'ар', 'ир', 'ер', 'ра', 'ре', 'роман', 'romeo', 'randa'],
  N: ['n', 'nn', 'en', 'end', 'enn', 'an', 'in', 'am', 'em', 'and', 'ne', 'na', 'н', 'эн', 'ен', 'на', 'не', 'николай', 'november', 'non', 'nur'],
  D: ['d', 'dd', 'de', 'dee', 'day', 'di', 'da', 'д', 'дэ', 'де', 'ди', 'да', 'дмитрий', 'delta', 'daraxt', 'dunyo'],
}

const CONTROL_ALIASES: Record<ControlCommand, string[]> = {
  CANNOT_SEE: [
    'korinmayapti',
    'kor emayapti',
    'emayapti',
    'korinmaydi',
    'kormayman',
    'kormadim',
    'korolmayman',
    'bilmadim',
    'bilmayman',
    'xira',
    'keyingi',
    'keyingisi',
    'не вижу',
    'невидно',
    'не вижу букву',
    'размыто',
    'не знаю',
    'skip',
    'pass',
    'unknown',
  ],
  REPEAT: ['qaytar', 'qaytaring', 'takror', 'takrorlang', 'yana', 'повтори', 'повторите', 'repeat'],
  STOP: ['toxtat', 'toxtang', 'stop', 'chiqish', 'стоп', 'останови', 'хватит'],
}

const FILLER_WORDS = new Set(['harf', 'harfi', 'bukva', 'bu', 'eto', 'mmm', 'emm', 'nu', 'mana'])

function normalizeText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/['ʻ’`´ʼ‘]/g, '')
    .replace(/o'/g, 'o')
    .replace(/g'/g, 'g')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function matchLetterCommand(rawTranscript: string): LetterMatchResult {
  const norm = normalizeText(rawTranscript)
  if (!norm) return null

  for (const [cmd, words] of Object.entries(CONTROL_ALIASES) as [ControlCommand, string[]][]) {
    for (const w of words) {
      const nw = normalizeText(w)
      if (nw && (norm === nw || norm.includes(nw))) {
        return { type: 'control', command: cmd }
      }
    }
  }

  const tokens = norm.split(' ').filter((t) => t && !FILLER_WORDS.has(t))
  if (tokens.length === 0 || tokens.length > 3) return null

  const phrase = tokens.join(' ')
  const candidates = [phrase, ...tokens.slice().reverse()]

  for (const cand of candidates) {
    for (const [letter, aliases] of Object.entries(LETTER_ALIASES) as [OptotypeLetter, string[]][]) {
      if (aliases.includes(cand)) {
        return { type: 'letter', letter }
      }
    }
  }

  // Substring match ONLY for unambiguous multi-char keyword aliases >= 3 chars
  for (const [letter, aliases] of Object.entries(LETTER_ALIASES) as [OptotypeLetter, string[]][]) {
    for (const alias of aliases) {
      if (alias.length >= 3 && phrase.includes(alias)) {
        return { type: 'letter', letter }
      }
    }
  }

  return null
}
