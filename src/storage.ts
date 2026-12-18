import { axes, defaults, isAxis, normalize, type Config } from './engine/config'
import { closingSpins, Machine, type Saved, type Snapshot } from './engine/machine'
import { closingLimit, plannedLimit, tally } from './engine/sequence'

export const storageKey = 'arrow-spinner:local'
const sessionKey = 'arrow-spinner:performance'
export let storageAvailable = true
let lastSettings: string | null = null
function validSnapshot(s: Snapshot, c: Config) {
  if (
    !s ||
    !Array.isArray(s.plan) ||
    s.plan.length < 10 ||
    s.plan.length > 10 + plannedLimit + closingLimit ||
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
  const closing = closingSpins(s)
  const planned = s.plan.length - 10 - closing
  return (
    closing <= closingLimit &&
    planned >= Math.min(c.minExtras, plannedLimit) &&
    planned <= Math.min(c.maxExtras, plannedLimit) &&
    typeof s.completed === 'boolean' &&
    typeof s.armed === 'boolean' &&
    typeof s.repeat === 'boolean' &&
    s.last === last &&
    // A reset can leave the arrow on any pair before the first spin.
    (last === null ? axes.some((axis) => s.rotation === axis * 30) : s.rotation === last * 30) &&
    s.extras === hits.filter((v) => v === 3).length &&
    s.spins === s.index + Number(s.completed) &&
    (s.spins ? Number.isFinite(s.finishedAt) : s.finishedAt === null) &&
    Number.isFinite(s.idle) &&
    s.idle >= 0 &&
    (!s.completed || (!s.armed && !s.repeat))
  )
}

export function restore(raw: string | null, reloadSnapshot: string | null = null) {
  let config = defaults
  try {
    const settings = JSON.parse(raw ?? 'null')
    // Older installs kept the whole routine in localStorage. Only migrate settings.
    if (settings && [1, 2, 3].includes(settings.version)) config = normalize(settings.config)
    const data = JSON.parse(reloadSnapshot ?? 'null')
    if (data?.version === 2 && JSON.stringify(normalize(data.config)) === JSON.stringify(config)) {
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
  let settings: string | null = null
  let snapshot: string | null = null
  try {
    settings = localStorage.getItem(storageKey)
    const navigation = performance.getEntriesByType('navigation')[0] as
      PerformanceNavigationTiming | undefined
    // A new launch always starts fresh, even if the browser reuses a tab.
    if (navigation?.type === 'reload') snapshot = sessionStorage.getItem(sessionKey)
  } catch {
    storageAvailable = false
  }
  return restore(settings, snapshot)
}
export function persist(game: Machine) {
  try {
    const settings = JSON.stringify({ version: 3, config: game.config })
    if (lastSettings !== settings) {
      localStorage.setItem(storageKey, settings)
      lastSettings = settings
    }
    sessionStorage.setItem(sessionKey, JSON.stringify(game.save()))
    storageAvailable = true
  } catch {
    storageAvailable = false
  }
}
