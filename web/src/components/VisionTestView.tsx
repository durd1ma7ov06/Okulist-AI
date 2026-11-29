import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Contrast,
  Eye,
  HelpCircle,
  LogOut,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useVoiceCommand, type VoiceStatusState } from '../hooks/useVoiceCommand'
import { translations } from '../i18n/translations'
import {
  LOGMAR_ROWS,
  MAX_TRIALS_PER_ROW,
  START_ROW_INDEX,
  TRIAL_TIMEOUT_SECONDS,
  assessOptotypeRenderability,
  calcOptotypeHeightPx,
  checkRowEarlyOutcome,
  decideNextStaircaseStep,
  generateRowDirections,
  generateRowLetters,
  logMarToDecimal,
  logMarToSnellen,
} from '../lib/optotype'
import { triggerHaptic } from '../lib/telegram'
import { playCue, playVoiceAnnouncement, stopVoiceAnnouncement } from '../lib/tts'
import type {
  Direction,
  EyeCode,
  EyeTestResultPayload,
  LangCode,
  OptotypeLetter,
  RowTrialRecord,
  TestMode,
} from '../types'
import { OptotypeSvg } from './OptotypeSvg'

interface VisionTestViewProps {
  lang: LangCode
  eye: EyeCode
  mode: TestMode
  pxPerMm: number
  distanceMm: number
  sessionId: string | null
  voiceEnabled: boolean
  onExit?: () => void
  onComplete: (result: EyeTestResultPayload) => void
}

function getVoiceStateMeta(
  state: VoiceStatusState,
  recognizedLabel: string | null,
  lang: LangCode,
): { text: string; toneClass: string } {
  const isRu = lang === 'ru'
  switch (state) {
    case 'requesting_permission':
      return {
        text: isRu ? 'Ожидание разрешения...' : 'Ruxsat kutilmoqda...',
        toneClass: 'bg-[var(--amber-soft)] text-[var(--warn)]',
      }
    case 'processing':
      return {
        text: isRu ? 'Проверка...' : 'Tekshirilmoqda...',
        toneClass: 'bg-[var(--mint-soft)] text-[var(--primary)]',
      }
    case 'recognized':
      return {
        text: isRu
          ? `Распознано: ${recognizedLabel ?? ''}`
          : `Tushunildi: ${recognizedLabel ?? ''}`,
        toneClass: 'bg-emerald-600 text-white',
      }
    case 'unrecognized':
      return {
        text: isRu
          ? 'Не распознано — повторите'
          : 'Tushunilmadi — qayta ayting',
        toneClass: 'bg-[var(--amber-soft)] text-[var(--warn)]',
      }
    case 'permission_denied':
      return {
        text: isRu ? 'Нет доступа к микрофону' : "Mikrofon ruxsati yo'q",
        toneClass: 'bg-red-500/15 text-[var(--bad)]',
      }
    case 'connection_error':
      return {
        text: isRu ? 'Нет связи' : "Aloqa yo'q",
        toneClass: 'bg-red-500/15 text-[var(--bad)]',
      }
    case 'paused':
      return {
        text: isRu ? 'Пауза' : 'Pauza',
        toneClass: 'bg-black/10 text-[var(--muted)] dark:bg-white/10',
      }
    case 'listening':
    default:
      return {
        text: isRu ? 'Слушаю...' : 'Tinglanyapti...',
        toneClass: 'bg-[var(--mint-soft)] text-[var(--primary)]',
      }
  }
}

