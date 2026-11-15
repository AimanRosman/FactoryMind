import assert from 'node:assert/strict'
import { readFile, mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'

const baseURL = process.env.PREVIEW_URL || 'http://127.0.0.1:3000'
const outputDir = new URL('../test-results/', import.meta.url)
await mkdir(outputDir, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
  headless: true,
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'],
})
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, async () => { await browser.close(); process.exit(130) })
const context = await browser.newContext({ viewport: { width: 1440, height: 1100 }, acceptDownloads: true })
const page = await context.newPage()
const pageErrors = []
const consoleErrors = []
const splatResponses = new Map()
const results = []
let currentCheck = 'initial load'
page.on('pageerror', error => pageErrors.push({ check: currentCheck, message: error.message, stack: error.stack }))
page.on('response', response => { if (new URL(response.url()).pathname.endsWith('.splat')) splatResponses.set(new URL(response.url()).pathname, response.status()) })
page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
page.setDefaultTimeout(30000)
async function check(name, task) {
  currentCheck = name
  try { await task(); results.push({ name, passed: true }); console.log(`PASS ${name}`) }
  catch (error) { results.push({ name, passed: false, error: error.message }); console.error(`FAIL ${name}: ${error.message}`) }
}
async function waitForModels() {
  await page.locator('[data-models-ready="true"]').waitFor({ timeout: 90000 })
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
  await check('Uploaded Gaussian models load successfully', async () => {
    await page.waitForFunction(() => !document.querySelector('.scene-fallback'))
    if (splatResponses.size < 15) await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => { page.off('response', loaded); reject(new Error(`Only ${splatResponses.size}/15 splat files fetched`)) }, 60000)
      function loaded() { if (splatResponses.size >= 15) { clearTimeout(timeout); page.off('response', loaded); resolve() } }
      page.on('response', loaded)
    })
    assert.ok(splatResponses.size >= 15, `Only ${splatResponses.size}/15 splat files fetched`)
    assert.ok([...splatResponses.values()].every(status => status === 200 || status === 304))
    await waitForModels()
    await page.screenshot({ path: new URL('uploaded-assembly.png', outputDir).pathname, fullPage: true })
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
  await check('Model library lists 15 uploads and inspects first and last', async () => {
    await page.locator('nav').getByRole('button', { name: '3D assets', exact: true }).click()
    await page.getByRole('heading', { name: 'Component library', exact: true }).waitFor()
    assert.equal(await page.locator('.asset-list button').count(), 15)
    await page.locator('.asset-list button').nth(0).click()
    assert.equal(await page.locator('.asset-description h2').textContent(), 'Conveyor belt')
    await waitForModels()
    await page.locator('.asset-list button').nth(14).click()
    assert.equal(await page.locator('.asset-description h2').textContent(), 'Rejected bin')
    await waitForModels()
    await page.getByRole('button', { name: 'Reset component camera', exact: true }).click()
    await page.getByRole('button', { name: 'Auto rotate', exact: true }).click()
    await waitForModels()
    await page.screenshot({ path: new URL('model-library.png', outputDir).pathname, fullPage: true })
    await page.getByRole('button', { name: 'View assembled line', exact: true }).click()
    await waitForModels()
    await page.getByRole('button', { name: 'Schematic', exact: true }).click()
    await page.locator('canvas').waitFor()
    assert.match(await page.getByRole('button', { name: 'Schematic', exact: true }).getAttribute('class'), /active/)
    await page.getByRole('button', { name: 'Uploaded models', exact: true }).click()
    await waitForModels()
    await page.locator('nav').getByRole('button', { name: 'Overview', exact: true }).click()
    await waitForModels()
  })
  await check('Desktop layout has no horizontal overflow', async () => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
    await waitForModels()
    await page.screenshot({ path: new URL('desktop-smoke.png', outputDir).pathname, fullPage: true })
  })
  await check('Mobile layout and controls remain usable', async () => {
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
    await page.screenshot({ path: new URL('mobile-smoke.png', outputDir).pathname, fullPage: true })
  })
  await check('No uncaught browser exceptions', async () => assert.deepEqual(pageErrors, []))
} finally {
  await browser.close()
}
console.log(JSON.stringify({ results, pageErrors, consoleErrors: [...new Set(consoleErrors)], splatResponses: Object.fromEntries(splatResponses) }, null, 2))
if (results.some(result => !result.passed)) process.exitCode = 1
