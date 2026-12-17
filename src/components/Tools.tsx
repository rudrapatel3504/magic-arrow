import { useCallback, useEffect, useReducer, useState, type ReactNode } from 'react'
import { axes, pair, type Axis, type Config } from '../engine/config'
import { Machine, cardsLeft, closingSpins } from '../engine/machine'
import { closingLimit, plannedLimit } from '../engine/sequence'
import { useSpin } from '../hooks/useSpin'
import { Arrow } from './Arrow'

function radial(i: number, r = 41.5) {
  const angle = (i * Math.PI) / 6
  return { left: 50 + Math.sin(angle) * r + '%', top: 50 - Math.cos(angle) * r + '%' }
}
const hours = Array.from({ length: 12 }, (_, i) => i)
export function Position({ axis, onSelect }: { axis: Axis; onSelect: (a: Axis) => void }) {
  return (
    <>
      <p>Choose either end of the pair you want to keep.</p>
      <div className="dial">
        <div className="diameter" style={{ transform: 'rotate(' + axis * 30 + 'deg)' }} />
        {hours.map((i) => (
          <button
            key={i}
            type="button"
            style={radial(i)}
            aria-pressed={i % 6 === axis}
            onClick={() => onSelect((i % 6) as Axis)}
          >
            {i || 12}
          </button>
        ))}
      </div>
      <div className="options three">
        {axes.map((a) => (
          <button key={a} aria-pressed={a === axis} onClick={() => onSelect(a)}>
            {pair(a)}
          </button>
        ))}
      </div>
    </>
  )
}

function Tool({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  return (
    <main className="panel tool">
      <header>
        <h1>{title}</h1>
        <button className="link" onClick={close}>
          Back
        </button>
      </header>
      {children}
    </main>
  )
}

export function Calibration({
  cfg,
  close,
  save,
}: {
  cfg: Config
  close: () => void
  save: (v: number) => void
}) {
  const [angle, setAngle] = useState(cfg.offset)
  const adjust = (n: number) => setAngle(Math.max(-90, Math.min(90, angle + n)))
  return (
    <Tool title="Calibration" close={close}>
      <section>
        <p>
          Point the top of the phone at 12. Align both tips with the physical {pair(cfg.axis)} pair.
        </p>
        <div className="dial guide">
          {hours.map((i) => (
            <span key={i} style={radial(i, 45)}>
              {i || 12}
            </span>
          ))}
          {hours.map((i) => (
            <i key={i} style={{ transform: 'rotate(' + i * 30 + 'deg)' }} />
          ))}
          <div className="preview inset" style={{ background: cfg.background }}>
            <Arrow cfg={cfg} angle={cfg.axis * 30 + angle} />
          </div>
        </div>
        <div className="options">
          {[-5, -0.5, 0, 0.5, 5].map((n) => (
            <button key={n} onClick={() => (n ? adjust(n) : setAngle(0))}>
              {n > 0 ? '+' : ''}
              {n}°
            </button>
          ))}
        </div>
        <p className="center">
          Offset <strong>{angle.toFixed(1)}°</strong>
        </p>
        <button className="primary" onClick={() => save(angle)}>
          Save calibration
        </button>
      </section>
    </Tool>
  )
}

export function Practice({ cfg, close }: { cfg: Config; close: () => void }) {
  const [game] = useState(
    () => new Machine({ ...cfg, random: false }, undefined, undefined, undefined, true),
  )
  const [, refresh] = useReducer((n) => n + 1, 0)
  const changed = useCallback(() => refresh(), [])
  const { ref, spin, duration } = useSpin(game, changed)
  const s = game.current
  const busy = !!game.pending
  useEffect(() => {
    const timer = setInterval(refresh, 200)
    return () => clearInterval(timer)
  }, [])
  return (
    <Tool title="Practice" close={close}>
      <section>
        <div className="row">
          <strong>{game.phase.replaceAll('_', ' ')}</strong>
          <span>{cardsLeft(s, cfg.axis)} ordinary cards left</span>
        </div>
        <div className="dial guide practice">
          {hours.map((i) => {
            const a = i % 6
            const gone = a === cfg.axis ? s.completed && i < 6 : s.counts[a] > (i < 6 ? 0 : 1)
            return (
              <span
                key={i}
                className={gone ? 'gone' : a === cfg.axis ? 'protected' : ''}
                style={radial(i, 44)}
              >
                {i || 12}
              </span>
            )
          })}
          <div className="preview inset" style={{ background: cfg.background }}>
            <Arrow arrowRef={ref} cfg={cfg} angle={game.rotation} />
          </div>
        </div>
        <button className="primary" disabled={busy} onClick={spin}>
          Spin
        </button>
        <div className="options">
          <button
            disabled={busy || !s.spins || s.completed || !cfg.smart}
            onClick={() => {
              game.simulateDelay()
              refresh()
            }}
          >
            Simulate pause
          </button>
          <button
            disabled={busy}
            onClick={() => {
              if (!s.spins || confirm('Restart this rehearsal?')) {
                game.reset()
                duration.current = 0
                refresh()
              }
            }}
          >
            Restart
          </button>
        </div>
        <p>Crossed numbers simulate removals. Either end can be removed in the real routine.</p>
      </section>
      <section>
        <h2>Rehearsal details</h2>
        <div className="row">
          Idle time <strong>{(game.idle / 1000).toFixed(1)} s</strong>
        </div>
        <div className="row">
          Reveal eligible <strong>{game.eligible ? 'Yes' : 'No'}</strong>
        </div>
        <div className="row">
          Planned empty spins{' '}
          <strong>
            {s.extras - closingSpins(s)} of {Math.min(plannedLimit, cfg.maxExtras)}
          </strong>
        </div>
        <div className="row">
          After elimination{' '}
          <strong>
            {closingSpins(s)} of {closingLimit}
          </strong>
        </div>
        <div className="row">
          Last duration <strong>{duration.current / 1000} s</strong>
        </div>
        <div className="row">
          Target{' '}
          <strong>{game.pending ? game.pending.axis * 30 + cfg.offset : game.rotation}°</strong>
        </div>
        <h3>Hits by pair</h3>
        <div className="grid">
          {axes.map((a) => (
            <span key={a}>
              {pair(a)} · <strong>{s.counts[a]}</strong>
            </span>
          ))}
        </div>
        <h3>Planned pairs</h3>
        <div className="grid">
          {s.plan.map((a, i) => (
            <span className={i < s.index ? 'gone' : ''} key={i}>
              {pair(a)}
            </span>
          ))}
        </div>
        <p>
          After the last ordinary removal, two spins can point to empty spots. The third reveals the
          pair. With Smart Timer on, a long pause reveals it on the next spin instead. All later
          spins are random.
        </p>
      </section>
    </Tool>
  )
}
