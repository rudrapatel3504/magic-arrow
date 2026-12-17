import { useCallback, useEffect, useLayoutEffect, useReducer, useRef } from 'react'
import { Arrow } from './components/Arrow'
import { Settings } from './components/Settings'
import { installedTouch, showFullscreen, useAwake } from './hooks/device'
import { useGestures } from './hooks/gestures'
import { useSpin } from './hooks/useSpin'
import { loadGame, persist } from './storage'
import { defaults } from './engine/config'

const game = loadGame()

export function App() {
  const [, redraw] = useReducer((n) => n + 1, 0)
  const changed = useCallback(() => {
    persist(game)
    redraw()
  }, [])
  const { ref, spin } = useSpin(game, changed)
  const firstPress = useRef(true)
  function pressSpin() {
    // Older Android installations may still be using the standalone manifest.
    if (firstPress.current && installedTouch) showFullscreen(true)
    firstPress.current = false
    spin()
  }
  const { handlers, touching } = useGestures(game, pressSpin, changed)
  const c = game.config
  useAwake(c.awake)
  useEffect(() => {
    const recover = () => {
      if (location.hash !== '#recover' || !game.open()) return
      const { leftTaps, rightTaps, timeout } = defaults
      game.config = { ...game.config, leftTaps, rightTaps, timeout }
      history.replaceState(null, '', location.pathname + location.search)
      changed()
    }
    recover()
    window.addEventListener('hashchange', recover)
    return () => window.removeEventListener('hashchange', recover)
  }, [changed])
  useLayoutEffect(() => {
    const background = game.settings ? '#f3f5f6' : c.background
    document.documentElement.style.backgroundColor = background
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', background)
  }, [c.background, game.settings])
  if (game.settings) return <Settings game={game} changed={changed} />
  return (
    <main
      className="stage"
      style={{ background: c.background }}
      {...handlers}
      onContextMenu={(e) => e.preventDefault()}
      aria-label="Arrow spinner"
    >
      <div className="surface">
        <Arrow cfg={c} angle={game.rotation} arrowRef={ref} />
        <button
          type="button"
          className="spin-button"
          onClick={(event) => {
            // Pointer taps go through the shared gesture guard. Keyboard and
            // assistive clicks have no pointer sequence.
            if (event.detail === 0 && !touching()) pressSpin()
          }}
        >
          SPIN
        </button>
      </div>
    </main>
  )
}
