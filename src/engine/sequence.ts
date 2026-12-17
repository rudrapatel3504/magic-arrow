import { axes, type Axis, type Rules } from './config'

export type PickInt = (size: number) => number
// Each ordinary pair can supply one third hit. Keep two for rapid taps at the end.
export const closingLimit = 2
export const plannedLimit = axes.length - 1 - closingLimit
const sample = new Uint32Array(256)
let remaining = 0
export const pick: PickInt = (size) => {
  // Reject the short final bucket to keep all six axes equally likely.
  const limit = 2 ** 32 - (2 ** 32 % size)
  let value
  do {
    if (!remaining) remaining = crypto.getRandomValues(sample).length
    value = sample[--remaining]
  } while (value >= limit)
  return value % size
}

function shuffle<T>(input: T[], rand: PickInt) {
  const out = [...input]
  for (let i = out.length - 1; i > 0; --i) {
    const j = rand(i + 1)
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

export function tally(plan: Axis[]) {
  const counts = axes.map(() => 0)
  for (const id of plan) counts[id]++
  return counts
}

export function validPlan(plan: Axis[], rules: Rules) {
  if (
    plan.length < 10 + Math.min(plannedLimit, rules.minExtras) ||
    plan.length > 10 + Math.min(plannedLimit, rules.maxExtras)
  )
    return false
  const counts = tally(plan)
  if (!axes.every((a) => (a === rules.axis ? counts[a] === 0 : counts[a] === 2 || counts[a] === 3)))
    return false
  if (rules.avoidRepeat && plan.some((a, i) => plan[i - 1] === a)) return false
  // A third hit cannot be the last card removal. Reserve two clean hits if possible.
  const tail = rules.avoidLate ? 2 : 1
  return plan.slice(-tail).every((a) => counts[a] === 2)
}

export function generate(rules: Rules, rand: PickInt = pick) {
  const ids = shuffle(
    axes.filter((a) => a !== rules.axis),
    rand,
  )
  const extras = Math.min(
    plannedLimit,
    rules.minExtras + rand(rules.maxExtras - rules.minExtras + 1),
  )
  const thirds = ids.slice(0, extras)
  const pool = [...ids, ...ids, ...thirds]
  const tail = ids.slice(rules.avoidLate ? -2 : -1)
  for (let attempt = 0; attempt < 80; attempt++) {
    const plan = shuffle(pool, rand)
    // Move one copy of randomly chosen doubletons to the end. This keeps
    // highly constrained plans from often needing the fallback.
    for (const a of tail) {
      plan.splice(plan.indexOf(a), 1)
      plan.push(a)
    }
    if (validPlan(plan, rules)) return plan
  }
  // Split the second pass after at least two distinct axes, then insert thirds.
  const cut = Math.max(2, extras)
  return [...ids, ...ids.slice(0, cut), ...thirds, ...ids.slice(cut)]
}
