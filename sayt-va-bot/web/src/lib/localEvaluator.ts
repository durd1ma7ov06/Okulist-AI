import { translations } from '../i18n/translations'
import type {
  AdviceCard,
  EyeMetric,
  EyeTestResultPayload,
  LangCode,
  SessionEvaluation,
  Severity,
} from '../types'

function classifyEye(logmar: number): Severity {
  if (logmar <= 0.1 + 1e-9) return 'green'
  if (logmar <= 0.3 + 1e-9) return 'yellow'
  return 'red'
}

const SEVERITY_RANK: Record<Severity, number> = {
  green: 0,
  yellow: 1,
  red: 2,
  emergency: 3,
}

function maxSeverity(a: Severity, b: Severity): Severity {
  return SEVERITY_RANK[b] > SEVERITY_RANK[a] ? b : a
}

/**
 * Local deterministic fallback mirroring api/app/services/rules.py
 * Used only if the FastAPI backend is unreachable during offline demo.
 */
export function evaluateLocally(
  lang: LangCode,
  od: EyeTestResultPayload | null,
  os: EyeTestResultPayload | null,
  ageYears: number | null,
): SessionEvaluation {
  const t = translations[lang]
  const eyeMetrics: Record<string, EyeMetric> = {}
  let overall: Severity = 'green'

  for (const item of [od, os]) {
    if (!item) continue
    const sev = classifyEye(item.best_logmar)
    eyeMetrics[item.eye] = {
      logmar: item.best_logmar,
      decimal: item.decimal,
      snellen: item.snellen,
      severity: sev,
    }
    overall = maxSeverity(overall, sev)
  }

  const cards: AdviceCard[] = []
  if (ageYears !== null && ageYears < 6) {
    overall = maxSeverity(overall, 'yellow')
    cards.push({
      id: 'va_under_6_notice',
      severity: 'yellow',
      what_detected:
        lang === 'ru'
          ? 'Указан возраст младше 6 лет.'
          : "Foydalanuvchi yoshi 6 yoshdan kichik deb ko'rsatildi.",
      what_it_could_mean:
        lang === 'ru'
          ? 'Экранный тест может быть недостаточно точным.'
          : "Ushbu ekran testi 6 yoshgacha bolalar uchun yetarlicha aniq bo'lmasligi mumkin.",
      actions: [t.disclaimerFull],
      timeframe: '1 oy',
      specialist: 'Bolalar oftalmologi',
    })
  }

  if (od && os && Math.abs(od.best_logmar - os.best_logmar) >= 0.2 - 1e-9) {
    overall = maxSeverity(overall, 'red')
    cards.push({
      id: 'va_asymmetry',
      severity: 'red',
      what_detected:
        lang === 'ru'
          ? 'Выявлена разница между глазами ≥ 0.2 logMAR.'
          : "O'ng va chap ko'z natijalari orasida ≥ 0.2 logMAR farq aniqlandi.",
      what_it_could_mean:
        lang === 'ru'
          ? 'Один глаз может видеть слабее другого.'
          : "Ko'zlardan biri sustroq ko'rayotgan bo'lishi mumkin.",
      actions: [t.disclaimerFull],
      timeframe: '1-2 hafta',
      specialist: 'Oftalmolog',
    })
  }

  if (cards.length === 0) {
    cards.push({
      id: `va_${overall}`,
      severity: overall,
      what_detected: t.severityLabels[overall],
      what_it_could_mean: t.disclaimerFull,
      actions: [
        '20-20-20: har 20 daqiqada 20 soniya 6 m uzoqqa qarang.',
        'Yiliga 1 marta shifokor ko‘rigidan o‘ting.',
      ],
      timeframe: overall === 'green' ? 'Yiliga 1 marta' : '1-4 hafta',
      specialist: overall === 'red' ? 'Oftalmolog' : 'Optometrist',
    })
  }

  return {
    session_id: 'local-offline',
    overall,
    disclaimer: t.disclaimerFull,
    summary_text: t.severityLabels[overall],
    doctor_review_required: true,
    eye_metrics: eyeMetrics,
    cards,
    finished_at: new Date().toISOString(),
  }
}

