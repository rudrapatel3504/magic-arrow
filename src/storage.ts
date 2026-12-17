import { axes, defaults, isAxis, normalize, type Config } from './engine/config'
import { Machine, type Saved, type Snapshot } from './engine/machine'
import { tally } from './engine/sequence'

export const storageKey = 'arrow-spinner:local'
export let storageAvailable = true
function validSnapshot(s: Snapshot, c: Config) {
  if (
    !s ||
    !Array.isArray(s.plan) ||
    s.plan.length < 10 + Math.min(c.minExtras, 4) ||
    s.plan.length > 10 + c.maxExtras ||
    !s.plan.every((a) => isAxis(a) && a !== c.axis) ||
    !Number.isInteger(s.index) ||
    s.index < 0 ||
    s.index > s.plan.length ||
    !Array.isArray(s.counts) ||
    s.counts.length !== 6
  )
    return false
  const all = tally(s.plan),
    hits = tally(s.plan.slice(0, s.index))
  if (!axes.every((a) => (a === c.axis || (all[a] >= 2 && all[a] <= 3)) && hits[a] === s.counts[a]))
    return false
  const last = s.completed ? c.axis : (s.plan[s.index - 1] ?? null)
  return (
    typeof s.completed === 'boolean' &&
    typeof s.armed === 'boolean' &&
    typeof s.repeat === 'boolean' &&
    s.last === last &&
    s.rotation === (last ?? 0) * 30 &&
    s.extras === hits.filter((v) => v === 3).length &&
    s.spins === s.index + Number(s.completed) &&
    (s.spins ? Number.isFinite(s.finishedAt) : s.finishedAt === null) &&
    Number.isFinite(s.idle) &&
    s.idle >= 0 &&
    (!s.completed || (!s.armed && !s.repeat))
  )
}

export function restore(raw: string | null) {
  let config = defaults
  try {
    const data = JSON.parse(raw ?? 'null')
    if (data && (data.version === 2 || data.version === 1)) {
      config = normalize(data.config)
      // Version 1 was settings-only. Also accept a compatible v1 session.
      const s = data.session
      if (typeof s?.id === 'string' && s.id && validSnapshot(s.current, config)) {
        const saved: Saved = {
          version: 2,
          config,
          pending: null,
          randomAxis: isAxis(data.randomAxis) ? data.randomAxis : null,
          session: {
            id: s.id,
            current: s.current,
            previous: validSnapshot(s.previous, config) ? s.previous : null,
          },
        }
        return new Machine(config, saved)
      }
    }
  } catch {
    /* Malformed data cannot be trusted for a reveal. */
  }
  return new Machine(config)
}
export function loadGame() {
  try {
    return restore(localStorage.getItem(storageKey))
  } catch {
    storageAvailable = false
    return new Machine(defaults)
  }
}
export function persist(game: Machine) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(game.save()))
    storageAvailable = true
  } catch {
    storageAvailable = false
  }
}
