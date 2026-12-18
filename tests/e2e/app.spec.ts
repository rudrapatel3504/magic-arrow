import { test, expect, type Page } from '@playwright/test'
import type { Saved } from '../../src/engine/machine'

const stage = '.stage svg'
const direction = (page: Page) =>
  page.locator(stage).evaluate((arrow) => getComputedStyle(arrow).transform)
const pressSpin = (page: Page) => page.locator('.stage .spin-button').tap()
const saved = (page: Page): Promise<Saved> =>
  page.evaluate(() => JSON.parse(sessionStorage.getItem('arrow-spinner:performance')!))
const state = async (page: Page) => (await saved(page)).session.current
async function ready(page: Page) {
  await page.goto('./')
  await expect(page.locator(stage)).toBeVisible()
  await page.waitForFunction(() => sessionStorage.getItem('arrow-spinner:performance'))
}
async function tapCorners(page: Page, left = 3, right = 2) {
  const view = page.viewportSize()!
  for (let i = 0; i < left; i++) await page.touchscreen.tap(18, 18)
  for (let i = 0; i < right; i++) await page.touchscreen.tap(view.width - 18, view.height - 18)
}
async function configure(page: Page, config: Partial<Saved['config']>) {
  // Open a fresh page using a settings-only record, with no old pagehide handler.
  await page.goto('about:blank')
  await page.addInitScript((config) => {
    if (sessionStorage.getItem('boot')) return
    sessionStorage.setItem('boot', '1')
    localStorage.setItem('arrow-spinner:local', JSON.stringify({ version: 1, config }))
  }, config)
  await ready(page)
}
async function complete(page: Page, n: number) {
  await expect.poll(async () => (await state(page)).spins, { intervals: [50, 100, 150] }).toBe(n)
}
async function fingers(page: Page, count: number, hold = 70, x = 90, y = 350) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: Array.from({ length: count }, (_, i) => ({ x: x + i * 90, y, id: i + 1 })),
  })
  await page.waitForTimeout(hold)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await cdp.detach()
}
for (const [width, height] of [
  [360, 640],
  [360, 800],
  [390, 844],
  [412, 915],
  [768, 1024],
  [1440, 900],
]) {
  test('centered arrow and SPIN button at ' + width + 'x' + height, async ({ page }, info) => {
    await page.setViewportSize({ width, height })
    await ready(page)
    await expect(page.locator('body')).toHaveText('SPIN')
    await expect(page.locator('.stage')).toHaveCSS('background-color', 'rgb(255, 255, 255)')
    await expect(page.locator('.stage')).toHaveCSS('background-image', 'none')
    await expect(page.locator('path')).toHaveCSS('fill', 'rgb(17, 17, 17)')
    await expect(page.locator('svg')).toHaveCSS('filter', 'none')
    await expect(page.locator('svg')).toHaveCSS('box-shadow', 'none')
    const button = page.getByRole('button', { name: 'SPIN', exact: true })
    const center = (await button.boundingBox())!
    expect(center.width).toBeCloseTo(center.height, 1)
    expect(center.x + center.width / 2).toBeCloseTo(width / 2, 1)
    expect(center.y + center.height / 2).toBeCloseTo(height / 2, 1)
    await expect(button).toHaveCSS('border-radius', '50%')
    const box = (await page.locator('path').boundingBox())!
    expect(box.height).toBeCloseTo(Math.min(width, height) * 0.88, 1)
    expect(box.width / box.height).toBeCloseTo(0.28, 3)
    expect(box.x + box.width / 2).toBeCloseTo(width / 2, 1)
    expect(box.y + box.height / 2).toBeCloseTo(height / 2, 1)
    await page.screenshot({ path: info.outputPath('stage.png') })
    await page.mouse.click(width / 2, height / 2)
    await expect(button).toHaveCSS('transform', 'none')
    expect(await button.boundingBox()).toEqual(center)
    const checks = await page.locator('svg').evaluate((node) => {
      const svg = node as SVGSVGElement
      const animation = svg.getAnimations()[0]
      animation.pause()
      const total = Number(animation.effect!.getTiming().duration)
      return Array.from({ length: 41 }, (_, i) => {
        animation.currentTime = (total * i) / 40
        const m = svg.getScreenCTM()!
        const pts = [-100, 100].map((y) => new DOMPoint(0, y).matrixTransform(m))
        return { x: m.e, y: m.f, length: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) }
      })
    })
    for (const pos of checks) {
      expect(pos.x).toBeCloseTo(width / 2, 1)
      expect(pos.y).toBeCloseTo(height / 2, 1)
      expect(pos.length).toBeCloseTo(box.height, 1)
    }
  })
}

