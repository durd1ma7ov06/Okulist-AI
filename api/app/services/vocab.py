"""Closed-vocabulary Uzbek/Cyrillic/Russian normalization and fuzzy matching (Spec 5.3)."""

from dataclasses import dataclass
import re

CYRILLIC_TO_LATIN = {
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e", "ё": "yo",
    "ж": "j", "з": "z", "и": "i", "й": "y", "к": "k", "л": "l", "м": "m",
    "н": "n", "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "у": "u",
    "ф": "f", "х": "x", "ц": "ts", "ч": "ch", "ш": "sh", "щ": "sh",
    "ъ": "", "ы": "i", "ь": "", "э": "e", "ю": "yu", "я": "ya",
    "ў": "o'", "қ": "q", "ғ": "g'", "ҳ": "h",
}

APOSTROPHE_VARIANTS = ("‘", "’", "ʻ", "ʼ", "`", "´")

HALLUCINATION_PHRASES = {
    "thank you",
    "thanks for watching",
    "subscribe",
    "subtitles by",
    "amara org",
    "spasibo za prosmotr",
    "podpisivaytes",
    "bye",
}

VOCAB_SYNONYMS: dict[str, dict[str, list[str]]] = {
    "directions": {
        "up": ["tepa", "tepaga", "yuqori", "yuqoriga", "vverx", "verx", "top", "up"],
        "down": ["past", "pastga", "quyi", "vniz", "niz", "bottom", "down"],
        "right": ["o'ng", "ong", "o'ngga", "ongga", "pravo", "napravo", "sprava", "right"],
        "left": ["chap", "chapga", "levo", "nalevo", "sleva", "left"],
        "unknown": ["bilmayman", "ko'rmayman", "korolmayman", "ne vizhu", "ne znayu", "skip"],
    },
    "digits": {
        "0": ["0", "nol", "no'l", "nul", "zero"],
        "1": ["1", "bir", "odin", "raz", "one"],
        "2": ["2", "ikki", "iki", "dva", "two"],
        "3": ["3", "uch", "tri", "three"],
        "4": ["4", "to'rt", "tort", "chetire", "chetyre", "four"],
        "5": ["5", "besh", "pyat", "five"],
        "6": ["6", "olti", "shest", "six"],
        "7": ["7", "yetti", "yeti", "sem", "seven"],
        "8": ["8", "sakkiz", "sakiz", "vosem", "eight"],
        "9": ["9", "to'qqiz", "toqqiz", "devyat", "nine"],
        "unknown": ["bilmayman", "ko'rmayman", "korolmayman", "ne vizhu"],
    },
    "letters": {
        "A": ["a", "aa", "aaa", "ah", "ey", "ay", "ha", "а", "аа", "ах", "альфа", "alfa", "anor", "olma"],
        "O": ["o", "oo", "ooo", "ou", "о", "оо", "оу", "0", "ноль", "nol", "oltin"],
        "U": ["u", "uu", "uuu", "yu", "у", "уу", "ю", "ульяна", "uy"],
        "K": ["k", "kk", "ka", "kaa", "kah", "kay", "ke", "key", "car", "ok", "okay", "ка", "ке", "кей", "к", "окей", "kitob", "kilo"],
        "L": ["l", "ll", "el", "ell", "elle", "al", "la", "le", "эл", "эль", "ел", "ель", "л", "ла", "ле", "lola", "lima"],
        "T": ["t", "tt", "te", "tea", "tay", "ti", "tee", "ta", "tv", "т", "тэ", "те", "ти", "ты", "та", "tosh", "tango"],
        "Z": ["z", "zz", "zet", "zed", "ze", "zee", "zi", "za", "з", "зет", "зэт", "зе", "зэ", "зи", "за", "zaytun", "zulu"],
        "R": ["r", "rr", "er", "air", "are", "ar", "err", "ra", "re", "р", "эр", "ар", "ир", "ер", "ра", "ре", "roman", "randa"],
        "N": ["n", "nn", "en", "end", "enn", "an", "in", "am", "em", "and", "ne", "na", "н", "эн", "ен", "на", "не", "non", "nur"],
        "D": ["d", "dd", "de", "dee", "day", "di", "da", "д", "дэ", "де", "ди", "да", "delta", "daraxt", "dunyo"],
        "unknown": [
            "bilmayman", "bilmadim", "ko'rmadim", "kormadim", "ko'rmayman", "korolmayman",
            "ko'rinmayapti", "korinmayapti", "kor emayapti", "ko'r emayapti", "emayapti",
            "ko'rinmaydi", "korinmaydi", "xira",
            "ne vizhu", "ne znayu", "keyingi", "keyingisi", "skip",
        ],
    },
    "sivtsev": {
        "Ш": ["ш", "ша", "ши", "ше", "шу", "щ", "ща", "sh", "sha", "shi", "she", "shapka", "shish"],
        "Б": ["б", "бэ", "бе", "ба", "би", "b", "be", "ba", "bo", "6", "bars"],
        "М": ["м", "эм", "ма", "ме", "ми", "мэ", "m", "em", "ma", "mak"],
        "Н": ["н", "эн", "ен", "на", "не", "ни", "n", "en", "in", "an", "non", "nota"],
        "К": ["к", "ка", "ке", "ки", "ко", "k", "ka", "ke", "kay", "kitob", "kilo"],
        "Ы": ["ы", "ыи", "и", "i", "iy", "ii", "yeri", "qattiq i", "tverdiy i", "bi"],
        "unknown": [
            "bilmayman", "bilmadim", "ko'rmadim", "kormadim", "ko'rmayman", "korolmayman",
            "ko'rinmayapti", "korinmayapti", "ko'rinmaydi", "korinmaydi", "xira",
            "ne vizhu", "ne znayu", "keyingi", "keyingisi", "skip",
        ],
    },
}


