import assert from 'node:assert/strict'
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const packageJsonUrl = new URL('../../package.json', import.meta.url)
const repoRoot = fileURLToPath(new URL('../../', import.meta.url))
const cliPath = fileURLToPath(new URL('../../cli/index.js', import.meta.url))
const npmCliPath = process.env.npm_execpath
const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const bunCommand = 'bun'

function runProcess(command, args, cwd, options = {}) {
  const { encoding = 'utf8' } = options

  return spawnSync(command, args, {
    cwd,
    encoding,
    windowsHide: true,
  })
}

function runCli(args, cwd, options = {}) {
  const { nodeArgs = [], encoding = 'utf8' } = options

  return runProcess(process.execPath, [...nodeArgs, cliPath, ...args], cwd, {
    encoding,
  })
}

function runNpm(args, cwd, options = {}) {
  if (npmCliPath) {
    return runProcess(process.execPath, [npmCliPath, ...args], cwd, options)
  }

  return runProcess(npmCommand, args, cwd, options)
}

function runBunx(args, cwd, options = {}) {
  return runProcess(bunCommand, ['x', ...args], cwd, options)
}

function dataImport(source) {
  return `data:text/javascript,${encodeURIComponent(source)}`
}

async function pathExists(path) {
  try {
    await access(path, constants.F_OK)
    return true
  } catch {
    return false
  }
}

test('prints help when no command is provided', () => {
  const result = runCli([], process.cwd())

  assert.equal(result.status, 0)
  assert.match(result.stdout, /Usage:/)
  assert.match(result.stdout, /fscli --help/)
  assert.match(result.stdout, /fscli --version/)
  assert.match(result.stdout, /Commands:/)
  assert.match(result.stdout, /readFile <path> <options>/)
})

test('prints help for help flags', () => {
  const longResult = runCli(['--help'], process.cwd())

  assert.equal(longResult.status, 0)
  assert.match(longResult.stdout, /Usage:/)
  assert.match(longResult.stdout, /fscli --help/)

  const shortResult = runCli(['-h'], process.cwd())

  assert.equal(shortResult.status, 0)
  assert.match(shortResult.stdout, /Usage:/)
  assert.match(shortResult.stdout, /fscli --help/)
})

test('prints help for the help command', () => {
  const result = runCli(['help'], process.cwd())

  assert.equal(result.status, 0)
  assert.match(result.stdout, /Usage:/)
  assert.match(result.stdout, /fscli --help/)
  assert.match(result.stdout, /fscli --version/)
  assert.match(result.stdout, /writeFile <path> <data> <options>/)
})

test('prints the package version for version flags', async () => {
  const packageJson = JSON.parse(await readFile(packageJsonUrl, 'utf8'))

  const longResult = runCli(['--version'], process.cwd())
  assert.equal(longResult.status, 0)
  assert.equal(longResult.stdout, `${packageJson.version}\n`)

  const shortResult = runCli(['-v'], process.cwd())
  assert.equal(shortResult.status, 0)
  assert.equal(shortResult.stdout, `${packageJson.version}\n`)
})

test('prints help for commands without inferred parameters', () => {
  const preload = dataImport(`
    const original = Function.prototype.toString
    Function.prototype.toString = function () {
      if (this.name === 'readFile') {
        return 'async function readFile() {}'
      }
      return original.call(this)
    }
  `)

  const result = runCli(['help'], process.cwd(), {
    nodeArgs: ['--import', preload],
  })

  assert.equal(result.status, 0)
  assert.match(result.stdout, /\n  readFile\n/)
})

test('prints an error and help for unknown commands', () => {
  const result = runCli(['definitelyNotARealCommand'], process.cwd())

  assert.equal(result.status, 1)
  assert.match(result.stderr, /Unknown command: definitelyNotARealCommand/)
  assert.match(result.stderr, /Usage:/)
  assert.match(result.stderr, /Commands:/)
})

test('writes and reads a file with positional arguments', async (t) => {
  const sandbox = await mkdtemp(join(tmpdir(), 'fscli-int-'))
  t.after(() => rm(sandbox, { recursive: true, force: true }))

  const filePath = join(sandbox, 'note.txt')

  const writeResult = runCli(
    ['writeFile', filePath, 'hello from fscli', '{"encoding":"utf8"}'],
    sandbox
  )

  assert.equal(writeResult.status, 0, writeResult.stderr)

  const readResult = runCli(
    ['readFile', filePath, '{"encoding":"utf8"}'],
    sandbox
  )

  assert.equal(readResult.status, 0, readResult.stderr)
  assert.equal(readResult.stdout, 'hello from fscli\n')
})

test('supports named flags for directory creation and removal', async (t) => {
  const sandbox = await mkdtemp(join(tmpdir(), 'fscli-int-'))
  t.after(() => rm(sandbox, { recursive: true, force: true }))

  const directoryPath = join(sandbox, 'nested')

  const mkdirResult = runCli(['mkdir', '--path', directoryPath], sandbox)
  assert.equal(mkdirResult.status, 0, mkdirResult.stderr)
  assert.equal(await pathExists(directoryPath), true)

  const rmdirResult = runCli(['rmdir', '-P', directoryPath], sandbox)
  assert.equal(rmdirResult.status, 0, rmdirResult.stderr)
  assert.equal(await pathExists(directoryPath), false)
})

