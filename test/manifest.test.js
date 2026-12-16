import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const packageFile = new URL('../package.json', import.meta.url)
const patchFile = new URL('../cordis.patch.yml', import.meta.url)
const iconFile = new URL('../icon.svg', import.meta.url)

test('the manifest declares the Host bundle and Web client surfaces', async () => {
  const manifest = JSON.parse(await readFile(packageFile, 'utf8'))
  assert.equal(manifest.name, 'dsh-plugin-reply-language')
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
  for (const target of [
    '.',
    './client',
    './locale/*.json',
    './icon',
  ]) {
    assert.equal(typeof manifest.exports[target], 'string', target)
  }
  for (const file of [
    'dist',
    'cordis.patch.yml',
    'locale/*.json',
    'icon.svg',
    'README.md',
    'LICENSE',
  ]) {
    assert.ok(manifest.files.includes(file), file)
  }
  assert.equal(manifest.dsh.client.platform, 'web')
  assert.equal(manifest.engines.dsh, '^0.3.0-rc.3')
})

test('the bundle patch inserts one uniquely named Host row', async () => {
  const patch = await readFile(patchFile, 'utf8')
  assert.match(patch, /- id: reply-language/)
  assert.match(patch, /name: dsh-plugin-reply-language/)
  assert.match(patch, /defaultLanguage: ''/)
  assert.match(patch, /includeSubagents: true/)
})

test('English and Chinese plugin details exist without a detail-image declaration', async () => {
  for (const language of ['en', 'zh']) {
    const locale = JSON.parse(await readFile(new URL(`../locale/${language}.json`, import.meta.url), 'utf8'))
    assert.ok(locale.meta.title.length > 0)
    assert.ok(locale.meta.description.includes('Reply language') || locale.meta.description.includes('回复语言'))
    assert.equal(locale.meta.detail, undefined)
  }
})

test('the original icon is a compact 36-unit SVG', async () => {
  const icon = await readFile(iconFile, 'utf8')
  assert.match(icon, /width="36" height="36" viewBox="0 0 36 36"/)
  assert.doesNotMatch(icon, /<script|<foreignObject|<style/i)
  const size = Buffer.byteLength(icon)
  assert.ok(size < 256 * 1024)
})
