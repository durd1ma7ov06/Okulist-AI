// MediaPipe (~0.5 MB) faqat test boshlanganda yuklanadi: asosiy sahifa tezroq ochiladi.
import type { FaceLandmarker, FaceLandmarkerResult } from '@mediapipe/tasks-vision'

export type EyeCoverGuardStatus =
  | 'initializing'
  | 'ok'
  | 'both_open'
  | 'wrong_eye'
  | 'turn_straight'
  | 'no_face'
  | 'unavailable'

export interface EyeGuardReading {
  status: EyeCoverGuardStatus
  distanceCm: number | null
  brightnessOk: boolean
  leftClosed: boolean
  rightClosed: boolean
  leftBlinkPct: number
  rightBlinkPct: number
  /** Sozlash uchun xom ko'rsatkichlar (faqat lokal rejimda ekranda ko'rsatiladi) */
  debug?: EyeClosureSignals
  /** Shaxsiy kalibrlash tayyor (ochiq ko'z bazasi yig'ilgan) */
  calibrated?: boolean
}

export interface EyeGuardFilterState {
  emaLeftBlink: number
  emaRightBlink: number
  emaLeftEar: number
  emaRightEar: number
  stableStatus: EyeCoverGuardStatus
  candidateStatus: EyeCoverGuardStatus
  candidateCount: number
  distanceCm: number | null
  /** Oxirgi kadrdagi yuz chegarasi (tahlil qilingan kesim ichida, 0–1) — kesimni kuzatish uchun */
  faceBox: FaceBox | null
}

export interface FaceBox {
  x0: number
  y0: number
  x1: number
  y1: number
}

/** Kamera kadridan kesib olinadigan kvadrat (video pikselida). */
export interface CropRegion {
  x: number
  y: number
  size: number
}

/** Kesim o'lchami yuz kengligidan shuncha katta: bosh qimirlasa ham yuz kesimdan chiqmaydi. */
const CROP_FACE_SCALE = 2.6
const CROP_MIN_PX = 160

/**
 * Keyingi kadr uchun kesim.
 *
 * Nega kerak: iPad old kamerasi juda keng burchakli. 1,5 m dan butun kadrda yuz ~20 px,
 * ko'z 2–3 px bo'ladi — qovoq yoki kaftni ajratib bo'lmaydi. Yuz atrofini kesib,
 * kattalashtirib tahlil qilsak, ko'z ~30–40 px bo'ladi.
 *
 * Yuz topilsa — kesim yuzga ergashadi (silliq). Topilmasa — navbat bilan qidiriladi:
 * butun kadr (yaqin turganda) va markaz qismlari (uzoq turganda).
 */
export function nextCropRegion(
  prev: CropRegion | null,
  face: FaceBox | null,
  videoW: number,
  videoH: number,
  missCount: number,
): CropRegion {
  const full = Math.min(videoW, videoH)
  // O'lcham chegaralanganda ham markaz saqlanadi (aks holda kesim yuzdan surilib ketadi)
  const clamp = (c: CropRegion): CropRegion => {
    const size = Math.round(Math.max(Math.min(CROP_MIN_PX, full), Math.min(full, c.size)))
    const cx = c.x + c.size / 2
    const cy = c.y + c.size / 2
    return {
      size,
      x: Math.max(0, Math.min(videoW - size, cx - size / 2)),
      y: Math.max(0, Math.min(videoH - size, cy - size / 2)),
    }
  }
  if (face && prev) {
    const fw = (face.x1 - face.x0) * prev.size
    const fh = (face.y1 - face.y0) * prev.size
    const cx = prev.x + ((face.x0 + face.x1) / 2) * prev.size
    const cy = prev.y + ((face.y0 + face.y1) / 2) * prev.size
    const target = Math.max(fw, fh) * CROP_FACE_SCALE
    // Silliqlash: kesim sakramasin (landmarker kuzatuvi uzilmaydi)
    const size = prev.size * 0.6 + target * 0.4
    const pcx = prev.x + prev.size / 2
    const pcy = prev.y + prev.size / 2
    const ncx = pcx * 0.5 + cx * 0.5
    const ncy = pcy * 0.5 + cy * 0.5
    return clamp({ size, x: ncx - size / 2, y: ncy - size / 2 })
  }
  // Qidiruv: butun balandlik (markaz), markazning 60% va 35% i — navbat bilan
  const fractions = [1, 0.6, 0.35]
  const size = full * fractions[missCount % fractions.length]
  return clamp({ size, x: (videoW - size) / 2, y: (videoH - size) / 2 })
}

