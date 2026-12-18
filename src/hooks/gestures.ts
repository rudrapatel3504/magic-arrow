import { useEffect, useRef, type PointerEvent } from 'react'
import type { Machine } from '../engine/machine'
import { buzz } from './device'

type SettingsCorner = 'left' | 'right' | null
type Corner = SettingsCorner | 'reset'
type Point = { x: number; y: number }
const position = (e: PointerEvent): Point => ({ x: e.clientX, y: e.clientY })

export class Secret {
  private leftTimes: number[] = []
  private rightCount = 0
  clear() {
    this.leftTimes = []
    this.rightCount = 0
  }
  tap(corner: SettingsCorner, now: number, left: number, right: number, seconds: number) {
    if (corner === 'left') {
      // A new attempt can start immediately, even after a partial sequence.
      if (this.rightCount) this.clear()
      this.leftTimes.push(now)
      if (this.leftTimes.length > left) this.leftTimes.shift()
      return false
    }
    if (!corner || this.leftTimes.length !== left || now - this.leftTimes[0] > seconds * 1000) {
      this.clear()
      return false
    }
    if (++this.rightCount < right) return false
    this.clear()
    return true
  }
}

function cornerOf(e: PointerEvent<HTMLElement>): Corner {
  const { left, top, width, height } = e.currentTarget.getBoundingClientRect()
  const zone = Math.max(72, Math.min(104, Math.min(width, height) * 0.2))
  const x = e.clientX - left,
    y = e.clientY - top
  if (x <= zone && y <= zone) return 'left'
  if (x >= width - zone && y >= height - zone) return 'right'
  if (x >= width - zone && y <= zone) return 'reset'
  return null
}

class TouchGroup {
  pointers = new Map<number, Point>()
  secret = new Secret()
  peak = 0
  started = 0
  doubleAt = -Infinity
  corner: Corner = null
  button: HTMLButtonElement | null = null
  moved = 0
  blocked = false
  released = false
  timer?: number
  clear() {
    clearTimeout(this.timer)
    this.pointers.clear()
    this.secret.clear()
    this.doubleAt = -Infinity
  }
}

export function useGestures(game: Machine, spin: () => void, changed: () => void) {
  const state = useRef(new TouchGroup()).current
  const c = game.config
  useEffect(() => {
    const reset = () => state.clear()
    window.addEventListener('blur', reset)
    document.addEventListener('freeze', reset)
    document.addEventListener('visibilitychange', reset)
    return () => {
      reset()
      window.removeEventListener('blur', reset)
      document.removeEventListener('freeze', reset)
      document.removeEventListener('visibilitychange', reset)
    }
  }, [state])
  const save = () => {
    changed()
    if (c.privateHaptic) buzz(22)
  }
  function down(e: PointerEvent<HTMLElement>) {
    if (e.button !== 0) return
    const p = state.pointers
    if (!p.size) {
      state.peak = 0
      state.moved = 0
      state.started = performance.now()
      state.button = e.target instanceof HTMLButtonElement ? e.target : null
      state.corner = state.button ? null : cornerOf(e)
      state.blocked = !!game.pending || !game.active
      state.released = false
    }
    if (state.released || game.pending) state.blocked = true
    p.set(e.pointerId, position(e))
    if (e.currentTarget.hasPointerCapture(e.pointerId) === false) {
      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        /* Synthetic pointer. */
      }
    }
    const count = p.size
    state.peak = Math.max(state.peak, count)
    const reset = count === 1 && state.corner === 'reset'
    if (count === 1 && !reset && !state.blocked) return
    state.secret.clear()
    // An extra finger always cancels the single-finger reset timer.
    clearTimeout(state.timer)
    if (state.blocked || c.random || state.moved > 16) return
    if ((reset && c.resetGesture) || (count === 2 && c.armGesture)) {
      state.timer = window.setTimeout(
        () => {
          if (
            state.blocked ||
            state.released ||
            state.moved > 16 ||
            p.size !== count ||
            game.pending ||
            game.settings ||
            !game.active
          )
            return
          state.blocked = true
          state.doubleAt = -Infinity
          if (reset) {
            game.reset()
            save()
          } else if (game.arm(true)) save()
        },
        1000 * (reset ? c.resetHold : c.armHold),
      )
    }
  }
  function move(e: PointerEvent<HTMLElement>) {
    const start = state.pointers.get(e.pointerId)
    if (start)
      state.moved = Math.max(state.moved, Math.hypot(e.clientX - start.x, e.clientY - start.y))
  }
  function up(e: PointerEvent<HTMLElement>) {
    const p = state.pointers
    if (!p.has(e.pointerId)) return
    move(e)
    clearTimeout(state.timer)
    state.released = true
    p.delete(e.pointerId)
    if (p.size || state.blocked || game.pending || !game.active) return
    const now = performance.now(),
      elapsed = now - state.started
    const lastDouble = state.doubleAt
    state.doubleAt = -Infinity
    if (state.peak > 1) {
      if (c.random || state.moved > 16 || elapsed > 450) return
      if (state.peak === 3 && c.undoGesture && game.undo()) save()
      if (state.peak === 2 && c.repeatGesture) {
        if (now - lastDouble < 550) {
          if (game.repeat()) save()
        } else state.doubleAt = now
      }
      return
    }
    if (state.corner) {
      // Count the initial contact so slight movement across the zone edge is harmless.
      if (state.corner === 'reset' || state.moved > 24 || elapsed > 700) {
        state.secret.clear()
        return
      }
      if (state.secret.tap(state.corner, now, c.leftTaps, c.rightTaps, c.timeout) && game.open())
        save()
      return
    }
    state.secret.clear()
    if (
      state.button &&
      state.moved <= 16 &&
      document.elementFromPoint(e.clientX, e.clientY) === state.button
    )
      spin()
  }
  function cancel(e: PointerEvent<HTMLElement>) {
    if (state.pointers.has(e.pointerId)) {
      state.blocked = true
      state.pointers.delete(e.pointerId)
      clearTimeout(state.timer)
      state.secret.clear()
    }
  }
  return {
    touching: () => state.pointers.size > 0,
    handlers: {
      onPointerDown: down,
      onPointerMove: move,
      onPointerUp: up,
      onPointerCancel: cancel,
      onLostPointerCapture: cancel,
    },
  }
}
