import { useEffect, useRef, useState } from 'react'
import {
  createInitialFilterState,
  evaluateFaceFrame,
  getSharedFaceLandmarker,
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

    const sampleW = 160
    const sampleH = 120
    const canvas = document.createElement('canvas')
    canvas.width = sampleW
    canvas.height = sampleH
    const ctx = canvas.getContext('2d', { willReadFrequently: true })

    async function start() {
      // Kamera modeldan alohida, darhol yoqiladi: ruxsat so'rovi va ko'rinish kutib qolmaydi.
      // Ruxsat berilmasa yoki kamera band bo'lsa — darhol 'unavailable'.
      let media: MediaStream
      try {
        media = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 360 } },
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
          if (cancelled || !ctx || !videoRef.current || videoRef.current.readyState < 2) return
          try {
            const next = evaluateFaceFrame(
              landmarker,
              videoRef.current,
              ctx,
              sampleW,
              sampleH,
              requiredCoveredEye,
              filterRef.current,
            )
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
