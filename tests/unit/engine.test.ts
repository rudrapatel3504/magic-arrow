import { describe, expect, it } from 'vitest'
import { axes, defaults, normalize, type Config } from '../../src/engine/config'
import { generate, tally } from '../../src/engine/sequence'
import { Machine, type Saved } from '../../src/engine/machine'

export function fixture(opts: Partial<Config> = {}, saved?: Saved) {
  let time = 0
  const advance = (ms: number) => {
    time += ms
  }
  const game = new Machine({ ...defaults, maxExtras: 0, cooldown: 0, ...opts }, saved, () => time)
  function spin() {
    const tx = game.begin()!
    if (!tx) throw Error('Expected spin')
    game.commit(tx)
    return tx
  }
  function eliminate() {
    while (game.current.index < game.current.plan.length) spin()
  }
  return { game, advance, spin, eliminate }
}
describe('ordinary plans', () => {
  it('checks 12,000 random plans, all six positions and every extra budget', () => {
    let natural = false
    for (const axis of axes)
      for (let i = 0; i < 2000; i++) {
        const n = i % 6
        const plan = generate({
          ...defaults,
          axis,
          minExtras: n,
          maxExtras: n,
          avoidLate: i % 3 !== 1,
        })
        const counts = tally(plan)
        if (
          counts[axis] ||
          counts.some((v, a) => a !== axis && (v < 2 || v > 3)) ||
          counts.filter((c) => c === 3).length !== Math.min(n, 3) ||
          counts[plan.at(-1)!] !== 2 ||
          plan.some((a, j) => a === plan[j - 1])
        )
          throw Error('Bad plan ' + plan)
        natural ||= new Set(plan.slice(0, 5)).size < 5
      }
    expect(natural).toBe(true)
  })
  it('terminates even when the shuffle keeps returning the same invalid plan', () => {
    for (let i = 0; i <= 5; i++) {
      const p = generate({ ...defaults, minExtras: i, maxExtras: i }, (size) => size - 1)
      expect(p.some((a, j) => a === p[j - 1])).toBe(false)
      expect(tally(p)[p.at(-1)!]).toBe(2)
    }
  })
  it('clamps malformed configuration and orders ranges', () => {
    expect(
      normalize({
        axis: 9,
        ink: 'red',
        delay: 1,
        minTime: 4,
        maxTime: 0.1,
        minExtras: 4,
        maxExtras: -1,
        offset: 4.1,
      }),
    ).toMatchObject({
      axis: 0,
      ink: '#111111',
      delay: 3,
      minTime: 2,
      maxTime: 2,
      minExtras: 4,
      maxExtras: 4,
      offset: 4,
    })
  })
})

describe('active idle time', () => {
  it('ignores all early pauses, measuring from the latest completion', () => {
    const { game, advance, spin } = fixture()
    for (let i = 0; i < 10; i++) {
      advance(i === 1 ? 20000 : 60000)
      expect(spin().axis).not.toBe(0)
    }
    expect(game.eligible).toBe(false)
    advance(9000)
    expect(game.eligible).toBe(false)
    advance(1000)
    expect(game.eligible).toBe(false)
    advance(0.1)
    expect(spin().kind).toBe('final')
    expect(game.current.last).toBe(0)
    expect(game.phase).toBe('RANDOM_MODE')
    expect(spin().kind).toBe('random')
  })
  it('excludes animation, hidden and settings time and preserves active portions on reload', () => {
    const { game, advance, spin } = fixture()
    for (let i = 0; i < 9; i++) spin()
    const tx = game.begin()!
    advance(2000)
    game.commit(tx)
    advance(4000)
    game.open()
    advance(80000)
    game.close()
    game.setVisible(false)
    advance(90000)
    game.setVisible(true)
    advance(5000)
    game.setVisible(false)
    const restored = fixture({}, structuredClone(game.save()))
    expect(restored.game.idle).toBe(9000)
    restored.advance(1000)
    expect(restored.game.eligible).toBe(false)
    restored.advance(1)
    expect(restored.spin().kind).toBe('final')
  })
  it('may use a spare hit before the delay, then restarts timing', () => {
    const { game, advance, spin, eliminate } = fixture({ minExtras: 5, maxExtras: 5 })
    eliminate()
    advance(9999)
    expect(spin().kind).toBe('ordinary')
    expect(game.current.extras).toBe(4)
    advance(2)
    expect(game.eligible).toBe(false)
    advance(9999)
    expect(spin().kind).toBe('final')
  })
  it('prioritizes the reveal over unused extras on every axis', () => {
    for (const axis of axes) {
      const { game, advance, spin, eliminate } = fixture({ axis, minExtras: 5, maxExtras: 5 })
      eliminate()
      advance(10001)
      expect(spin().axis).toBe(axis)
      expect(game.current.extras).toBe(3)
    }
  })
  it('keeps spinning twice before revealing on the third tap, across all settings', () => {
    for (const axis of axes)
      for (const smart of [false, true])
        for (let n = 0; n <= 5; n++) {
          const { game, spin, eliminate, advance } = fixture({
            axis,
            smart,
            minExtras: n,
            maxExtras: n,
          })
          eliminate()
          for (let i = 0; i < 2; i++) {
            advance(smart ? 10000 : 60000)
            const last = game.current.last
            const result = spin()
            expect(result.kind).toBe('ordinary')
            expect(result.axis).not.toBe(axis)
            expect(result.axis).not.toBe(last)
            expect(game.current.counts[result.axis]).toBe(3)
          }
          expect(spin()).toMatchObject({ kind: 'final', axis })
          expect(game.phase).toBe('RANDOM_MODE')
          expect(game.undo()).toBe(true)
          expect(game.randomMode).toBe(false)
          expect(spin().kind).toBe('final')
          expect(spin().kind).toBe('random')
        }
  })
})

