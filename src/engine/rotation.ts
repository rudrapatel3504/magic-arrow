import type { Config, Axis } from './config'
import { pick, type PickInt } from './sequence'

export function motion(from: number, axis: Axis, c: Config, rand: PickInt = pick) {
  const sign = c.direction === 'either' ? (rand(2) ? 1 : -1) : c.direction === 'cw' ? 1 : -1
  const turns = c.minTurns + rand(c.maxTurns - c.minTurns + 1)
  const target = axis * 30 + c.offset
  const remainder = ((((target - from) * sign) % 180) + 180) % 180
  const to = from + sign * (turns * 360 + remainder)
  const min = Math.round(c.minTime * 1000),
    max = Math.round(c.maxTime * 1000)
  const duration = Math.min(2000, min + rand(max - min + 1))
  const brake = c.vary ? 0.62 + rand(21) / 100 : 0.72
  const frame = (angle: number, offset: number, easing = 'linear') => ({
    transform: 'rotate(' + angle + 'deg)',
    offset,
    easing,
  })
  const frames = [frame(from, 0, `cubic-bezier(.21,${brake},.42,1)`)]
  if (c.settle) frames.push(frame(to + sign * 0.8, 0.9, 'ease-in-out'))
  frames.push(frame(to, 1))
  return { duration, frames, to }
}