test('only a press on SPIN starts motion, even with old input settings', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'arrow-spinner:local',
      JSON.stringify({ version: 3, config: { tap: true, swipe: true, shake: true } }),
    )
  })
  await ready(page)
  const button = page.locator('.spin-button')
  for (const [x, y] of [
    [95, 148],
    [195, 305],
    [195, 540],
    [195, 370],
    [140, 422],
    [330, 600],
  ]) {
    await page.touchscreen.tap(x, y)
    expect((await saved(page)).pending).toBeNull()
  }
  for (const [start, end] of [
    [15, 360],
    [195, 305],
    [70, 195],
  ]) {
    await page.mouse.move(start, 422)
    await page.mouse.down()
    await page.mouse.move(end, 422, { steps: 4 })
    await page.mouse.up()
    expect((await saved(page)).pending).toBeNull()
  }
  expect((await state(page)).spins).toBe(0)
  await button.tap()
  await complete(page, 1)
})

test('the last corner tap cannot click Save and Return under the finger', async ({ page }) => {
  await ready(page)
  // At this exact coordinate mobile Chrome retargets the touch click to the new footer.
  for (const [x, y] of [
    [18, 18],
    [18, 18],
    [18, 18],
    [372, 825],
    [372, 825],
  ])
    await page.touchscreen.tap(x, y)
  await expect(page.getByText('Performer settings')).toBeVisible()
  await page.getByText('Save and Return').tap()
  await expect(page.locator(stage)).toBeVisible()
  for (let i = 0; i < 3; i++) {
    await page.touchscreen.tap(55, 58)
    await page.touchscreen.tap(59, 60)
    await page.touchscreen.tap(61, 54)
    await page.touchscreen.tap(333, 786)
    await page.touchscreen.tap(333, 796)
    await expect(page.getByText('Performer settings')).toBeVisible()
    await page.getByText('Close', { exact: true }).tap()
  }
  expect((await state(page)).spins).toBe(0)
})

