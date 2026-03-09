#!/usr/bin/env node

import * as fs from 'fs/promises'
import { parseArgs } from 'util'

const commandMap = fs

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
    paramNames.map((name) => [
      name,
      {
        type: 'string',
        short: makeShort(name, used),
      },
    ])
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

const bootstrap = parseArgs({
  args: process.argv.slice(2),
  options: {},
  allowPositionals: true,
  strict: false,
})

const [command] = bootstrap.positionals

if (!command) {
  console.error('Missing command')
  process.exit(1)
}

const fn = commandMap[command]

if (typeof fn !== 'function') {
  console.error(`Unknown command: ${command}`)
  process.exit(1)
}

const paramNames = getParamNames(fn)

if (paramNames.length === 0 && fn.length > 0) {
  console.error(`Could not infer argument names for "${command}"`)
  process.exit(1)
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
