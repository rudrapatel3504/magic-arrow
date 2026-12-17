import { useEffect, useEffectEvent } from 'react'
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

export const installed = () => matchMedia('(display-mode: standalone)').matches
export function showFullscreen(on: boolean) {
  try {
    if (on && !document.fullscreenElement && document.fullscreenEnabled) {
      void document.documentElement
        .requestFullscreen()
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

export async function requestMotion() {
  if (typeof DeviceMotionEvent === 'undefined') return false
  const motion = DeviceMotionEvent as typeof DeviceMotionEvent & {
    requestPermission?: () => Promise<string>
  }
  try {
    return !motion.requestPermission || (await motion.requestPermission()) === 'granted'
  } catch {
    return false
  }
}

type Vector = [number, number, number]
export class ShakeFilter {
  private previous: Vector | null = null
  private peaks = 0
  private last = -Infinity
  private until = 0
  constructor(private sensitivity: number) {}
  test(x: Vector, now: number) {
    if (now < this.until) return false
    const mag = Math.hypot(...x)
    if (mag < 20 - this.sensitivity * 1.35) return false
    if (now - this.last > 280) {
      this.previous = null
      this.peaks = 0
    }
    if (now - this.last < 60) return false
    // Three separate alternating peaks reject a single impact on a table.
    if (this.previous && this.previous.reduce((n, v, i) => n + v * x[i], 0) >= 0) return false
    this.previous = x
    this.last = now
    if (++this.peaks < 3) return false
    this.until = now + 1500
    this.peaks = 0
    this.previous = null
    return true
  }
}
export function useShake(enabled: boolean, sensitivity: number, trigger: () => void) {
  const fire = useEffectEvent(trigger)
  useEffect(() => {
    if (!enabled || typeof DeviceMotionEvent === 'undefined') return
    const filter = new ShakeFilter(sensitivity)
    const gravity: Vector = [0, 0, 0]
    const motion = (event: DeviceMotionEvent) => {
      if (document.hidden) return
      const raw =
        event.acceleration?.x != null ? event.acceleration : event.accelerationIncludingGravity
      if (!raw) return
      const v: Vector = [raw.x ?? 0, raw.y ?? 0, raw.z ?? 0]
      if (raw !== event.acceleration) {
        for (let i = 0; i < 3; i++) {
          gravity[i] = gravity[i] * 0.8 + v[i] * 0.2
          v[i] -= gravity[i]
        }
      }
      if (filter.test(v, performance.now())) fire()
    }
    window.addEventListener('devicemotion', motion)
    return () => window.removeEventListener('devicemotion', motion)
  }, [enabled, sensitivity])
}