def normalize_text(raw: str) -> str:
    """Lowercase, unify Uzbek apostrophes, transliterate Cyrillic, strip punctuation."""
    text = raw.strip().lower()
    for ap in APOSTROPHE_VARIANTS:
        text = text.replace(ap, "'")

    out: list[str] = []
    for ch in text:
        out.append(CYRILLIC_TO_LATIN.get(ch, ch))
    joined = "".join(out)
    joined = re.sub(r"[^a-z0-9'\s]", " ", joined)
    return re.sub(r"\s+", " ", joined).strip()


def phonetic_key(token: str) -> str:
    """Reduce Uzbek/Russian spelling variations to a coarse phonetic key."""
    s = token.replace("'", "")
    s = s.replace("q", "k").replace("x", "h")
    s = re.sub(r"(.)\1+", r"\1", s)
    return s


def levenshtein(a: str, b: str) -> int:
    if a == b:
        return 0
    if not a:
        return len(b)
    if not b:
        return len(a)
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, start=1):
        curr = [i]
        for j, cb in enumerate(b, start=1):
            cost = 0 if ca == cb else 1
            curr.append(min(curr[-1] + 1, prev[j] + 1, prev[j - 1] + cost))
        prev = curr
    return prev[-1]


@dataclass(frozen=True)
class VocabMatch:
    label: str | None
    score: float
    matched_token: str | None


def match_vocab(transcript: str, vocab_name: str) -> VocabMatch:
    """Match an STT transcript against a closed vocabulary with fuzzy/phonetic fallback."""
    vocab = VOCAB_SYNONYMS.get(vocab_name)
    if not vocab:
        return VocabMatch(label=None, score=0.0, matched_token=None)

    norm = normalize_text(transcript)
    if not norm:
        return VocabMatch(label=None, score=0.0, matched_token=None)

    for phrase in HALLUCINATION_PHRASES:
        if phrase in norm:
            return VocabMatch(label=None, score=0.0, matched_token=None)

    tokens = [t for t in norm.split() if t not in {"harf", "harfi", "bukva", "bu", "eto", "mmm", "emm", "nu", "mana"}]
    if not tokens:
        return VocabMatch(label=None, score=0.0, matched_token=None)

    # Ignore long multi-word sentences (> 3 words) unless 'unknown' phrase
    if len(tokens) > 3:
        for syn in vocab.get("unknown", []):
            if normalize_text(syn) in norm:
                return VocabMatch(label="unknown", score=0.88, matched_token=norm)
        return VocabMatch(label=None, score=0.0, matched_token=None)

    cleaned_phrase = " ".join(tokens)
    candidates = [cleaned_phrase, *reversed(tokens)]

    # 1. Exact match
    for cand in candidates:
        for label, syns in vocab.items():
            for syn in syns:
                if cand == normalize_text(syn):
                    return VocabMatch(label=label, score=0.96, matched_token=cand)

    # 2. Phonetic exact match
    for cand in candidates:
        pk_cand = phonetic_key(cand)
        if not pk_cand:
            continue
        for label, syns in vocab.items():
            for syn in syns:
                if pk_cand == phonetic_key(normalize_text(syn)):
                    return VocabMatch(label=label, score=0.88, matched_token=cand)

    # 3. Levenshtein <= 1 ONLY for words >= 4 chars (eliminates short te/de/ka/ta cross-letter collisions)
    for cand in candidates:
        if len(cand) < 4:
            continue
        for label, syns in vocab.items():
            for syn in syns:
                norm_syn = normalize_text(syn)
                if len(norm_syn) >= 4 and levenshtein(cand, norm_syn) <= 1:
                    return VocabMatch(label=label, score=0.78, matched_token=cand)

    return VocabMatch(label=None, score=0.0, matched_token=None)
