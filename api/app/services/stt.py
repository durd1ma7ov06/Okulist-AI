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


def transcribe_command(audio_bytes: bytes, vocab_name: str) -> SttResult:
    """Decode audio, reject silence, run faster-whisper without prompt hallucination, and match."""
    t0 = time.perf_counter()
    pcm = decode_audio_to_16k_mono(audio_bytes)
    pcm = trim_silence_rms(pcm)

    # Reject empty or near-silent clips before calling Whisper
    peak = float(np.max(np.abs(pcm))) if len(pcm) > 0 else 0.0
    if len(pcm) < 1600 or peak < 0.015:
        return SttResult(
            label=None,
            confidence=0.0,
            raw_transcript="",
            engine="whisper-vad",
            latency_ms=int((time.perf_counter() - t0) * 1000),
        )

    # Normalize peak to ~0.7 for consistent recognition across quiet/distant mics
    if peak > 0:
        pcm = (pcm / peak * 0.7).astype(np.float32)

    model = _get_whisper_model()
    segments, _ = model.transcribe(
        pcm,
        beam_size=1,
        best_of=1,
        temperature=0.0,
        without_timestamps=True,
        no_speech_threshold=0.6,
        condition_on_previous_text=False,
        vad_filter=False,
    )

    valid_texts: list[str] = []
    for seg in segments:
        if getattr(seg, "no_speech_prob", 0.0) > 0.65:
            continue
        if getattr(seg, "avg_logprob", 0.0) < -1.8:
            continue
        txt = seg.text.strip()
        if txt:
            valid_texts.append(txt)

    transcript = " ".join(valid_texts).strip()
    match = match_vocab(transcript, vocab_name)
    latency_ms = int((time.perf_counter() - t0) * 1000)

    return SttResult(
        label=match.label,
        confidence=match.score,
        raw_transcript=transcript,
        engine="whisper-base",
        latency_ms=latency_ms,
    )
