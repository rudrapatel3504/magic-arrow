import { useEffect } from 'react'
import type { Config } from '../engine/config'

export function buzz(ms: number) {
  try {
    navigator.vibrate?.(ms)
  } catch {
    /* Optional device feature. */
  }
}
let audio: AudioContext | undefined
export function feedback(c: Config, when: 'start' | 'stop', duration = 0) {
  if (when === 'stop' && c.haptic) buzz(15)
  if (!c.spinSound && !c.stopSound) return
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume().catch(() => {})
    if (when === 'start' ? !c.spinSound : !c.stopSound) return
    const t = audio.currentTime,
      osc = audio.createOscillator(),
      gain = audio.createGain()
    const end = t + (when === 'start' ? duration / 1000 : 0.08)
    osc.frequency.setValueAtTime(when === 'start' ? 480 : 740, t)
    osc.frequency.exponentialRampToValueAtTime(when === 'start' ? 100 : 450, end)
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(0.035, t + 0.008)
    gain.gain.exponentialRampToValueAtTime(0.0001, end)
    osc.connect(gain).connect(audio.destination)
    osc.start(t)
    osc.stop(end)
  } catch {
    /* Sound is optional and may require a trusted input. */
  }
}

// Capture the launch mode before a fullscreen API request can change it.
export const installed =
  typeof matchMedia !== 'undefined' &&
  matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches
export const installedTouch = installed && navigator.maxTouchPoints > 0
export function showFullscreen(on: boolean) {
  try {
    if (on && !document.fullscreenElement && document.fullscreenEnabled) {
      if (matchMedia('(display-mode: fullscreen)').matches) return
      void document.documentElement
        .requestFullscreen({ navigationUI: 'hide' })
        .then(async () => {
          const orientation = screen.orientation as ScreenOrientation & {
            lock?: (value: string) => Promise<void>
          }
          await orientation.lock?.('portrait')
        })
        .catch(() => {})
    } else if (!on && document.fullscreenElement) void document.exitFullscreen().catch(() => {})
  } catch {
    /* Browser UI or orientation may be managed by the device. */
  }
}

export function useAwake(enabled: boolean) {
  useEffect(() => {
    if (!enabled || !navigator.wakeLock) return
    let lock: WakeLockSentinel | undefined,
      disposed = false,
      requesting = false
    const release = () => {
      void lock?.release().catch(() => {})
      lock = undefined
    }
    const sync = async () => {
      if (document.hidden) {
        release()
        return
      }
      if (requesting || (lock && !lock.released)) return
      requesting = true
      try {
        lock = await navigator.wakeLock.request('screen')
        if (disposed || document.hidden) release()
      } catch {
        /* Power saving may refuse a lock. */
      } finally {
        requesting = false
      }
    }
    void sync()
    document.addEventListener('visibilitychange', sync)
    return () => {
      document.removeEventListener('visibilitychange', sync)
      disposed = true
      release()
    }
  }, [enabled])
}
