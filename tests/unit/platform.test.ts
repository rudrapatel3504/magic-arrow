import { it, describe, expect } from 'vitest'
import { defaults, axes, normalize } from '../../src/engine/config'
import { Machine } from '../../src/engine/machine'
import { motion } from '../../src/engine/rotation'
import { restore } from '../../src/storage'
import { Secret } from '../../src/hooks/gestures'
import { ShakeFilter } from '../../src/hooks/device'
import { arrowPath } from '../../src/components/Arrow'

describe('input protection', () => {
  it('silently clears an expired or incorrect corner sequence', () => {
    const secret = new Secret()
    function taps(order: string, start = 0) {
      return [...order].map((corner, i) =>
        secret.tap(corner === 'L' ? 'left' : 'right', start + 100 * i, 3, 2, 4),
      )
    }
    expect(taps('LLLR').some(Boolean)).toBe(false)
    expect(taps('R', 4001)).toEqual([false])
    expect(taps('LLRR', 5000).some(Boolean)).toBe(false)
    expect(taps('LLLRR', 6000)).toEqual([false, false, false, false, true])
  })
  it('filters a single impact, small noise, and repeated shakes during cooldown', () => {
    const filter = new ShakeFilter(5)
    const hit = (v: number, time: number) => filter.test([v, 0, 0], time)
    expect(hit(30, 0)).toBe(false)
    expect(hit(-1, 80)).toBe(false)
    expect(hit(30, 400)).toBe(false)
    expect(hit(-30, 480)).toBe(false)
    expect(hit(30, 560)).toBe(true)
    for (let i = 1; i < 16; i++) expect(hit(30 * (-1) ** i, 560 + i * 90)).toBe(false)
    hit(30, 2200)
    hit(-30, 2290)
    expect(hit(30, 2380)).toBe(true)
  })
  it('never lets a reload or old transaction generate an extra hit', () => {
    let t = 0
    const game = new Machine(defaults, undefined, () => t)
    const tx = game.begin()!
    game.commit(tx)
    t = 249
    expect(game.begin()).toBeNull()
    t = 250
    expect(game.begin()).not.toBeNull()
    const record = JSON.stringify(game.save())
    const restored = restore(record, record)
    expect(restored.current).toEqual(game.current)
    expect(restored.pending).toBeNull()
    expect(restored.commit(tx)).toBe(false)
  })
})

describe('geometry and animation', () => {
  it('keeps half-turn symmetry and all vertices inside the rotating circle at size extremes', () => {
    for (const headLength of [10, 20, 32])
      for (const headWidth of [20, 28, 44])
        for (const shaft of [4, 11, 18]) {
          const path = arrowPath({ ...defaults, headLength, headWidth, shaft })
          const n = path.match(/-?\d+/g)!.map(Number)
          const points = [
            [n[0], n[1]],
            [n[2], n[3]],
            [n[4], n[3]],
            [n[4], n[5]],
            [n[6], n[5]],
            [n[7], n[8]],
            [n[9], n[10]],
            [n[11], n[10]],
            [n[11], n[12]],
            [n[13], n[12]],
          ]
          for (const [i, [x, y]] of points.entries()) {
            expect(Math.hypot(x, y)).toBeLessThanOrEqual(100)
            const opposite = points[(i + 5) % 10]
            expect(x + opposite[0]).toBe(0)
            expect(y + opposite[1]).toBe(0)
          }
        }
  })
  it('lands on every calibrated axis in either direction with settling inside two seconds', () => {
    for (const axis of axes)
      for (const direction of ['cw', 'ccw'])
        for (const offset of [-40, 0, 7.5]) {
          const c = normalize({ direction, settle: true, maxTime: 100, offset })
          const from = offset + 60
          const { frames, duration, to } = motion(from, axis, c, (n) => n - 1)
          expect(duration).toBe(2000)
          expect(frames[0].transform).toBe('rotate(' + from + 'deg)')
          expect(frames.at(-1)!).toMatchObject({ offset: 1, transform: 'rotate(' + to + 'deg)' })
          expect(Math.abs((to - axis * 30 - offset) % 180)).toBe(0)
          expect(Math.sign(to - from)).toBe(direction === 'cw' ? 1 : -1)
          expect(Math.floor(Math.abs(to - from) / 360)).toBe(4)
        }
  })
})

describe('local recovery', () => {
  it('handles invalid JSON, bad hit counts, and schema migration without an accidental reveal', () => {
    expect(restore('broken').current.spins).toBe(0)
    const migrated = restore(JSON.stringify({ version: 1, config: { axis: 4, delay: 40 } }))
    expect(migrated.save().version).toBe(2)
    expect(migrated.config.axis).toBe(4)
    migrated.current.counts.fill(3)
    migrated.current.armed = true
    const corrupt = JSON.stringify(migrated.save())
    const fixed = restore(corrupt, corrupt)
    expect(fixed.current.armed).toBe(false)
    expect(fixed.config.axis).toBe(4)
    expect(fixed.session.id).not.toBe(migrated.session.id)
    expect(fixed.eligible).toBe(false)
  })
  it('keeps a final orientation and one-level undo through a same-tab refresh', () => {
    const game = new Machine({ ...defaults, offset: -5, axis: 4, cooldown: 0 })
    game.commit(game.begin()!)
    const angle = game.rotation
    game.arm(true)
    game.commit(game.begin()!)
    const record = JSON.stringify(game.save())
    const restored = restore(record, record)
    expect(restored.rotation).toBe(115)
    expect(restored.begin()).toBeNull()
    expect(restored.undo()).toBe(true)
    expect(restored.rotation).toBe(angle)
  })
  it('migrates settings from an old installation without carrying any spin state into a launch', () => {
    const config = {
      ...defaults,
      offset: 3.5,
      axis: 4 as const,
      cooldown: 0,
      delay: 12,
      leftTaps: 5,
    }
    const game = new Machine(config)
    game.commit(game.begin()!)
    game.arm(true)
    game.begin()
    const fresh = restore(JSON.stringify(game.save()))
    expect(fresh.config).toEqual(config)
    expect(fresh.session.id).not.toBe(game.session.id)
    expect(fresh.session.previous).toBeNull()
    expect(fresh.pending).toBeNull()
    expect(fresh.current).toMatchObject({
      spins: 0,
      index: 0,
      counts: [0, 0, 0, 0, 0, 0],
      extras: 0,
      last: null,
      idle: 0,
      armed: false,
      repeat: false,
      completed: false,
      finishedAt: null,
    })
    expect(fresh.rotation).toBe(config.offset)
    expect(fresh.begin()?.kind).toBe('ordinary')
  })
  it('retains random mode but clears its last result on launch', () => {
    const game = new Machine({ ...defaults, random: true })
    game.commit(game.begin()!)
    const fresh = restore(JSON.stringify(game.save()))
    expect(fresh.phase).toBe('RANDOM_MODE')
    expect(fresh.randomAxis).toBeNull()
  })
  it('handles a lock during a spin and excludes the hidden interval', () => {
    let time = 0
    const game = new Machine(defaults, undefined, () => time)
    game.commit(game.begin()!)
    time += 8000
    const interrupted = game.begin()!
    game.setVisible(false)
    time += 90000
    game.setVisible(true)
    expect(game.commit(interrupted)).toBe(false)
    expect(game.current.spins).toBe(1)
    expect(game.idle).toBe(8000)
    expect(game.begin()?.axis).toBe(interrupted.axis)
  })
})
