import { type Axis, type Config, axes, rulesChanged } from './config'
import { closingLimit, plannedLimit, generate, pick, tally, type PickInt } from './sequence'
import { IdleClock } from './clock'

export interface Snapshot {
  plan: Axis[]
  index: number
  counts: number[]
  extras: number
  spins: number
  last: Axis | null
  rotation: number
  finishedAt: number | null
  idle: number
  completed: boolean
  armed: boolean
  repeat: boolean
}
export type Session = {
  id: string
  current: Snapshot
  previous: Snapshot | null
}
export type Transaction = {
  axis: Axis
  kind: 'ordinary' | 'final' | 'random'
  plan: Axis[]
}
export type Phase =
  | 'IDLE'
  | 'SPINNING'
  | 'ELIMINATION'
  | 'FINAL_ELIGIBLE'
  | 'FINAL_SPINNING'
  | 'SETTINGS'
  | 'RANDOM_MODE'
  | 'PRACTICE'
export type Saved = {
  version: 2
  config: Config
  session: Session
  randomAxis: Axis | null
  pending: Transaction | null
}

function fresh(config: Config, rand: PickInt, rotation = 0): Session {
  return {
    id: crypto.randomUUID(),
    previous: null,
    current: {
      plan: generate(config, rand),
      index: 0,
      counts: axes.map(() => 0),
      extras: 0,
      spins: 0,
      last: null,
      rotation,
      finishedAt: null,
      idle: 0,
      completed: false,
      armed: false,
      repeat: false,
    },
  }
}

export function cardsLeft(s: Snapshot, axis: Axis) {
  return axes.reduce<number>((n, a) => n + (a === axis ? 0 : Math.max(0, 2 - s.counts[a])), 0)
}

// The planned sequence ends with a second hit. Any third hits appended after
// that removal belong to the finish. Count only committed spins, including after undo.
export function closingSpins(s: Snapshot) {
  if (s.index !== s.plan.length) return 0
  const hits = [...s.counts]
  let count = 0
  for (let i = s.index - 1; i >= 0; i--) {
    if (hits[s.plan[i]]-- !== 3) break
    count++
  }
  return count
}

// Bring a planned hit forward, or spend an unused extra. Never leave a
// queued third hit beyond the last actual removal.
function repeatedPlan(s: Snapshot, cfg: Config): Axis[] | null {
  const a = s.last
  if (a === null || a === cfg.axis || s.counts[a] >= 3 || s.completed) return null
  const plan = [...s.plan]
  const next = plan.indexOf(a, s.index)
  if (next >= 0) plan.splice(next, 1)
  else if (s.index < plan.length && plan.length >= 10 + Math.min(plannedLimit, cfg.maxExtras)) {
    // Transfer a future third hit without changing the committed prefix.
    const counts = tally(plan)
    const donor = plan.findLastIndex((v, i) => i >= s.index && counts[v] === 3)
    if (donor < 0) return null
    plan.splice(donor, 1)
  }
  plan.splice(s.index, 0, a)
  if (s.index + 1 < plan.length && tally(plan)[plan.at(-1)!] !== 2) return null
  return plan
}

export class Machine {
  config: Config
  session: Session
  randomAxis: Axis | null = null
  pending: Transaction | null = null
  settings = false
  active = true
  private clock: IdleClock
  private lastStop = -Infinity
  constructor(
    config: Config,
    saved?: Saved,
    private now = () => performance.now(),
    private rand: PickInt = pick,
    readonly practice = false,
  ) {
    this.config = saved?.config ?? config
    this.session = saved?.session ?? fresh(config, rand)
    this.randomAxis = saved?.randomAxis ?? null
    this.clock = new IdleClock(now)
    // An interrupted transaction was never committed. Restore the saved prefix only.
    this.resumeClock()
  }

  get current() {
    return this.session.current
  }
  // The automatic switch belongs to this routine only. Never persist it as
  // the performer's preference for the next routine.
  get randomMode() {
    return this.config.random || this.current.completed
  }
  private get baseRotation() {
    // Keep the reveal visible until the first unrestricted spin actually lands.
    return this.randomMode && this.randomAxis !== null
      ? this.randomAxis * 30
      : this.current.rotation
  }
  get rotation() {
    return this.baseRotation + this.config.offset
  }
  get idle() {
    return this.clock.read()
  }
  get eligible() {
    const s = this.current
    return (
      !this.randomMode &&
      !this.pending &&
      (s.armed ||
        (cardsLeft(s, this.config.axis) === 0 &&
          (closingSpins(s) >= closingLimit ||
            (this.config.smart && this.idle > this.config.delay * 1000))))
    )
  }
  get phase(): Phase {
    if (this.settings) return 'SETTINGS'
    if (this.pending) return this.pending.kind === 'final' ? 'FINAL_SPINNING' : 'SPINNING'
    if (this.randomMode) return 'RANDOM_MODE'
    if (this.eligible) return 'FINAL_ELIGIBLE'
    if (this.practice) return 'PRACTICE'
    return this.current.spins ? 'ELIMINATION' : 'IDLE'
  }

