"""Audio decoding, VAD trimming, and faster-whisper closed-vocab STT."""

import io
import time
import wave
from dataclasses import dataclass

import av
import numpy as np

from app.config import get_settings
from app.services.vocab import match_vocab

_whisper_model = None


def preload_whisper_model() -> None:
    """Warm up WhisperModel at API startup so the first voice trial is fast."""
    _get_whisper_model()


def _get_whisper_model():
    global _whisper_model
    if _whisper_model is None:
        from faster_whisper import WhisperModel

        settings = get_settings()
        model_size = getattr(settings, "whisper_model_size", "base")
        _whisper_model = WhisperModel(model_size, device="cpu", compute_type="int8")
    return _whisper_model


def decode_audio_to_16k_mono(audio_bytes: bytes) -> np.ndarray:
    """Decode WAV/WebM/MP4/OGG audio bytes to 16 kHz mono float32 numpy array."""
    if len(audio_bytes) >= 12 and audio_bytes[:4] == b"RIFF" and audio_bytes[8:12] == b"WAVE":
        with wave.open(io.BytesIO(audio_bytes), "rb") as wf:
            sr = wf.getframerate()
            channels = wf.getnchannels()
            sampwidth = wf.getsampwidth()
            frames = wf.readframes(wf.getnframes())
            if sampwidth == 2:
                pcm = np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32768.0
            else:
                pcm = np.frombuffer(frames, dtype=np.uint8).astype(np.float32) / 128.0 - 1.0
            if channels > 1:
                pcm = pcm.reshape(-1, channels).mean(axis=1)
            if sr != 16000 and len(pcm) > 0:
                new_len = int(len(pcm) * 16000 / sr)
                pcm = np.interp(
                    np.linspace(0, len(pcm) - 1, new_len),
                    np.arange(len(pcm)),
                    pcm,
                ).astype(np.float32)
            return pcm

    container = av.open(io.BytesIO(audio_bytes))
    resampler = av.audio.resampler.AudioResampler(format="flt", layout="mono", rate=16000)
    chunks: list[np.ndarray] = []
    for frame in container.decode(audio=0):
        for resampled in resampler.resample(frame):
            arr = resampled.to_ndarray()
            chunks.append(arr.reshape(-1))
    if not chunks:
        return np.zeros(0, dtype=np.float32)
    return np.concatenate(chunks).astype(np.float32)


def trim_silence_rms(pcm: np.ndarray, threshold: float = 0.012, sr: int = 16000) -> np.ndarray:
    """Trim leading and trailing silence using frame RMS energy."""
    if len(pcm) < int(0.1 * sr):
        return pcm
    hop = int(0.02 * sr)
    energies = [
        float(np.sqrt(np.mean(pcm[i : i + hop] ** 2)))
        for i in range(0, len(pcm) - hop + 1, hop)
    ]
    active = [idx for idx, e in enumerate(energies) if e >= threshold]
    if not active:
        return pcm
    start = max(0, (active[0] - 3) * hop)
    end = min(len(pcm), (active[-1] + 5) * hop)
    return pcm[start:end]


@dataclass(frozen=True)
class SttResult:
    label: str | None
    confidence: float
    raw_transcript: str
    engine: str
    latency_ms: int


HOTWORDS_BY_VOCAB: dict[str, str] = {
    "letters": "A O U K L T Z R N D, ka, el, te, zet, er, en, de, ko'rinmayapti, bilmayman, а о у к л т з р н д",
    "directions": "tepa, past, o'ng, chap, yuqori, quyi, vverx, vniz, pravo, levo, bilmayman",
    "digits": "nol, bir, ikki, uch, to'rt, besh, olti, yetti, sakkiz, to'qqiz",
}

INITIAL_PROMPT_BY_VOCAB: dict[str, str] = {
    "letters": "Ko'rish testi javobi:",
    "directions": "Yo'nalish javobi:",
    "digits": "Son javobi:",
}


def _run_whisper_pass(
    model,
    pcm: np.ndarray,
    hotwords: str | None,
    initial_prompt: str | None = None,
    language: str | None = None,
) -> str:
    segments, _ = model.transcribe(
        pcm,
        language=language,
        beam_size=2,
        best_of=2,
        temperature=0.0,
        without_timestamps=True,
        no_speech_threshold=0.55,
        condition_on_previous_text=False,
        vad_filter=False,
        hotwords=hotwords,
        initial_prompt=initial_prompt,
    )
    valid_texts: list[str] = []
    for seg in segments:
        if getattr(seg, "no_speech_prob", 0.0) > 0.75:
            continue
        if getattr(seg, "avg_logprob", 0.0) < -2.3:
            continue
        txt = seg.text.strip()
        if txt:
            valid_texts.append(txt)
    return " ".join(valid_texts).strip()


def transcribe_command(audio_bytes: bytes, vocab_name: str, lang_hint: str | None = None) -> SttResult:
    """Decode audio, reject silence, pad short clips, run faster-whisper with hotwords + prompt, and match."""
    t0 = time.perf_counter()
    pcm = decode_audio_to_16k_mono(audio_bytes)
    pcm = trim_silence_rms(pcm, threshold=0.01)

    # Reject empty or near-silent clips before calling Whisper
    peak = float(np.max(np.abs(pcm))) if len(pcm) > 0 else 0.0
    if len(pcm) < 1200 or peak < 0.012:
        return SttResult(
            label=None,
            confidence=0.0,
            raw_transcript="",
            engine="whisper-vad",
            latency_ms=int((time.perf_counter() - t0) * 1000),
        )

    # Normalize peak to ~0.78 and pad 250 ms silence on both ends so short consonants aren't clipped
    if peak > 0:
        pcm = (pcm / peak * 0.78).astype(np.float32)
    pad = np.zeros(4000, dtype=np.float32)
    padded_pcm = np.concatenate([pad, pcm, pad])

    model = _get_whisper_model()
    hotwords = HOTWORDS_BY_VOCAB.get(vocab_name)
    prompt = INITIAL_PROMPT_BY_VOCAB.get(vocab_name)

    # Order language passes based on patient UI language (Turkish closely models Uzbek Latin phonetics)
    if lang_hint == "ru":
        pass_langs: list[str | None] = ["ru", None, "tr"]
    else:
        pass_langs = [None, "tr", "ru"]

    transcript = ""
    match = match_vocab("", vocab_name)
    for idx, plang in enumerate(pass_langs):
        if idx > 0 and peak < 0.02:
            break
        cand_txt = _run_whisper_pass(
            model,
            padded_pcm,
            hotwords=hotwords,
            initial_prompt=prompt,
            language=plang,
        )
        if not transcript and cand_txt:
            transcript = cand_txt
        cand_match = match_vocab(cand_txt, vocab_name)
        if cand_match.label is not None:
            transcript = cand_txt
            match = cand_match
            break

    latency_ms = int((time.perf_counter() - t0) * 1000)

    return SttResult(
        label=match.label,
        confidence=match.score,
        raw_transcript=transcript,
        engine="whisper-base",
        latency_ms=latency_ms,
    )
