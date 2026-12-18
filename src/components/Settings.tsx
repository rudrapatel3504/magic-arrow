import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  appearance,
  defaults,
  limits,
  normalize,
  pair,
  ranges,
  rulesChanged,
  type Config,
} from '../engine/config'
import type { Machine } from '../engine/machine'
import { installed, installedTouch, showFullscreen } from '../hooks/device'
import { storageAvailable } from '../storage'
import { Arrow } from './Arrow'
import { Position, Calibration, Practice } from './Tools'

type FlagKey = { [K in keyof Config]: Config[K] extends boolean ? K : never }[keyof Config]
function Group({
  name,
  detail,
  children,
  open = false,
}: {
  name: string
  detail?: string
  children: ReactNode
  open?: boolean
}) {
  return (
    <details open={open}>
      <summary>
        <h2>{name}</h2>
        <small>{detail}</small>
      </summary>
      <div className="content">{children}</div>
    </details>
  )
}

export function Settings({ game, changed }: { game: Machine; changed: () => void }) {
  const [c, set] = useState(game.config)
  const [tool, setTool] = useState<'practice' | 'calibration' | null>(null)
  const [ready, setReady] = useState(false)
  const s = game.current
  const receivedPress = useRef(false)
  useEffect(() => {
    let alive = true
    if ('serviceWorker' in navigator)
      void navigator.serviceWorker.ready.then(() => {
        if (alive) setReady(true)
      })
    return () => {
      alive = false
    }
  }, [])
  const patch = (delta: Partial<Config>) => set((old) => ({ ...old, ...delta }))
  const change = rulesChanged(c, game.config)
  function finish(startControlled = false) {
    if (c.ink === c.background) {
      alert('Pick different arrow and background colors.')
      return
    }
    if (
      (startControlled || change) &&
      !confirm(
        'Start a new performance with these settings? The current sequence and undo history will be cleared.',
      )
    )
      return
    showFullscreen(installedTouch || c.fullscreen)
    game.close(normalize(startControlled ? { ...c, random: false } : c), true)
    changed()
  }
  function cancel(resume = false) {
    if (
      JSON.stringify(c) !== JSON.stringify(game.config) &&
      !confirm('Discard unsaved setting changes?')
    )
      return
    game.close(resume ? { ...game.config, random: false } : game.config)
    changed()
  }
  function range(key: keyof typeof ranges, label: string, suffix = '') {
    const [min, max, step] = ranges[key]
    return (
      <label className="slider" key={key}>
        <span>
          {label}
          <output>
            {c[key]}
            {suffix}
          </output>
        </span>
        <input
          type="range"
          aria-label={label}
          min={min}
          max={max}
          step={step}
          value={c[key]}
          onChange={(e) => {
            const n = e.currentTarget.valueAsNumber
            const next = { ...c, [key]: n }
            for (const [lo, hi] of limits) {
              if (key === lo && n > c[hi]) next[hi] = n
              if (key === hi && n < c[lo]) next[lo] = n
            }
            set(next)
          }}
        />
      </label>
    )
  }
  function toggle(key: FlagKey, label: string) {
    return (
      <label className="row">
        {label}
        <input
          type="checkbox"
          role="switch"
          checked={c[key]}
          onChange={(e) => patch({ [key]: e.target.checked })}
        />
      </label>
    )
  }
  function emergency() {
    return (
      <button
        className="wide"
        disabled={s.completed || c.random || game.config.random || change}
        onClick={() => {
          if (!s.armed && !confirm('Bypass elimination and the timer on the next spin?')) return
          game.arm(!s.armed)
          changed()
        }}
      >
        {s.armed ? 'Cancel Emergency Force' : 'Emergency Force Next Spin'}
      </button>
    )
  }
  function openTool(value: typeof tool) {
    setTool(value)
    window.scrollTo(0, 0)
  }
  if (tool === 'practice') return <Practice cfg={c} close={() => openTool(null)} />
  if (tool === 'calibration')
    return (
      <Calibration
        cfg={c}
        close={() => openTool(null)}
        save={(offset) => {
          patch({ offset })
          openTool(null)
        }}
      />
    )
  const mode = c.random
    ? 'Random'
    : s.completed
      ? 'Random after reveal'
      : s.armed
        ? 'Force armed'
        : 'Performance'
  return (
    <main
      className="panel"
      onPointerDownCapture={() => {
        receivedPress.current = true
      }}
      onClickCapture={(event) => {
        // Chrome can retarget the opening corner tap's click to Save and Return
        // after the performance surface disappears on pointerup.
        if (!receivedPress.current && event.detail > 0) {
          event.preventDefault()
          event.stopPropagation()
        }
      }}
    >
      <header>
        <h1>Performer settings</h1>
        <button className="link" onClick={() => cancel()}>
          Close
        </button>
      </header>
      <div className="status">
        <span>{mode}</span>
        <span>
          {installed ? 'Installed · ' : ''}
          {ready ? 'Offline ready' : 'Offline setup pending'}
        </span>
      </div>
      {!storageAvailable && (
        <p className="warning">
          Storage unavailable. Changes will only last until you close the app.
        </p>
      )}
      <Group name="Force position" detail={pair(c.axis)} open>
        <Position axis={c.axis} onSelect={(axis) => patch({ axis })} />
      </Group>
      <Group name="Smart Timer" detail={c.smart ? c.delay + ' s' : 'Off'}>
        {toggle('smart', 'Smart Timer')}
        {range('delay', 'Force delay', ' s')}
        <p>
          Once only the protected pair remains, wait longer than the delay to reveal it on the next
          spin. Without a pause, two spins point to empty spots and the third reveals the pair. With
          the timer off, the same three-spin finish applies.
        </p>
        {toggle('random', 'Genuine Random Mode')}
        {emergency()}
      </Group>
      <Group name="Randomization" detail={c.minExtras + '–' + c.maxExtras + ' empty'}>
        <p>
          This range applies before the last ordinary card is removed. Two more spins are available
          after that, even when the maximum here is zero.
        </p>
        {range('minExtras', 'Minimum empty spins')}
        {range('maxExtras', 'Maximum empty spins')}
        {c.maxExtras > 3 && (
          <p>Plans above three are capped at three so no pair needs a fourth hit.</p>
        )}
        {toggle('avoidRepeat', 'Avoid consecutive repeats')}
        {toggle('avoidLate', 'Keep empty spins away from the end')}
      </Group>
      <Group name="Animation" detail={c.minTime + '–' + c.maxTime + ' s'}>
        {range('minTime', 'Minimum duration', ' s')}
        {range('maxTime', 'Maximum duration', ' s')}
        {range('minTurns', 'Minimum full turns')}
        {range('maxTurns', 'Maximum full turns')}
        <label className="row">
          Direction
          <select
            value={c.direction}
            onChange={(e) => patch({ direction: e.target.value as Config['direction'] })}
          >
            <option value="either">Random</option>
            <option value="cw">Clockwise</option>
            <option value="ccw">Anticlockwise</option>
          </select>
        </label>
        {toggle('vary', 'Vary deceleration')}
        {toggle('settle', 'Subtle settling movement')}
      </Group>
      <Group name="Appearance" detail={c.length + '%'}>
        <div className="preview sample" style={{ background: c.background }}>
          <Arrow cfg={c} angle={c.axis * 30 + c.offset} />
        </div>
        <div className="options">
          <button onClick={() => patch({ ink: '#111111', background: '#ffffff' })}>Light</button>
          <button onClick={() => patch({ ink: '#ffffff', background: '#111111' })}>Dark</button>
        </div>
        <div className="row">
          <label>
            Background{' '}
            <input
              type="color"
              value={c.background}
              onChange={(e) => patch({ background: e.target.value })}
            />
          </label>
          <label>
            Arrow{' '}
            <input type="color" value={c.ink} onChange={(e) => patch({ ink: e.target.value })} />
          </label>
        </div>
        {range('length', 'Arrow length', '%')}
        {range('shaft', 'Shaft thickness', '%')}
        {range('headWidth', 'Arrowhead width', '%')}
        {range('headLength', 'Arrowhead length', '%')}
        {range('offset', 'Calibration', '°')}
        <button
          className="wide"
          onClick={() => {
            if (confirm('Reset appearance and calibration?')) patch(appearance)
          }}
        >
          Restore default appearance
        </button>
      </Group>
      <Group name="Interaction">
        {range('cooldown', 'Spin cooldown', ' ms')}
        {toggle('haptic', 'Vibrate on stop')}
        {toggle('spinSound', 'Spinning sound')}
        {toggle('stopSound', 'Stopping sound')}
        {toggle('awake', 'Keep screen awake')}
        {!installedTouch && toggle('fullscreen', 'Request fullscreen on save')}
      </Group>
      <Group name="Performance" detail={s.spins + ' spins'}>
        <div className="stack">
          <button onClick={() => finish(true)}>Start New Performance</button>
          <button onClick={() => cancel(true)}>Resume Current Performance</button>
          <button
            onClick={() => {
              if (
                confirm(
                  'Clear the current performance and generate a new sequence using saved settings?',
                )
              ) {
                game.reset()
                changed()
              }
            }}
          >
            Reset Current Performance
          </button>
          <button
            disabled={!game.session.previous || game.config.random}
            onClick={() => {
              const prompt = s.completed
                ? 'Undo the reveal and return to the previous controlled spin?'
                : 'Undo the last spin? Restore the physical card as well.'
              if (confirm(prompt)) {
                game.undo()
                changed()
              }
            }}
          >
            {s.completed ? 'Undo Reveal' : 'Undo Last Spin'}
          </button>
          {emergency()}
          {toggle('random', 'Genuine Random Mode')}
          <p>
            Enable this to start in random mode. After a reveal, spins automatically become random
            until the next reset.
          </p>
          <button onClick={() => openTool('practice')}>Practice Mode</button>
          <button onClick={() => openTool('calibration')}>Calibration Mode</button>
          <button
            className="danger"
            onClick={() => {
              if (confirm('Replace all settings with their defaults? Save and Return to apply.'))
                set({ ...defaults })
            }}
          >
            Restore Default Settings
          </button>
        </div>
      </Group>
      <Group name="Secret controls" detail={c.leftTaps + ' + ' + c.rightTaps}>
        {range('leftTaps', 'Top-left taps')}
        {range('rightTaps', 'Bottom-right taps')}
        {range('timeout', 'Sequence timeout', ' s')}
        <p>
          For recovery, open the app URL with #recover at the end. Only the corner sequence and
          timeout will be reset.
        </p>
        {toggle('armGesture', 'Two-finger hold to force')}
        {range('armHold', 'Force hold', ' s')}
        {toggle('undoGesture', 'Three-finger tap to undo')}
        {toggle('repeatGesture', 'Two-finger double tap to repeat')}
        {toggle('resetGesture', 'Hold top-right corner to reset')}
        {range('resetHold', 'Reset hold', ' s')}
        <p>
          While the arrow is still, hold one finger just inside the top-right corner for{' '}
          {c.resetHold} seconds. This clears all spins and keeps the arrow in place.
        </p>
        {toggle('privateHaptic', 'Vibrate on secret actions')}
      </Group>
      <footer>
        <p>
          {s.armed
            ? 'Close to keep the force. Saving resets all spins and clears the force.'
            : 'Saving resets all spins. Close keeps your progress.'}
        </p>
        <button className="primary" onClick={() => finish()}>
          Save and Return
        </button>
      </footer>
    </main>
  )
}