describe('transactions', () => {
  it('holds the reveal and permits all six axes including repeats without changing the saved mode', () => {
    let choice = 0
    const game = new Machine(
      { ...defaults, axis: 4, offset: 1.5, cooldown: 0 },
      undefined,
      () => 0,
      (size) => choice % size,
    )
    game.arm(true)
    const reveal = game.begin()!
    expect(game.randomMode).toBe(false)
    expect(game.phase).toBe('FINAL_SPINNING')
    game.commit(reveal)
    expect(game.phase).toBe('RANDOM_MODE')
    expect(game.rotation).toBe(121.5)
    expect(game.config.random).toBe(false)
    expect(game.pending).toBeNull()
    const frozen = structuredClone(game.session)
    for (const axis of [4, 4, ...axes, 2]) {
      choice = axis
      const priorAngle = game.rotation
      const tx = game.begin()!
      expect(tx).toMatchObject({ kind: 'random', axis })
      expect(game.rotation).toBe(priorAngle)
      expect(game.commit(tx)).toBe(true)
      expect(game.rotation).toBe(axis * 30 + 1.5)
      expect(game.session).toEqual(frozen)
    }
    game.open()
    game.close(game.config, true)
    expect(game.phase).toBe('IDLE')
    expect(game.current.spins).toBe(0)
    expect(game.randomAxis).toBeNull()
    expect(game.rotation).toBe(61.5)
    expect(game.session.id).not.toBe(frozen.id)
    expect(game.session.previous).toBeNull()
    expect(game.begin()?.kind).toBe('ordinary')
  })
  it('does not enter random mode for an interrupted reveal', () => {
    const { game, spin } = fixture()
    game.arm(true)
    const tx = game.begin()!
    game.setVisible(false)
    game.setVisible(true)
    expect(game.commit(tx)).toBe(false)
    expect(game.randomMode).toBe(false)
    expect(spin().kind).toBe('final')
    expect(game.randomMode).toBe(true)
  })
  it('rejects overlapping, interrupted, stale and duplicate commits', () => {
    const { game } = fixture()
    const first = game.begin()!
    expect(game.begin()).toBeNull()
    expect(game.open()).toBe(false)
    expect(game.arm(true)).toBe(false)
    expect(game.current.index).toBe(0)
    game.setVisible(false)
    game.setVisible(true)
    const next = game.begin()!
    expect(next.axis).toBe(first.axis)
    expect(game.commit(first)).toBe(false)
    expect(game.commit(next)).toBe(true)
    expect(game.commit(next)).toBe(false)
    expect(game.current.index).toBe(1)
  })
  it('recovers a pending transaction without counting it', () => {
    const { game, spin } = fixture()
    spin()
    game.begin()
    const restored = fixture({}, structuredClone(game.save())).game
    expect(restored.current).toEqual(game.current)
    expect(restored.pending).toBeNull()
    expect(restored.begin()).toEqual(game.pending)
  })
  it('requires explicit arming for emergency force and restores a snapshot on undo', () => {
    const { game, advance, spin } = fixture()
    expect(game.eligible).toBe(false)
    game.arm(true)
    game.arm(false)
    expect(spin().kind).toBe('ordinary')
    const before = structuredClone(game.current)
    advance(3000)
    game.arm(true)
    expect(spin().kind).toBe('final')
    expect(game.undo()).toBe(true)
    expect(game.current).toEqual({ ...before, idle: 3000 })
    expect(game.idle).toBe(3000)
    expect(game.undo()).toBe(false)
  })
  it('can repeat an ordinary axis, never a fourth time', () => {
    const { game, spin } = fixture({ maxExtras: 2 })
    const a = spin().axis
    expect(game.repeat()).toBe(true)
    expect(spin().axis).toBe(a)
    if (game.repeat()) {
      expect(spin().axis).toBe(a)
      expect(game.repeat()).toBe(false)
    }
    expect(game.current.counts[a]).toBeLessThanOrEqual(3)
  })
  it('leaves the performance and clock untouched across unrestricted spins', () => {
    const { game, spin, advance } = fixture()
    spin()
    advance(1500)
    game.open()
    const session = structuredClone(game.session)
    game.close({ ...game.config, random: true })
    for (let i = 0; i < 50; i++) {
      advance(60000)
      expect(spin().kind).toBe('random')
    }
    game.open()
    game.close({ ...game.config, random: false })
    expect(game.session).toEqual(session)
    expect(game.idle).toBe(1500)
  })
})
