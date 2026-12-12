import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { LangCode, VocabType } from '../types'
import { sendSttCommand } from '../lib/api'
import { matchVocab } from '../lib/vocabMatcher'

export type VoiceStatusState =
  | 'idle'
  | 'requesting_permission'
  | 'listening'
  | 'processing'
  | 'recognized'
  | 'unrecognized'
  | 'permission_denied'
  | 'connection_error'
  | 'paused'

interface UseVoiceCommandOptions {
  enabled: boolean
  paused?: boolean
  vocab: VocabType
  lang: LangCode
  sessionId: string | null
  expected?: string
  trialKey?: string
  onRecognized: (label: string, rawText: string) => void
  onUnrecognized?: (rawText: string) => void
}

interface SpeechRecognitionLike {
  continuous: boolean
  interimResults: boolean
  maxAlternatives?: number
  lang: string
  onresult: ((ev: {
    results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }>
  }) => void) | null
  onerror: ((ev: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}

export function useVoiceCommand({
  enabled,
  paused = false,
  vocab,
  lang,
  sessionId,
  expected,
  trialKey,
  onRecognized,
  onUnrecognized,
}: UseVoiceCommandOptions) {
  const [micReady, setMicReady] = useState(false)
  const [micDenied, setMicDenied] = useState(false)
  const [isListeningSpeech, setIsListeningSpeech] = useState(false)
  const [isProcessing, setIsProcessing] = useState(false)
  const [volumeLevel, setVolumeLevel] = useState(0)
  const [lastTranscript, setLastTranscript] = useState('')
  const [recognizedLabel, setRecognizedLabel] = useState<string | null>(null)
  const [voiceState, setVoiceState] = useState<VoiceStatusState>('idle')
  const [srLocaleIndex, setSrLocaleIndex] = useState(0)
  const [micAttempt, setMicAttempt] = useState(0)

  const streamRef = useRef<MediaStream | null>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const isSpeakingRef = useRef(false)
  const cooldownUntilRef = useRef(0)
  const acceptedTrialRef = useRef<string | null>(null)
  const activeTrialRef = useRef(trialKey ?? expected ?? vocab)
  const activeRef = useRef(true)
  const enabledRef = useRef(enabled)
  enabledRef.current = enabled

  const onRecognizedRef = useRef(onRecognized)
  const onUnrecognizedRef = useRef(onUnrecognized)
  const expectedRef = useRef(expected)
  onRecognizedRef.current = onRecognized
  onUnrecognizedRef.current = onUnrecognized
  expectedRef.current = expected

  const srLocales = useMemo(
    () =>
      vocab === 'sivtsev' || lang === 'ru'
        ? ['ru-RU', 'en-US']
        : ['uz-UZ', 'ru-RU', 'en-US'],
    [lang, vocab],
  )
  const activeTrial = trialKey ?? expected ?? vocab
  if (activeTrialRef.current !== activeTrial) {
    activeTrialRef.current = activeTrial
    acceptedTrialRef.current = null
    cooldownUntilRef.current = Date.now() + 250
  }

  useEffect(() => {
    activeRef.current = true
    return () => { activeRef.current = false }
  }, [])

  useEffect(() => {
    setLastTranscript('')
    setRecognizedLabel(null)
    setVoiceState((previous) =>
      previous === 'recognized' || previous === 'unrecognized' ? 'listening' : previous,
    )
  }, [activeTrial])

  const markMatched = useCallback((label: string, rawText: string) => {
    if (!activeRef.current || !enabledRef.current) return
    if (acceptedTrialRef.current === activeTrialRef.current) return
    acceptedTrialRef.current = activeTrialRef.current
    cooldownUntilRef.current = Date.now() + 950
    setIsListeningSpeech(false)
    setRecognizedLabel(label)
    setVoiceState('recognized')
    window.setTimeout(() => {
      setRecognizedLabel(null)
      setVoiceState((prev) => (prev === 'recognized' ? 'listening' : prev))
    }, 850)
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      try {
        recorderRef.current.stop()
      } catch {
        // ignore
      }
    }
    onRecognizedRef.current(label, rawText)
  }, [])

  const cleanup = useCallback(() => {
    try {
      recognitionRef.current?.stop()
    } catch {
      // ignore
    }
    recognitionRef.current = null

    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop()
      } catch {
        // ignore
      }
    }
    recorderRef.current = null

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop())
      streamRef.current = null
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => undefined)
      audioCtxRef.current = null
    }
    analyserRef.current = null
    isSpeakingRef.current = false
    setIsListeningSpeech(false)
    setMicReady(false)
    setVolumeLevel(0)
  }, [])

  useEffect(() => {
    if (!enabled) {
      cleanup()
      setVoiceState('idle')
      return
    }
    let cancelled = false
    setVoiceState('requesting_permission')
    setMicDenied(false)

    async function startMic() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setMicDenied(true)
        setVoiceState('permission_denied')
        return
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        })
        if (cancelled) {
          stream.getTracks().forEach((tr) => tr.stop())
          return
        }
        streamRef.current = stream
        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
        const ctx = new Ctx()
        audioCtxRef.current = ctx
        const src = ctx.createMediaStreamSource(stream)
        const analyser = ctx.createAnalyser()
        analyser.fftSize = 512
        src.connect(analyser)
        analyserRef.current = analyser

        setMicDenied(false)
        setMicReady(true)
        setVoiceState(paused ? 'paused' : 'listening')
      } catch {
        setMicDenied(true)
        setVoiceState('permission_denied')
      }
    }

    startMic()
    return () => {
      cancelled = true
      cleanup()
    }
  }, [cleanup, enabled, micAttempt])

  // Layer A: Browser SpeechRecognition with interimResults + automatic locale fallback
  useEffect(() => {
    if (!enabled || !micReady || paused) {
      try {
        recognitionRef.current?.stop()
      } catch {
        // ignore
      }
      return
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike
      webkitSpeechRecognition?: new () => SpeechRecognitionLike
    }
    const SR = win.SpeechRecognition || win.webkitSpeechRecognition
    if (!SR) return

    let stopped = false
    const activeLocale = srLocales[srLocaleIndex % srLocales.length]
    const rec = new SR()
    rec.continuous = true
    rec.interimResults = false
    rec.maxAlternatives = 5
    rec.lang = activeLocale

    rec.onresult = (event) => {
      if (Date.now() < cooldownUntilRef.current) return
      const latest = event.results[event.results.length - 1]
      if (!latest?.isFinal || acceptedTrialRef.current === activeTrialRef.current) return

      const alts: string[] = []
      for (let i = 0; i < latest.length; i++) {
        const txt = latest[i]?.transcript?.trim()
        if (txt) alts.push(txt)
      }
      if (alts.length === 0) return
      setLastTranscript(alts[0])

      for (const alt of alts) {
        const matched = matchVocab(alt, vocab)
        if (matched.label && matched.confidence >= 0.78) {
          markMatched(matched.label, alt)
          return
        }
      }
      setVoiceState('unrecognized')
      onUnrecognizedRef.current?.(alts[0])
    }

    rec.onerror = (ev) => {
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        setMicDenied(true)
        setVoiceState('permission_denied')
      } else if (ev.error === 'network') {
        setVoiceState('connection_error')
      } else if (ev.error === 'language-not-supported') {
        setSrLocaleIndex((idx) => Math.min(idx + 1, srLocales.length - 1))
      }
    }

    rec.onend = () => {
      if (!stopped && enabled && !paused) {
        window.setTimeout(() => {
          try {
            rec.start()
          } catch {
            // ignore
          }
        }, 200)
      }
    }

    try {
      rec.start()
      recognitionRef.current = rec
    } catch {
      // ignore
    }

    return () => {
      stopped = true
      try {
        rec.stop()
      } catch {
        // ignore
      }
      recognitionRef.current = null
    }
  }, [enabled, markMatched, micReady, paused, srLocaleIndex, srLocales, vocab])

  // Layer B: Adaptive Noise-Floor Energy VAD + MediaRecorder -> faster-whisper backend
  useEffect(() => {
    if (!enabled || !micReady || paused) return

    const analyser = analyserRef.current
    const stream = streamRef.current
    if (!analyser || !stream) return

    const data = new Uint8Array(analyser.fftSize)
    let rafId = 0
    let silenceFrames = 0
    let speechStartedAt = 0
    let noiseFloor = 0.01

    const startSnippetRecording = () => {
      if (isSpeakingRef.current || typeof MediaRecorder === 'undefined') return
      if (acceptedTrialRef.current === activeTrialRef.current) return
      const recordingTrial = activeTrialRef.current
      isSpeakingRef.current = true
      setIsListeningSpeech(true)
      speechStartedAt = Date.now()
      silenceFrames = 0

      const chunks: BlobPart[] = []
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : ''

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream)
      recorderRef.current = recorder

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data)
      }

      recorder.onstop = async () => {
        const spokeDuration = Date.now() - speechStartedAt
        isSpeakingRef.current = false
        setIsListeningSpeech(false)

        if (
          !activeRef.current || !enabledRef.current ||
          Date.now() < cooldownUntilRef.current ||
          recordingTrial !== activeTrialRef.current ||
          acceptedTrialRef.current === recordingTrial
        ) return
        if (spokeDuration < 110) return

        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' })
        if (blob.size < 650) return

        setIsProcessing(true)
        setVoiceState('processing')
        try {
          const res = await sendSttCommand(blob, vocab, sessionId, expectedRef.current)
          if (
            !activeRef.current || !enabledRef.current ||
            Date.now() < cooldownUntilRef.current ||
            recordingTrial !== activeTrialRef.current ||
            acceptedTrialRef.current === recordingTrial
          ) return
          if (res.raw_transcript) {
            setLastTranscript(res.raw_transcript)
          }
          const verified = matchVocab(res.raw_transcript || '', vocab)
          const sttConfirmed =
            res.label &&
            res.confidence >= 0.78 &&
            (res.label === verified.label || verified.label === null)
          if (sttConfirmed && res.label) {
            markMatched(res.label, res.raw_transcript || res.label)
          } else {
            setVoiceState('unrecognized')
            if (res.raw_transcript) {
              onUnrecognizedRef.current?.(res.raw_transcript)
            }
          }
        } catch {
          if (recordingTrial === activeTrialRef.current && acceptedTrialRef.current !== recordingTrial) {
            setVoiceState('connection_error')
          }
        } finally {
          setIsProcessing(false)
        }
      }

      recorder.start(150)
      window.setTimeout(() => {
        if (recorder.state === 'recording') {
          recorder.stop()
        }
      }, 1100)
    }

    const tick = () => {
      analyser.getByteTimeDomainData(data)
      let sum = 0
      for (let i = 0; i < data.length; i++) {
        const v = (data[i] - 128) / 128
        sum += v * v
      }
      const rms = Math.sqrt(sum / data.length)
      setVolumeLevel(Math.min(1, rms * 7))

      if (!isSpeakingRef.current) {
        // Slowly adapt ambient noise floor when quiet
        if (rms < 0.04) {
          noiseFloor = noiseFloor * 0.96 + rms * 0.04
        }
        const triggerThreshold = Math.max(0.015, noiseFloor * 2.3)
        if (rms > triggerThreshold && Date.now() > cooldownUntilRef.current) {
          startSnippetRecording()
        }
      } else {
        const stopThreshold = Math.max(0.011, noiseFloor * 1.5)
        const elapsed = Date.now() - speechStartedAt
        if (rms < stopThreshold) {
          silenceFrames += 1
          if (elapsed >= 220 && silenceFrames > 14 && recorderRef.current?.state === 'recording') {
            recorderRef.current.stop()
          }
        } else {
          silenceFrames = 0
        }
      }

      rafId = window.requestAnimationFrame(tick)
    }

    rafId = window.requestAnimationFrame(tick)
    return () => {
      window.cancelAnimationFrame(rafId)
    }
  }, [enabled, markMatched, micReady, paused, sessionId, vocab])

  const requestPermission = useCallback(() => {
    setMicDenied(false)
    setVoiceState('requesting_permission')
    setMicAttempt((n) => n + 1)
  }, [])

  const retryListening = useCallback(() => {
    cooldownUntilRef.current = 0
    setLastTranscript('')
    setRecognizedLabel(null)
    if (micDenied || !micReady) {
      requestPermission()
      return
    }
    setVoiceState(paused ? 'paused' : 'listening')
    try {
      recognitionRef.current?.stop()
    } catch {
      // onend restarts automatically
    }
  }, [micDenied, micReady, paused, requestPermission])

  const effectiveVoiceState: VoiceStatusState = !enabled
    ? 'idle'
    : micDenied
      ? 'permission_denied'
      : paused
        ? 'paused'
        : isProcessing
          ? 'processing'
          : isListeningSpeech
            ? 'listening'
            : voiceState

  return {
    micReady,
    micDenied,
    isListeningSpeech,
    isProcessing,
    volumeLevel,
    lastTranscript,
    recognizedLabel,
    voiceState: effectiveVoiceState,
    requestPermission,
    retryListening,
  }
}
