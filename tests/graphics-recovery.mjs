import { chromium } from 'playwright'
import { existsSync } from 'node:fs'
import assert from 'node:assert/strict'

const url = process.env.PREVIEW_URL || 'http://127.0.0.1:3000/'
const executablePath = process.env.CHROMIUM_PATH ||
  (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : chromium.executablePath())
const viewport = { width: 1440, height: 1000 }
const button = (page, name) => page.getByRole('button', { name, exact: true })
const software = '[data-renderer="software"][data-models-ready="true"]'
const webgl = '[data-renderer="webgl"][data-models-ready="true"] canvas'

async function checkContextLoss(browser) {
  const page = await browser.newPage({ viewport })
  await page.goto(url, { waitUntil: 'networkidle' })
  await page.locator(webgl).evaluate(canvas => {
    const gl = canvas.getContext('webgl2')
    window.testContext = gl.getExtension('WEBGL_lose_context')
    if (!window.testContext) throw Error('Context-loss extension unavailable')
    window.testContext.loseContext()
  })
  await page.getByText('3D rendering paused', { exact: true }).waitFor()
  await page.evaluate(() => window.testContext.restoreContext())
  await page.locator(webgl).waitFor()
  assert.equal(await page.locator('.scene-context-recovery').count(), 0)
  await button(page, 'Pause line').click()
  await page.evaluate(() => window.testContext.loseContext())
  await page.getByText('3D rendering paused', { exact: true }).waitFor()
  await frame(page.locator(software + ' canvas'))
  await button(page, 'Resume line').waitFor()
  await page.close()
  console.log('WebGL recovery and automatic software 3D after persistent context loss passed')
}

// Sample the renderer directly so page controls, counters and overlays cannot fake movement.
async function frame(canvas) {
  const pixels = await canvas.evaluate(source => {
    if (!source.getContext('2d')) throw Error('Expected a software canvas')
    const sample = document.createElement('canvas')
    sample.width = 160
    sample.height = 96
    const context = sample.getContext('2d')
    context.drawImage(source, 0, 0, sample.width, sample.height)
    const { data } = context.getImageData(0, 0, sample.width, sample.height)
    let bright = 0, hash = 0
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] > 100 && Math.max(data[i], data[i + 1], data[i + 2]) > 95) bright++
      hash = Math.imul(31, hash) + (data[i] << 16 | data[i + 1] << 8 | data[i + 2])
    }
    return { bright, hash }
  })
  assert.ok(pixels.bright > 25, 'Expected visible factory geometry on the software canvas')
  return pixels.hash
}

async function checkStartupFailure(browser) {
  const page = await browser.newPage({ viewport })
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      if (type !== 'webgl2') return getContext.call(this, type, ...args)
      throw new Error('Graphics disabled by browser')
    }
  })
  await page.goto(url, { waitUntil: 'networkidle' })
  await frame(page.locator(software + ' canvas'))
  assert.equal(await button(page, 'Retry 3D').count(), 0)
  await page.close()
  console.log('A refused context switched to software 3D')
}

async function checkSoftware(page) {
  const line = page.locator('.scene-wrap ' + software + ' canvas')
  await line.scrollIntoViewIfNeeded()
  assert.equal(await page.locator('.scene-recovery, .scene-fallback').count(), 0)
  assert.equal(await button(page, 'Retry 3D').count(), 0)
  await button(page, 'Top view').waitFor()
  await button(page, 'Reset camera').waitFor()
  const running = await frame(line)
  await page.waitForTimeout(600)
  assert.notEqual(await frame(line), running, 'Running conveyor did not move')
  await button(page, 'Pause line').click()
  await button(page, 'Resume line').waitFor()
  // Give the final simulation sample time to reach the independent scene root.
  await page.waitForTimeout(400)
  const paused = await frame(line)
  await page.waitForTimeout(600)
  assert.equal(await frame(line), paused, 'Paused conveyor moved')

  await line.scrollIntoViewIfNeeded()
  const box = await line.boundingBox()
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.click(x, box.y + box.height * 0.4)
  await page.locator('.machine-panel h3').getByText('Quality inspection', { exact: true }).waitFor({ timeout: 3000 })
  const selected = await frame(line)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 110, y - 35, { steps: 8 })
  await page.mouse.up()
  await page.waitForTimeout(350)
  assert.notEqual(await frame(line), selected, 'Dragging did not orbit the paused factory')

  await page.waitForTimeout(1500)
  const rotated = await frame(line)
  await page.mouse.wheel(0, -220)
  await page.waitForTimeout(350)
  assert.notEqual(await frame(line), rotated, 'Scrolling did not zoom the paused factory')
  await button(page, '15 components').click()
  const options = page.locator('.asset-list button')
  assert.equal(await options.count(), 15)
  const preview = index => page.locator('.asset-canvas ' + software + '[data-model-index="' + index + '"] canvas')
  const conveyor = await frame(preview(0))
  await options.nth(2).click()
  const motor = preview(2)
  const stationary = await frame(motor)
  assert.notEqual(stationary, conveyor, 'Selecting the motor must change the rendered model')
  await button(page, 'Play motion').waitFor()
  await button(page, 'Auto rotate').click()
  await page.waitForTimeout(700)
  assert.notEqual(await frame(motor), stationary, 'The component inspector must rotate the actual model')
  await button(page, 'View assembled line').click()
  await line.waitFor()
  await button(page, 'Resume line').waitFor()
  console.log('Software 3D animation, pause, selection, orbit, zoom, component switching and auto-rotation passed')
}

const browser = await chromium.launch({ headless: true, executablePath, args: ['--enable-unsafe-swiftshader'] })
try {
  await checkContextLoss(browser)
  await checkStartupFailure(browser)
} finally {
  await browser.close()
}

const disabled = await chromium.launch({ headless: true, executablePath, args: ['--disable-webgl'] })
try {
  const page = await disabled.newPage({ viewport })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(url, { waitUntil: 'networkidle' })
  assert.equal(await page.evaluate(() => Boolean(document.createElement('canvas').getContext('webgl2'))), false)
  await checkSoftware(page)
  assert.deepEqual(errors, [])
} finally {
  await disabled.close()
}
