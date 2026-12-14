import { useEffect, useRef, useState } from 'react'
import {
  createInitialFilterState,
  evaluateFaceFrame,
  getSharedFaceLandmarker,
  nextCropRegion,
  type CropRegion,
  type EyeCoverGuardStatus,
  type EyeGuardReading,
} from '../lib/faceEyeGuard'

interface UseFaceEyeGuardOptions {
  enabled: boolean
  requiredCoveredEye: 'OD' | 'OS'
  intervalMs?: number
}

export function useFaceEyeGuard({
  enabled,
  requiredCoveredEye,
  intervalMs = 180,
}: UseFaceEyeGuardOptions) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [reading, setReading] = useState<EyeGuardReading>({
    status: enabled ? 'initializing' : 'unavailable',
    distanceCm: null,
    brightnessOk: true,
    leftClosed: false,
    rightClosed: false,
    leftBlinkPct: 0,
    rightBlinkPct: 0,
  })
  const filterRef = useRef(createInitialFilterState())

  useEffect(() => {
    filterRef.current = createInitialFilterState()
  }, [requiredCoveredEye])

  useEffect(() => {
    if (!enabled) return
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setReading((prev) => ({ ...prev, status: 'unavailable' }))
      return
    }

    let cancelled = false
    let stream: MediaStream | null = null
    let timerId: number | null = null

    // Tahlil yuz atrofidan kesilgan kvadratda bajariladi (1,5 m da ko'z butun kadrda 2–3 px edi)
    const CROP_CANVAS_PX = 320
    const canvas = document.createElement('canvas')
    canvas.width = CROP_CANVAS_PX
    canvas.height = CROP_CANVAS_PX
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    let crop: CropRegion | null = null
    let missCount = 0

    async function start() {
      // Kamera modeldan alohida, darhol yoqiladi: ruxsat so'rovi va ko'rinish kutib qolmaydi.
      // Ruxsat berilmasa yoki kamera band bo'lsa — darhol 'unavailable'.
      let media: MediaStream
      try {
        media = await navigator.mediaDevices.getUserMedia({
          // Yuqori sifat: uzoqdan ham ko'z ajralib ko'rinsin (kesish shu kadrdan olinadi)
          video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
        })
      } catch (err) {
        console.warn('[faceEyeGuard] kamera ochilmadi:', err)
        if (!cancelled) setReading((prev) => ({ ...prev, status: 'unavailable' }))
        return
      }
      if (cancelled) {
        media.getTracks().forEach((t) => t.stop())
        return
      }
      stream = media
      if (videoRef.current) {
        videoRef.current.srcObject = media
        await videoRef.current.play().catch(() => undefined)
      }
      try {
        const landmarker = await getSharedFaceLandmarker()
        if (cancelled) return
        timerId = window.setInterval(() => {
          const video = videoRef.current
          if (cancelled || !ctx || !video || video.readyState < 2) return
          const vw = video.videoWidth
          const vh = video.videoHeight
          if (!vw || !vh) return
          try {
            if (!crop) crop = nextCropRegion(null, null, vw, vh, 0)
            ctx.drawImage(video, crop.x, crop.y, crop.size, crop.size, 0, 0, CROP_CANVAS_PX, CROP_CANVAS_PX)
            const next = evaluateFaceFrame(
              landmarker,
              canvas,
              ctx,
              CROP_CANVAS_PX,
              CROP_CANVAS_PX,
              requiredCoveredEye,
              filterRef.current,
              { cropPx: crop.size, frameWidthPx: vw },
            )
            const face = filterRef.current.faceBox
            missCount = face ? 0 : missCount + 1
            crop = nextCropRegion(crop, face, vw, vh, missCount)
            setReading(next)
          } catch {
            // ignore transient frame errors
          }
        }, intervalMs)
      } catch (err) {
        console.warn('[faceEyeGuard] yuz modeli yuklanmadi:', err)
        if (!cancelled) setReading((prev) => ({ ...prev, status: 'unavailable' }))
      }
    }

    start()

    return () => {
      cancelled = true
      if (timerId !== null) window.clearInterval(timerId)
      if (stream) stream.getTracks().forEach((t) => t.stop())
    }
  }, [enabled, intervalMs, requiredCoveredEye])

  return { videoRef, reading, status: reading.status as EyeCoverGuardStatus }
}