test('prints list-like results for readdir output', async (t) => {
  const sandbox = await mkdtemp(join(tmpdir(), 'fscli-int-'))
  t.after(() => rm(sandbox, { recursive: true, force: true }))

  await writeFile(join(sandbox, 'alpha.txt'), 'a')
  await writeFile(join(sandbox, 'beta.txt'), 'b')

  const result = runCli(['readdir', sandbox], sandbox)

  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /alpha\.txt/)
  assert.match(result.stdout, /beta\.txt/)
})

test('writes raw bytes when the command returns a Uint8Array', async (t) => {
  const sandbox = await mkdtemp(join(tmpdir(), 'fscli-int-'))
  t.after(() => rm(sandbox, { recursive: true, force: true }))

  const filePath = join(sandbox, 'bytes.bin')
  const bytes = Buffer.from([0, 1, 2, 255])
  await writeFile(filePath, bytes)

  const result = runCli(['readFile', filePath], sandbox, { encoding: 'buffer' })

  assert.equal(result.status, 0, result.stderr.toString())
  assert.deepEqual(result.stdout, bytes)
})

test('does not add an extra newline to string results that already end with one', async (t) => {
  const sandbox = await mkdtemp(join(tmpdir(), 'fscli-int-'))
  t.after(() => rm(sandbox, { recursive: true, force: true }))

  const filePath = join(sandbox, 'line.txt')
  await writeFile(filePath, 'already done\n')

  const result = runCli(['readFile', filePath, '{"encoding":"utf8"}'], sandbox)

  assert.equal(result.status, 0, result.stderr)
  assert.equal(result.stdout, 'already done\n')
})

test('falls back to the original string when JSON parsing fails', async (t) => {
  const sandbox = await mkdtemp(join(tmpdir(), 'fscli-int-'))
  t.after(() => rm(sandbox, { recursive: true, force: true }))

  const filePath = join(sandbox, 'broken-json.txt')

  const writeResult = runCli(
    ['writeFile', filePath, '{not-valid-json}', '{"encoding":"utf8"}'],
    sandbox
  )

  assert.equal(writeResult.status, 0, writeResult.stderr)

  const readResult = runCli(
    ['readFile', filePath, '{"encoding":"utf8"}'],
    sandbox
  )

  assert.equal(readResult.status, 0, readResult.stderr)
  assert.equal(readResult.stdout, '{not-valid-json}\n')
})

test('decodes quoted JSON strings before invoking node fs', async (t) => {
  const sandbox = await mkdtemp(join(tmpdir(), 'fscli-int-'))
  t.after(() => rm(sandbox, { recursive: true, force: true }))

  const filePath = join(sandbox, 'quoted.txt')

  const writeResult = runCli(
    ['writeFile', filePath, '"quoted value"', '{"encoding":"utf8"}'],
    sandbox
  )

  assert.equal(writeResult.status, 0, writeResult.stderr)

  const readResult = runCli(
    ['readFile', filePath, '{"encoding":"utf8"}'],
    sandbox
  )

  assert.equal(readResult.status, 0, readResult.stderr)
  assert.equal(readResult.stdout, 'quoted value\n')
})

test('handles generated short flags when parameter initials collide', async (t) => {
  const sandbox = await mkdtemp(join(tmpdir(), 'fscli-int-'))
  t.after(() => rm(sandbox, { recursive: true, force: true }))

  const filePath = join(sandbox, 'collision.txt')
  await writeFile(filePath, 'collision ok')

  const preload = dataImport(`
    const original = Function.prototype.toString
    Function.prototype.toString = function () {
      if (this.name === 'readFile') {
        return 'async function readFile(path, pattern) {}'
      }
      return original.call(this)
    }
  `)

  const result = runCli(
    ['readFile', '--path', filePath, '--pattern', '{"encoding":"utf8"}'],
    sandbox,
    { nodeArgs: ['--import', preload] }
  )

  assert.equal(result.status, 0, result.stderr)
  assert.equal(result.stdout, 'collision ok\n')
})

test('supports parameter names without inferred short flags', async (t) => {
  const sandbox = await mkdtemp(join(tmpdir(), 'fscli-int-'))
  t.after(() => rm(sandbox, { recursive: true, force: true }))

  const filePath = join(sandbox, 'long-only.txt')
  await writeFile(filePath, 'long only')

  const preload = dataImport(`
    const original = Function.prototype.toString
    Function.prototype.toString = function () {
      if (this.name === 'readFile') {
        return 'async function readFile(_, options) {}'
      }
      return original.call(this)
    }
  `)

  const result = runCli(
    ['readFile', filePath, '{"encoding":"utf8"}'],
    sandbox,
    { nodeArgs: ['--import', preload] }
  )

  assert.equal(result.status, 0, result.stderr)
  assert.equal(result.stdout, 'long only\n')
})

