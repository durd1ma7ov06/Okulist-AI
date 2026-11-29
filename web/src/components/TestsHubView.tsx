import { Layers, Leaf, Mic, Palette, PlayCircle, Sparkles } from 'lucide-react'
import type { LangCode } from '../types'

interface TestsHubViewProps {
  lang: LangCode
  authReady: boolean
  isOffline: boolean
  busy: boolean
  onStartLetters: () => void
  onStartColor: () => void
  onStartCombined: () => void
  onStartFullSuite: () => void
  onOpenExercises: () => void
  onRunJudgeDemo: () => void
}

export function TestsHubView({
  lang,
  authReady,
  isOffline,
  busy,
  onStartLetters,
  onStartColor,
  onStartCombined,
  onStartFullSuite,
  onOpenExercises,
  onRunJudgeDemo,
}: TestsHubViewProps) {
  const isRu = lang === 'ru'

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-extrabold">{isRu ? 'Тесты' : 'Testlar'}</h1>
        <p className="mt-1 text-sm text-[var(--muted)]">
          {isRu
            ? 'Выберите проверку или упражнение для отдыха глаз.'
            : "Tekshiruv turini yoki ko'zga dam beruvchi mashqni tanlang."}
        </p>
      </div>

      {/* Three Core Cards matching 01 Panel 2 (Harf testi, Rang testi, Ko'zga dam) */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {/* Card 1: Harf testi (Voice only) */}
        <div className="glass-panel flex flex-col justify-between rounded-[22px] bg-[var(--mint-soft)]/50 p-5">
          <div className="flex items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white text-[var(--primary)] shadow-xs">
              <Mic className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold">{isRu ? 'Тест букв' : 'Harf testi'}</h2>
              <p className="text-xs font-semibold text-[var(--primary)]">
                {isRu ? 'Голосовой ответ' : "Og'zaki javob"}
              </p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                {isRu
                  ? 'Правый и левый глаз отдельно.'
                  : "O'ng va chap ko'z alohida tekshiriladi."}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={!authReady}
            onClick={onStartLetters}
            className="glass-cta mt-4 min-h-[46px] w-full rounded-xl text-sm font-bold disabled:opacity-60"
          >
            {isRu ? 'Начать' : 'Boshlash'}
          </button>
        </div>

        {/* Card 2: Rang testi (Tap only) */}
        <div className="glass-panel flex flex-col justify-between rounded-[22px] bg-[var(--amber-soft)]/70 p-5">
          <div className="flex items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white text-[var(--warn)] shadow-xs">
              <Palette className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold">{isRu ? 'Тест цветов' : 'Rang testi'}</h2>
              <p className="text-xs font-semibold text-[var(--warn)]">
                {isRu ? 'Выберите нажатием' : 'Sonni bosib tanlang'}
              </p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                {isRu
                  ? 'Без микрофона: выберите число кнопкой.'
                  : 'Mikrofonsiz: doira ichidagi sonni bosing.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={!authReady}
            onClick={onStartColor}
            className="glass-cta mt-4 min-h-[46px] w-full rounded-xl text-sm font-bold disabled:opacity-60"
          >
            {isRu ? 'Начать' : 'Boshlash'}
          </button>
        </div>

        {/* Card 3: Ko'zga dam */}
        <div className="glass-panel flex flex-col justify-between rounded-[22px] p-5">
          <div className="flex items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--mint-soft)] text-[var(--primary)]">
              <Leaf className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold">{isRu ? 'Отдых для глаз' : "Ko'zga dam"}</h2>
              <p className="text-xs font-semibold text-[var(--primary)]">20-20-20 & Palming</p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                {isRu
                  ? 'Расслабьте глаза с таймером.'
                  : "Ko'zlarni dam oldiring (davolash emas)."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenExercises}
            className="mt-4 min-h-[46px] w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm font-bold text-[var(--text)] hover:bg-[var(--mint-soft)]"
          >
            {isRu ? 'Начать' : 'Boshlash'}
          </button>
        </div>
      </div>

      {/* Combined & Extended Screening Options */}
      <div className="glass-panel rounded-[22px] p-5">
        <h3 className="text-sm font-extrabold">
          {isRu ? 'Комплексные программы' : "Qo'shimcha kompleks tekshiruvlar"}
        </h3>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <button
            type="button"
            disabled={!authReady}
            onClick={onStartCombined}
            className="flex min-h-[54px] items-center justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-left text-xs font-bold hover:border-[var(--primary)]/50"
          >
            <span className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-[var(--primary)]" />
              {isRu ? 'Буквы + Цвета' : 'Harf + Rang (ketma-ket)'}
            </span>
          </button>

          <button
            type="button"
            disabled={!authReady}
            onClick={onStartFullSuite}
            className="flex min-h-[54px] items-center justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-left text-xs font-bold hover:border-[var(--primary)]/50"
          >
            <span className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[var(--primary)]" />
              {isRu ? 'Полный (6 тестов)' : "To'liq kompleks (6 ta test)"}
            </span>
          </button>

          <button
            type="button"
            disabled={isOffline || busy}
            onClick={onRunJudgeDemo}
            className="flex min-h-[54px] items-center justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-left text-xs font-bold text-[var(--accent-sky)] hover:border-[var(--accent-sky)]/50 disabled:opacity-50"
          >
            <span className="flex items-center gap-2">
              <PlayCircle className="h-4 w-4" />
              {isRu ? 'Демо результат' : 'Hakamlar Demo'}
            </span>
          </button>
        </div>
      </div>
    </div>
  )
}

