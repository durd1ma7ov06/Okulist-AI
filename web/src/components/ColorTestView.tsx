import { Eye, Palette } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { LangCode } from '../types'

interface ColorPlateSpec {
  digit: string
  choices: [string, string, string, string]
  axis: 'control' | 'protan_deutan' | 'tritan'
  isControl?: boolean
  fgPalette: [number, number, number][]
  bgPalette: [number, number, number][]
}

/**
 * Pseudoisochromatic circle-packing plates with uniform dot luminance randomization.
 * Includes 1 control plate ('7'), 6 red-green (protan/deutan) plates, and 1 blue-yellow (tritan) plate ('4').
 */
const PLATES: ColorPlateSpec[] = [
  {
    digit: '7',
    choices: ['2', '4', '7', '9'],
    axis: 'control',
    isControl: true,
    fgPalette: [[230, 82, 34], [210, 70, 28], [242, 102, 46]],
    bgPalette: [[56, 152, 134], [74, 170, 150], [44, 132, 114]],
  },
  {
    digit: '3',
    choices: ['3', '5', '6', '8'],
    axis: 'protan_deutan',
    fgPalette: [[194, 88, 66], [212, 104, 82], [176, 78, 56]],
    bgPalette: [[102, 154, 88], [122, 168, 104], [88, 138, 76]],
  },
  {
    digit: '8',
    choices: ['3', '6', '8', '9'],
    axis: 'protan_deutan',
    fgPalette: [[112, 160, 84], [128, 174, 98], [94, 144, 72]],
    bgPalette: [[204, 102, 74], [188, 92, 64], [216, 118, 88]],
  },
  {
    digit: '5',
    choices: ['2', '3', '5', '8'],
    axis: 'protan_deutan',
    fgPalette: [[210, 112, 54], [224, 128, 68], [192, 98, 46]],
    bgPalette: [[124, 156, 74], [142, 168, 92], [108, 140, 62]],
  },
  {
    digit: '2',
    choices: ['2', '5', '7', '9'],
    axis: 'protan_deutan',
    fgPalette: [[168, 122, 108], [184, 136, 120], [154, 108, 96]],
    bgPalette: [[116, 148, 122], [132, 162, 138], [102, 132, 110]],
  },
  {
    digit: '6',
    choices: ['3', '5', '6', '8'],
    axis: 'protan_deutan',
    fgPalette: [[98, 146, 164], [114, 160, 178], [86, 132, 150]],
    bgPalette: [[172, 138, 156], [186, 152, 170], [156, 124, 142]],
  },
  {
    digit: '4',
    choices: ['1', '4', '7', '9'],
    axis: 'tritan',
    fgPalette: [[124, 120, 186], [140, 136, 200], [110, 106, 170]],
    bgPalette: [[154, 168, 96], [168, 182, 110], [140, 154, 84]],
  },
  {
    digit: '9',
    choices: ['3', '6', '8', '9'],
    axis: 'protan_deutan',
    fgPalette: [[206, 94, 96], [220, 110, 112], [188, 82, 84]],
    bgPalette: [[118, 148, 108], [134, 164, 124], [104, 134, 94]],
  },
]

