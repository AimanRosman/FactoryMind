import assert from 'node:assert/strict'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { chromium } from 'playwright'

const baseURL = process.env.PREVIEW_URL || 'http://127.0.0.1:3000'
const outputDir = new URL('../test-results/redesign/', import.meta.url)
await mkdir(new URL('components/', outputDir), { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : chromium.executablePath()),
  headless: true,
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'],
})
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, async () => { await browser.close(); process.exit(130) })
const context = await browser.newContext({ viewport: { width: 1440, height: 1100 }, acceptDownloads: true })
const page = await context.newPage()
const browserCDP = await browser.newBrowserCDPSession()
const pageErrors = []
const consoleErrors = []
const splatResponses = new Map()
const results = []
const checkFilter = process.env.BROWSER_CHECK_FILTER ? new RegExp(process.env.BROWSER_CHECK_FILTER) : null
const componentCaptures = []
const workerCounts = []
const motionComparisons = []
let currentCheck = 'initial load'
page.on('pageerror', error => pageErrors.push({ check: currentCheck, message: error.message, stack: error.stack }))
page.on('response', response => { if (new URL(response.url()).pathname.endsWith('.splat')) splatResponses.set(new URL(response.url()).pathname, response.status()) })
page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
page.setDefaultTimeout(30000)
async function check(name, task) {
  if (checkFilter && !checkFilter.test(name)) { results.push({ name, skipped: true }); return }
  currentCheck = name
  try { await task(); results.push({ name, passed: true }); console.log(`PASS ${name}`) }
  catch (error) { results.push({ name, passed: false, error: error.message }); console.error(`FAIL ${name}: ${error.message}`) }
}
async function waitForModels(index) {
  const selector = index === undefined
    ? '[data-models-ready="true"]'
    : `[data-model-index="${index}"][data-models-ready="true"]`
  await page.locator(selector).waitFor({ timeout: 30000 })
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
}
async function openComponentLibrary() {
  const navigation = page.getByRole('navigation', { name: 'Workspace' })
  await navigation.getByRole('button', { name: 'Overview', exact: true }).click()
  await page.getByRole('button', { name: '15 components', exact: true }).click()
}
async function assertNoWorkers(label) {
  const targets = await browserCDP.send('Target.getTargets')
  const count = targets.targetInfos.filter(target => target.type === 'worker').length
  workerCounts.push({ label, count })
  assert.equal(count, 0, `Unexpected model loading workers at ${label}`)
}
async function renderedCanvasSignature() {
  const canvas = page.locator('canvas')
  const png = await canvas.screenshot()
  const pixels = await page.evaluate(async base64 => {
    const image = new Image()
    image.src = `data:image/png;base64,${base64}`
    await image.decode()
    const sample = document.createElement('canvas')
    sample.width = 96
    sample.height = 96
    const drawing = sample.getContext('2d')
    drawing.drawImage(image, 0, 0, 96, 96)
    const data = drawing.getImageData(0, 0, 96, 96).data
    let bright = 0
    const colors = new Set()
    for (let y = 12; y < 84; y++) for (let x = 12; x < 84; x++) {
      const i = (y * 96 + x) * 4
      const [r, g, b] = data.slice(i, i + 3)
      if (Math.max(r, g, b) > 95) bright++
      colors.add(`${r >> 4},${g >> 4},${b >> 4}`)
    }
    return { bright, colors: colors.size }
  }, png.toString('base64'))
  assert.ok(pixels.bright > 15, `Canvas lacks visible model detail: ${JSON.stringify(pixels)}`)
  assert.ok(pixels.colors > 15, `Canvas lacks material variation: ${JSON.stringify(pixels)}`)
  return { hash: createHash('sha256').update(png).digest('hex'), ...pixels }
}
async function settleFrames(count = 2) {
  await page.evaluate(frames => new Promise(resolve => {
    const next = () => --frames > 0 ? requestAnimationFrame(next) : resolve()
    requestAnimationFrame(next)
  }), count)
}
async function capturePage(filename) {
  await page.evaluate(() => window.scrollTo(0, 0))
  await settleFrames()
  assert.equal(await page.evaluate(() => window.scrollY), 0, 'Full-page capture must begin at the document top')
  await page.screenshot({ path: fileURLToPath(new URL(filename, outputDir)), fullPage: true })
}
async function captureCanvas(filename) {
  const png = await page.locator('canvas').screenshot()
  await writeFile(new URL(filename, outputDir), png)
  return png
}
async function pixelDifference(before, after) {
  return page.evaluate(async sources => {
    const buffers = await Promise.all(sources.map(async source => {
      const image = new Image()
      image.src = `data:image/png;base64,${source}`
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext('2d')
      context.drawImage(image, 0, 0)
      return { width: image.width, height: image.height, pixels: context.getImageData(0, 0, image.width, image.height).data }
    }))
    if (buffers[0].width !== buffers[1].width || buffers[0].height !== buffers[1].height) throw new Error('Canvas size changed between motion captures')
    const { width, height } = buffers[0]
    let changed = 0, substantial = 0, maxDifference = 0
    let minX = width, minY = height, maxX = -1, maxY = -1
    for (let i = 0; i < buffers[0].pixels.length; i += 4) {
      const difference = Math.max(...[0, 1, 2, 3].map(channel => Math.abs(buffers[0].pixels[i + channel] - buffers[1].pixels[i + channel])))
      if (difference > 0) changed++
      if (difference > 8) {
        substantial++
        const x = i / 4 % width, y = Math.floor(i / 4 / width)
        minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y)
      }
      maxDifference = Math.max(maxDifference, difference)
    }
    return { changed, substantial, maxDifference, total: width * height, bounds: substantial ? { minX, minY, maxX, maxY } : null }
  }, [before.toString('base64'), after.toString('base64')])
}
async function waitText(locator, text) {
  await page.waitForFunction(({ selector, wanted }) => document.querySelector(selector)?.textContent.includes(wanted), { selector: locator, wanted: text })
}
try {
  await page.goto(baseURL, { waitUntil: 'networkidle' })
  await check('Overview and 3D canvas load', async () => {
    assert.match(await page.title(), /FactoryMind/)
    await page.getByRole('heading', { name: 'Production overview', exact: true }).waitFor()
    await page.locator('canvas').waitFor()
    assert.equal(await page.locator('canvas').count(), 1)
    assert.equal(await page.getByText('3D preview needs WebGL').count(), 0)
    const canvas = await page.locator('canvas').boundingBox()
    assert.ok(canvas.width > 200 && canvas.height > 200)
    await waitForModels()
  })
  await check('Redesigned assembly renders without splat downloads or workers', async () => {
    assert.equal(await page.locator('.scene-fallback').count(), 0)
    assert.equal(splatResponses.size, 0)
    assert.equal(await page.getByRole('button', { name: 'Uploaded models', exact: true }).count(), 0)
    await renderedCanvasSignature()
    await assertNoWorkers('initial assembly')
    await capturePage('assembly-desktop.png')
  })
  await check('Pause and resume preserve production counter', async () => {
    await page.locator('.heading-actions').getByRole('button', { name: 'Pause line', exact: true }).click()
    await waitText('.metric-status', 'Line paused')
    const produced = await page.locator('.metric-card').nth(1).locator('.metric-value').textContent()
    await page.waitForTimeout(2800)
    assert.equal(await page.locator('.metric-card').nth(1).locator('.metric-value').textContent(), produced)
    await page.locator('.heading-actions').getByRole('button', { name: 'Resume line', exact: true }).click()
    await waitText('.metric-status', 'Running normally')
  })
  await check('Overload requires fault clearance and approved restart', async () => {
    await page.getByRole('button', { name: 'Simulate overload', exact: true }).click()
    await waitText('.metric-status', 'Investigating')
    await page.locator('.heading-actions').getByRole('button', { name: 'Clear simulated fault', exact: true }).waitFor({ timeout: 20000 })
    await waitText('.metric-status', 'Fault detected')
    assert.equal(await page.getByRole('button', { name: 'Resume line', exact: true }).count(), 0)
    await page.locator('.heading-actions').getByRole('button', { name: 'Clear simulated fault', exact: true }).click()
    await waitText('.metric-status', 'Ready to restart')
    const produced = await page.locator('.metric-card').nth(1).locator('.metric-value').textContent()
    await page.waitForTimeout(1500)
    assert.equal(await page.locator('.metric-card').nth(1).locator('.metric-value').textContent(), produced)
    await page.locator('.heading-actions').getByRole('button', { name: 'Approve restart', exact: true }).click()
    await waitText('.metric-status', 'Running normally')
  })
  await check('Each station opens matching telemetry', async () => {
    for (const name of ['Quality inspection', 'Sorting & packaging', 'Motor & conveyor']) {
      await page.locator('.station-strip').getByRole('button', { name: new RegExp(name) }).click()
      assert.equal(await page.locator('.machine-panel h3').textContent(), name)
    }
  })
  await check('Camera controls, labels, and expanded view operate', async () => {
    await page.getByRole('button', { name: 'Top view', exact: true }).click()
    assert.match(await page.getByRole('button', { name: 'Top view', exact: true }).getAttribute('class'), /selected/)
    await page.getByRole('button', { name: 'Reset camera', exact: true }).click()
    assert.match(await page.getByRole('button', { name: 'Perspective', exact: true }).getAttribute('class'), /selected/)
    await page.getByRole('button', { name: 'Hide station labels', exact: true }).click()
    await page.getByRole('button', { name: 'Show station labels', exact: true }).waitFor()
    await page.getByRole('button', { name: 'Show station labels', exact: true }).click()
    await page.getByRole('button', { name: 'Expand 3D view', exact: true }).click()
    assert.equal(await page.locator('.twin-panel.expanded').count(), 1)
    await page.getByRole('button', { name: 'Exit expanded view', exact: true }).click()
    assert.equal(await page.locator('.twin-panel.expanded').count(), 0)
  })
  await check('Preferences update speed', async () => {
    await page.getByRole('button', { name: 'Preferences', exact: true }).click()
    await page.getByRole('dialog').waitFor()
    await page.getByRole('combobox', { name: 'Simulation speed' }).selectOption('2')
    assert.equal(await page.getByRole('combobox', { name: 'Simulation speed' }).inputValue(), '2')
    await page.getByRole('button', { name: 'Close dialog', exact: true }).click()
  })
  await check('Reports retain sequence and export valid JSON', async () => {
    await page.locator('nav').getByRole('button', { name: 'Incident reports', exact: true }).click()
    await page.getByRole('heading', { name: 'Incident reports', exact: true }).waitFor()
    const text = await page.locator('.report-table').textContent()
    for (const entry of ['Motor overload detected', 'All stations paused', 'Motor fault cleared', 'Recovery approved']) assert.ok(text.includes(entry), `Missing ${entry}`)
    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export report', exact: true }).click()
    const download = await downloadPromise
    assert.equal(download.suggestedFilename(), 'factorymind-simulation-report.json')
    const report = JSON.parse(await readFile(await download.path(), 'utf8'))
    assert.equal(report.project, 'FactoryMind')
    assert.equal(report.virtualMachines.length, 3)
    assert.match(report.mode, /simulation/)
    assert.ok(report.activity.some(event => event.title.includes('Recovery approved')))
    await page.locator('nav').getByRole('button', { name: 'Overview', exact: true }).click()
    await waitForModels()
  })
  await check('Session reset and paused navigation preserve the expected state', async () => {
    await page.getByRole('button', { name: 'Preferences', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Reset', exact: true }).click()
    await waitText('.metric-status', 'Running normally')
    assert.match(await page.locator('.metric-card').nth(1).locator('.metric-value').textContent(), /1,248/)
    await page.locator('.heading-actions').getByRole('button', { name: 'Pause line', exact: true }).click()
    await waitText('.metric-status', 'Line paused')
    const produced = await page.locator('.metric-card').nth(1).locator('.metric-value').textContent()
    await page.locator('nav').getByRole('button', { name: 'Incident reports', exact: true }).click()
    await page.getByRole('heading', { name: 'Incident reports', exact: true }).waitFor()
    const events = await page.locator('.report-table').textContent()
    assert.ok(!events.includes('Motor overload detected'), 'Reset retained the previous incident')
    await page.waitForTimeout(1500)
    await page.locator('nav').getByRole('button', { name: 'Overview', exact: true }).click()
    await waitForModels()
    await waitText('.metric-status', 'Line paused')
    assert.equal(await page.locator('.metric-card').nth(1).locator('.metric-value').textContent(), produced)
    await page.locator('.heading-actions').getByRole('button', { name: 'Resume line', exact: true }).click()
    await waitText('.metric-status', 'Running normally')
  })
  await check('All 15 redesigned components render individually', async () => {
    assert.equal(await page.getByRole('navigation').getByRole('button', { name: '3D assets', exact: true }).count(), 0)
    await openComponentLibrary()
    await page.getByRole('heading', { name: 'Component library', exact: true }).waitFor()
    assert.equal(await page.locator('.asset-list button').count(), 15)
    assert.equal(await page.getByRole('button', { name: 'Auto rotate', exact: true }).getAttribute('aria-pressed'), 'false')
    for (let index = 0; index < 15; index++) {
      const option = page.locator('.asset-list button').nth(index)
      const name = await option.locator('strong').textContent()
      await option.click()
      await waitForModels(index)
      assert.equal(await option.getAttribute('aria-pressed'), 'true')
      assert.equal(await page.locator('.asset-description h2').textContent(), name)
      assert.equal(await page.locator('.scene-fallback').count(), 0)
      const signature = await renderedCanvasSignature()
      componentCaptures.push({ index, name, ...signature })
      await page.locator('.asset-canvas').screenshot({ path: fileURLToPath(new URL(`components/object_${index}.png`, outputDir)) })
    }
    assert.equal(new Set(componentCaptures.map(capture => capture.hash)).size, 15, 'Some component renders are identical')
    await assertNoWorkers('after all 15 component previews')
    await capturePage('library-desktop.png')
  })
  await check('Component motion animates and holds while paused', async () => {
    await openComponentLibrary()
    await page.locator('.asset-list button').nth(2).click()
    await waitForModels(2)
    const stationaryMotor = await captureCanvas('motor-stationary.png')
    await page.getByRole('button', { name: 'Play motion', exact: true }).click()
    assert.equal(await page.getByRole('button', { name: 'Pause motion', exact: true }).getAttribute('aria-pressed'), 'true')
    await page.waitForTimeout(700)
    const movingMotor = await captureCanvas('motor-playing.png')
    const playDifference = await pixelDifference(stationaryMotor, movingMotor)
    motionComparisons.push({ state: 'playing', ...playDifference })
    assert.ok(playDifference.substantial > 5, `Playing motion did not animate the motor: ${JSON.stringify(playDifference)}`)
    await page.getByRole('button', { name: 'Pause motion', exact: true }).click()
    assert.equal(await page.getByRole('button', { name: 'Play motion', exact: true }).getAttribute('aria-pressed'), 'false')
    await waitForModels(2)
    // The WebGL React root commits separately from the outer Play/Pause button.
    // Allow four additional frames before measuring a sustained 700 ms pause.
    await settleFrames(4)
    const pausedMotor = await captureCanvas('motor-paused-before.png')
    await page.waitForTimeout(700)
    const stillPausedMotor = await captureCanvas('motor-paused-after.png')
    const pauseDifference = await pixelDifference(pausedMotor, stillPausedMotor)
    motionComparisons.push({ state: 'paused', ...pauseDifference })
    assert.equal(pauseDifference.changed, 0, `Paused motor pixels changed: ${JSON.stringify(pauseDifference)}`)
  })
  await check('Component orbit, automatic rotation, and reset controls work', async () => {
    await openComponentLibrary()
    await page.locator('.asset-list button').nth(2).click()
    await waitForModels(2)
    const rotation = page.getByRole('button', { name: 'Auto rotate', exact: true })
    await rotation.click()
    assert.equal(await rotation.getAttribute('aria-pressed'), 'true')
    await rotation.click()
    assert.equal(await rotation.getAttribute('aria-pressed'), 'false')
    await page.getByRole('button', { name: 'Reset component camera', exact: true }).click()
    await waitForModels(2)
    const before = await renderedCanvasSignature()
    const box = await page.locator('canvas').boundingBox()
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.67, box.y + box.height * 0.56, { steps: 12 })
    await page.mouse.up()
    const after = await renderedCanvasSignature()
    assert.notEqual(before.hash, after.hash, 'Orbit drag did not change the component view')
    await page.getByRole('button', { name: 'Reset component camera', exact: true }).click()
    await page.getByRole('button', { name: 'View assembled line', exact: true }).click()
    await waitForModels()
    await page.locator('nav').getByRole('button', { name: 'Overview', exact: true }).click()
    await waitForModels()
    await assertNoWorkers('returned to assembly')
  })
  await check('Desktop layout has no horizontal overflow', async () => {
    await page.locator('nav').getByRole('button', { name: 'Overview', exact: true }).click()
    await page.setViewportSize({ width: 1440, height: 1100 })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
    await waitForModels()
    await capturePage('desktop.png')
  })
  await check('Reference-size production line capture', async () => {
    await page.locator('nav').getByRole('button', { name: 'Overview', exact: true }).click()
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.getByRole('button', { name: 'Reset camera', exact: true }).click()
    await waitForModels()
    await page.locator('.scene-wrap').screenshot({ path: fileURLToPath(new URL('assembly-reference.png', outputDir)) })
  })
  await check('Mobile layout and controls remain usable', async () => {
    await page.locator('nav').getByRole('button', { name: 'Overview', exact: true }).click()
    await page.setViewportSize({ width: 390, height: 844 })
    await page.waitForTimeout(1000)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Horizontal overflow at 390px')
    await page.locator('.heading-actions').getByRole('button', { name: 'Pause line', exact: true }).click()
    await waitText('.metric-status', 'Line paused')
    await page.locator('.heading-actions').getByRole('button', { name: 'Resume line', exact: true }).click()
    await page.getByRole('button', { name: 'Preview preferences', exact: true }).click()
    await page.getByRole('dialog').waitFor()
    await page.getByRole('button', { name: 'Close dialog', exact: true }).click()
    await waitForModels()
    await capturePage('mobile.png')
  })
  await check('Mobile component library remains usable', async () => {
    await openComponentLibrary()
    await page.locator('.asset-list button').nth(2).click()
    await waitForModels(2)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Library overflow at 390px')
    await capturePage('library-mobile.png')
  })
  await check('No splat requests, retained workers, or browser errors', async () => {
    assert.equal(splatResponses.size, 0)
    await assertNoWorkers('final')
    assert.deepEqual(pageErrors, [])
    assert.deepEqual(consoleErrors, [])
  })
} finally {
  await browser.close()
}
const report = { results, pageErrors, consoleErrors: [...new Set(consoleErrors)], splatResponses: Object.fromEntries(splatResponses), workerCounts, componentCaptures, motionComparisons, renderer: 'Headless Chromium with software WebGL; not a device GPU performance benchmark' }
await writeFile(new URL('browser-results.json', outputDir), JSON.stringify(report, null, 2))
console.log(JSON.stringify(report, null, 2))
if (results.some(result => result.passed === false)) process.exitCode = 1
