import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const modelRoot = new URL('../public/models/', import.meta.url)
const manifest = JSON.parse(await readFile(new URL('models.json', modelRoot), 'utf8'))
test('all 15 uploaded components have valid complete browser assets', async () => {
  assert.equal(manifest.models.length, 15)
  assert.equal(new Set(manifest.models.map(m => m.index)).size, 15)
  let count = 0
  for (const model of manifest.models) {
    const data = await readFile(new URL(`object_${model.index}.splat`, modelRoot))
    assert.equal(data.length, model.bytes)
    assert.equal(data.length, model.splatCount * 32)
    assert.match(model.sourceSha256, /^[a-f0-9]{64}$/)
    for (let offset = 0; offset < data.length; offset += 32) {
      for (let component = 0; component < 6; component++) {
        const value = data.readFloatLE(offset + component * 4)
        assert.ok(Number.isFinite(value), `${model.id} invalid splat transform`)
        if (component >= 3) assert.ok(value > 0, `${model.id} nonpositive scale`)
      }
    }
    count += model.splatCount
  }
  assert.equal(count, manifest.totalSplats)
})