test.describe('OnePlus 12R display proportions', () => {
  test.use({ viewport: { width: 316, height: 695 }, deviceScaleFactor: 4 })
  test('one-finger top-right reset requires a still hold and keeps the saved setup', async ({
    page,
  }) => {
    await ready(page)
    // Protect the vertical pair so the first ordinary spin always moves off it.
    await configure(page, { axis: 0, offset: -3.5, minTime: 0.3, maxTime: 0.3, cooldown: 0 })
    await pressSpin(page)
    await complete(page, 1)
    await fingers(page, 1, 3150, 270, 48)
    expect((await state(page)).spins).toBe(1)

    await tapCorners(page)
    await page.getByText('Secret controls').tap()
    const toggle = page.getByRole('switch', { name: 'Hold top-right corner to reset' })
    await expect(toggle).not.toBeChecked()
    await toggle.tap()
    await page.getByText('Save and Return').tap()
    await pressSpin(page)
    await complete(page, 1)
    const before = await saved(page)
    expect(before.config).toMatchObject({ resetGesture: true, resetHold: 3, offset: -3.5 })
    await fingers(page, 1, 900, 270, 48)
    await page.mouse.move(270, 48)
    await page.mouse.down()
    await page.mouse.move(205, 120)
    await page.mouse.move(270, 48)
    await page.waitForTimeout(3150)
    await page.mouse.up()
    expect((await saved(page)).session).toEqual(before.session)

    const angle = await direction(page)
    await fingers(page, 1, 3150, 270, 48)
    const after = await saved(page)
    expect(await direction(page)).toBe(angle)
    expect(await page.locator(stage).evaluate((arrow) => arrow.getAnimations().length)).toBe(0)
    expect(after.session.id).not.toBe(before.session.id)
    expect(after.config).toEqual(before.config)
    expect(after.session.previous).toBeNull()
    expect(after.session.current).toMatchObject({ spins: 0, index: 0, last: null, armed: false })
    expect(after.pending).toBeNull()
    await page.reload()
    await expect(page.locator(stage)).toBeVisible()
    expect((await saved(page)).session.id).toBe(after.session.id)
    expect(await direction(page)).toBe(angle)
    await tapCorners(page)
    await expect(page.getByText('Performer settings')).toBeVisible()
  })

  test('dark background fills the bottom edge with uneven system insets', async ({
    page,
  }, info) => {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 36, bottom: 18 } })
    await ready(page)
    await configure(page, { ink: '#ffffff', background: '#111111' })
    for (const height of [695, 661, 695]) {
      await page.setViewportSize({ width: 316, height })
      await expect(page.locator('.stage')).toHaveCSS('padding-top', '36px')
      await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(17, 17, 17)')
      await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(17, 17, 17)')
      await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#111111')
      expect(await page.locator('.stage').boundingBox()).toEqual({ x: 0, y: 0, width: 316, height })
      const button = (await page.locator('.spin-button').boundingBox())!
      expect(button.y + button.height / 2).toBeCloseTo(height / 2, 1)
      expect(
        await page.evaluate(() => document.elementFromPoint(158, innerHeight - 1)?.className),
      ).toBe('stage')
    }
    await page.screenshot({ path: info.outputPath('12r.png') })
    for (let n = 0; n < 3; n++) {
      await page.mouse.move(65, 65)
      await page.mouse.down()
      await page.mouse.move(77, 73)
      await page.mouse.up()
    }
    await page.touchscreen.tap(265, 640)
    await page.touchscreen.tap(265, 640)
    await expect(page.getByText('Performer settings')).toBeVisible()
    await page.getByText('Secret controls').click()
    await expect(page.getByText('Top-left taps')).toBeVisible()
    await page.getByText('Save and Return').tap()
    await expect(page.locator(stage)).toBeVisible()
    expect((await state(page)).spins).toBe(0)
  })
})

test('dark mode sets the launch canvas before the React bundle loads', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'arrow-spinner:local',
      JSON.stringify({ version: 3, config: { background: '#111111', ink: '#ffffff' } }),
    )
  })
  await page.route('**/assets/*.js', (route) => route.abort())
  await page.goto('./')
  await expect(page.locator('#root')).toBeEmpty()
  await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(17, 17, 17)')
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#111111')
})

test('installed fullscreen repairs stale Android insets on launch without a tap', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = window.matchMedia.bind(window)
    window.matchMedia = (query) => {
      const media = original(query)
      if (query.includes('display-mode: fullscreen'))
        Object.defineProperty(media, 'matches', { value: true })
      return media
    }
    Object.defineProperty(screen, 'height', { get: () => window.innerHeight + 28 })
    localStorage.setItem(
      'arrow-spinner:local',
      JSON.stringify({ version: 3, config: { background: '#111111', ink: '#ffffff' } }),
    )
    const observe = new MutationObserver((records) => {
      for (const r of records) {
        if (
          r.target instanceof HTMLMetaElement &&
          r.target.name === 'viewport' &&
          r.oldValue?.includes('viewport-fit=auto')
        ) {
          document.documentElement.dataset.insetRefreshed = 'yes'
        }
      }
    })
    observe.observe(document, {
      attributes: true,
      subtree: true,
      attributeOldValue: true,
      attributeFilter: ['content'],
    })
  })
  await ready(page)
  await expect(page.locator('html')).toHaveAttribute('data-inset-refreshed', 'yes')
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute(
    'content',
    /viewport-fit=cover/,
  )
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark')
  expect((await state(page)).spins).toBe(0)
})

