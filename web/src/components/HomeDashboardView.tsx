import {
  Calendar,
  ChevronRight,
  Clock,
  Eye,
  FileDown,
  Leaf,
  MapPin,
  Mic,
  Monitor,
  Palette,
  Play,
  Sparkles,
  Stethoscope,
  TrendingUp,
  UserCheck,
} from 'lucide-react'
import { useState } from 'react'
import { translations } from '../i18n/translations'
import { downloadReportPdf } from '../lib/api'
import type { HistoryItem, LangCode, Profile, Severity } from '../types'

interface HomeDashboardViewProps {
  lang: LangCode
  authReady: boolean
  profile: Profile | null
  activeDisplayName: string
  historyItems: HistoryItem[]
  onStartLetters: () => void
  onStartColor: () => void
  onOpenExercises: () => void
  onOpenHistory: () => void
  onOpenAiChat: () => void
  onOpenDoctorChat: () => void
  onOpenProfile: () => void
}

/** Purely decorative color emblem matching the Handoff aesthetic (not a screening test plate). */
function ColorDotsEmblem() {
  const dots = [
    { x: 26, y: 18, r: 5, c: '#f97316' },
    { x: 40, y: 16, r: 6, c: '#10b981' },
    { x: 54, y: 22, r: 5, c: '#14b8a6' },
    { x: 18, y: 32, r: 6, c: '#0d9488' },
    { x: 34, y: 32, r: 7, c: '#f59e0b' },
    { x: 48, y: 35, r: 6, c: '#fb923c' },
    { x: 60, y: 38, r: 5, c: '#34d399' },
    { x: 24, y: 48, r: 5.5, c: '#10b981' },
    { x: 38, y: 49, r: 6.5, c: '#ea580c' },
    { x: 52, y: 52, r: 5.5, c: '#0f766e' },
    { x: 34, y: 62, r: 5, c: '#2dd4bf' },
    { x: 47, y: 62, r: 4.5, c: '#f59e0b' },
  ]
  return (
    <svg viewBox="0 0 78 78" className="h-20 w-20 shrink-0 rounded-full bg-white/80 p-1 shadow-xs" aria-hidden="true">
      {dots.map((d, i) => (
        <circle key={i} cx={d.x} cy={d.y} r={d.r} fill={d.c} opacity="0.92" />
      ))}
    </svg>
  )
}