function drawCirclePackedPlate(canvas: HTMLCanvasElement, plate: ColorPlateSpec) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const size = canvas.width
  const center = size / 2
  const plateRadius = size * 0.46

  const mask = document.createElement('canvas')
  mask.width = size
  mask.height = size
  const mctx = mask.getContext('2d')!
  mctx.fillStyle = '#000'
  mctx.fillRect(0, 0, size, size)
  mctx.fillStyle = '#fff'
  mctx.font = `800 ${Math.round(size * 0.56)}px Manrope, Inter, sans-serif`
  mctx.textAlign = 'center'
  mctx.textBaseline = 'middle'
  mctx.fillText(plate.digit, center, center + size * 0.02)
  const maskData = mctx.getImageData(0, 0, size, size).data

  ctx.clearRect(0, 0, size, size)

  let seed = plate.digit.charCodeAt(0) * 9973
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }

  const circles: { x: number; y: number; r: number }[] = []
  const maxAttempts = 3000
  for (let i = 0; i < maxAttempts; i++) {
    const angle = rand() * Math.PI * 2
    const dist = Math.sqrt(rand()) * (plateRadius - 4)
    const x = center + Math.cos(angle) * dist
    const y = center + Math.sin(angle) * dist
    const r = 3.0 + rand() * 7.0

    if (Math.hypot(x - center, y - center) + r > plateRadius) continue

    let overlaps = false
    for (const c of circles) {
      if (Math.hypot(x - c.x, y - c.y) < r + c.r + 1.3) {
        overlaps = true
        break
      }
    }
    if (overlaps) continue
    circles.push({ x, y, r })

    const px = Math.min(size - 1, Math.max(0, Math.round(x)))
    const py = Math.min(size - 1, Math.max(0, Math.round(y)))
    const isDigit = maskData[(py * size + px) * 4] > 128

    const palette = isDigit ? plate.fgPalette : plate.bgPalette
    const base = palette[Math.floor(rand() * palette.length)]
    const lumScale = 0.78 + rand() * 0.42
    const cr = Math.min(245, Math.max(20, Math.round(base[0] * lumScale)))
    const cg = Math.min(245, Math.max(20, Math.round(base[1] * lumScale)))
    const cb = Math.min(245, Math.max(20, Math.round(base[2] * lumScale)))

    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fillStyle = `rgb(${cr},${cg},${cb})`
    ctx.fill()
  }
}

interface ColorTestViewProps {
  lang: LangCode
  onExit?: () => void
  onComplete: (res: {
    total: number
    errors: number
    controlPassed: boolean
    protanDeutanErrors: number
    tritanErrors: number
  }) => void
}