test('older installs request fullscreen at startup and retry once if Android requires a tap', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = window.matchMedia.bind(window)
    window.matchMedia = (query) => {
      const media = original(query)
      if (query.includes('display-mode: standalone'))
        Object.defineProperty(media, 'matches', { value: true })
      return media
    }
    Object.defineProperty(document, 'fullscreenEnabled', { value: true })
    Element.prototype.requestFullscreen = async (options) => {
      document.documentElement.dataset.navigation = options?.navigationUI
      const root = document.documentElement
      root.dataset.attempts = String(Number(root.dataset.attempts || 0) + 1)
      throw new Error('Simulated platform refusal')
    }
  })
  await ready(page)
  await expect(page.locator('html')).toHaveAttribute('data-navigation', 'hide')
  await expect(page.locator('html')).toHaveAttribute('data-attempts', '1')
  await page.touchscreen.tap(80, 300)
  await expect(page.locator('html')).toHaveAttribute('data-attempts', '2')
  expect((await state(page)).spins).toBe(0)
  await pressSpin(page)
  await complete(page, 1)
  await expect(page.locator('html')).toHaveAttribute('data-attempts', '2')
})

test('corner sequence, customization, recovery and practice isolation', async ({ page }, info) => {
  await ready(page)
  const session = (await saved(page)).session
  await tapCorners(page, 2, 2)
  await page.touchscreen.tap(370, 20)
  await page.touchscreen.tap(15, 825)
  await expect(page.locator(stage)).toBeVisible()
  expect(await state(page)).toEqual(session.current)
  await tapCorners(page)
  await expect(page.getByText('Performer settings')).toBeVisible()
  await page.screenshot({ path: info.outputPath('settings.png') })
  await page.getByRole('button', { name: '11', exact: true }).click()
  await expect(page.getByRole('button', { name: '5', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.locator('summary').filter({ hasText: 'Performance' }).click()
  await page.getByText('Calibration Mode').click()
  await expect(page.locator('.guide i')).toHaveCount(12)
  await page.getByText('+0.5°', { exact: true }).click()
  await page.getByText('Save calibration').click()
  await page.locator('summary').filter({ hasText: 'Performance' }).click()
  await page.getByText('Practice Mode').click()
  await page.getByText('Spin', { exact: true }).click()
  await expect(page.getByText('9 ordinary cards left')).toBeVisible()
  await page.getByText('Simulate pause').click()
  await page.getByText('Back', { exact: true }).click()
  expect((await saved(page)).session).toEqual(session)
  await page.getByText('Secret controls').click()
  await page.getByRole('slider', { name: 'Top-left taps' }).press('ArrowRight')
  page.on('dialog', (dialog) => dialog.accept())
  await page.getByText('Save and Return').click()
  await expect(page.locator(stage)).toBeVisible()
  expect((await saved(page)).config).toMatchObject({ axis: 5, offset: 0.5, leftTaps: 4 })
  await tapCorners(page, 4, 2)
  await page.getByText('Close', { exact: true }).click()
  await page.goto('./#recover')
  await expect(page.getByText('Performer settings')).toBeVisible()
  expect((await saved(page)).config).toMatchObject({ axis: 5, leftTaps: 3 })
})

test('interrupt, reload, tap storm, swipe and random spins after an emergency reveal', async ({
  page,
}) => {
  await ready(page)
  const id = (await saved(page)).session.id
  await page.reload()
  expect((await saved(page)).session.id).toBe(id)
  await pressSpin(page)
  expect((await saved(page)).pending).toBeTruthy()
  await page.reload()
  await expect(page.locator(stage)).toBeVisible()
  expect((await state(page)).spins).toBe(0)
  for (let i = 0; i < 5; i++) await pressSpin(page)
  await tapCorners(page)
  await complete(page, 1)
  const last = (await state(page)).rotation
  await page.reload()
  expect(await page.locator(stage).evaluate((e) => (e as SVGSVGElement).style.transform)).toBe(
    'rotate(' + last + 'deg)',
  )
  await page.mouse.move(80, 300)
  await page.mouse.down()
  await page.mouse.move(270, 302, { steps: 3 })
  await page.mouse.up()
  expect((await saved(page)).pending).toBeNull()
  await pressSpin(page)
  await complete(page, 2)
  await tapCorners(page)
  await page.getByText('Smart Timer', { exact: true }).first().click()
  page.on('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Emergency Force Next Spin' }).click()
  await page.getByText('Close', { exact: true }).click()
  await pressSpin(page)
  await complete(page, 3)
  await page.reload()
  await expect(page.locator(stage)).toBeVisible()
  expect((await saved(page)).pending).toBeNull()
  expect(await state(page)).toMatchObject({ completed: true, last: 0, rotation: 0 })
  await pressSpin(page)
  await expect.poll(async () => (await saved(page)).randomAxis).not.toBeNull()
  await page.goto('about:blank')
  await ready(page)
  expect((await saved(page)).session.id).not.toBe(id)
  expect(await state(page)).toMatchObject({ spins: 0, completed: false, last: null })
  await pressSpin(page)
  await complete(page, 1)
})

test('disabled and enabled multi-finger actions never generate a stray spin', async ({ page }) => {
  await ready(page)
  await fingers(page, 2)
  await fingers(page, 3)
  expect((await saved(page)).pending).toBeNull()
  await configure(page, {
    minTime: 0.3,
    maxTime: 0.3,
    cooldown: 0,
    undoGesture: true,
    armGesture: true,
    armHold: 1,
    repeatGesture: true,
    resetGesture: true,
    resetHold: 2,
  })
  await pressSpin(page)
  await complete(page, 1)
  const first = await state(page)
  await fingers(page, 2)
  await fingers(page, 2)
  expect((await state(page)).repeat).toBe(true)
  await pressSpin(page)
  await complete(page, 2)
  expect((await state(page)).last).toBe(first.last)
  await fingers(page, 3)
  expect((await state(page)).spins).toBe(1)
  await fingers(page, 2, 1150)
  expect((await state(page)).armed).toBe(true)
  await fingers(page, 3, 2150)
  expect(await state(page)).toMatchObject({ armed: true, spins: 1 })
  await fingers(page, 1, 2150, 345, 45)
  expect(await state(page)).toMatchObject({ armed: false, spins: 0 })
  expect((await saved(page)).pending).toBeNull()
})

test('complete routine with strictly timed reveal after one early spin', async ({ page }) => {
  await ready(page)
  await configure(page, {
    axis: 3,
    minExtras: 0,
    maxExtras: 0,
    minTime: 0.3,
    maxTime: 0.3,
    cooldown: 0,
    delay: 3,
    settle: true,
    offset: 1.5,
  })
  for (let i = 1; i <= 10; i++) {
    await pressSpin(page)
    await complete(page, i)
    expect((await state(page)).last).not.toBe(3)
  }
  await pressSpin(page)
  await complete(page, 11)
  expect((await state(page)).last).not.toBe(3)
  await page.waitForTimeout(3100)
  await pressSpin(page)
  await complete(page, 12)
  expect(await state(page)).toMatchObject({ completed: true, last: 3 })
  expect(await page.locator(stage).evaluate((e) => (e as SVGSVGElement).style.transform)).toBe(
    'rotate(91.5deg)',
  )
  const final = await saved(page)
  expect(final.config.random).toBe(false)
  expect(final.randomAxis).toBeNull()
  await pressSpin(page)
  await expect.poll(async () => (await saved(page)).randomAxis).not.toBeNull()
  const unrestricted = await saved(page)
  expect(unrestricted.session).toEqual(final.session)
  await page.reload()
  await expect(page.locator(stage)).toBeVisible()
  expect(await page.locator(stage).evaluate((e) => (e as SVGSVGElement).style.transform)).toBe(
    'rotate(' + (unrestricted.randomAxis! * 30 + 1.5) + 'deg)',
  )
  const randomDirection = await direction(page)
  await tapCorners(page)
  await expect(page.getByText('Random after reveal')).toBeVisible()
  await page.getByText('Save and Return').tap()
  expect(await direction(page)).toBe(randomDirection)
  const fresh = await saved(page)
  expect(fresh.session.id).not.toBe(final.session.id)
  expect(fresh.config).toEqual(final.config)
  expect(fresh.randomAxis).toBeNull()
  expect(fresh.session.current).toMatchObject({ spins: 0, index: 0, completed: false })
  await pressSpin(page)
  await complete(page, 1)
  expect((await state(page)).last).not.toBe(3)
})

test('SPIN works on its own and reveals after two uninterrupted empty spins', async ({ page }) => {
  await ready(page)
  await configure(page, {
    axis: 4,
    maxExtras: 0,
    minTime: 0.3,
    maxTime: 0.3,
    cooldown: 0,
  })
  const button = page.getByRole('button', { name: 'SPIN', exact: true })
  await page.touchscreen.tap(110, 250)
  expect((await saved(page)).pending).toBeNull()
  for (let n = 1; n <= 12; n++) {
    await button.tap()
    await complete(page, n)
    const s = await state(page)
    expect(s.last).not.toBe(4)
    expect(s.extras).toBe(Math.max(0, n - 10))
    if (n === 11) await page.reload()
  }
  await button.press('Enter')
  await complete(page, 13)
  expect(await state(page)).toMatchObject({ completed: true, last: 4 })
  await pressSpin(page)
  await expect.poll(async () => (await saved(page)).randomAxis).not.toBeNull()
  await tapCorners(page)
  await page.getByText('Performance', { exact: true }).first().tap()
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Undo Reveal' }).tap()
  await page.getByText('Close', { exact: true }).tap()
  expect((await saved(page)).randomAxis).toBeNull()
  expect(await state(page)).toMatchObject({ completed: false, spins: 12 })
  await pressSpin(page)
  await complete(page, 13)
  expect(await state(page)).toMatchObject({ completed: true, last: 4 })
})

test('offline relaunch keeps saved settings and starts with zero spins', async ({
  page,
  context,
  baseURL,
}) => {
  await ready(page)
  const manifest = await page.evaluate(async () => {
    const sw = await navigator.serviceWorker.ready
    const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')!
    const data = await (await fetch(link.href)).json()
    for (const icon of data.icons) {
      const img = new Image()
      img.src = new URL(icon.src, link.href).href
      await img.decode()
      if (img.naturalWidth + 'x' + img.naturalHeight !== icon.sizes)
        throw Error('Invalid icon size')
    }
    return { scope: sw.scope, ...{ data } }
  })
  expect(manifest.scope).toBe(baseURL)
  expect(manifest.data).toMatchObject({
    start_url: '/magic-arrow/',
    scope: '/magic-arrow/',
    display: 'fullscreen',
    display_override: ['fullscreen'],
    background_color: '#111111',
    theme_color: '#111111',
    orientation: 'portrait',
  })
  expect(manifest.data.icons.map((i: { sizes: string }) => i.sizes)).toEqual([
    '192x192',
    '512x512',
    '512x512',
  ])
  await tapCorners(page)
  await page.getByRole('button', { name: '2', exact: true }).click()
  await page.getByText('Appearance', { exact: true }).click()
  await page.getByText('Dark', { exact: true }).click()
  page.on('dialog', (dialog) => dialog.accept())
  await page.getByText('Save and Return').click()
  await pressSpin(page)
  await complete(page, 1)
  const previous = await saved(page)
  expect(previous.config).toMatchObject({ axis: 2, background: '#111111' })
  await page.close()
  await context.setOffline(true)
  const reopened = await context.newPage()
  await ready(reopened)
  const fresh = await saved(reopened)
  expect(fresh.config).toEqual(previous.config)
  expect(fresh.session.id).not.toBe(previous.session.id)
  expect(fresh.session.previous).toBeNull()
  expect(fresh.session.current).toMatchObject({ spins: 0, completed: false, index: 0, idle: 0 })
  expect(fresh.session.current.plan).not.toContain(2)
  await expect(reopened.locator('.stage')).toHaveCSS('background-color', 'rgb(17, 17, 17)')
  await pressSpin(reopened)
  await complete(reopened, 1)
  await tapCorners(reopened)
  await expect(reopened.getByText('Offline ready')).toBeVisible()
})

test('both reset controls in Performance keep the arrow pointing where it stopped', async ({
  page,
}) => {
  await ready(page)
  await configure(page, { axis: 0, minTime: 0.3, maxTime: 0.3, cooldown: 0 })
  page.on('dialog', (dialog) => dialog.accept())
  for (const name of ['Reset Current Performance', 'Start New Performance']) {
    await pressSpin(page)
    await complete(page, 1)
    const angle = await direction(page)
    await tapCorners(page)
    await page.locator('summary').filter({ hasText: 'Performance' }).tap()
    await page.getByRole('button', { name }).tap()
    if (name === 'Reset Current Performance') await page.getByText('Close', { exact: true }).tap()
    expect(await direction(page)).toBe(angle)
    expect(await state(page)).toMatchObject({ spins: 0, last: null, index: 0 })
  }
})

test('Save and Return resets every time, including when there are no changes', async ({ page }) => {
  await ready(page)
  await configure(page, { axis: 5, offset: 2.5, minTime: 0.3, maxTime: 0.3 })
  const start = await saved(page)
  await pressSpin(page)
  await complete(page, 1)
  const angle = await direction(page)
  await tapCorners(page)
  await page.getByText('Close', { exact: true }).tap()
  expect((await state(page)).spins).toBe(1)
  let id = start.session.id
  for (let i = 0; i < 2; i++) {
    await tapCorners(page)
    await page.getByText('Save and Return').tap()
    await expect(page.locator(stage)).toBeVisible()
    const fresh = await saved(page)
    expect(await direction(page)).toBe(angle)
    expect(fresh.config).toEqual(start.config)
    expect(fresh.session.id).not.toBe(id)
    expect(fresh.session.previous).toBeNull()
    expect(fresh.session.current).toMatchObject({
      spins: 0,
      index: 0,
      extras: 0,
      idle: 0,
      counts: [0, 0, 0, 0, 0, 0],
      armed: false,
      completed: false,
      last: null,
    })
    expect(fresh.session.current.plan).not.toContain(5)
    id = fresh.session.id
  }
})

test('saving manual random mode resets the session and preserves the selected appearance', async ({
  page,
}) => {
  await ready(page)
  await pressSpin(page)
  await complete(page, 1)
  await tapCorners(page)
  const original = (await saved(page)).session
  await page.getByText('Appearance', { exact: true }).click()
  await page.getByText('Dark', { exact: true }).click()
  await page.getByText('Smart Timer', { exact: true }).first().click()
  await page.getByRole('switch', { name: 'Genuine Random Mode' }).click()
  await page.getByText('Save and Return').click()
  await expect(page.locator('.stage')).toHaveCSS('background-color', 'rgb(17, 17, 17)')
  await expect(page.locator('path')).toHaveCSS('fill', 'rgb(255, 255, 255)')
  const session = (await saved(page)).session
  expect(session.id).not.toBe(original.id)
  expect(session.current.spins).toBe(0)
  await pressSpin(page)
  await expect.poll(async () => (await saved(page)).randomAxis).not.toBeNull()
  expect((await saved(page)).session).toEqual(session)
  await tapCorners(page)
  await page.locator('summary').filter({ hasText: 'Performance' }).click()
  await page.getByText('Resume Current Performance').click()
  expect((await saved(page)).config.random).toBe(false)
  expect((await saved(page)).session).toEqual(session)
})

test('simulated freeze cancels a pending spin and restores the last committed orientation', async ({
  page,
}) => {
  await ready(page)
  await pressSpin(page)
  await complete(page, 1)
  const before = await state(page)
  await page.waitForTimeout(300)
  await pressSpin(page)
  expect((await saved(page)).pending).not.toBeNull()
  await page.evaluate(() => document.dispatchEvent(new Event('freeze')))
  expect((await saved(page)).pending).toBeNull()
  await page.waitForTimeout(2000)
  await page.evaluate(() => document.dispatchEvent(new Event('resume')))
  await expect.poll(async () => (await saved(page)).pending).toBeNull()
  expect(await state(page)).toMatchObject({
    spins: 1,
    rotation: before.rotation,
    counts: before.counts,
  })
  expect((await state(page)).idle).toBeLessThan(1800)
  await pressSpin(page)
  await complete(page, 2)
})
