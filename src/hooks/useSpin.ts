import { useEffect, useRef } from 'react'
import type { Machine } from '../engine/machine'
import { motion } from '../engine/rotation'
import { feedback } from './device'

// The machine owns synchronous exclusion. React only paints committed snapshots.
export function useSpin(game: Machine, changed: () => void) {
  const ref = useRef<SVGSVGElement>(null)
  const active = useRef<Animation | null>(null)
  const duration = useRef(0)

  useEffect(() => {
    function visibility(visible: boolean) {
      if (!visible) {
        active.current?.cancel()
        active.current = null
      }
      game.setVisible(visible)
      changed()
    }
    const sync = () => visibility(!document.hidden)
    const hide = () => visibility(false)
    sync()
    document.addEventListener('visibilitychange', sync)
    window.addEventListener('pagehide', hide)
    window.addEventListener('pageshow', sync)
    document.addEventListener('freeze', hide)
    document.addEventListener('resume', sync)
    return () => {
      active.current?.cancel()
      document.removeEventListener('visibilitychange', sync)
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pageshow', sync)
      document.removeEventListener('freeze', hide)
      document.removeEventListener('resume', sync)
    }
  }, [game, changed])

  function spin() {
    const svg = ref.current
    if (!svg || document.hidden) return
    const tx = game.begin()
    if (!tx) return
    const m = motion(game.rotation, tx.axis, game.config)
    changed()
    const animation = svg.animate(m.frames, { duration: m.duration, fill: 'forwards' })
    active.current = animation
    animation.onfinish = () => {
      if (active.current !== animation || document.hidden || !game.commit(tx)) return
      // These two transforms differ by an integral number of half-turns.
      svg.style.transform = 'rotate(' + game.rotation + 'deg)'
      animation.cancel()
      active.current = null
      duration.current = m.duration
      changed()
      if (!game.practice) feedback(game.config, 'stop')
    }
    if (!game.practice) feedback(game.config, 'start', m.duration)
  }
  return { ref, spin, duration }
}