export function VisionTestView({
  lang,
  eye,
  mode,
  pxPerMm,
  distanceMm,
  sessionId,
  voiceEnabled,
  onExit,
  onComplete,
}: VisionTestViewProps) {
  const isRu = lang === 'ru'
  const t = translations[lang]
  const [inverted, setInverted] = useState(false)
  const [muted, setMuted] = useState(false)
  const [pausedForTts, setPausedForTts] = useState(true)
  const [userPaused, setUserPaused] = useState(false)

  // Letters mode MUST NEVER display manual keyboard/letter buttons or fallback to buttons.
  const allowTapControls = mode === 'e_chart'

  const [rowIndex, setRowIndex] = useState<number>(START_ROW_INDEX)
  const [trialIndex, setTrialIndex] = useState<number>(0)
  const [trialResults, setTrialResults] = useState<boolean[]>([])
  const [secondsLeft, setSecondsLeft] = useState<number>(TRIAL_TIMEOUT_SECONDS)
  const [feedbackBadge, setFeedbackBadge] = useState<string | null>(null)

  const [items, setItems] = useState<(OptotypeLetter | Direction)[]>(() =>
    mode === 'letters'
      ? generateRowLetters(MAX_TRIALS_PER_ROW)
      : generateRowDirections(MAX_TRIALS_PER_ROW),
  )
  const completedRowsRef = useRef<RowTrialRecord[]>([])
  const currentTrialsRef = useRef<RowTrialRecord['trials']>([])
  const completedSentRef = useRef(false)
  const totalAnsweredRef = useRef(0)
  const [answeredCount, setAnsweredCount] = useState(0)

  const currentLogMar = LOGMAR_ROWS[rowIndex]
  const optotypePx = useMemo(
    () => calcOptotypeHeightPx(currentLogMar, distanceMm, pxPerMm),
    [currentLogMar, distanceMm, pxPerMm],
  )
  const renderability = useMemo(
    () => assessOptotypeRenderability(optotypePx),
    [optotypePx],
  )

  useEffect(() => {
    let active = true
    const key =
      eye === 'OD'
        ? mode === 'letters'
          ? 'test_od_letters'
          : 'test_od_echart'
        : mode === 'letters'
          ? 'test_os_letters'
          : 'test_os_echart'

    setPausedForTts(true)
    playVoiceAnnouncement(key, lang, '', muted || (mode !== 'letters' && !voiceEnabled)).finally(() => {
      if (active) {
        setPausedForTts(false)
        playCue('listen', muted || (mode !== 'letters' && !voiceEnabled))
      }
    })
    return () => {
      active = false
      stopVoiceAnnouncement()
    }
  }, [eye, lang, mode, muted, voiceEnabled])

  const finishEye = useCallback(
    (bestLogMar: number, rows: RowTrialRecord[]) => {
      if (completedSentRef.current) return
      completedSentRef.current = true
      onComplete({
        eye,
        mode,
        distance_mm: distanceMm,
        px_per_mm: pxPerMm,
        best_logmar: bestLogMar,
        decimal: logMarToDecimal(bestLogMar),
        snellen: logMarToSnellen(bestLogMar),
        rows,
      })
    },
    [distanceMm, eye, mode, onComplete, pxPerMm],
  )

  useEffect(() => {
    if (!renderability.usable) {
      const passed = completedRowsRef.current.filter((r) => r.passed)
      const best =
        passed.length > 0 ? Math.min(...passed.map((r) => r.logmar)) : currentLogMar
      finishEye(best, [
        ...completedRowsRef.current,
        {
          logmar: currentLogMar,
          trials: [],
          correctCount: 0,
          passed: false,
          skippedTooSmall: true,
        },
      ])
    }
  }, [currentLogMar, finishEye, renderability.usable])

  const submitAnswer = useCallback(
    (answer: string, timedOut = false, viaVoice = false) => {
      if (completedSentRef.current) return
      const expected = String(items[trialIndex])
      const isCorrect = answer === expected

      totalAnsweredRef.current += 1
      setAnsweredCount(totalAnsweredRef.current)

      if (viaVoice) {
        setFeedbackBadge(answer === 'unknown' ? t.directions.unknown : answer.toUpperCase())
        playCue('ok', muted)
        window.setTimeout(() => setFeedbackBadge(null), 650)
      } else if (isCorrect) {
        triggerHaptic('light')
      }

      const nextTrials = [
        ...currentTrialsRef.current,
        { expected, answer, correct: isCorrect, timedOut, viaVoice },
      ]
      currentTrialsRef.current = nextTrials
      setTrialResults(nextTrials.map((x) => x.correct))

      const outcome = checkRowEarlyOutcome(nextTrials)
      if (outcome === 'continue' && trialIndex + 1 < MAX_TRIALS_PER_ROW) {
        setTrialIndex(trialIndex + 1)
        setSecondsLeft(TRIAL_TIMEOUT_SECONDS)
        return
      }

      const passed = outcome === 'pass'
      const correctCount = nextTrials.filter((item) => item.correct).length
      const rowRecord: RowTrialRecord = {
        logmar: currentLogMar,
        trials: nextTrials,
        correctCount,
        passed,
      }
      const allRows = [...completedRowsRef.current, rowRecord]
      completedRowsRef.current = allRows
      currentTrialsRef.current = []

      const decision = decideNextStaircaseStep(rowIndex, passed, allRows)
      if (decision.done || decision.nextRowIndex === null) {
        triggerHaptic('success')
        finishEye(decision.bestLogMar, allRows)
      } else {
        setRowIndex(decision.nextRowIndex)
        setTrialIndex(0)
        setTrialResults([])
        setSecondsLeft(TRIAL_TIMEOUT_SECONDS)
        setItems(
          mode === 'letters'
            ? generateRowLetters(MAX_TRIALS_PER_ROW)
            : generateRowDirections(MAX_TRIALS_PER_ROW),
        )
      }
    },
    [currentLogMar, finishEye, items, mode, muted, rowIndex, t.directions.unknown, trialIndex],
  )

  const voice = useVoiceCommand({
    enabled: mode === 'letters' ? true : voiceEnabled,
    paused: pausedForTts || userPaused,
    vocab: mode === 'letters' ? 'letters' : 'directions',
    lang,
    sessionId,
    expected: String(items[trialIndex]),
    onRecognized: (label) => submitAnswer(label, false, true),
    onUnrecognized: () => playCue('retry', muted),
  })

  useEffect(() => {
    if (
      pausedForTts ||
      userPaused ||
      voice.isListeningSpeech ||
      voice.isProcessing ||
      (mode === 'letters' && (voice.micDenied || voice.voiceState === 'connection_error'))
    ) {
      return
    }
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          submitAnswer('unknown', true, false)
          return TRIAL_TIMEOUT_SECONDS
        }
        return prev - 1
      })
    }, 1000)
    return () => window.clearInterval(id)
  }, [
    mode,
    pausedForTts,
    submitAnswer,
    userPaused,
    voice.isListeningSpeech,
    voice.isProcessing,
    voice.micDenied,
    voice.voiceState,
  ])

  const currentItem = items[trialIndex]
  const stageBg = inverted ? 'bg-[#0b1517] text-white border-white/15' : 'bg-white text-[#173438] border-[var(--border)]'
  const statusMeta = getVoiceStateMeta(voice.voiceState, voice.recognizedLabel, lang)
  const waveBars = [0.4, 0.72, 0.95, 0.65, 1.0, 0.8, 0.5, 0.9, 0.6, 0.45]
  const progressPct = Math.min(100, Math.max(8, Math.round(((rowIndex + 1) / LOGMAR_ROWS.length) * 100)))

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-3.5">
      {/* Top Test Header */}
      <div className="glass-panel flex flex-wrap items-center justify-between gap-2.5 rounded-[20px] px-4 py-3">
        <div className="flex items-center gap-2.5">
          {onExit && (
            <button
              type="button"
              onClick={() => {
                stopVoiceAnnouncement()
                onExit()
              }}
              aria-label={isRu ? 'Выйти из теста' : 'Testdan chiqish'}
              className="glass-sub inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-bold text-[var(--muted)] hover:text-[var(--text)]"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{isRu ? 'Выйти' : 'Chiqish'}</span>
            </button>
          )}
          <div>
            <h2 className="text-sm font-extrabold sm:text-base">
              {mode === 'letters'
                ? isRu
                  ? 'Тест букв · Голосовой ответ'
                  : "Harf testi · Og'zaki javob"
                : isRu
                  ? 'Направление E'
                  : "E harfi yo'nalishi"}
            </h2>
            <p className="text-[11px] text-[var(--muted)]">
              {isRu ? 'Оценка остроты зрения' : "Ko'rish o'tkirligini baholash"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--mint-soft)] px-3 py-1 text-xs font-bold text-[var(--primary)]">
            <Eye className="h-3.5 w-3.5" />
            {eye === 'OD' ? t.testEyeRight : t.testEyeLeft}
          </span>
          <span className="tabular-nums glass-sub rounded-full px-3 py-1 text-xs font-bold">
            {logMarToSnellen(currentLogMar)} ({logMarToDecimal(currentLogMar)})
          </span>
          <span className="tabular-nums glass-sub rounded-full px-2.5 py-1 text-xs font-semibold text-[var(--muted)]">
            {secondsLeft}s
          </span>
          <button
            type="button"
            onClick={() => setUserPaused((p) => !p)}
            aria-label={userPaused ? 'Resume' : 'Pause'}
            className="glass-sub flex h-8 w-8 items-center justify-center rounded-full"
          >
            {userPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            aria-label="Mute"
            className="glass-sub flex h-8 w-8 items-center justify-center rounded-full"
          >
            {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => setInverted((v) => !v)}
            aria-label={t.testPolarityToggle}
            className="glass-sub hidden h-8 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold sm:inline-flex"
          >
            <Contrast className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Progress Row */}
      <div className="flex items-center gap-3 px-1">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-black/5 dark:bg-white/10">
          <div
            className="h-full rounded-full bg-[var(--primary)] transition-[width] duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <span className="tabular-nums text-xs font-bold text-[var(--muted)]">
          {isRu ? `Шаг ${rowIndex + 1}/${LOGMAR_ROWS.length}` : `${rowIndex + 1}/${LOGMAR_ROWS.length} · ${answeredCount} javob`}
        </span>
      </div>

      {/* Pure White / Undecorated Optotype Canvas + Voice Control Area */}
      <div
        className={`flex min-h-[64vh] flex-col justify-between rounded-[26px] border p-5 shadow-sm transition-colors sm:p-8 ${stageBg}`}
      >
        {/* Row trial indicator dots */}
        <div className="flex items-center justify-center gap-1.5" aria-label="Row trials">
          {[0, 1, 2].map((i) => {
            const status = trialResults[i]
            const cls =
              status === true
                ? 'bg-emerald-500'
                : status === false
                  ? 'bg-amber-500'
                  : i === trialIndex
                    ? 'bg-[var(--primary)]'
                    : 'bg-current opacity-15'
            return <span key={i} className={`h-2.5 w-2.5 rounded-full ${cls}`} />
          })}
        </div>

        {/* Centered Single Upright Letter (Pure, No Distracting Decoration) */}
        <div className="relative flex flex-1 flex-col items-center justify-center py-6">
          <div className="flex min-h-[190px] w-full items-center justify-center sm:min-h-[220px]">
            <OptotypeSvg
              letter={mode === 'letters' ? (currentItem as OptotypeLetter) : 'E'}
              direction={mode === 'e_chart' ? (currentItem as Direction) : undefined}
              sizePx={optotypePx}
              inverted={inverted}
            />
          </div>

          {feedbackBadge && (
            <span className="mt-2 rounded-full bg-emerald-600 px-4 py-1 text-xs font-bold text-white shadow">
              {isRu ? `Распознано: ${feedbackBadge}` : `Tushunildi: ${feedbackBadge}`} ✓
            </span>
          )}
        </div>

        {/* Bottom Interaction Section */}
        {mode === 'letters' ? (
          <div className="mx-auto flex w-full max-w-md flex-col items-center gap-3 text-center">
            {voice.micDenied ? (
              <div className="w-full rounded-2xl border border-[var(--bad)]/30 bg-red-500/5 p-4 text-center">
                <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-red-500/15 text-[var(--bad)]">
                  <MicOff className="h-5 w-5" />
                </div>
                <p className="text-sm font-extrabold text-[var(--bad)]">
                  {isRu ? 'Нет доступа к микрофону' : "Mikrofon ruxsati yo'q"}
                </p>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  {isRu
                    ? 'В тесте букв ответ принимается только голосом. Разрешите микрофон или выйдите из теста.'
                    : "Harf testida javob faqat og'zaki qabul qilinadi (tugma/klaviatura ishlatilmaydi). Mikrofonga ruxsat bering yoki testdan chiqing."}
                </p>
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => voice.requestPermission()}
                    className="glass-cta min-h-[42px] rounded-xl px-4 text-xs font-bold"
                  >
                    {isRu ? 'Разрешить микрофон' : 'Mikrofonga ruxsat berish'}
                  </button>
                  <button
                    type="button"
                    onClick={() => voice.retryListening()}
                    className="glass-sub min-h-[42px] rounded-xl px-4 text-xs font-bold"
                  >
                    {isRu ? 'Повторить' : 'Qayta urinish'}
                  </button>
                  {onExit && (
                    <button
                      type="button"
                      onClick={() => {
                        stopVoiceAnnouncement()
                        onExit()
                      }}
                      className="rounded-xl border border-[var(--bad)]/35 px-4 text-xs font-bold text-[var(--bad)] min-h-[42px]"
                    >
                      {isRu ? 'Выйти из теста' : 'Testdan chiqish'}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <>
                <p className="text-sm font-bold sm:text-base">
                  {isRu ? 'Произнесите букву вслух' : "Ko'rgan harfni ovozda ayting"}
                </p>

                {/* Waveform + Central Mic Emblem */}
                <div className="flex items-center justify-center gap-3">
                  <div className="flex h-9 items-center gap-1" aria-hidden="true">
                    {waveBars.slice(0, 5).map((m, idx) => {
                      const activeH = Math.max(8, Math.round(10 + voice.volumeLevel * 26 * m))
                      return (
                        <span
                          key={idx}
                          className="w-1 rounded-full bg-[var(--primary)]/70 transition-[height] duration-75"
                          style={{ height: `${activeH}px` }}
                        />
                      )
                    })}
                  </div>

                  <div
                    className={`flex h-16 w-16 items-center justify-center rounded-full shadow-md transition-transform ${
                      voice.voiceState === 'paused'
                        ? 'bg-neutral-400 text-white'
                        : 'glass-cta scale-100'
                    }`}
                  >
                    <Mic className="h-7 w-7" />
                  </div>

                  <div className="flex h-9 items-center gap-1" aria-hidden="true">
                    {waveBars.slice(5).map((m, idx) => {
                      const activeH = Math.max(8, Math.round(10 + voice.volumeLevel * 26 * m))
                      return (
                        <span
                          key={idx}
                          className="w-1 rounded-full bg-[var(--primary)]/70 transition-[height] duration-75"
                          style={{ height: `${activeH}px` }}
                        />
                      )
                    })}
                  </div>
                </div>

                {/* Live Voice Status Badge */}
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold ${statusMeta.toneClass}`}
                  >
                    {statusMeta.text}
                  </span>
                  {voice.lastTranscript && (
                    <span className="text-[11px] font-medium text-[var(--muted)]">
                      “{voice.lastTranscript}”
                    </span>
                  )}
                </div>

                {/* Retry & "Ko'rmadim" non-letter controls */}
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => voice.retryListening()}
                    className="glass-sub inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-4 text-xs font-bold"
                  >
                    <RotateCcw className="h-3.5 w-3.5 text-[var(--primary)]" />
                    {isRu ? 'Не расслышали? Повторить' : 'Eshitilmadi? Qayta urinish'}
                  </button>
                  <button
                    type="button"
                    onClick={() => submitAnswer('unknown', false, false)}
                    className="rounded-full border border-[var(--border)] px-4 min-h-[40px] text-xs font-semibold text-[var(--muted)] hover:text-[var(--text)]"
                  >
                    {isRu ? 'Не вижу (пропустить)' : "Ko'rmadim"}
                  </button>
                </div>

                <p className="text-[11px] text-[var(--muted)]">
                  {isRu
                    ? 'Голосовая команда: «Не вижу» • Клавиатура отключена'
                    : "Ovozli buyruq: «Ko'rmadim» deb ayting • Klaviatura/tugma ishlatilmaydi"}
                </p>
              </>
            )}
          </div>
        ) : (
          /* Tumbling E legacy clinical tool (if opened from clinical suite) */
          allowTapControls && (
            <div className="mx-auto grid w-full max-w-sm grid-cols-3 gap-2">
              <div />
              <button
                type="button"
                onClick={() => submitAnswer('up')}
                className="glass-sub flex min-h-[52px] items-center justify-center gap-1 rounded-2xl text-xs font-bold"
              >
                <ArrowUp className="h-4 w-4" />
                {t.directions.up}
              </button>
              <div />
              <button
                type="button"
                onClick={() => submitAnswer('left')}
                className="glass-sub flex min-h-[52px] items-center justify-center gap-1 rounded-2xl text-xs font-bold"
              >
                <ArrowLeft className="h-4 w-4" />
                {t.directions.left}
              </button>
              <button
                type="button"
                onClick={() => submitAnswer('unknown')}
                className="glass-sub flex min-h-[52px] items-center justify-center gap-1 rounded-2xl text-xs font-semibold text-[var(--muted)]"
              >
                <HelpCircle className="h-4 w-4" />
                {t.directions.unknown}
              </button>
              <button
                type="button"
                onClick={() => submitAnswer('right')}
                className="glass-sub flex min-h-[52px] items-center justify-center gap-1 rounded-2xl text-xs font-bold"
              >
                {t.directions.right}
                <ArrowRight className="h-4 w-4" />
              </button>
              <div />
              <button
                type="button"
                onClick={() => submitAnswer('down')}
                className="glass-sub flex min-h-[52px] items-center justify-center gap-1 rounded-2xl text-xs font-bold"
              >
                <ArrowDown className="h-4 w-4" />
                {t.directions.down}
              </button>
              <div />
            </div>
          )
        )}
      </div>
    </div>
  )
}