  private pauseClock() {
    if (!this.randomMode) this.current.idle = this.clock.pause()
  }
  private resumeClock() {
    if (this.active && !this.settings && !this.pending && !this.randomMode && this.current.spins)
      this.clock.resume(this.current.idle)
  }
  setVisible(visible: boolean) {
    if (visible === this.active) return
    this.active = visible
    if (!visible) {
      this.pauseClock()
      this.pending = null
    } else this.resumeClock()
  }
  open() {
    if (this.pending || !this.active) return false
    this.pauseClock()
    this.settings = true
    return true
  }
  close(config = this.config, restart = false) {
    if (!this.settings) return
    if (restart || rulesChanged(config, this.config)) this.reset(config)
    this.config = config
    this.settings = false
    this.resumeClock()
  }
  reset(config = this.config) {
    if (this.pending) return
    this.clock.pause()
    this.clock = new IdleClock(this.now)
    // Carry the visible direction into the new routine without recording a hit.
    this.session = fresh(config, this.rand, this.baseRotation)
    this.randomAxis = null
    this.lastStop = -Infinity
  }
  simulateDelay() {
    if (this.practice && !this.pending && this.current.spins && !this.current.completed)
      this.clock.resume(this.config.delay * 1000 + 1)
  }
  arm(on: boolean) {
    if (this.pending || this.randomMode) return false
    this.current.armed = on
    this.current.repeat = false
    return true
  }
  repeat() {
    if (
      this.pending ||
      this.randomMode ||
      this.current.armed ||
      !repeatedPlan(this.current, this.config)
    )
      return false
    this.current.repeat = true
    return true
  }
  undo() {
    if (this.pending || this.config.random || !this.session.previous) return false
    this.session.current = { ...this.session.previous, armed: false, repeat: false }
    this.session.previous = null
    this.randomAxis = null
    this.clock = new IdleClock(this.now)
    this.lastStop = -Infinity
    this.resumeClock()
    return true
  }

  private choose(): Transaction | null {
    const s = this.current,
      c = this.config
    if (this.randomMode) return { axis: axes[this.rand(axes.length)], kind: 'random', plan: [] }
    if (this.eligible) return { axis: c.axis, kind: 'final', plan: s.plan }
    let plan = (s.repeat && repeatedPlan(s, c)) || s.plan
    if (s.index === plan.length) {
      const candidates = axes.filter((a) => a !== c.axis && s.counts[a] === 2)
      const available =
        c.avoidRepeat && candidates.length > 1 ? candidates.filter((a) => a !== s.last) : candidates
      if (!available.length) return null
      plan = [...plan, available[this.rand(available.length)]]
    }
    return { axis: plan[s.index], kind: 'ordinary', plan }
  }
  begin() {
    if (
      this.pending ||
      !this.active ||
      this.settings ||
      this.now() - this.lastStop < this.config.cooldown
    )
      return null
    const tx = this.choose()
    if (tx) {
      this.pauseClock()
      this.pending = tx
    }
    return tx
  }
  commit(tx: Transaction) {
    if (this.pending !== tx || !this.active) return false
    this.pending = null
    this.lastStop = this.now()
    if (tx.kind === 'random') {
      this.randomAxis = tx.axis
      return true
    }
    const before = this.current
    const counts = [...before.counts]
    const final = tx.kind === 'final'
    if (final) {
      this.randomAxis = null
      this.clock = new IdleClock(this.now)
    } else counts[tx.axis]++
    this.session.previous = before
    this.session.current = {
      plan: tx.plan,
      index: before.index + Number(!final),
      counts,
      extras: counts.filter((n) => n === 3).length,
      last: tx.axis,
      rotation: tx.axis * 30,
      spins: before.spins + 1,
      finishedAt: Date.now(),
      idle: 0,
      completed: final,
      armed: false,
      repeat: false,
    }
    this.resumeClock()
    return true
  }
  save(): Saved {
    return {
      version: 2,
      config: this.config,
      session: this.session,
      pending: this.pending,
      randomAxis: this.randomAxis,
    }
  }
}
