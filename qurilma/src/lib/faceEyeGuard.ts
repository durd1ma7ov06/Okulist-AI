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
export function classifyEyeClosure(s: EyeClosureSignals): { leftClosed: boolean; rightClosed: boolean } {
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
 * Evaluates a single video frame with temporal EMA smoothing & hysteresis
 * to avoid flickering while accurately distinguishing Left vs Right eye cover.
 */
export function evaluateFaceFrame(
  landmarker: FaceLandmarker,
  video: HTMLVideoElement,
  canvasCtx: CanvasRenderingContext2D,
  sampleW: number,
  sampleH: number,
  requiredCoveredEye: 'OD' | 'OS',
  filter: EyeGuardFilterState,
): EyeGuardReading {
  canvasCtx.drawImage(video, 0, 0, sampleW, sampleH)
  const frame = canvasCtx.getImageData(0, 0, sampleW, sampleH).data
  let lumTotal = 0
  for (let i = 0; i < frame.length; i += 16) {
    lumTotal += 0.299 * frame[i] + 0.587 * frame[i + 1] + 0.114 * frame[i + 2]
  }
  const avgLum = lumTotal / (frame.length / 16)
  const brightnessOk = avgLum >= 36

  const result = landmarker.detectForVideo(video, performance.now())
  const landmarks = result.faceLandmarks?.[0]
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
  const { leftClosed, rightClosed } = classifyEyeClosure(signals)

  // Distance estimation via IPD (~63 mm) and typical front-cam focal (~0.88 * frameWidth)
  const rawIpdNorm =
    leftClosed && !rightClosed && noseBridge
      ? Math.abs(rightCenter.x - noseBridge.x) * 2
      : rightClosed && !leftClosed && noseBridge
        ? Math.abs(leftCenter.x - noseBridge.x) * 2
        : eyeSpan

  const ipdPx = rawIpdNorm * (video.videoWidth || 480)
  const focalPx = 0.88 * (video.videoWidth || 480)
  if (ipdPx > 8) {
    const rawCm = Math.max(25, Math.min(140, Math.round((6.3 * focalPx) / ipdPx)))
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
    debug: signals,
  }
}