export function createInitialFilterState(): EyeGuardFilterState {
  return {
    emaLeftBlink: 0,
    emaRightBlink: 0,
    emaLeftEar: 0.28,
    emaRightEar: 0.28,
    stableStatus: 'initializing',
    candidateStatus: 'initializing',
    candidateCount: 0,
    distanceCm: null,
    faceBox: null,
  }
}

let sharedLandmarkerPromise: Promise<FaceLandmarker> | null = null

// .bin: Cloudflare bu kengaytmani standart keshlaydi (.task esa har safar Sidneydan yuklanardi)
const MODEL_URL = '/models/face_landmarker.bin'

// WASM (14,6 MB) avval o'z serverimizdan olinadi: nginx 30 kun keshlaydi, tashqi CDN sekin
// yoki bloklangan tarmoqda kamera "tayyorlanmoqda" holatida qotib qolmaydi. CDN — zaxira.
const LOCAL_WASM_URL = '/mediapipe/wasm'
const MEDIAPIPE_WASM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm'
/** GPU ishga tushishi ba'zi Windows/iPad drayverlarida qotadi: shundan keyin CPU sinab ko'riladi. */
const GPU_INIT_TIMEOUT_MS = 10000

function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = window.setTimeout(() => reject(new Error(`${label}: ${ms} ms timeout`)), ms)
    p.then(
      (v) => {
        window.clearTimeout(id)
        resolve(v)
      },
      (e) => {
        window.clearTimeout(id)
        reject(e)
      },
    )
  })
}

export async function getSharedFaceLandmarker(): Promise<FaceLandmarker> {
  if (!sharedLandmarkerPromise) {
    const create = async (delegate: 'GPU' | 'CPU', wasmUrl: string) => {
      const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision')
      const vision = await FilesetResolver.forVisionTasks(wasmUrl)
      return FaceLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: MODEL_URL, delegate },
        runningMode: 'VIDEO',
        numFaces: 1,
        outputFaceBlendshapes: true,
        minFaceDetectionConfidence: 0.45,
        minFacePresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
      })
    }
    sharedLandmarkerPromise = (async () => {
      try {
        return await withTimeout(create('GPU', LOCAL_WASM_URL), GPU_INIT_TIMEOUT_MS, 'GPU')
      } catch (err) {
        console.warn('[faceEyeGuard] GPU ishga tushmadi, CPU sinab ko\'rilmoqda:', err)
      }
      try {
        return await create('CPU', LOCAL_WASM_URL)
      } catch (err) {
        console.warn('[faceEyeGuard] lokal WASM ishlamadi, CDN sinab ko\'rilmoqda:', err)
        return await create('CPU', MEDIAPIPE_WASM_URL)
      }
    })().catch((err) => {
      // Keyingi urinishda qaytadan yuklansin (aks holda xato abadiy keshda qoladi)
      sharedLandmarkerPromise = null
      throw err
    })
  }
  return sharedLandmarkerPromise
}