test('fails when argument names cannot be inferred from the function source', () => {
  const preload = dataImport(`
    const original = Function.prototype.toString
    Function.prototype.toString = function () {
      if (this.name === 'readFile') {
        return 'function readFile'
      }
      return original.call(this)
    }
  `)

  const result = runCli(['readFile', './package.json'], process.cwd(), {
    nodeArgs: ['--import', preload],
  })

  assert.equal(result.status, 1)
  assert.match(result.stderr, /Could not infer argument names for "readFile"/)
})

test('passes through null values returned by parseArgs', () => {
  const preload = dataImport(`
    import util from 'node:util'
    import { syncBuiltinESMExports } from 'node:module'

    const original = util.parseArgs
    let calls = 0

    util.parseArgs = function (...args) {
      calls += 1

      if (calls === 2) {
        return {
          values: { path: null },
          positionals: [],
        }
      }

      return original.apply(this, args)
    }

    syncBuiltinESMExports()
  `)

  const result = runCli(['readFile'], process.cwd(), {
    nodeArgs: ['--import', preload],
  })

  assert.equal(result.status, 1)
  assert.match(result.stderr, /Received null/)
})

test('prints upstream file system errors without a stack trace', () => {
  const result = runCli(
    ['readFile', './definitely-missing-file.txt'],
    process.cwd()
  )

  assert.equal(result.status, 1)
  assert.match(result.stderr, /ENOENT/)
  assert.doesNotMatch(result.stderr, /\n\s+at\s/)
})

test('prints non-error failures through the top-level catch', () => {
  const preload = dataImport(`
    import util from 'node:util'
    import { syncBuiltinESMExports } from 'node:module'

    util.parseArgs = function () {
      throw 'plain failure'
    }

    syncBuiltinESMExports()
  `)

  const result = runCli([], process.cwd(), {
    nodeArgs: ['--import', preload],
  })

  assert.equal(result.status, 1)
  assert.match(result.stderr, /plain failure/)
})

test('decodes primitive literals before invoking node fs', async (t) => {
  const sandbox = await mkdtemp(join(tmpdir(), 'fscli-int-'))
  t.after(() => rm(sandbox, { recursive: true, force: true }))

  const filePath = join(sandbox, 'truncate.txt')
  await writeFile(filePath, '1234')

  const numberResult = runCli(['truncate', filePath, '1'], sandbox)
  assert.equal(numberResult.status, 0, numberResult.stderr)
  assert.equal(await readFile(filePath, 'utf8'), '1')

  const truePath = join(sandbox, 'bool-true')
  const trueResult = runCli(['mkdir', truePath, 'true'], sandbox)
  assert.equal(trueResult.status, 0, trueResult.stderr)
  assert.equal(await pathExists(truePath), true)

  const falsePath = join(sandbox, 'bool-false')
  const falseResult = runCli(['mkdir', falsePath, 'false'], sandbox)
  assert.equal(falseResult.status, 0, falseResult.stderr)
  assert.equal(await pathExists(falsePath), true)

  const arrayPath = join(sandbox, 'array-options')
  const arrayResult = runCli(['mkdir', arrayPath, '[1]'], sandbox)
  assert.equal(arrayResult.status, 0, arrayResult.stderr)
  assert.equal(await pathExists(arrayPath), true)
})

test('runs through bunx when fscli is installed in the current project', async (t) => {
  const sandbox = await mkdtemp(join(tmpdir(), 'fscli-bunx-'))
  t.after(() => rm(sandbox, { recursive: true, force: true }))

  const packageJson = JSON.parse(await readFile(packageJsonUrl, 'utf8'))

  await writeFile(
    join(sandbox, 'package.json'),
    JSON.stringify(
      {
        name: 'fscli-bunx-test',
        private: true,
      },
      null,
      2
    )
  )

  const packResult = runNpm(
    ['pack', '--json', '--ignore-scripts', '--pack-destination', sandbox],
    repoRoot
  )

  assert.equal(packResult.status, 0, packResult.stderr)

  const jsonStart = packResult.stdout.indexOf('[')
  const jsonEnd = packResult.stdout.lastIndexOf(']')

  assert.notEqual(jsonStart, -1, packResult.stdout)
  assert.notEqual(jsonEnd, -1, packResult.stdout)

  const [{ filename }] = JSON.parse(
    packResult.stdout.slice(jsonStart, jsonEnd + 1)
  )

  const installResult = runNpm(
    ['install', '--save-dev', `./${filename}`],
    sandbox
  )

  assert.equal(installResult.status, 0, installResult.stderr)

  const versionResult = runBunx(['fscli', '--version'], sandbox)

  assert.equal(versionResult.status, 0, versionResult.stderr)
  assert.equal(versionResult.stdout, `${packageJson.version}\n`)

  const readResult = runBunx(
    ['fscli', 'readFile', './package.json', '{"encoding":"utf8"}'],
    sandbox
  )

  assert.equal(readResult.status, 0, readResult.stderr)
  assert.match(readResult.stdout, /"name": "fscli-bunx-test"/)
})