export function HomeDashboardView({
  lang,
  authReady,
  profile,
  activeDisplayName,
  historyItems,
  onStartLetters,
  onStartColor,
  onOpenExercises,
  onOpenHistory,
  onOpenAiChat,
  onOpenDoctorChat,
  onOpenProfile,
}: HomeDashboardViewProps) {
  const isRu = lang === 'ru'
  const t = translations[lang]
  const [pdfErr, setPdfErr] = useState<string | null>(null)
  const [downloadingPdf, setDownloadingPdf] = useState(false)

  const latestCompleted = historyItems.find((h) => !h.status || h.status === 'completed') ?? null
  const acuityPoints = historyItems
    .filter((h) => {
      const done = !h.status || h.status === 'completed'
      const lettersKind = h.session_kind === 'letters' || h.session_kind === 'combined' || h.session_kind === 'full' || !h.session_kind
      return done && lettersKind && Boolean(h.eye_metrics.OD || h.eye_metrics.OS)
    })
    .slice(0, 5)
    .reverse()
    .map((h) => {
      const vals = [h.eye_metrics.OD?.decimal, h.eye_metrics.OS?.decimal].filter(
        (n): n is number => typeof n === 'number',
      )
      return {
        id: h.id,
        label: new Date(h.finished_at || h.started_at).toLocaleDateString(
          isRu ? 'ru-RU' : 'uz-UZ',
          { month: 'short', day: '2-digit' },
        ),
        avg: vals.reduce((a, b) => a + b, 0) / vals.length,
      }
    })

  const latestSeverityLabel =
    latestCompleted?.overall && latestCompleted.overall in t.severityLabels
      ? t.severityLabels[latestCompleted.overall as Severity]
      : latestCompleted?.overall || (isRu ? 'Завершён' : 'Yakunlangan')

  const handleLatestPdf = async () => {
    if (!latestCompleted) return
    setPdfErr(null)
    setDownloadingPdf(true)
    try {
      await downloadReportPdf(latestCompleted.id)
    } catch (err) {
      setPdfErr(err instanceof Error ? err.message : "PDF yuklab bo'lmadi")
    } finally {
      setDownloadingPdf(false)
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:hidden">
        <div className="px-1 pb-1 pt-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--primary)]">KO‘ZIM</p>
          <h1 className="mt-1 break-words text-[clamp(1.5rem,7vw,2rem)] font-extrabold leading-[1.15] tracking-tight">
            {isRu ? 'Здравствуйте' : 'Assalomu alaykum'}{activeDisplayName ? `, ${activeDisplayName}` : ''}!
          </h1>
          <p className="mt-2 text-sm text-[var(--muted)]">
            {isRu ? 'Выберите проверку или посмотрите результаты.' : "Ko‘zingizni tekshiring va natijalarni kuzating."}
          </p>
        </div>

        <div className="flex flex-col gap-2.5">
          <button type="button" disabled={!authReady} onClick={onStartLetters} className="glass-panel flex min-h-[88px] w-full items-center gap-3 rounded-[18px] border-[var(--primary)]/10 bg-[var(--mint-soft)]/65 p-3 text-left disabled:opacity-60">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-white text-[var(--primary)]"><Mic className="h-6 w-6" /></span>
            <span className="min-w-0 flex-1"><span className="block text-base font-extrabold leading-tight">{isRu ? 'Тест букв' : 'Harf testi'}</span><span className="mt-0.5 block text-xs text-[var(--muted)]">{isRu ? 'Назовите букву вслух' : 'Harfni ovozda ayting'}</span></span>
            <ChevronRight className="h-5 w-5 shrink-0 text-[var(--primary)]" />
          </button>
          <button type="button" disabled={!authReady} onClick={onStartColor} className="glass-panel flex min-h-[88px] w-full items-center gap-3 rounded-[18px] border-amber-500/10 bg-[var(--amber-soft)]/75 p-3 text-left disabled:opacity-60">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-white text-[var(--warn)]"><Palette className="h-6 w-6" /></span>
            <span className="min-w-0 flex-1"><span className="block text-base font-extrabold leading-tight">{isRu ? 'Тест цветов' : 'Rang testi'}</span><span className="mt-0.5 block text-xs text-[var(--muted)]">{isRu ? 'Выберите число нажатием' : 'Sonni bosib tanlang'}</span></span>
            <ChevronRight className="h-5 w-5 shrink-0 text-[var(--warn)]" />
          </button>
          <button type="button" onClick={onOpenExercises} className="glass-panel flex min-h-[88px] w-full items-center gap-3 rounded-[18px] p-3 text-left">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-[var(--mint-soft)] text-[var(--primary)]"><Leaf className="h-6 w-6" /></span>
            <span className="min-w-0 flex-1"><span className="block text-base font-extrabold leading-tight">{isRu ? 'Отдых для глаз' : "Ko‘zga dam"}</span><span className="mt-0.5 block text-xs text-[var(--muted)]">{isRu ? 'Правило 20-20-20' : '20-20-20 qoidasi'}</span></span>
            <ChevronRight className="h-5 w-5 shrink-0 text-[var(--primary)]" />
          </button>
        </div>

        <div className="glass-panel rounded-[18px] p-4">
          <div className="flex items-start gap-3">
            <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[var(--primary)]" />
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-extrabold">{isRu ? 'Последний результат' : "So‘nggi natija"}</h2>
              {latestCompleted ? (
                <p className="mt-1 text-xs text-[var(--muted)]">{new Date(latestCompleted.finished_at || latestCompleted.started_at).toLocaleDateString(isRu ? 'ru-RU' : 'uz-UZ')} · {latestSeverityLabel}</p>
              ) : (
                <p className="mt-1 text-xs text-[var(--muted)]">{isRu ? 'Пока нет завершённых тестов' : 'Hali yakunlangan test yo‘q'}</p>
              )}
            </div>
            <button type="button" onClick={onOpenHistory} className="shrink-0 rounded-lg px-1 py-1 text-xs font-bold text-[var(--primary)]">{isRu ? 'Открыть' : 'Ko‘rish'}</button>
          </div>
          {latestCompleted && (
            <button type="button" disabled={downloadingPdf} onClick={handleLatestPdf} className="mt-3 flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--border)] text-xs font-bold text-[var(--primary)] disabled:opacity-50"><FileDown className="h-4 w-4" />{isRu ? 'Скачать PDF' : 'PDF yuklab olish'}</button>
          )}
          {pdfErr && <p role="alert" className="mt-2 text-xs text-[var(--bad)]">{pdfErr}</p>}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button type="button" onClick={onOpenAiChat} className="glass-panel flex min-h-[58px] items-center justify-center gap-2 rounded-[16px] p-2 text-xs font-bold"><Sparkles className="h-4 w-4 shrink-0 text-[var(--primary)]" />{isRu ? 'ИИ-помощник' : 'AI yordamchi'}</button>
          <button type="button" onClick={onOpenDoctorChat} className="glass-panel flex min-h-[58px] items-center justify-center gap-2 rounded-[16px] p-2 text-xs font-bold"><Stethoscope className="h-4 w-4 shrink-0 text-[var(--primary)]" />{isRu ? 'Мой врач' : 'Shifokorim'}</button>
        </div>
      </div>

      <div className="hidden flex-col gap-5 sm:flex">
      {/* Greeting Header (only uses real saved/Telegram name, never demo placeholder) */}
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
          {activeDisplayName
            ? isRu
              ? `Здравствуйте, ${activeDisplayName}!`
              : `Assalomu alaykum, ${activeDisplayName}!`
            : isRu
              ? 'Здравствуйте!'
              : 'Assalomu alaykum!'}
        </h1>
        <p className="mt-1 text-sm text-[var(--muted)]">
          {isRu
            ? 'Проверьте зрение, отслеживайте результаты и берегите здоровье глаз с KO‘ZIM.'
            : "KO‘ZIM bilan ko‘rish qobiliyatingizni tekshiring, natijalarni kuzating va ko‘z salomatligingizga g‘amxo‘rlik qiling."}
        </p>
      </div>

      {/* Primary Two Screening Cards: Harf testi (Og'zaki) & Rang testi (Bosish) */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Card 1: Harf testi */}
        <div className="glass-panel flex items-center justify-between gap-4 rounded-[22px] p-5 sm:p-6">
          <div className="flex min-w-0 flex-1 flex-col items-start">
            <span className="rounded-full bg-[var(--mint-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--primary)]">
              {isRu ? 'Голосовой ответ' : "Og'zaki javob"}
            </span>
            <h2 className="mt-2 text-xl font-extrabold sm:text-2xl">
              {isRu ? 'Тест букв' : 'Harf testi'}
            </h2>
            <p className="mt-0.5 text-sm text-[var(--muted)]">
              {isRu ? 'Назовите букву вслух' : "Harfni og'zaki ayting"}
            </p>
            <button
              type="button"
              disabled={!authReady}
              onClick={onStartLetters}
              className="glass-cta mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 text-sm font-bold disabled:opacity-60"
            >
              <Play className="h-4 w-4 fill-current" />
              {isRu ? 'Начать тест' : 'Testni boshlash'}
            </button>
          </div>
          <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-[var(--mint-soft)] text-[var(--primary)]">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--primary)]/15">
              <Mic className="h-7 w-7 text-[var(--primary)]" />
            </div>
          </div>
        </div>

        {/* Card 2: Rang testi */}
        <div className="glass-panel flex items-center justify-between gap-4 rounded-[22px] bg-gradient-to-br from-[var(--surface)] to-[var(--amber-soft)]/55 p-5 sm:p-6">
          <div className="flex min-w-0 flex-1 flex-col items-start">
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--amber-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--warn)]">
              <Palette className="h-3 w-3" />
              {isRu ? 'Нажатие' : 'Sonni bosib tanlash'}
            </span>
            <h2 className="mt-2 text-xl font-extrabold sm:text-2xl">
              {isRu ? 'Тест цветов' : 'Rang testi'}
            </h2>
            <p className="mt-0.5 text-sm text-[var(--muted)]">
              {isRu ? 'Выберите число нажатием' : 'Sonni bosib tanlang'}
            </p>
            <button
              type="button"
              disabled={!authReady}
              onClick={onStartColor}
              className="glass-cta mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 text-sm font-bold disabled:opacity-60"
            >
              <Play className="h-4 w-4 fill-current" />
              {isRu ? 'Начать тест' : 'Testni boshlash'}
            </button>
          </div>
          <ColorDotsEmblem />
        </div>
      </div>

      {/* Middle 3-Card Row: Ko'zga dam, So'nggi natija, Natija trendi */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Ko'zga dam */}
        <button
          type="button"
          onClick={onOpenExercises}
          className="glass-panel flex flex-col justify-between rounded-[20px] p-5 text-left transition-colors hover:border-[var(--primary)]/35"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--mint-soft)] text-[var(--primary)]">
                <Leaf className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold">{isRu ? 'Отдых для глаз' : "Ko'zga dam"}</h3>
                <p className="text-xs text-[var(--muted)]">{isRu ? 'Правило 20-20-20' : '20-20-20 qoidasi'}</p>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-[var(--muted)]" />
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-[var(--mint-soft)]/60 p-2">
              <Clock className="mx-auto h-4 w-4 text-[var(--primary)]" />
              <p className="mt-1 text-[11px] font-bold">{isRu ? 'Каждые 20 мин' : 'Har 20 daq'}</p>
            </div>
            <div className="rounded-xl bg-[var(--mint-soft)]/60 p-2">
              <Monitor className="mx-auto h-4 w-4 text-[var(--primary)]" />
              <p className="mt-1 text-[11px] font-bold">{isRu ? '20 сек отдых' : '20 soniya'}</p>
            </div>
            <div className="rounded-xl bg-[var(--mint-soft)]/60 p-2">
              <Eye className="mx-auto h-4 w-4 text-[var(--primary)]" />
              <p className="mt-1 text-[11px] font-bold">{isRu ? 'Вдаль' : 'Uzoqqa'}</p>
            </div>
          </div>
        </button>

        {/* So'nggi natija */}
        <div className="glass-panel flex flex-col justify-between rounded-[20px] p-5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--mint-soft)] text-[var(--primary)]">
                <Calendar className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold">
                  {isRu ? 'Последний результат' : "So'nggi natija"}
                </h3>
                <p className="text-xs text-[var(--muted)]">
                  {latestCompleted
                    ? latestSeverityLabel
                    : isRu
                      ? 'Тестов пока нет'
                      : 'Hali yakunlangan natija yo‘q'}
                </p>
              </div>
            </div>
            {latestCompleted && (
              <button
                type="button"
                onClick={onOpenHistory}
                className="text-xs font-bold text-[var(--primary)] hover:underline"
              >
                {isRu ? 'Подробнее' : 'Batafsil'}
              </button>
            )}
          </div>

          {latestCompleted ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <span className="tabular-nums rounded-xl bg-[var(--bg)] px-3 py-2 text-xs font-bold">
                {new Date(latestCompleted.finished_at || latestCompleted.started_at).toLocaleDateString(
                  isRu ? 'ru-RU' : 'uz-UZ',
                  { year: 'numeric', month: 'short', day: '2-digit' },
                )}
              </span>
              <button
                type="button"
                disabled={downloadingPdf}
                onClick={handleLatestPdf}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 text-xs font-bold text-[var(--primary)] hover:bg-[var(--mint-soft)]"
              >
                <FileDown className="h-4 w-4" />
                {downloadingPdf ? '...' : isRu ? 'Скачать PDF' : 'PDF yuklab olish'}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onStartLetters}
              className="mt-4 min-h-[38px] rounded-xl border border-dashed border-[var(--primary)]/35 px-3 text-xs font-bold text-[var(--primary)]"
            >
              {isRu ? 'Пройти первый скрининг' : "Birinchi testni o'tish"}
            </button>
          )}
          {pdfErr && <p className="mt-2 text-xs font-semibold text-[var(--bad)]">{pdfErr}</p>}
        </div>

        {/* Natija trendi (Strictly real homogeneous acuity history only) */}
        <button
          type="button"
          onClick={onOpenHistory}
          className="glass-panel flex flex-col justify-between rounded-[20px] p-5 text-left transition-colors hover:border-[var(--primary)]/35"
        >
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--mint-soft)] text-[var(--primary)]">
              <TrendingUp className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold">{isRu ? 'Тренд результатов' : 'Natija trendi'}</h3>
              <p className="text-xs text-[var(--muted)]">
                {isRu ? 'Изменение по тестам букв' : "Harf testi dinamikasi"}
              </p>
            </div>
          </div>

          {acuityPoints.length >= 2 ? (
            <svg viewBox="0 0 240 62" className="mt-3 h-16 w-full overflow-visible">
              {(() => {
                const pts = acuityPoints.map((p, idx) => {
                  const x = 14 + (idx / Math.max(1, acuityPoints.length - 1)) * 212
                  const y = 46 - Math.max(0, Math.min(1, p.avg / 1.2)) * 36
                  return { x, y, ...p }
                })
                const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ')
                return (
                  <>
                    <path d={d} fill="none" stroke="var(--primary)" strokeWidth="2.5" strokeLinecap="round" />
                    {pts.map((p) => (
                      <g key={p.id}>
                        <circle cx={p.x} cy={p.y} r="3.5" fill="#fff" stroke="var(--primary)" strokeWidth="2" />
                        <text x={p.x} y="59" textAnchor="middle" fontSize="9" fill="var(--muted)">
                          {p.label}
                        </text>
                      </g>
                    ))}
                  </>
                )
              })()}
            </svg>
          ) : (
            <p className="mt-4 text-xs text-[var(--muted)]">
              {isRu
                ? 'Появится после 2+ завершённых тестов букв'
                : "Kamida 2 ta harf testi yakunlangach ko'rinadi"}
            </p>
          )}
        </button>
      </div>

      {/* Bottom 3 Ecosystem Access Cards (AI & Shifokor strictly separated roles) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="glass-panel flex flex-col justify-between rounded-[20px] p-5">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--mint-soft)] text-[var(--primary)]">
                <Sparkles className="h-5 w-5" />
              </div>
              <h3 className="text-base font-extrabold">{isRu ? 'ИИ-помощник' : 'AI yordamchi'}</h3>
            </div>
            <p className="mt-2.5 text-xs text-[var(--muted)]">
              {isRu
                ? 'Общие ответы по зрению и объяснение завершённых результатов (не врач).'
                : "Ko'z salomatligi va yakunlangan natijalaringiz bo'yicha AI yordamchi tushuntirishi."}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenAiChat}
            className="mt-4 min-h-[40px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 text-xs font-bold text-[var(--text)] hover:bg-[var(--mint-soft)]"
          >
            {isRu ? 'Открыть ИИ-чат' : 'Chatni boshlash'}
          </button>
        </div>

        <div className="glass-panel flex flex-col justify-between rounded-[20px] p-5">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--mint-soft)] text-[var(--primary)]">
                <Stethoscope className="h-5 w-5" />
              </div>
              <h3 className="text-base font-extrabold">{isRu ? 'Мой врач' : 'Shifokorim'}</h3>
            </div>
            <p className="mt-2.5 text-xs text-[var(--muted)]">
              {isRu
                ? 'Связь с подтверждённым офтальмологом и просмотр рекомендаций.'
                : "Tasdiqlangan oftalmolog bilan bog'laning va tavsiyalarni kuzating."}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenDoctorChat}
            className="mt-4 min-h-[40px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 text-xs font-bold text-[var(--text)] hover:bg-[var(--mint-soft)]"
          >
            {isRu ? 'Связаться с врачом' : "Shifokor bilan bog'lanish"}
          </button>
        </div>

        <div className="glass-panel flex flex-col justify-between rounded-[20px] p-5">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--mint-soft)] text-[var(--primary)]">
                <MapPin className="h-5 w-5" />
              </div>
              <h3 className="text-base font-extrabold">{isRu ? 'Мой профиль' : 'Mening profilim'}</h3>
            </div>
            <div className="mt-2.5 space-y-1 text-xs text-[var(--muted)]">
              <p className="flex items-center gap-1.5 font-semibold text-[var(--text)]">
                <UserCheck className="h-3.5 w-3.5 text-[var(--primary)]" />
                {activeDisplayName || (isRu ? 'Имя не указано' : 'Ism kiritilmagan')}
              </p>
              <p className="truncate">
                {profile?.location_label || (isRu ? 'Территория не выбрана' : 'Hudud tanlanmagan')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenProfile}
            className="mt-4 min-h-[40px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 text-xs font-bold text-[var(--text)] hover:bg-[var(--mint-soft)]"
          >
            {isRu ? 'Редактировать профиль' : 'Profilni tahrirlash'}
          </button>
        </div>
      </div>
      </div>
    </div>
  )
}

