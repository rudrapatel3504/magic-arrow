import { useEffect, useRef, type PointerEvent } from 'react'
import type { Machine } from '../engine/machine'
import { buzz } from './device'

type Corner = 'left' | 'right' | 'unused' | null
type Point = { x: number; y: number }
const position = (e: PointerEvent): Point => ({ x: e.clientX, y: e.clientY })

export class Secret {
  private first = 0
  private count = 0
  clear() {
    this.count = 0
  }
  tap(corner: Corner, now: number, left: number, right: number, seconds: number) {
    if (now - this.first > seconds * 1000) this.clear()
    if (corner !== (this.count < left ? 'left' : 'right')) {
      this.clear()
      return false
    }
    if (!this.count) this.first = now
    if (++this.count < left + right) return false
    this.clear()
    return true
  }
}

function cornerOf(e: PointerEvent<HTMLElement>): Corner {
  const { left, top, width, height } = e.currentTarget.getBoundingClientRect()
  const zone = Math.max(36, Math.min(80, width / 10))
  const x = e.clientX - left,
    y = e.clientY - top
  if (x <= zone && y <= zone) return 'left'
  if (x >= width - zone && y >= height - zone) return 'right'
  if ((x <= zone || x >= width - zone) && (y <= zone || y >= height - zone)) return 'unused'
  return null
}

class TouchGroup {
  pointers = new Map<number, Point>()
  secret = new Secret()
  peak = 0
  started = 0
  doubleAt = -Infinity
  corner: Corner = null
  onButton = false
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
      state.corner = cornerOf(e)
      state.onButton = e.target instanceof HTMLButtonElement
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
    state.peak = Math.max(state.peak, p.size)
    if (p.size === 1 && !state.blocked) return
    state.secret.clear()
    clearTimeout(state.timer)
    if (state.blocked || c.random || state.moved > 16) return
    const count = p.size
    if ((count === 2 && c.armGesture) || (count === 3 && c.resetGesture)) {
      state.timer = window.setTimeout(
        () => {
          if (
            state.blocked ||
            state.released ||
            state.moved > 16 ||
            p.size !== count ||
            game.pending ||
            !game.active
          )
            return
          state.blocked = true
          state.doubleAt = -Infinity
          if (count === 3) {
            game.reset()
            save()
          } else if (game.arm(true)) save()
        },
        1000 * (count === 2 ? c.armHold : c.resetHold),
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
    if (state.corner || cornerOf(e)) {
      if (state.moved > 16 || elapsed > 550 || state.corner !== cornerOf(e)) {
        state.secret.clear()
        return
      }
      if (state.secret.tap(state.corner, now, c.leftTaps, c.rightTaps, c.timeout) && game.open())
        save()
      return
    }
    state.secret.clear()
    if (
      (state.moved <= 16 && (state.onButton || (elapsed <= 550 && c.tap))) ||
      (state.moved >= 26 && c.swipe)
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
