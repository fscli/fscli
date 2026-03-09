import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const packageJsonUrl = new URL('../../package.json', import.meta.url)
const readmeUrl = new URL('../../README.md', import.meta.url)
const indexUrl = new URL('../../index.html', import.meta.url)

test('package metadata describes a publishable CLI package', async () => {
  const packageJson = JSON.parse(await readFile(packageJsonUrl, 'utf8'))

  assert.equal(packageJson.name, '@fscli/fscli')
  assert.match(packageJson.description, /node fs/i)
  assert.deepEqual(packageJson.bin, { fscli: './cli/index.js' })
  assert.equal(
    packageJson.repository.url,
    'git+https://github.com/fscli/fscli.git'
  )
  assert.equal(packageJson.bugs.url, 'https://github.com/fscli/fscli/issues')
  assert.equal(packageJson.homepage, 'https://fscli.github.io/fscli')
  assert.ok(packageJson.files.includes('cli'))
  assert.equal(
    packageJson.scripts.test,
    'c8 --reporter=text --reporter=lcov node --test'
  )
})

test('README documents install modes and real CLI examples', async () => {
  const readme = await readFile(readmeUrl, 'utf8')

  assert.match(readme, /^# fscli/m)
  assert.match(readme, /npm install -g @fscli\/fscli/)
  assert.match(readme, /fscli --help/)
  assert.match(readme, /fscli --version/)
  assert.match(readme, /npx fscli readFile/)
  assert.match(readme, /bunx fscli readFile/)
  assert.match(readme, /fscli rmdir -P \.\/path\/here/)
  assert.match(
    readme,
    /Different Node or Bun versions and different runtimes can/
  )
  assert.match(readme, /Command Reference/)
  assert.match(readme, /GitHub: <https:\/\/github\.com\/fscli\/fscli>/)
  assert.match(
    readme,
    /npm: <https:\/\/www\.npmjs\.com\/package\/@fscli\/fscli>/
  )
})

test('index.html includes package metadata and distribution links', async () => {
  const html = await readFile(indexUrl, 'utf8')

  assert.match(html, /<title>fscli \| Node fs for your terminal<\/title>/)
  assert.match(html, /"@type": "SoftwareApplication"/)
  assert.match(html, /https:\/\/github\.com\/fscli\/fscli/)
  assert.match(html, /https:\/\/www\.npmjs\.com\/package\/@fscli\/fscli/)
  assert.match(html, /fscli --help/)
  assert.match(html, /fscli --version/)
  assert.match(html, /Different versions and runtimes can vary\./)
  assert.match(html, /Current command surface/)
})