function dist2d(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function getBlendshapeScore(result: FaceLandmarkerResult, name: string): number {
  const cats = result.faceBlendshapes?.[0]?.categories
  if (!cats) return 0
  const hit = cats.find((c) => c.categoryName === name)
  return hit ? hit.score : 0
}

function sampleRegionStats(
  ctx: CanvasRenderingContext2D,
  cxNorm: number,
  cyNorm: number,
  w: number,
  h: number,
): { mean: number; std: number } {
  const boxSize = Math.max(12, Math.round(w * 0.08))
  const x0 = Math.max(0, Math.min(w - boxSize, Math.round(cxNorm * w - boxSize / 2)))
  const y0 = Math.max(0, Math.min(h - boxSize, Math.round(cyNorm * h - boxSize / 2)))
  const img = ctx.getImageData(x0, y0, boxSize, boxSize).data
  let sum = 0
  let sumSq = 0
  const count = img.length / 4
  for (let i = 0; i < img.length; i += 4) {
    const lum = 0.299 * img[i] + 0.587 * img[i + 1] + 0.114 * img[i + 2]
    sum += lum
    sumSq += lum * lum
  }
  if (count <= 0) return { mean: 0, std: 0 }
  const mean = sum / count
  return { mean, std: Math.sqrt(Math.max(0, sumSq / count - mean * mean)) }
}

function applyHysteresis(
  state: EyeGuardFilterState,
  rawStatus: EyeCoverGuardStatus,
  requiredStreak = 2,
): EyeCoverGuardStatus {
  if (state.stableStatus === 'initializing') {
    state.stableStatus = rawStatus
    state.candidateStatus = rawStatus
    state.candidateCount = 0
    return rawStatus
  }
  if (rawStatus === state.stableStatus) {
    state.candidateStatus = rawStatus
    state.candidateCount = 0
    return state.stableStatus
  }
  if (rawStatus === state.candidateStatus) {
    state.candidateCount += 1
  } else {
    state.candidateStatus = rawStatus
    state.candidateCount = 1
  }
  if (state.candidateCount >= requiredStreak) {
    state.stableStatus = rawStatus
    state.candidateCount = 0
  }
  return state.stableStatus
}

export interface EyeClosureSignals {
  leftBlink: number
  rightBlink: number
  leftEar: number
  rightEar: number
  leftStd: number
  rightStd: number
  /** Ko'z atrofining o'rtacha yorqinligi (0–255). Kaft soya tashlaydi yoki teri rangida tekis bo'ladi. */
  leftMean?: number
  rightMean?: number
}

/**
 * Qaysi ko'z yopiqligini faqat IKKI KO'ZNI SOLISHTIRIB aniqlaydi.
 *
 * Eski qoida mutlaq chegaralarga tayangan edi (blink ≥ 0.36 yoki EAR < 0.2 — bittasi yetardi).
 * 1,5 m masofada ko'z ~10 px bo'lib, EAR shovqinli; bir ko'z qisilganda ikkinchisining blink
 * qiymati ham ko'tariladi. Natijada noto'g'ri ko'z yopilsa ham "to'g'ri" deb qabul qilinardi.
 * Endi ko'z faqat ikkinchisidan aniq ko'proq yopiq bo'lsa (yoki kaft bilan to'silgan bo'lsa)
 * yopiq hisoblanadi.
 */
/**
 * Shaxsiy kalibrlash: odamning OCHIQ ko'zi qanday ko'rinishi (tadqiqot: personalized blink
 * threshold, online "open-eye" klasteri). Ko'zi tor odamda ochiq ko'z ham blink ~0.3, EAR ~0.18
 * bo'lishi mumkin — umumiy chegara uni "yarim yumuq" deb adashtiradi. Bazaviy qiymat ikkala ko'z
 * ochiq va bir xil turgan kadrlardan yig'iladi va keyingi ekranlarga (o'ng → chap ko'z) o'tadi.
 */
export interface OpenEyeBaseline {
  n: number
  leftBlink: number
  rightBlink: number
  leftEar: number
  rightEar: number
}

export const BASELINE_MIN_FRAMES = 8

export function createBaseline(): OpenEyeBaseline {
  return { n: 0, leftBlink: 0, rightBlink: 0, leftEar: 0, rightEar: 0 }
}

/** Kadr "ikkala ko'z ochiq" bo'lsa bazaga qo'shadi (dastlab o'rtacha, keyin sekin EMA). */
export function updateBaseline(b: OpenEyeBaseline, s: EyeClosureSignals): boolean {
  const bothOpen =
    s.leftBlink < 0.5 &&
    s.rightBlink < 0.5 &&
    Math.abs(s.leftBlink - s.rightBlink) < 0.12 &&
    Math.abs(s.leftEar - s.rightEar) < 0.05 &&
    s.leftEar > 0.08 &&
    s.rightEar > 0.08
  if (!bothOpen) return false
  // Dastlabki kadrlar teng og'irlikda, keyin 3% — sekin yangilanadi (yorug'lik o'zgarsa moslashadi)
  const a = b.n < 20 ? 1 / (b.n + 1) : 0.03
  b.leftBlink += (s.leftBlink - b.leftBlink) * a
  b.rightBlink += (s.rightBlink - b.rightBlink) * a
  b.leftEar += (s.leftEar - b.leftEar) * a
  b.rightEar += (s.rightEar - b.rightEar) * a
  b.n += 1
  return true
}

/** Sahifa davomida umumiy: o'ng ko'z testidan chap ko'z ekraniga o'tganda kalibrlash yo'qolmaydi */
export const sharedOpenEyeBaseline: OpenEyeBaseline = createBaseline()

export function classifyEyeClosure(
  raw: EyeClosureSignals,
  baseline?: OpenEyeBaseline | null,
): { leftClosed: boolean; rightClosed: boolean } {
  const s = baseline && baseline.n >= BASELINE_MIN_FRAMES ? normalizeToBaseline(raw, baseline) : raw
  const blinkDiff = s.leftBlink - s.rightBlink // + : chap ko'proq yopiq
  const earDiff = s.rightEar - s.leftEar // + : chap ko'proq yopiq
  // Kaft bilan to'silgan ko'z: atrofi bir xil rangli (teksturasi past), ochiq ko'z — teksturali
  // Kaft — tekis (tekstura past) yoki soyali (qorong'iroq) bo'ladi. Ikkala belgi ham NISBIY:
  // yuzning bir tomoni derazadan yoritilgan bo'lsa ham, ikkinchi ko'z bilan solishtiriladi.
  const lm = s.leftMean ?? 0
  const rm = s.rightMean ?? 0
  const coveredBy = (std: number, otherStd: number, mean: number, otherMean: number) =>
    (otherStd > 10 && std < otherStd * 0.6) ||
    (otherMean > 40 && mean < otherMean * 0.72 && std < otherStd * 0.85)
  const leftCovered = coveredBy(s.leftStd, s.rightStd, lm, rm)
  const rightCovered = coveredBy(s.rightStd, s.leftStd, rm, lm)
  const leftLid = (s.leftBlink >= 0.45 && blinkDiff >= 0.22) || (earDiff >= 0.07 && blinkDiff >= 0.1)
  const rightLid = (s.rightBlink >= 0.45 && blinkDiff <= -0.22) || (earDiff <= -0.07 && blinkDiff <= -0.1)
  let leftClosed = leftCovered || leftLid
  let rightClosed = rightCovered || rightLid
  // Qarama-qarshi belgilar: ishonchsiz — ikkalasi ham "aniq emas"
  if (leftClosed && rightClosed) {
    leftClosed = false
    rightClosed = false
  }
  return { leftClosed, rightClosed }
}

/**
 * Bazaga nisbatan: blink — ochiq holatdan yopiqqa qancha yo'l bosilgan (0..1),
 * EAR — ochiq ko'zdagi qiymatga nisbatan, umumiy 0.28 shkalasiga keltiriladi.
 */
function normalizeToBaseline(s: EyeClosureSignals, b: OpenEyeBaseline): EyeClosureSignals {
  const nb = (v: number, base: number) => Math.max(0, Math.min(1, (v - base) / Math.max(0.2, 1 - base)))
  const ne = (v: number, base: number) => (base > 0.05 ? (v / base) * 0.28 : v)
  return {
    ...s,
    leftBlink: nb(s.leftBlink, b.leftBlink),
    rightBlink: nb(s.rightBlink, b.rightBlink),
    leftEar: ne(s.leftEar, b.leftEar),
    rightEar: ne(s.rightEar, b.rightEar),
  }
}

/**
 * Evaluates a single video frame with temporal EMA smoothing & hysteresis
 * to avoid flickering while accurately distinguishing Left vs Right eye cover.
 */
export function evaluateFaceFrame(
  landmarker: FaceLandmarker,
  /** Yuz atrofidan kesib, kattalashtirilgan kadr (useFaceEyeGuard tayyorlaydi) */
  source: HTMLCanvasElement,
  canvasCtx: CanvasRenderingContext2D,
  sampleW: number,
  sampleH: number,
  requiredCoveredEye: 'OD' | 'OS',
  filter: EyeGuardFilterState,
  /** Kesim o'lchami va kamera kadri kengligi (video pikselida) — masofani hisoblash uchun */
  geometry: { cropPx: number; frameWidthPx: number },
): EyeGuardReading {
  const frame = canvasCtx.getImageData(0, 0, sampleW, sampleH).data
  let lumTotal = 0
  for (let i = 0; i < frame.length; i += 16) {
    lumTotal += 0.299 * frame[i] + 0.587 * frame[i + 1] + 0.114 * frame[i + 2]
  }
  const avgLum = lumTotal / (frame.length / 16)
  const brightnessOk = avgLum >= 36

  const result = landmarker.detectForVideo(source, performance.now())
  const landmarks = result.faceLandmarks?.[0]
  filter.faceBox = null
  if (landmarks && landmarks.length >= 468) {
    let x0 = 1, y0 = 1, x1 = 0, y1 = 0
    for (const p of landmarks) {
      if (p.x < x0) x0 = p.x
      if (p.x > x1) x1 = p.x
      if (p.y < y0) y0 = p.y
      if (p.y > y1) y1 = p.y
    }
    filter.faceBox = { x0, y0, x1, y1 }
  }
  if (!landmarks || landmarks.length < 468) {
    const status = applyHysteresis(filter, 'no_face', 3)
    return {
      status,
      distanceCm: filter.distanceCm,
      brightnessOk,
      leftClosed: false,
      rightClosed: false,
      leftBlinkPct: Math.round(filter.emaLeftBlink * 100),
      rightBlinkPct: Math.round(filter.emaRightBlink * 100),
    }
  }

  // Subject's right eye (OD): outer 33, inner 133, top 159, bottom 145
  const rightEyeW = dist2d(landmarks[33], landmarks[133])
  const rightEyeH = dist2d(landmarks[159], landmarks[145])
  const rawRightEar = rightEyeW > 0 ? rightEyeH / rightEyeW : 0.28

  // Subject's left eye (OS): inner 362, outer 263, top 386, bottom 374
  const leftEyeW = dist2d(landmarks[362], landmarks[263])
  const leftEyeH = dist2d(landmarks[386], landmarks[374])
  const rawLeftEar = leftEyeW > 0 ? leftEyeH / leftEyeW : 0.28

  const rawBlinkLeft = getBlendshapeScore(result, 'eyeBlinkLeft')
  const rawBlinkRight = getBlendshapeScore(result, 'eyeBlinkRight')

  // Silliqlash: avval 0.45 edi — qo'l olinganini ~1 s kech sezardi. 0.6 tezroq, lekin titramaydi.
  const alpha = 0.6
  filter.emaLeftBlink = filter.emaLeftBlink * (1 - alpha) + rawBlinkLeft * alpha
  filter.emaRightBlink = filter.emaRightBlink * (1 - alpha) + rawBlinkRight * alpha
  filter.emaLeftEar = filter.emaLeftEar * (1 - alpha) + rawLeftEar * alpha
  filter.emaRightEar = filter.emaRightEar * (1 - alpha) + rawRightEar * alpha

  const leftCenter = {
    x: (landmarks[362].x + landmarks[263].x) / 2,
    y: (landmarks[386].y + landmarks[374].y) / 2,
  }
  const rightCenter = {
    x: (landmarks[33].x + landmarks[133].x) / 2,
    y: (landmarks[159].y + landmarks[145].y) / 2,
  }

  const noseBridge = landmarks[168]
  const eyeSpan = dist2d(leftCenter, rightCenter)
  if (noseBridge && eyeSpan > 0.02) {
    const dLeft = Math.abs(leftCenter.x - noseBridge.x)
    const dRight = Math.abs(rightCenter.x - noseBridge.x)
    const yawAsym = Math.abs(dLeft - dRight) / eyeSpan
    if (yawAsym > 0.26) {
      const status = applyHysteresis(filter, 'turn_straight', 2)
      return {
        status,
        distanceCm: filter.distanceCm,
        brightnessOk,
        leftClosed: false,
        rightClosed: false,
        leftBlinkPct: Math.round(filter.emaLeftBlink * 100),
        rightBlinkPct: Math.round(filter.emaRightBlink * 100),
      }
    }
  }

  const leftStats = sampleRegionStats(canvasCtx, leftCenter.x, leftCenter.y, sampleW, sampleH)
  const rightStats = sampleRegionStats(canvasCtx, rightCenter.x, rightCenter.y, sampleW, sampleH)
  const leftStd = leftStats.std
  const rightStd = rightStats.std

  const leftBlink = filter.emaLeftBlink
  const rightBlink = filter.emaRightBlink
  const leftEar = filter.emaLeftEar
  const rightEar = filter.emaRightEar

  const signals: EyeClosureSignals = {
    leftBlink,
    rightBlink,
    leftEar,
    rightEar,
    leftStd,
    rightStd,
    leftMean: leftStats.mean,
    rightMean: rightStats.mean,
  }
  updateBaseline(sharedOpenEyeBaseline, signals)
  const { leftClosed, rightClosed } = classifyEyeClosure(signals, sharedOpenEyeBaseline)

  // Distance estimation via IPD (~63 mm) and typical front-cam focal (~0.88 * frameWidth)
  const rawIpdNorm =
    leftClosed && !rightClosed && noseBridge
      ? Math.abs(rightCenter.x - noseBridge.x) * 2
      : rightClosed && !leftClosed && noseBridge
        ? Math.abs(leftCenter.x - noseBridge.x) * 2
        : eyeSpan

  const ipdPx = rawIpdNorm * geometry.cropPx
  const focalPx = 0.88 * geometry.frameWidthPx
  if (ipdPx > 8) {
    const rawCm = Math.max(25, Math.min(300, Math.round((6.3 * focalPx) / ipdPx)))
    filter.distanceCm =
      filter.distanceCm === null ? rawCm : Math.round(filter.distanceCm * 0.72 + rawCm * 0.28)
  }

  let rawStatus: EyeCoverGuardStatus = 'both_open'
  if (requiredCoveredEye === 'OS') {
    if (leftClosed && !rightClosed) rawStatus = 'ok'
    else if (rightClosed && !leftClosed) rawStatus = 'wrong_eye'
    else rawStatus = 'both_open'
  } else {
    if (rightClosed && !leftClosed) rawStatus = 'ok'
    else if (leftClosed && !rightClosed) rawStatus = 'wrong_eye'
    else rawStatus = 'both_open'
  }

  // Require 2 consecutive matching frames to leave 'ok', 2 to enter 'ok'
  const status = applyHysteresis(filter, rawStatus, 2)

  return {
    status,
    distanceCm: filter.distanceCm,
    brightnessOk,
    leftClosed,
    rightClosed,
    leftBlinkPct: Math.round(leftBlink * 100),
    rightBlinkPct: Math.round(rightBlink * 100),
    calibrated: sharedOpenEyeBaseline.n >= BASELINE_MIN_FRAMES,
    debug: signals,
  }
}
