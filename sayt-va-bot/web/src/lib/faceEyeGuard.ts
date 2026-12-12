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

const MEDIAPIPE_WASM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm'

export async function getSharedFaceLandmarker(): Promise<FaceLandmarker> {
  if (!sharedLandmarkerPromise) {
    const loadVision = () => import('@mediapipe/tasks-vision')
    sharedLandmarkerPromise = (async () => {
      const { FaceLandmarker, FilesetResolver } = await loadVision()
      const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL).catch(() =>
        FilesetResolver.forVisionTasks('/mediapipe/wasm'),
      )
      return FaceLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: '/models/face_landmarker.task',
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numFaces: 1,
        outputFaceBlendshapes: true,
        minFaceDetectionConfidence: 0.45,
        minFacePresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
      })
    })().catch(async (err) => {
      console.warn('[faceEyeGuard] GPU init failed, retrying CPU:', err)
      const { FaceLandmarker, FilesetResolver } = await loadVision()
      const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL).catch(() =>
        FilesetResolver.forVisionTasks('/mediapipe/wasm'),
      )
      return FaceLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: '/models/face_landmarker.task',
          delegate: 'CPU',
        },
        runningMode: 'VIDEO',
        numFaces: 1,
        outputFaceBlendshapes: true,
        minFaceDetectionConfidence: 0.45,
        minFacePresenceConfidence: 0.45,
        minTrackingConfidence: 0.45,
      })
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

function sampleRegionStd(
  ctx: CanvasRenderingContext2D,
  cxNorm: number,
  cyNorm: number,
  w: number,
  h: number,
): number {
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
  if (count <= 0) return 0
  const mean = sum / count
  return Math.sqrt(Math.max(0, sumSq / count - mean * mean))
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

  // Smooth signals (EMA alpha = 0.45) to eliminate frame-to-frame flicker
  const alpha = 0.45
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

  const leftStd = sampleRegionStd(canvasCtx, leftCenter.x, leftCenter.y, sampleW, sampleH)
  const rightStd = sampleRegionStd(canvasCtx, rightCenter.x, rightCenter.y, sampleW, sampleH)

  const leftBlink = filter.emaLeftBlink
  const rightBlink = filter.emaRightBlink
  const leftEar = filter.emaLeftEar
  const rightEar = filter.emaRightEar

  const leftClosed =
    leftBlink >= 0.36 ||
    leftBlink - rightBlink >= 0.18 ||
    leftEar < 0.2 ||
    rightEar - leftEar >= 0.055 ||
    (rightStd > 15 && leftStd < rightStd * 0.54)

  const rightClosed =
    rightBlink >= 0.36 ||
    rightBlink - leftBlink >= 0.18 ||
    rightEar < 0.2 ||
    leftEar - rightEar >= 0.055 ||
    (leftStd > 15 && rightStd < leftStd * 0.54)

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
  }
}
