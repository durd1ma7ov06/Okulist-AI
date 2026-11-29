import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  FileDown,
  Info,
  MessageSquare,
  TrendingUp,
} from 'lucide-react'
import { useState } from 'react'
import { translations } from '../i18n/translations'
import { downloadReportPdf } from '../lib/api'
import type { HistoryItem, LangCode } from '../types'

interface ResultsHistoryViewProps {
  lang: LangCode
  items: HistoryItem[]
  profileName: string
  onOpenChat: () => void
  onStartTest: () => void
}

function formatTestKindLabel(kind: string | null | undefined, isRu: boolean): string {
  switch (kind) {
    case 'letters':
      return isRu ? 'Тест букв' : 'Harf testi'
    case 'color':
      return isRu ? 'Тест цветов' : 'Rang testi'
    case 'e_chart':
      return isRu ? 'Тест направления' : "Yo'nalish testi"
    case 'full':
      return isRu ? 'Полный комплекс' : 'Harf, Rang, Kengaytirilgan'
    case 'combined':
    default:
      return isRu ? 'Буквы, Цвета' : 'Harf, Rang'
  }
}

export function ResultsHistoryView({
  lang,
  items,
  profileName,
  onOpenChat,
  onStartTest,
}: ResultsHistoryViewProps) {
  const isRu = lang === 'ru'
  const t = translations[lang]
  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  const [pdfError, setPdfError] = useState<string | null>(null)

  const handleDownload = async (sessionId: string) => {
    setDownloadingId(sessionId)
    setPdfError(null)
    try {
      await downloadReportPdf(sessionId)
    } catch (err) {
      setPdfError(
        err instanceof Error
          ? err.message
          : isRu
            ? 'Не удалось загрузить PDF отчёт.'
            : "PDF hisobotni yuklab bo'lmadi.",
      )
    } finally {
      setDownloadingId(null)
    }
  }

  // Build trend chart points ONLY from real completed visual acuity sessions (homogeneous metric: mean OD/OS decimal)
  const trendPoints = items
    .filter(
      (it) =>
        (!it.status || it.status === 'completed') &&
        (it.eye_metrics.OD?.decimal != null || it.eye_metrics.OS?.decimal != null),
    )
    .slice(0, 6)
    .reverse()
    .map((it) => {
      const vals = [it.eye_metrics.OD?.decimal, it.eye_metrics.OS?.decimal].filter(
        (v): v is number => typeof v === 'number' && Number.isFinite(v),
      )
      const avg = vals.reduce((a, b) => a + b, 0) / vals.length
      return {
        id: it.id,
        dateLabel: new Date(it.finished_at || it.started_at).toLocaleDateString(
          isRu ? 'ru-RU' : 'uz-UZ',
          { day: '2-digit', month: 'short' },
        ),
        value: Math.min(1.2, Math.max(0.1, avg)),
      }
    })

  const latestItem = items[0]
  const latestBadge =
    latestItem?.overall && latestItem.overall in t.severityLabels
      ? t.severityLabels[latestItem.overall as keyof typeof t.severityLabels]
      : null

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold">{isRu ? 'Результаты' : 'Natijalar'}</h1>
          <p className="text-xs text-[var(--muted)]">
            {profileName
              ? isRu
                ? `Профиль: ${profileName} · История проверок`
                : `Profil: ${profileName} · O'tkazilgan testlar tarixi`
              : isRu
                ? 'Личная история проверок'
                : "Shaxsiy nazorat uchun o'tkazilgan testlar tarixi"}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenChat}
          className="glass-panel inline-flex min-h-[40px] items-center gap-2 rounded-full px-4 text-xs font-bold text-[var(--primary)]"
        >
          <MessageSquare className="h-3.5 w-3.5" />
          {isRu ? 'AI / Чат с врачом' : 'AI / Shifokor bilan chat'}
        </button>
      </div>

      {/* Real Trend Card (never fabricates rising charts if < 2 homogeneous points) */}
      <div className="glass-panel rounded-[22px] p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-[var(--primary)]" />
            <h2 className="text-base font-bold">
              {isRu ? 'Тенденция результатов' : 'Natija tendensiyasi'}
            </h2>
          </div>
          {latestBadge && (
            <span className="rounded-full bg-[var(--mint-soft)] px-3 py-1 text-xs font-bold text-[var(--primary)]">
              {latestBadge}
            </span>
          )}
        </div>

        {trendPoints.length < 2 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--bg)]/70 p-4 text-center text-xs text-[var(--muted)]">
            {isRu
              ? 'График появится после минимум 2 завершённых измерений остроты зрения в одном формате.'
              : "Trend grafigi kamida 2 ta yakunlangan bir xil turdagi ko'rish o'lchovi yig'ilgandan keyin shakllanadi."}
          </div>
        ) : (
          <div className="w-full overflow-x-auto">
            <svg viewBox="0 0 360 110" className="h-28 w-full min-w-[260px]" role="img" aria-label="Trend">
              <defs>
                <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="rgba(15, 118, 110, 0.25)" />
                  <stop offset="100%" stopColor="rgba(15, 118, 110, 0.0)" />
                </linearGradient>
              </defs>
              {(() => {
                const padX = 28
                const padY = 18
                const w = 360 - padX * 2
                const h = 76 - padY
                const coords = trendPoints.map((pt, idx) => {
                  const x = padX + (idx / (trendPoints.length - 1)) * w
                  const y = padY + (1 - Math.min(1.0, pt.value) / 1.1) * h
                  return { ...pt, x, y }
                })
                const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x} ${c.y}`).join(' ')
                const areaPath = `${linePath} L ${coords[coords.length - 1].x} 86 L ${coords[0].x} 86 Z`
                return (
                  <>
                    <path d={areaPath} fill="url(#trendFill)" />
                    <path d={linePath} fill="none" stroke="var(--primary)" strokeWidth="2.5" strokeLinecap="round" />
                    {coords.map((c) => (
                      <g key={c.id}>
                        <circle cx={c.x} cy={c.y} r="4.5" fill="#ffffff" stroke="var(--primary)" strokeWidth="2.5" />
                        <text x={c.x} y="102" textAnchor="middle" fontSize="10" fill="var(--muted)">
                          {c.dateLabel}
                        </text>
                      </g>
                    ))}
                  </>
                )
              })()}
            </svg>
          </div>
        )}
      </div>

      {pdfError && (
        <div className="flex items-center gap-2 rounded-2xl border border-[var(--bad)]/35 bg-red-500/10 px-4 py-3 text-xs font-semibold text-[var(--bad)]">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{pdfError}</span>
        </div>
      )}

      {/* Sessions Table / Cards */}
      <div className="glass-panel rounded-[22px] p-5">
        <h2 className="mb-3 text-base font-bold">
          {isRu ? 'История тестов' : 'Testlar tarixi'}
        </h2>

        {items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border)] p-6 text-center">
            <p className="text-sm font-medium text-[var(--muted)]">{t.historyEmpty}</p>
            <button
              type="button"
              onClick={onStartTest}
              className="glass-cta mt-3 inline-flex min-h-[42px] items-center rounded-xl px-5 text-xs font-bold"
            >
              {t.startTest}
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {items.map((item) => {
              const completed = !item.status || item.status === 'completed'
              const statusText = !completed
                ? isRu
                  ? 'Не завершено'
                  : 'Tugallanmagan'
                : item.overall && item.overall in t.severityLabels
                  ? t.severityLabels[item.overall as keyof typeof t.severityLabels]
                  : item.overall || '-'
              const dateStr = new Date(item.finished_at || item.started_at).toLocaleDateString(
                isRu ? 'ru-RU' : 'uz-UZ',
                { day: '2-digit', month: 'short', year: 'numeric' },
              )
              const kindStr = formatTestKindLabel(item.session_kind, isRu)

              return (
                <div
                  key={item.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 sm:flex-row sm:items-center"
                >
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--mint-soft)] text-[var(--primary)]">
                      <Calendar className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-sm font-bold">{dateStr}</p>
                      <p className="text-xs text-[var(--muted)]">{kindStr}</p>
                      {(item.eye_metrics.OD || item.eye_metrics.OS || item.color_summary) && (
                        <p className="tabular-nums mt-0.5 text-[11px] text-[var(--muted)]">
                          {item.eye_metrics.OD && `OD ${item.eye_metrics.OD.decimal.toFixed(2)}`}
                          {item.eye_metrics.OD && item.eye_metrics.OS && ' · '}
                          {item.eye_metrics.OS && `OS ${item.eye_metrics.OS.decimal.toFixed(2)}`}
                          {item.color_summary &&
                            ` · ${isRu ? 'Цвет. ош.' : 'Rang xato'}: ${item.color_summary.errors ?? 0}`}
                        </p>
                      )}
                      {item.clinical_review && (
                        <p className="mt-1 rounded-lg bg-[var(--mint-soft)] px-2.5 py-1 text-[11px] font-medium">
                          <strong>{item.clinical_review.doctor_name}:</strong>{' '}
                          {item.clinical_review.clinical_note}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${
                        completed && item.overall === 'green'
                          ? 'bg-[var(--mint-soft)] text-[var(--ok)]'
                          : completed && item.overall === 'yellow'
                            ? 'bg-[var(--amber-soft)] text-[var(--warn)]'
                            : completed && (item.overall === 'red' || item.overall === 'emergency')
                              ? 'bg-red-500/12 text-[var(--bad)]'
                              : 'bg-black/5 text-[var(--muted)] dark:bg-white/10'
                      }`}
                    >
                      {completed && <CheckCircle2 className="h-3.5 w-3.5" />}
                      {statusText}
                    </span>

                    {completed && (
                      <button
                        type="button"
                        disabled={downloadingId === item.id}
                        onClick={() => handleDownload(item.id)}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-xs font-bold hover:border-[var(--primary)]/50 disabled:opacity-50"
                      >
                        <FileDown className="h-3.5 w-3.5 text-[var(--primary)]" />
                        {downloadingId === item.id ? '...' : 'PDF'}
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Footer Note matching Design Panel 3 */}
      <div className="flex items-center gap-2.5 rounded-2xl border border-[var(--border)] bg-[var(--mint-soft)]/60 px-4 py-3 text-xs text-[var(--muted)]">
        <Info className="h-4 w-4 shrink-0 text-[var(--primary)]" />
        <span>
          {isRu
            ? 'Результаты сохраняются для личного наблюдения и не заменяют медицинский диагноз.'
            : 'Natijalar shaxsiy nazorat uchun saqlanadi va tibbiy tashxis emas.'}
        </span>
      </div>
    </div>
  )
}
