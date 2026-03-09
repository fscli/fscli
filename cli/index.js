#!/usr/bin/env node

import * as fs from 'fs/promises'
import { parseArgs } from 'util'

const commandMap = fs
const packageJsonUrl = new URL('../package.json', import.meta.url)

function getParamNames(fn) {
  const source = Function.prototype.toString
    .call(fn)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '')

  const match = source.match(/^[^(]*\(([^)]*)\)/)
  const raw = match?.[1] ?? ''

  return raw
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) =>
      part
        .replace(/^\.{3}/, '')
        .replace(/\s*=.*$/s, '')
        .trim()
    )
}

function makeShort(name, used) {
  for (const char of name) {
    const short = char.toUpperCase()
    if (/^[A-Z]$/.test(short) && !used.has(short)) {
      used.add(short)
      return short
    }
  }
}

function buildOptions(paramNames) {
  const used = new Set()

  return Object.fromEntries(
    paramNames.map((name) => {
      const short = makeShort(name, used)

      return [
        name,
        short === undefined
          ? {
              type: 'string',
            }
          : {
              type: 'string',
              short,
            },
      ]
    })
  )
}

function decode(value) {
  if (value == null) return value
  if (value === 'true') return true
  if (value === 'false') return false
  if (/^-?\d+(\.\d+)?$/.test(value)) return Number(value)

  const first = value[0]
  const last = value[value.length - 1]

  if (
    (first === '{' && last === '}') ||
    (first === '[' && last === ']') ||
    (first === '"' && last === '"')
  ) {
    try {
      return JSON.parse(value)
    } catch {}
  }

  return value
}

function printResult(result) {
  if (result == null) return

  if (typeof result === 'string') {
    process.stdout.write(result.endsWith('\n') ? result : `${result}\n`)
    return
  }

  if (result instanceof Uint8Array) {
    process.stdout.write(result)
    return
  }

  console.log(result)
}

function getCommands() {
  return Object.entries(commandMap)
    .filter(([, fn]) => typeof fn === 'function')
    .sort(([left], [right]) => left.localeCompare(right))
}

function printHelp(stream = process.stdout) {
  const lines = [
    'Usage:',
    '  fscli',
    '  fscli <command> [...args]',
    '  fscli help',
    '  fscli --version',
    '',
    'Arguments can be passed positionally or with generated --name / -X flags.',
    '',
    'Commands:',
    ...getCommands().map(([name, fn]) => {
      const paramNames = getParamNames(fn)
      const signature =
        paramNames.length > 0
          ? ` ${paramNames.map((param) => `<${param}>`).join(' ')}`
          : ''

      return `  ${name}${signature}`
    }),
  ]

  stream.write(`${lines.join('\n')}\n`)
}

async function printVersion(stream = process.stdout) {
  const packageJson = JSON.parse(await fs.readFile(packageJsonUrl, 'utf8'))
  stream.write(`${packageJson.version}\n`)
}

async function main() {
  const rawArgs = process.argv.slice(2)
  const [firstArg] = rawArgs

  if (firstArg === '--version' || firstArg === '-v') {
    await printVersion()
    return 0
  }

  const bootstrap = parseArgs({
    args: rawArgs,
    options: {},
    allowPositionals: true,
    strict: false,
  })

  const [command] = bootstrap.positionals

  if (!command || command === 'help') {
    printHelp()
    return 0
  }

  const fn = commandMap[command]

  if (typeof fn !== 'function') {
    process.stderr.write(`Unknown command: ${command}\n\n`)
    printHelp(process.stderr)
    return 1
  }

  const paramNames = getParamNames(fn)

  if (paramNames.length === 0 && fn.length > 0) {
    console.error(`Could not infer argument names for "${command}"`)
    return 1
  }

  const parsed = parseArgs({
    args: process.argv.slice(3),
    options: buildOptions(paramNames),
    allowPositionals: true,
    strict: false,
  })

  const remainingPositionals = [...parsed.positionals]

  const orderedArgs = paramNames.map((name) => {
    if (parsed.values[name] !== undefined) {
      return decode(parsed.values[name])
    }

    if (remainingPositionals.length > 0) {
      return decode(remainingPositionals.shift())
    }

    return undefined
  })

  const result = await fn(...orderedArgs)
  printResult(result)
  return 0
}

try {
  process.exitCode = await main()
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
}