export function ColorTestView({
  lang,
  onExit,
  onComplete,
}: ColorTestViewProps) {
  const isRu = lang === 'ru'
  const [plateIdx, setPlateIdx] = useState(0)
  const [answers, setAnswers] = useState<
    { expected: string; answer: string; axis: ColorPlateSpec['axis']; isControl?: boolean }[]
  >([])
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null)
  const [locked, setLocked] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const timerRef = useRef<number | null>(null)
  const plate = PLATES[plateIdx]

  useEffect(() => () => {
    if (timerRef.current) window.clearTimeout(timerRef.current)
  }, [])

  useEffect(() => {
    if (canvasRef.current) {
      drawCirclePackedPlate(canvasRef.current, plate)
    }
  }, [plate])

  const submitDigit = useCallback(
    (digit: string) => {
      if (locked) return
      setLocked(true)
      setSelectedChoice(digit)

      const next = [
        ...answers,
        { expected: plate.digit, answer: digit, axis: plate.axis, isControl: plate.isControl },
      ]

      timerRef.current = window.setTimeout(() => {
        setSelectedChoice(null)
        setLocked(false)
        if (plateIdx + 1 < PLATES.length) {
          setAnswers(next)
          setPlateIdx(plateIdx + 1)
        } else {
          const control = next.find((a) => a.isControl)
          const testItems = next.filter((a) => !a.isControl)
          const errors = testItems.filter((a) => a.answer !== a.expected).length
          const protanDeutanErrors = testItems.filter(
            (a) => a.axis === 'protan_deutan' && a.answer !== a.expected,
          ).length
          const tritanErrors = testItems.filter(
            (a) => a.axis === 'tritan' && a.answer !== a.expected,
          ).length
          onComplete({
            total: testItems.length,
            errors,
            controlPassed: control ? control.answer === control.expected : true,
            protanDeutanErrors,
            tritanErrors,
          })
        }
      }, 240)
    },
    [answers, locked, onComplete, plate.axis, plate.digit, plate.isControl, plateIdx],
  )

  const progressPct = Math.round(((plateIdx + 1) / PLATES.length) * 100)

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
      {/* Header Row */}
      <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-[20px] px-4 py-3 sm:px-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--amber-soft)] text-[var(--warn)]">
            <Palette className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-extrabold leading-tight">
              {isRu ? 'Тест цветовосприятия' : 'Rang testi · Tanlash'}
            </h2>
            <p className="text-xs text-[var(--muted)]">
              {isRu ? 'Оценка распознавания цветов' : 'Ranglarni ajrata olish skriningi'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="glass-sub inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold text-[var(--primary)]">
            <Eye className="h-3.5 w-3.5" />
            {isRu ? 'Оба глаза' : "Ikki ko'z bilan"}
          </span>
          <span className="tabular-nums rounded-full bg-[var(--mint-soft)] px-3 py-1 text-xs font-extrabold text-[var(--primary)]">
            {plateIdx + 1} / {PLATES.length}
          </span>
          {onExit && (
            <button
              type="button"
              onClick={onExit}
              className="glass-sub rounded-xl px-3 py-1.5 text-xs font-semibold text-[var(--muted)] hover:text-[var(--text)]"
            >
              {isRu ? 'Выйти' : 'Chiqish'}
            </button>
          )}
        </div>
      </div>

      {/* Progress Strip + Blue-light Reminder */}
      <div className="flex flex-col gap-2">
        <div className="h-2 w-full overflow-hidden rounded-full bg-black/5 dark:bg-white/10">
          <div
            className="h-full rounded-full bg-[var(--primary)] transition-[width] duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <p className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-center text-xs font-medium text-[var(--muted)]">
          {isRu
            ? 'Отключите фильтр синего света (Night Shift) для точного распознавания оттенков.'
            : "Aniq natija uchun telefondagi tungi rejim / «ko'k nur filtri»ni o'chiring."}
        </p>
      </div>

      {/* Clean White Color Plate + Contextual 2x2 Tap Choices */}
      <div className="glass-panel grid grid-cols-1 items-center gap-6 rounded-[24px] bg-white p-5 sm:p-8 lg:grid-cols-[1fr_0.95fr] dark:bg-[var(--surface)]">
        <div className="flex flex-col items-center justify-center">
          <canvas
            ref={canvasRef}
            width={272}
            height={272}
            aria-label={isRu ? 'Цветовая таблица' : 'Rangli doira plastinkasi'}
            className="max-w-full rounded-full bg-[#eef3f2] shadow-inner"
          />
        </div>

        <div className="flex flex-col gap-3">
          <p className="text-center text-sm font-bold lg:text-left">
            {isRu ? 'Нажмите на число в цветном круге:' : 'Rangli doira ichidagi sonni bosib tanlang:'}
          </p>

          <div className="grid grid-cols-2 gap-3">
            {plate.choices.map((digit) => {
              const isSelected = selectedChoice === digit
              return (
                <button
                  key={digit}
                  type="button"
                  disabled={locked}
                  onClick={() => submitDigit(digit)}
                  className={`tabular-nums flex min-h-[64px] items-center justify-center rounded-2xl border text-2xl font-extrabold transition-all active:scale-[0.97] ${
                    isSelected
                      ? 'border-[var(--primary)] bg-[var(--primary)] text-white shadow-md'
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--primary)]/50 hover:bg-[var(--mint-soft)]'
                  }`}
                >
                  {digit}
                </button>
              )
            })}
          </div>

          <button
            type="button"
            disabled={locked}
            onClick={() => submitDigit('unknown')}
            className={`mt-1 min-h-[54px] w-full rounded-2xl border text-sm font-bold transition-all active:scale-[0.98] ${
              selectedChoice === 'unknown'
                ? 'border-[var(--primary)] bg-[var(--primary)] text-white'
                : 'border-[var(--primary)]/20 bg-[var(--mint-soft)] text-[var(--primary)] hover:bg-[var(--primary)]/15'
            }`}
          >
            {isRu ? 'Не видно' : "Ko'rinmayapti"}
          </button>
        </div>
      </div>
    </div>
  )
}
