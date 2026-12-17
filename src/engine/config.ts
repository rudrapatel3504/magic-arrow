export const axes = [0, 1, 2, 3, 4, 5] as const
export type Axis = (typeof axes)[number]
export const pair = (axis: Axis) => (axis || 12) + ' & ' + (axis + 6)
export const isAxis = (value: unknown): value is Axis => axes.some((a) => a === value)

export const appearance = {
  background: '#ffffff',
  ink: '#111111',
  length: 88,
  shaft: 11,
  headWidth: 28,
  headLength: 20,
  offset: 0,
}
export type Appearance = typeof appearance
export const defaults = {
  axis: 0 as Axis,
  smart: true,
  delay: 10,
  random: false,
  minExtras: 0,
  maxExtras: 2,
  avoidRepeat: true,
  avoidLate: true,
  minTime: 0.9,
  maxTime: 1.8,
  minTurns: 2,
  maxTurns: 4,
  direction: 'either' as 'either' | 'cw' | 'ccw',
  vary: true,
  settle: false,
  ...appearance,
  tap: true,
  swipe: true,
  shake: false,
  sensitivity: 5,
  cooldown: 250,
  haptic: false,
  spinSound: false,
  stopSound: false,
  awake: true,
  fullscreen: false,
  leftTaps: 3,
  rightTaps: 2,
  timeout: 4,
  armGesture: false,
  armHold: 2,
  undoGesture: false,
  repeatGesture: false,
  resetGesture: false,
  resetHold: 3,
  privateHaptic: false,
}
export type Config = typeof defaults
export type Rules = Pick<Config, 'axis' | 'minExtras' | 'maxExtras' | 'avoidRepeat' | 'avoidLate'>
type Numeric = Exclude<
  { [K in keyof Config]: Config[K] extends number ? K : never }[keyof Config],
  'axis'
>
export const ranges: Record<Numeric, [number, number, number]> = {
  delay: [3, 60, 1],
  minExtras: [0, 5, 1],
  maxExtras: [0, 5, 1],
  minTime: [0.3, 2, 0.1],
  maxTime: [0.3, 2, 0.1],
  minTurns: [1, 6, 1],
  maxTurns: [1, 6, 1],
  length: [60, 94, 1],
  shaft: [4, 18, 1],
  headWidth: [20, 44, 1],
  headLength: [10, 32, 1],
  offset: [-90, 90, 0.5],
  sensitivity: [1, 10, 1],
  cooldown: [0, 1500, 50],
  leftTaps: [1, 6, 1],
  rightTaps: [1, 6, 1],
  timeout: [2, 10, 1],
  armHold: [1, 5, 0.5],
  resetHold: [2, 8, 0.5],
}
export const limits = [
  ['minTime', 'maxTime'],
  ['minTurns', 'maxTurns'],
  ['minExtras', 'maxExtras'],
] as const

export function normalize(value: unknown): Config {
  const cfg = { ...defaults }
  if (!value || typeof value !== 'object') return cfg
  const raw = value as Record<string, unknown>
  for (const [key, fallback] of Object.entries(defaults)) {
    const v = raw[key]
    if (typeof fallback === 'boolean' && typeof v === 'boolean') Object.assign(cfg, { [key]: v })
    if (key in ranges && typeof v === 'number' && Number.isFinite(v)) {
      const [min, max, step] = ranges[key as Numeric]
      const n = Math.min(max, Math.max(min, Math.round(v / step) * step))
      Object.assign(cfg, { [key]: Number(n.toFixed(1)) })
    }
  }
  if (isAxis(raw.axis)) cfg.axis = raw.axis
  if (raw.direction === 'cw' || raw.direction === 'ccw') cfg.direction = raw.direction
  for (const key of ['ink', 'background'] as const) {
    const v = raw[key]
    if (typeof v === 'string' && /^#[a-f0-9]{6}$/i.test(v)) cfg[key] = v.toLowerCase()
  }
  for (const [min, max] of limits) cfg[max] = Math.max(cfg[min], cfg[max])
  if (cfg.ink === cfg.background) cfg.ink = cfg.background === '#111111' ? '#ffffff' : '#111111'
  if (!cfg.tap && !cfg.swipe) cfg.tap = true
  return cfg
}
export function rulesChanged(a: Rules, b: Rules) {
  return (
    a.axis !== b.axis ||
    a.minExtras !== b.minExtras ||
    a.maxExtras !== b.maxExtras ||
    a.avoidRepeat !== b.avoidRepeat ||
    a.avoidLate !== b.avoidLate
  )
}
