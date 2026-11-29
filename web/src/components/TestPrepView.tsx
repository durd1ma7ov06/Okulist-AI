import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  Mic,
  MicOff,
  Palette,
  RotateCcw,
  Smartphone,
  Sun,
} from 'lucide-react'
import { useState } from 'react'
import type { LangCode, SessionKind } from '../types'

export interface PrepStartPayload {
  fullName: string
  usesGlasses: boolean
  urgentSymptoms: boolean
}

interface TestPrepViewProps {
  lang: LangCode
  sessionKind: SessionKind
  initialName: string
  initialGlasses?: boolean
  busy?: boolean
  onStart: (payload: PrepStartPayload) => Promise<void> | void
  onBack: () => void
}

export function TestPrepView({
  lang,
  sessionKind,
  initialName,
  initialGlasses = false,
  busy = false,
  onStart,
  onBack,
}: TestPrepViewProps) {
  const isRu = lang === 'ru'
  const needsMic = sessionKind !== 'color'

  const [fullName, setFullName] = useState(initialName)
  const [usesGlasses, setUsesGlasses] = useState(initialGlasses)
  const [urgentSymptoms, setUrgentSymptoms] = useState(false)

  const [micStatus, setMicStatus] = useState<'idle' | 'checking' | 'granted' | 'denied'>('idle')
  const [nameError, setNameError] = useState(false)

  const requestMicPermission = async (): Promise<boolean> => {
    if (!needsMic) return true
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicStatus('denied')
      return false
    }
    setMicStatus('checking')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      stream.getTracks().forEach((tr) => tr.stop())
      setMicStatus('granted')
      return true
    } catch {
      setMicStatus('denied')
      return false
    }
  }

  const handleBegin = async () => {
    const cleanName = fullName.trim()
    if (cleanName.length < 2) {
      setNameError(true)
      return
    }
    setNameError(false)

    if (urgentSymptoms) {
      await onStart({ fullName: cleanName, usesGlasses, urgentSymptoms: true })
      return
    }

    if (needsMic && micStatus !== 'granted') {
      await requestMicPermission()
      // Even if permission was denied right here, allow navigating or retrying clearly inside VisionTestView,
      // OR keep them on Prep if they prefer; VisionTestView handles denied mic strictly without manual fallback.
    }

    await onStart({ fullName: cleanName, usesGlasses, urgentSymptoms: false })
  }

  const title =
    sessionKind === 'color'
      ? isRu
        ? 'Тест цветов · Подготовка'
        : 'Rang testi · Tayyorlanish'
      : sessionKind === 'combined' || sessionKind === 'full'
        ? isRu
          ? 'Полный скрининг · Подготовка'
          : 'Skrining · Tayyorlanish'
        : isRu
          ? 'Тест букв · Подготовка'
          : 'Harf testi · Tayyorlanish'

  const checklist = [
    {
      icon: Eye,
      text: isRu
        ? 'Ваши глаза расслаблены и вы чувствуете себя спокойно?'
        : "Ko'zingiz qulay holatda va xotirjammi?",
    },
    {
      icon: Sun,
      text: isRu
        ? 'В комнате достаточно света и на экране нет бликов?'
        : "Yorug'lik yetarli va ekranda aks (yaltirash) yo'qmi?",
    },
    {
      icon: Smartphone,
      text:
        sessionKind === 'color'
          ? isRu
            ? 'Отключите фильтр синего света (Night Shift) и поставьте комфортную яркость.'
            : "Tungi rejim / «ko'k nur filtri»ni o'chirib, ekran yorqinligini qulay darajaga qo'ying."
          : isRu
            ? 'Комфортная яркость экрана (не слишком тускло и не слишком ярко)?'
            : "Ekran yorqinligi qulay (ortiqcha qorong'i yoki juda yorug' emasmi)?",
    },
  ]

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="glass-panel inline-flex min-h-[42px] items-center gap-2 rounded-2xl px-3.5 text-xs font-bold"
        >
          <ArrowLeft className="h-4 w-4" />
          {isRu ? 'Назад' : 'Orqaga'}
        </button>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--mint-soft)] px-3 py-1 text-xs font-bold text-[var(--primary)]">
          {sessionKind === 'color' ? <Palette className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
          {sessionKind === 'color'
            ? isRu
              ? 'Только нажатие'
              : 'Faqat bosib tanlash'
            : isRu
              ? 'Только голос'
              : "Og'zaki javob"}
        </span>
      </div>

      {/* Main Prep Card */}
      <div className="glass-panel rounded-[24px] p-5 sm:p-7">
        <h1 className="text-xl font-extrabold sm:text-2xl">{title}</h1>
        <p className="mt-1 text-sm text-[var(--muted)]">
          {isRu ? 'Перед началом проверьте следующие условия:' : 'Testdan oldin quyidagilarni tekshiring:'}
        </p>

        {/* Patient quick confirmation */}
        <div className="mt-4 grid grid-cols-1 gap-3 rounded-2xl border border-[var(--border)] bg-[var(--bg)]/70 p-4 sm:grid-cols-[1fr_auto]">
          <label className="block text-xs font-bold">
            {isRu ? 'Имя и фамилия *' : 'Ism va familiya *'}
            <input
              type="text"
              value={fullName}
              onChange={(e) => {
                setFullName(e.target.value)
                if (nameError) setNameError(false)
              }}
              placeholder={isRu ? 'Например: Азиза Каримова' : 'Masalan: Aziza Karimova'}
              className={`mt-1 w-full rounded-xl border bg-[var(--surface)] px-3.5 py-2.5 text-sm font-medium outline-none ${
                nameError ? 'border-[var(--bad)]' : 'border-[var(--border)] focus:border-[var(--primary)]'
              }`}
            />
            {nameError && (
              <span className="mt-1 block text-[11px] text-[var(--bad)]">
                {isRu ? 'Введите имя (минимум 2 буквы)' : 'Iltimos, ismingizni kiriting (kamida 2 harf)'}
              </span>
            )}
          </label>

          <div className="text-xs font-bold">
            <span>{isRu ? 'Очки / линзы' : "Ko'zoynak / linza"}</span>
            <div className="mt-1 flex gap-1.5">
              {[
                [false, isRu ? 'Нет' : "Yo'q"],
                [true, isRu ? 'Есть' : 'Taqaman'],
              ].map(([val, lbl]) => (
                <button
                  key={String(val)}
                  type="button"
                  onClick={() => setUsesGlasses(Boolean(val))}
                  className={`min-h-[42px] rounded-xl border px-3 text-xs font-bold transition-colors ${
                    usesGlasses === val
                      ? 'border-[var(--primary)] bg-[var(--primary)] text-white'
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Visual Readiness Checklist */}
        <div className="mt-4 flex flex-col gap-2.5">
          {checklist.map((item, idx) => {
            const Icon = item.icon
            return (
              <div
                key={idx}
                className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--mint-soft)] text-[var(--primary)]">
                    <Icon className="h-4 w-4" />
                  </div>
                  <span className="text-sm font-medium">{item.text}</span>
                </div>
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
              </div>
            )
          })}

          {/* Microphone card ONLY for voice-first letters test */}
          {needsMic && (
            <div
              className={`rounded-2xl border p-4 ${
                micStatus === 'denied'
                  ? 'border-[var(--bad)]/40 bg-red-500/5'
                  : 'border-[var(--primary)]/25 bg-[var(--mint-soft)]/70'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                      micStatus === 'denied'
                        ? 'bg-red-500/15 text-[var(--bad)]'
                        : 'bg-[var(--primary)] text-white'
                    }`}
                  >
                    {micStatus === 'denied' ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
                  </div>
                  <div>
                    <p className="text-sm font-extrabold">
                      {micStatus === 'granted'
                        ? isRu
                          ? 'Микрофон разрешён ✓'
                          : 'Mikrofon ruxsati tayyor ✓'
                        : micStatus === 'denied'
                          ? isRu
                            ? 'Нет доступа к микрофону'
                            : "Mikrofon ruxsati berilmadi"
                          : isRu
                            ? 'Разрешение микрофона'
                            : 'Mikrofon ruxsati'}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--muted)]">
                      {micStatus === 'denied'
                        ? isRu
                          ? 'Разрешите доступ к микрофону в настройках браузера и нажмите «Повторить».'
                          : "Harf testida faqat ovoz ishlaydi. Brauzer/Telegram sozlamasidan mikrofonni yoqib, «Qayta urinish»ni bosing."
                        : isRu
                          ? 'В тесте букв ответ принимается только голосом.'
                          : "Harf testida javobingizni ovoz orqali qabul qilish uchun mikrofon kerak."}
                    </p>
                  </div>
                </div>

                {micStatus !== 'granted' && (
                  <button
                    type="button"
                    disabled={micStatus === 'checking'}
                    onClick={requestMicPermission}
                    className="glass-cta inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold"
                  >
                    {micStatus === 'denied' ? <RotateCcw className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                    {micStatus === 'checking'
                      ? '...'
                      : micStatus === 'denied'
                        ? isRu
                          ? 'Повторить'
                          : 'Qayta urinish'
                        : isRu
                          ? 'Разрешить'
                          : 'Ruxsat berish'}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Urgent clinical symptom safety check */}
        <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-2xl border border-amber-500/30 bg-[var(--amber-soft)]/70 p-3.5 text-xs">
          <input
            type="checkbox"
            checked={urgentSymptoms}
            onChange={(e) => setUrgentSymptoms(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-[var(--emergency)]"
          />
          <span className="font-medium text-[var(--text)]">
            <AlertTriangle className="mr-1 inline h-3.5 w-3.5 text-[var(--warn)]" />
            {isRu
              ? 'Сейчас у меня есть резкое падение зрения, вспышки перед глазами или сильная боль'
              : "Hozir to'satdan ko'rish keskin pasayishi, ko'z oldida chaqnash yoki kuchli og'riq bor"}
          </span>
        </label>

        {/* Primary Boshlash CTA */}
        <button
          type="button"
          disabled={busy}
          onClick={handleBegin}
          className="glass-cta mt-5 flex min-h-[56px] w-full items-center justify-center rounded-2xl px-6 text-base font-extrabold transition-transform active:scale-[0.98] disabled:opacity-60"
        >
          {busy ? '...' : isRu ? 'Начать тест' : 'Boshlash'}
        </button>
      </div>
    </div>
  )
}
