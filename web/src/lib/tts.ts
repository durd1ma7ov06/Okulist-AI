import type { LangCode } from '../types'

export type VoicePromptKey =
  | 'welcome_intake'
  | 'mic_check'
  | 'prep_mobile'
  | 'prep_desktop'
  | 'test_od_letters'
  | 'test_od_echart'
  | 'cover_right'
  | 'test_os_letters'
  | 'test_os_echart'
  | 'test_color'
  | 'test_astig'
  | 'test_amsler'
  | 'test_near'
  | 'results_green'
  | 'results_attention'
  | 'repeat_prompt'

let audioCtx: AudioContext | null = null
let activeAudioEl: HTMLAudioElement | null = null
let playbackGen = 0
let pendingTimer: number | null = null

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctx) return null
  if (!audioCtx) {
    audioCtx = new Ctx()
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => undefined)
  }
  return audioCtx
}

/** Play a subtle non-startling WebAudio tone cue */
export function playCue(kind: 'listen' | 'ok' | 'retry', muted = false): void {
  if (muted) return
  const ctx = getCtx()
  if (!ctx) return

  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.connect(gain)
  gain.connect(ctx.destination)

  const now = ctx.currentTime
  if (kind === 'ok') {
    osc.frequency.setValueAtTime(660, now)
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.09)
    gain.gain.setValueAtTime(0.06, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14)
    osc.start(now)
    osc.stop(now + 0.15)
  } else if (kind === 'retry') {
    osc.frequency.setValueAtTime(340, now)
    gain.gain.setValueAtTime(0.05, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16)
    osc.start(now)
    osc.stop(now + 0.17)
  } else {
    osc.frequency.setValueAtTime(520, now)
    gain.gain.setValueAtTime(0.04, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1)
    osc.start(now)
    osc.stop(now + 0.11)
  }
}

export function stopVoiceAnnouncement(): void {
  playbackGen += 1
  if (pendingTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(pendingTimer)
    pendingTimer = null
  }
  if (activeAudioEl) {
    try {
      activeAudioEl.onended = null
      activeAudioEl.onerror = null
      activeAudioEl.pause()
      activeAudioEl.src = ''
    } catch {
      // ignore
    }
    activeAudioEl = null
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel()
    } catch {
      // ignore
    }
  }
}

/**
 * Play strictly ONE consistent neural MP3 voice announcement (/audio/{uz|ru}/{key}.mp3).
 * Uses a generation counter + 80ms debounce so React StrictMode double-mounts or rapid
 * screen switches NEVER play two overlapping or conflicting voices.
 */
export function playVoiceAnnouncement(
  key: VoicePromptKey,
  lang: LangCode,
  _fallbackText = '',
  muted = false,
): Promise<void> {
  if (muted || typeof window === 'undefined') {
    return Promise.resolve()
  }

  stopVoiceAnnouncement()
  const myGen = playbackGen

  const folder = lang === 'ru' ? 'ru' : 'uz'
  const url = `/audio/${folder}/${key}.mp3`

  return new Promise((resolve) => {
    let settled = false
    const finish = () => {
      if (settled) return
      settled = true
      resolve()
    }

    pendingTimer = window.setTimeout(() => {
      pendingTimer = null
      if (myGen !== playbackGen) {
        finish()
        return
      }

      const safetyTimer = window.setTimeout(finish, 11000)

      try {
        const audio = new Audio(url)
        activeAudioEl = audio

        audio.onended = () => {
          window.clearTimeout(safetyTimer)
          if (activeAudioEl === audio) activeAudioEl = null
          finish()
        }
        audio.onerror = () => {
          window.clearTimeout(safetyTimer)
          if (activeAudioEl === audio) activeAudioEl = null
          finish()
        }

        const p = audio.play()
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            window.clearTimeout(safetyTimer)
            if (activeAudioEl === audio) activeAudioEl = null
            finish()
          })
        }
      } catch {
        window.clearTimeout(safetyTimer)
        finish()
      }
    }, 80)
  })
}
