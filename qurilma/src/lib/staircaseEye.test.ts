import { describe, expect, it } from 'vitest'
import { classifyEyeClosure } from './faceEyeGuard'
import { LOGMAR_ROWS, START_ROW_INDEX, advanceStaircase, initialStaircase, type StaircaseState } from './optotype'

function run(answer: (rowIdx: number, phase: string) => boolean) {
  let st: StaircaseState = initialStaircase(START_ROW_INDEX)
  const shownRows: number[] = []
  for (let i = 0; i < 100; i++) {
    shownRows.push(st.rowIdx)
    const step = advanceStaircase(st, answer(st.rowIdx, st.phase))
    st = step.state
    if (step.finished) return { final: step.finalLogMar, shownRows, steps: i + 1 }
  }
  throw new Error('zinapoya tugamadi')
}

describe('ikki bosqichli zinapoya', () => {
  it("to'g'ri javobda har harfdan keyin harf kichrayadi", () => {
    const r = run(() => true)
    // tez tushish: 0.7 → 0.0 gacha har qadamda bitta qator
    expect(r.shownRows.slice(0, 8)).toEqual([2, 3, 4, 5, 6, 7, 8, 9])
    expect(r.final).toBe(0.0)
  })

  it("natija faqat to'liq qatordan: 0.3 gacha ko'radigan bemor", () => {
    const seesUpTo = LOGMAR_ROWS.indexOf(0.3)
    const r = run((row) => row <= seesUpTo)
    expect(r.final).toBe(0.3)
  })

  it("tasodifan topilgan harf natijani buzmaydi va test doim tugaydi", () => {
    // 0.5 gacha ko'radi; tez tushishda 0.4 ni ham tasodifan topdi
    const sees = LOGMAR_ROWS.indexOf(0.5)
    let lucky = true
    const r = run((row, phase) => {
      if (phase === 'descent' && row === sees + 1 && lucky) {
        lucky = false
        return true
      }
      return row <= sees
    })
    expect(r.final).toBe(0.5)
  })

  it("eng katta qatorni ham ko'rmasa — jadvaldan yomon", () => {
    expect(run(() => false).final).toBe(1.0)
  })

  it('har qanday javoblar ketma-ketligida cheksiz aylanmaydi', () => {
    let seed = 7
    for (let k = 0; k < 500; k++) {
      expect(() => run(() => ((seed = (seed * 1103515245 + 12345) % 2147483648) & 1) === 1)).not.toThrow()
    }
  })
})

const open = { leftBlink: 0.08, rightBlink: 0.08, leftEar: 0.28, rightEar: 0.28, leftStd: 30, rightStd: 30 }

describe("ko'z yopilishini solishtirib aniqlash", () => {
  it("ikkala ko'z ochiq — hech biri yopiq emas", () => {
    expect(classifyEyeClosure(open)).toEqual({ leftClosed: false, rightClosed: false })
  })

  it("o'ng ko'z yumilganda chap ko'z ham qisilsa ham — faqat o'ng yopiq", () => {
    // eski qoida: chap blink 0.4 ≥ 0.36 → chap ham "yopiq" deb hisoblanardi
    const r = classifyEyeClosure({ ...open, rightBlink: 0.85, leftBlink: 0.4, rightEar: 0.12, leftEar: 0.2 })
    expect(r).toEqual({ leftClosed: false, rightClosed: true })
  })

  it("chap ko'z kaft bilan to'silgan", () => {
    expect(classifyEyeClosure({ ...open, leftStd: 8, rightStd: 32 })).toEqual({ leftClosed: true, rightClosed: false })
  })

  it("uzoqdan shovqinli EAR yolg'iz o'zi ko'zni yopiq qilmaydi", () => {
    expect(classifyEyeClosure({ ...open, leftEar: 0.17, rightEar: 0.19 })).toEqual({ leftClosed: false, rightClosed: false })
  })

  it("ikkala ko'z yumilgan — ishonchsiz, hech biri tasdiqlanmaydi", () => {
    const r = classifyEyeClosure({ ...open, leftBlink: 0.9, rightBlink: 0.9, leftStd: 8, rightStd: 30 })
    expect(r.leftClosed && r.rightClosed).toBe(false)
  })
})

describe("kaft bilan to'silgan ko'z (yorug'lik nisbiy)", () => {
  it("o'ng ko'z kaft soyasida — tekstura bir oz bo'lsa ham yopiq", () => {
    const r = classifyEyeClosure({ ...open, rightStd: 22, leftStd: 30, rightMean: 70, leftMean: 120 })
    expect(r).toEqual({ leftClosed: false, rightClosed: true })
  })

  it("yuzning bir tomoni qorong'iroq, lekin ikkala ko'z ochiq — yopiq emas", () => {
    const r = classifyEyeClosure({ ...open, rightStd: 29, leftStd: 31, rightMean: 80, leftMean: 120 })
    expect(r).toEqual({ leftClosed: false, rightClosed: false })
  })
})

import { nextCropRegion } from './faceEyeGuard'

describe('yuz kesimini kuzatish', () => {
  it("yuz topilmasa — butun kadr va markaz qismlari navbat bilan qidiriladi", () => {
    const sizes = [0, 1, 2, 3].map((m) => nextCropRegion(null, null, 1280, 720, m).size)
    expect(sizes).toEqual([720, 432, 252, 720])
    const c = nextCropRegion(null, null, 1280, 720, 0)
    expect(c.x).toBe(280) // markazda
  })

  it("1,5 m dagi kichik yuzga kesim yaqinlashadi (ko'z kattalashadi)", () => {
    let crop = nextCropRegion(null, null, 1280, 720, 0) // 720 px
    // yuz butun kadrda ~40 px: kesim ichida 40/720
    for (let i = 0; i < 12; i++) {
      const faceNorm = 40 / crop.size
      const cx = (640 - crop.x) / crop.size
      const cy = (360 - crop.y) / crop.size
      crop = nextCropRegion(crop, { x0: cx - faceNorm / 2, y0: cy - faceNorm / 2, x1: cx + faceNorm / 2, y1: cy + faceNorm / 2 }, 1280, 720, 0)
    }
    expect(crop.size).toBeLessThan(200) // 720 → ~160: yuz 320 px kanvasda ~80 px bo'ladi
    expect(Math.abs(crop.x + crop.size / 2 - 640)).toBeLessThan(2)
  })

  it('kesim kadrdan chiqib ketmaydi', () => {
    const c = nextCropRegion({ x: 1200, y: 650, size: 200 }, { x0: 0.8, y0: 0.8, x1: 1, y1: 1 }, 1280, 720, 0)
    expect(c.x + c.size).toBeLessThanOrEqual(1280)
    expect(c.y + c.size).toBeLessThanOrEqual(720)
    expect(c.x).toBeGreaterThanOrEqual(0)
  })
})
