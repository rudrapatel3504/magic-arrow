import { useCallback, useEffect, useLayoutEffect, useReducer } from 'react'
import { Arrow } from './components/Arrow'
import { Settings } from './components/Settings'
import { useAwake, useLaunchDisplay } from './hooks/device'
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
  const { handlers, touching } = useGestures(game, spin, changed)
  const c = game.config
  useAwake(c.awake)
  useLaunchDisplay()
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
    const rgb = parseInt(background.slice(1), 16)
    const brightness = 299 * (rgb >> 16) + 587 * ((rgb >> 8) & 255) + 114 * (rgb & 255)
    document.documentElement.style.colorScheme = brightness < 128000 ? 'dark' : 'light'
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
            if (event.detail === 0 && !touching()) spin()
          }}
        >
          SPIN
        </button>
      </div>
    </main>
  )
}
