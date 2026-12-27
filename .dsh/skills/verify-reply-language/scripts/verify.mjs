#!/usr/bin/env node

import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  closeSync,
  existsSync,
  lstatSync,
  openSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  realpathSync,
  statSync,
} from 'node:fs'
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SELF = fileURLToPath(import.meta.url)
const REPO = path.resolve(path.dirname(SELF), '../../../..')
const ARTIFACT_ROOT = path.join(REPO, '.verify-artifacts', 'reply-language')
const LATEST_FILE = path.join(ARTIFACT_ROOT, 'latest')
const TMP_BASE = (() => {
  try {
    return realpathSync('/tmp')
  } catch {
    return realpathSync(os.tmpdir())
  }
})()

const SCRUB_ENV = [
  'DSH_HOME',
  'DSH_PROFILE',
  'DSH_PROFILE_DIR',
  'DSH_SESSION_ID',
  'DSH_WEB_URL',
]

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
].filter(Boolean)

const delay = ms => new Promise(resolve => setTimeout(resolve, ms))

function fail(message) {
  throw new Error(message)
}

function now() {
  return new Date().toISOString()
}

function makeRunId(prefix) {
  const stamp = new Date().toISOString().replace(/[-:]/gu, '').replace(/\.\d+Z$/u, 'Z')
  return `${prefix}-${stamp}-${Math.random().toString(16).slice(2, 6)}`
}

function assertRunId(runId) {
  if (typeof runId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,90}$/u.test(runId)) {
    fail(`Invalid run id: ${JSON.stringify(runId)}`)
  }
  return runId
}

function runPaths(runId) {
  assertRunId(runId)
  return {
    runtimeRoot: path.join(TMP_BASE, `reply-language-verify-${runId}`),
    evidenceDir: path.join(ARTIFACT_ROOT, runId),
    stateFile: path.join(TMP_BASE, `reply-language-verify-${runId}`, 'state.json'),
  }
}

function parseArgs(argv) {
  const positional = []
  const flags = {}
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index]
    if (!token.startsWith('--')) {
      positional.push(token)
      continue
    }
    const equal = token.indexOf('=')
    if (equal > 0) {
      flags[token.slice(2, equal)] = token.slice(equal + 1)
      continue
    }
    const key = token.slice(2)
    const next = argv[index + 1]
    if (next !== undefined && !next.startsWith('--')) {
      flags[key] = next
      index += 1
    } else {
      flags[key] = true
    }
  }
  return { positional, flags }
}

function flag(value, fallback = undefined) {
  return value === undefined || value === true ? fallback : String(value)
}

function hasFlag(value) {
  return value === true || value === 'true' || value === '1'
}

async function resolveRunId(flags) {
  if (flags.run !== undefined) return assertRunId(flag(flags.run))
  let latest = ''
  try {
    latest = (await readFile(LATEST_FILE, 'utf8')).trim()
  } catch {
    // The error below names the required command.
  }
  if (latest === '') fail('No latest run. Start one with: node .dsh/skills/verify-reply-language/scripts/verify.mjs launch')
  return assertRunId(latest)
}

async function loadState(runId) {
  const { stateFile } = runPaths(runId)
  let raw
  try {
    raw = await readFile(stateFile, 'utf8')
  } catch {
    fail(`No runtime state for run ${runId}. Start a new run with launch.`)
  }
  return JSON.parse(raw)
}

async function writeState(state) {
  await writeFile(runPaths(state.runId).stateFile, `${JSON.stringify(state, null, 2)}\n`)
}

async function writeLatest(runId) {
  await mkdir(ARTIFACT_ROOT, { recursive: true })
  await writeFile(LATEST_FILE, `${runId}\n`)
}

function cleanEnv(extra = {}) {
  const env = { ...process.env, ...extra }
  for (const name of SCRUB_ENV) {
    if (!(name in extra)) delete env[name]
  }
  env.ELECTRON_RUN_AS_NODE = '1'
  return env
}

function resolveLauncher() {
  const node = process.env.DSH_NODE_EXECUTABLE
  const installDir = process.env.DSH_INSTALL_DIR
  if (!node || !installDir) {
    fail('DSH_NODE_EXECUTABLE and DSH_INSTALL_DIR are required. Run this helper in the DSH session shell.')
  }
  return { node, cli: path.join(installDir, 'lib', 'bin.js') }
}

function runLauncher(launcher, args, options = {}) {
  return spawnSync(launcher.node, [launcher.cli, ...args], {
    cwd: REPO,
    env: cleanEnv(options.env ?? {}),
    encoding: 'utf8',
    timeout: options.timeout ?? 30000,
    maxBuffer: 20 * 1024 * 1024,
  })
}

function getDshVersion(launcher) {
  const result = runLauncher(launcher, ['--version'], { timeout: 30000 })
  if (result.status !== 0) {
    fail(`Cannot read the DSH version: ${result.stderr || result.error || 'unknown error'}`)
  }
  return result.stdout.trim()
}

function readPackageJsonSync() {
  return JSON.parse(readFileSync(path.join(REPO, 'package.json'), 'utf8'))
}

function hashBuild() {
  const hashes = {}
  for (const name of ['dist/index.js', 'dist/client.js']) {
    hashes[name] = createHash('sha256')
      .update(readFileSync(path.join(REPO, name)))
      .digest('hex')
  }
  return hashes
}

function sameFileHashes(left, right) {
  return left !== undefined
    && right !== undefined
    && Object.keys(left).length === Object.keys(right).length
    && Object.keys(left).every(key => left[key] === right[key])
}

function findPnpmMjs() {
  const candidates = [
    process.env.DSH_PNPM_MJS,
    process.env.DSH_HOME
      && path.join(process.env.DSH_HOME, 'dsh-runtimes', 'dsh-primary-runtime', 'dependencies', 'pnpm', 'bin', 'pnpm.mjs'),
    os.homedir()
      && path.join(os.homedir(), '.dsh', 'dsh-runtimes', 'dsh-primary-runtime', 'dependencies', 'pnpm', 'bin', 'pnpm.mjs'),
  ].filter(Boolean)
  return candidates.find(candidate => existsSync(candidate)) ?? null
}

async function runRepoCheck(state) {
  await mkdir(state.logsDir, { recursive: true })
  const log = path.join(state.logsDir, 'check.log')
  const pnpm = findPnpmMjs()
  let commands = []
  if (pnpm !== null) {
    commands.push({
      label: 'pnpm run check',
      command: process.execPath,
      args: [pnpm, 'run', 'check'],
    })
    state.checkCommand = `node ${pnpm} run check`
  } else {
    commands = [
      { label: 'build', command: process.execPath, args: ['scripts/build.mjs'] },
      { label: 'tests', command: process.execPath, args: ['--test', ...readdirSync(path.join(REPO, 'test')).filter(name => name.endsWith('.test.js')).map(name => `test/${name}`)] },
      { label: 'syntax host', command: process.execPath, args: ['--check', 'dist/index.js'] },
      { label: 'syntax client', command: process.execPath, args: ['--check', 'dist/client.js'] },
    ]
    state.checkCommand = commands.map(part => `${part.label}: node ${part.args.join(' ')}`).join('; ')
  }

  const sections = []
  for (const part of commands) {
    const result = spawnSync(part.command, part.args, {
      cwd: REPO,
      encoding: 'utf8',
      env: cleanEnv({ DSH_HOME: state.home }),
      timeout: 180000,
      maxBuffer: 50 * 1024 * 1024,
    })
    sections.push(`$ ${part.label}\n${result.stdout ?? ''}${result.stderr ?? ''}`)
    if (result.status !== 0) {
      await writeFile(log, sections.join('\n'))
      fail(`Repository check failed (${part.label}). Read ${log}.\n${(result.stderr || result.stdout || '').slice(-4000)}`)
    }
  }
  await writeFile(log, sections.join('\n'))
  state.checkExitCode = 0
}

function readProfileRowsText(text) {
  const rows = []
  let row = null
  let inConfig = false
  const unquote = (value) => {
    const trimmed = value.trim()
    if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
      try { return JSON.parse(trimmed) } catch { return trimmed.slice(1, -1) }
    }
    if (trimmed.startsWith("'") && trimmed.endsWith("'")) return trimmed.slice(1, -1)
    return trimmed
  }
  for (const line of text.split('\n')) {
    const idMatch = line.match(/^- id:\s*(.+)$/u)
    if (idMatch) {
      if (row !== null) rows.push(row)
      row = { id: unquote(idMatch[1]), name: null, config: {} }
      inConfig = false
      continue
    }
    if (row === null) continue
    if (/^  name:\s*/u.test(line)) {
      row.name = unquote(line.replace(/^  name:\s*/u, ''))
      inConfig = false
      continue
    }
    if (/^  config:\s*$/u.test(line)) {
      inConfig = true
      continue
    }
    if (!inConfig) continue
    const valueMatch = line.match(/^    ([A-Za-z0-9_.-]+):\s*(.*)$/u)
    if (!valueMatch) {
      if (line.length > 0 && !/^\s/u.test(line)) inConfig = false
      continue
    }
    const raw = valueMatch[2]
    let value = unquote(raw)
    if (value === 'true') value = true
    else if (value === 'false') value = false
    else if (value === 'null') value = null
    row.config[valueMatch[1]] = value
  }
  if (row !== null) rows.push(row)
  return rows
}

function settingsFromRows(rows) {
  const plugin = rows.find(row => row.id === 'reply-language')
  const general = rows.find(row => row.id === 'ui-settings-general')
  const locale = rows.find(row => row.id === 'locale')
  const theme = rows.find(row => row.id === 'ui-theme')
  return {
    defaultLanguage: plugin?.config?.defaultLanguage,
    includeSubagents: plugin?.config?.includeSubagents,
    uiLanguage: locale?.config?.preference,
    uiTheme: theme?.config?.preference,
    welcomeNoticeVersion: general?.config?.welcomeNoticeVersion,
  }
}

async function readProfileConfig(state) {
  const patchPath = path.join(state.home, 'profiles', 'web', 'cordis.patch.yml')
  const text = await readFile(patchPath, 'utf8')
  const rows = readProfileRowsText(text)
  return { patchPath, rows, settings: settingsFromRows(rows) }
}

function replayOverride(events) {
  if (!Array.isArray(events)) return null
  const pending = new Map()
  let override = null
  for (const event of events) {
    if (event.type === 'command/run') {
      pending.set(event.commandId, event.args ?? '')
      continue
    }
    if (event.type !== 'command/done') continue
    const args = pending.get(event.commandId)
    pending.delete(event.commandId)
    if (args === undefined || event.kind !== 'success') continue
    const input = args.trim()
    if (input === 'default') {
      override = null
      continue
    }
    if (input === 'automatic') {
      override = { mode: 'automatic' }
      continue
    }
    const match = /^fixed\s+([\s\S]+)$/iu.exec(input)
    const language = match === null ? '' : match[1].trim().replace(/\s+/gu, ' ')
    if (language !== '' && [...language].length <= 80 && !/[\u0000-\u001f\u007f]/u.test(language)) {
      override = { mode: 'fixed', language }
    }
  }
  return override
}

function readStateSafely(file) {
  try { return JSON.parse(readFileSync(file, 'utf8')) } catch { return null }
}

async function findSessions(state) {
  const sessionsRoot = path.join(state.home, 'sessions')
  const cacheRoot = path.join(state.home, 'storages', 'session_projcache', 'sessions')
  const files = []
  const walk = (dir) => {
    let entries
    try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const entry of entries) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.name.endsWith('.jsonl.zstd') || entry.name.endsWith('.jsonl')) files.push(full)
    }
  }
  walk(sessionsRoot)
  files.sort((left, right) => statSync(right).mtimeMs - statSync(left).mtimeMs)
  const cacheFiles = []
  try {
    for (const name of readdirSync(cacheRoot)) {
      if (name.endsWith('.json')) cacheFiles.push(path.join(cacheRoot, name))
    }
  } catch {
    // No session has been stored yet.
  }

  const sessions = []
  for (const file of files) {
    const sessionId = path.basename(path.dirname(file))
    const cacheFile = path.join(cacheRoot, `${sessionId}.json`)
    const cache = readStateSafely(cacheFile)
    const row = cache?.record?.rows?.replyLanguage?.val
    let commandEvents = null
    let commandEvidenceNote = null
    const zstd = spawnSync('zstd', ['-dc', file], {
      encoding: 'utf8',
      timeout: 15000,
      maxBuffer: 30 * 1024 * 1024,
    })
    if (zstd.status === 0) {
      const commandIds = new Set()
      commandEvents = []
      for (const line of zstd.stdout.split('\n')) {
        if (line.trim() === '') continue
        let event
        try { event = JSON.parse(line) } catch { continue }
        if (event.type === 'command/run' && event.data?.name === 'reply-language') {
          commandIds.add(String(event.data.commandId))
          commandEvents.push({
            type: event.type,
            commandId: String(event.data.commandId),
            args: event.data.args,
          })
        } else if (event.type === 'command/done' && commandIds.has(String(event.data?.commandId))) {
          commandEvents.push({
            type: event.type,
            commandId: String(event.data.commandId),
            kind: event.data.kind,
            text: event.data.text,
          })
        }
      }
    } else {
      commandEvidenceNote = 'zstd on PATH is required to read command events'
    }
    sessions.push({
      sessionId,
      file,
      override: commandEvents === null ? (row?.override ?? null) : replayOverride(commandEvents),
      projectionCacheOverride: row?.override ?? null,
      pending: row?.pending ?? [],
      projectionCache: cacheFile,
      commandEvents,
      commandEvidenceNote,
    })
  }
  return sessions
}

async function collectInspect(state) {
  const profile = await readProfileConfig(state)
  const sessions = await findSessions(state)
  return {
    ok: true,
    runId: state.runId,
    profilePatchPath: profile.patchPath,
    profileRows: profile.rows,
    settings: profile.settings,
    sessions,
  }
}

class CdpClient {
  constructor(url) {
    this.url = url
    this.socket = null
    this.nextId = 1
    this.pending = new Map()
  }

  async connect() {
    this.socket = new WebSocket(this.url)
    await new Promise((resolve, reject) => {
      this.socket.addEventListener('open', resolve, { once: true })
      this.socket.addEventListener('error', () => reject(new Error(`CDP connection failed: ${this.url}`)), { once: true })
    })
    this.socket.addEventListener('message', event => {
      let message
      try { message = JSON.parse(event.data) } catch { return }
      if (message.id === undefined) return
      const entry = this.pending.get(message.id)
      if (!entry) return
      clearTimeout(entry.timer)
      this.pending.delete(message.id)
      if (message.error) entry.reject(new Error(JSON.stringify(message.error)))
      else entry.resolve(message.result)
    })
    this.socket.addEventListener('close', () => {
      for (const entry of this.pending.values()) {
        clearTimeout(entry.timer)
        entry.reject(new Error('CDP connection closed'))
      }
      this.pending.clear()
    })
    return this
  }

  send(method, params = {}) {
    if (this.socket === null || this.socket.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error('CDP connection is not open'))
    }
    const id = this.nextId
    this.nextId += 1
    this.socket.send(JSON.stringify({ id, method, params }))
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`CDP command timed out: ${method}`))
      }, 30000)
      this.pending.set(id, { resolve, reject, timer })
    })
  }

  close() {
    try { this.socket?.close() } catch { /* already closed */ }
  }
}

async function fetchJson(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`)
  return response.json()
}

async function connectPage(state, options = {}) {
  const targets = await fetchJson(`http://127.0.0.1:${state.chromePort}/json/list`)
  const target = targets.find(candidate => candidate.id === state.chromeTargetId && candidate.type === 'page')
  if (target === undefined) fail('Chrome page target from state is missing. Run cleanup and launch a new run.')
  const page = await new CdpClient(target.webSocketDebuggerUrl).connect()
  await page.send('Page.enable')
  await page.send('Runtime.enable')
  await page.send('DOM.enable')
  await page.send('Accessibility.enable')
  if (options.setViewport !== false) {
    await page.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    })
  }
  return page
}

async function evaluate(page, expression) {
  const result = await page.send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  })
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text ?? 'Page evaluation failed')
  }
  return result.result.value
}

async function bodyText(page) {
  return await evaluate(page, 'document.body?.innerText ?? ""')
}

async function visibleText(page) {
  return await evaluate(page, `(() => {
    const parts = [document.body?.innerText ?? ''];
    for (const element of document.querySelectorAll('[aria-label]')) {
      const rect = element.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) parts.push(element.getAttribute('aria-label') ?? '');
    }
    return parts.join('\\n');
  })()`)
}

async function waitUntil(fn, options = {}) {
  const timeout = options.timeout ?? 12000
  const interval = options.interval ?? 150
  const started = Date.now()
  let lastError = null
  while (Date.now() - started < timeout) {
    try {
      const value = await fn()
      if (value) return value
    } catch (error) {
      lastError = error
    }
    await delay(interval)
  }
  const suffix = lastError === null ? '' : `: ${lastError.message}`
  fail(`Timed out after ${timeout} ms waiting for ${options.label ?? 'condition'}${suffix}`)
}

async function getAxNodes(page) {
  const tree = await page.send('Accessibility.getFullAXTree')
  return tree.nodes ?? []
}

function axRole(node) {
  return node.role?.value ?? ''
}

function axName(node) {
  return typeof node.name?.value === 'string' ? node.name.value : ''
}

function axValue(node) {
  if (node.value === undefined || node.value === null) return undefined
  return node.value.value
}

function matchesAx(node, spec) {
  if (node.ignored === true) return false
  if (spec.role !== undefined && axRole(node) !== spec.role) return false
  const name = axName(node)
  if (spec.name !== undefined && name.trim() !== spec.name) return false
  if (spec.nameContains !== undefined && !name.includes(spec.nameContains)) return false
  return true
}

async function objectInfo(page, objectId) {
  const response = await page.send('Runtime.callFunctionOn', {
    objectId,
    functionDeclaration: `function () {
      const rect = this.getBoundingClientRect();
      const style = getComputedStyle(this);
      return {
        visible: rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none',
        disabled: Boolean(this.disabled),
        tagName: this.tagName,
        value: typeof this.value === 'string' ? this.value : undefined,
      };
    }`,
    returnByValue: true,
  })
  return response.result.value
}

async function findAxElement(page, spec, options = {}) {
  const timeout = options.timeout ?? 8000
  const interval = options.interval ?? 150
  const started = Date.now()
  let sawDisabled = false
  let sawMatch = false
  while (Date.now() - started < timeout) {
    const nodes = await getAxNodes(page)
    const matches = nodes.filter(node => matchesAx(node, spec))
    sawMatch = sawMatch || matches.length > 0
    for (const node of matches) {
      if (node.backendDOMNodeId === undefined) continue
      let object
      try {
        const resolved = await page.send('DOM.resolveNode', { backendNodeId: node.backendDOMNodeId })
        object = resolved.object
        if (object === undefined || object === null) continue
        const info = await objectInfo(page, object.objectId)
        if (info.visible && !info.disabled) {
          return { node, objectId: object.objectId }
        }
        if (info.visible && info.disabled) sawDisabled = info.disabled
      } catch {
        // The virtualized page may replace a node between the AX read and DOM lookup.
      }
      if (object?.objectId) {
        try { await page.send('Runtime.releaseObject', { objectId: object.objectId }) } catch { /* ignore */ }
      }
    }
    if (options.wait === false) break
    await delay(interval)
  }
  if (options.required === false) return null
  const description = spec.nameContains !== undefined
    ? `${spec.role ?? 'element'} containing ${JSON.stringify(spec.nameContains)}`
    : `${spec.role ?? 'element'} named ${JSON.stringify(spec.name ?? '')}`
  const reason = sawDisabled ? ' (a match exists but is disabled)' : sawMatch ? ' (a match exists but is not visible)' : ''
  fail(`Cannot find ${description}${reason}`)
}

async function clickAx(page, spec, options = {}) {
  const found = await findAxElement(page, spec, options)
  if (found === null) return false
  await page.send('Runtime.callFunctionOn', {
    objectId: found.objectId,
    functionDeclaration: `function () {
      this.scrollIntoView({ block: 'center', inline: 'center' });
      if (typeof this.focus === 'function') this.focus({ preventScroll: true });
      this.click();
      return true;
    }`,
    returnByValue: true,
  })
  try { await page.send('Runtime.releaseObject', { objectId: found.objectId }) } catch { /* ignore */ }
  await delay(250)
  return true
}

async function fillAx(page, spec, value) {
  const found = await findAxElement(page, spec)
  try {
    await page.send('Runtime.callFunctionOn', {
      objectId: found.objectId,
      functionDeclaration: `function () {
        this.focus();
        if (typeof this.select === 'function') this.select();
        return true;
      }`,
      returnByValue: true,
    })
    await page.send('Input.insertText', { text: value })
    await delay(120)
    let response = await page.send('Runtime.callFunctionOn', {
      objectId: found.objectId,
      functionDeclaration: 'function () { return typeof this.value === "string" ? this.value : null; }',
      returnByValue: true,
    })
    if (response.result.value !== value) {
      response = await page.send('Runtime.callFunctionOn', {
        objectId: found.objectId,
        functionDeclaration: `function (next) {
          const descriptor = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(this), 'value');
          if (descriptor?.set) descriptor.set.call(this, next); else this.value = next;
          this.dispatchEvent(new Event('input', { bubbles: true }));
          this.dispatchEvent(new Event('change', { bubbles: true }));
          return this.value;
        }`,
        arguments: [{ value }],
        returnByValue: true,
      })
    }
    if (response.result.value !== value) fail('Fill did not set the field value')
  } finally {
    try { await page.send('Runtime.releaseObject', { objectId: found.objectId }) } catch { /* ignore */ }
  }
  await delay(100)
}

async function pressKey(page, key) {
  const keyCodes = { Escape: 27, Enter: 13, Tab: 9 }
  const code = key === 'Escape' ? 'Escape' : key
  const keyCode = keyCodes[key] ?? 0
  await page.send('Input.dispatchKeyEvent', {
    type: 'keyDown', key, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode,
  })
  await page.send('Input.dispatchKeyEvent', {
    type: 'keyUp', key, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode,
  })
  await delay(350)
}

async function hasVisibleAx(page, spec) {
  const nodes = await getAxNodes(page)
  for (const node of nodes.filter(candidate => matchesAx(candidate, spec))) {
    if (node.backendDOMNodeId === undefined) continue
    try {
      const resolved = await page.send('DOM.resolveNode', { backendNodeId: node.backendDOMNodeId })
      if (!resolved.object?.objectId) continue
      const info = await objectInfo(page, resolved.object.objectId)
      try { await page.send('Runtime.releaseObject', { objectId: resolved.object.objectId }) } catch { /* ignore */ }
      if (info.visible) return true
    } catch {
      // Try the next match.
    }
  }
  return false
}

async function waitForAria(page, spec, present, options = {}) {
  const timeout = options.timeout ?? 10000
  await waitUntil(async () => {
    const found = await hasVisibleAx(page, spec)
    return present ? found : !found
  }, {
    timeout,
    label: `${spec.role ?? 'element'} ${present ? 'named' : 'not named'} ${JSON.stringify(spec.name ?? spec.nameContains ?? '')}`,
  })
  return true
}

async function waitForText(page, text, present, options = {}) {
  const timeout = options.timeout ?? 10000
  await waitUntil(async () => {
    const current = await visibleText(page)
    return present ? current.includes(text) : !current.includes(text)
  }, {
    timeout,
    label: `visible text ${present ? '' : 'not '}${JSON.stringify(text)}`,
  })
  return true
}

async function waitForPageReady(page) {
  await waitUntil(async () => {
    const state = await evaluate(page, `({
      ready: document.readyState,
      title: document.title,
      length: (document.body?.innerText ?? '').length
    })`)
    return state.ready === 'complete' && state.title === 'DeepSeek Harness' && state.length > 20
  }, { timeout: 30000, label: 'the DSH Web page' })
}

async function dismissFirstUse(page) {
  const seen = []
  for (let attempt = 0; attempt < 8; attempt += 1) {
    await delay(200)
    const text = await bodyText(page)
    if (text.includes('Preview Notice')) {
      const clicked = await clickAx(page, { role: 'button', name: 'Continue' }, { timeout: 1800, required: false })
      if (clicked) {
        seen.push('Preview Notice')
        await delay(500)
        continue
      }
    }
    if (text.includes('Get started')) {
      const nodes = await getAxNodes(page)
      const hasDialog = nodes.some(node => !node.ignored && axRole(node) === 'dialog' && axName(node) === 'Get started')
      if (hasDialog) {
        const clicked = await clickAx(page, { role: 'button', name: 'Close' }, { timeout: 1800, required: false })
        if (clicked) {
          seen.push('Get started')
          await delay(500)
          continue
        }
      }
    }
    break
  }
  return [...new Set(seen)]
}

async function waitForPluginControl(page) {
  await waitUntil(async () => {
    return await evaluate(page, `(() => {
      const element = document.querySelector('.rl-chip');
      if (!element) return false;
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    })()`)
  }, { timeout: 20000, label: 'the Reply language composer control' })
}

async function navigateAndPrepare(state, mode) {
  const page = await connectPage(state)
  if (mode === 'reload') await page.send('Page.reload', { ignoreCache: true })
  else await page.send('Page.navigate', { url: state.dshUrl })
  await waitForPageReady(page)
  const overlays = await dismissFirstUse(page)
  await waitForPageReady(page)
  await waitForPluginControl(page)
  page.close()
  return overlays
}

function chromePath() {
  const found = CHROME_CANDIDATES.find(candidate => existsSync(candidate))
  if (found === undefined) fail('Google Chrome or Chromium is missing. Set CHROME_PATH.')
  return found
}

function startDetached(command, args, options) {
  const logFd = openSync(options.logPath, 'a')
  const child = spawn(command, args, {
    cwd: REPO,
    env: options.env,
    detached: true,
    stdio: ['ignore', logFd, logFd],
  })
  closeSync(logFd)
  child.unref()
  if (child.pid === undefined) fail(`Could not start ${command}`)
  return child.pid
}

function waitForDshUrl(state) {
  const logPath = path.join(state.logsDir, 'dsh.log')
  return waitUntil(async () => {
    let text = ''
    try { text = readFileSync(logPath, 'utf8') } catch { /* not written yet */ }
    const match = text.match(/dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=[^\s]+)/u)
    if (match) return match[1]
    if (!isAlive(state.dshPid)) fail(`DSH Web exited before it printed a URL.\n${text.slice(-3000)}`)
    return false
  }, { timeout: 60000, interval: 200, label: 'the DSH Web URL' })
}

function waitForDevToolsPort(state) {
  const activeFile = path.join(state.chromeUserDataDir, 'DevToolsActivePort')
  return waitUntil(async () => {
    if (!existsSync(activeFile)) {
      if (!isAlive(state.chromePid)) fail('Chrome exited before DevTools became available')
      return false
    }
    const lines = readFileSync(activeFile, 'utf8').split('\n')
    if (lines.length < 2 || lines[0].trim() === '') return false
    return { port: Number(lines[0]), browserPath: lines[1].trim() }
  }, { timeout: 20000, interval: 100, label: 'Chrome DevTools' })
}

async function waitForChromeTarget(state) {
  return await waitUntil(async () => {
    const targets = await fetchJson(`http://127.0.0.1:${state.chromePort}/json/list`)
    const page = targets.find(target => target.type === 'page' && target.url === 'about:blank')
      ?? targets.find(target => target.type === 'page' && !target.url.startsWith('chrome://'))
    return page ?? false
  }, { timeout: 15000, label: 'the Chrome page target' })
}

async function verifyDshAuth(state) {
  const response = await fetch(state.dshUrl, { redirect: 'manual' })
  if (response.status !== 303) fail(`DSH token auth returned HTTP ${response.status}, expected 303`)
  const setCookie = response.headers.get('set-cookie')
  if (setCookie === null) fail('DSH token auth did not set a cookie')
  const cookiePair = setCookie.split(';')[0]
  const cookieValue = cookiePair.slice(cookiePair.indexOf('=') + 1)
  const payloadPart = cookieValue.split('.')[1]
  if (!payloadPart) fail('DSH auth cookie has no payload')
  let payload
  try {
    payload = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8'))
  } catch {
    fail('DSH auth cookie payload is not valid JSON')
  }
  const expectedAuthority = new URL(state.dshUrl).host
  if (payload.authority !== expectedAuthority) {
    fail(`DSH auth cookie authority ${JSON.stringify(payload.authority)} does not match ${expectedAuthority}`)
  }
  const root = await fetch(new URL('/', state.origin), { headers: { cookie: cookiePair } })
  if (root.status !== 200) fail(`Authenticated DSH Web root returned HTTP ${root.status}`)
  const html = await root.text()
  if (!html.includes('DeepSeek Harness')) fail('Authenticated DSH Web root is not the Harness shell')
  return { cookiePair, authority: payload.authority }
}

function isAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error.code === 'EPERM'
  }
}

async function waitForExit(pid, timeout) {
  const started = Date.now()
  while (Date.now() - started < timeout) {
    if (!isAlive(pid)) return true
    await delay(100)
  }
  return !isAlive(pid)
}

async function stopDsh(state) {
  if (!state.dshPid || !isAlive(state.dshPid)) return { stopped: false, reason: 'already exited' }
  try { process.kill(state.dshPid, 'SIGTERM') } catch { /* ignore */ }
  if (!(await waitForExit(state.dshPid, 4000))) {
    try { process.kill(state.dshPid, 'SIGKILL') } catch { /* ignore */ }
    await waitForExit(state.dshPid, 1500)
  }
  return { stopped: true, pid: state.dshPid }
}

async function stopChrome(state) {
  if (!state.chromePid || !isAlive(state.chromePid)) return { stopped: false, reason: 'already exited' }
  let closedWithCdp = false
  if (state.chromePort) {
    try {
      const version = await fetchJson(`http://127.0.0.1:${state.chromePort}/json/version`)
      if (state.chromeBrowserWs) {
        if (version.webSocketDebuggerUrl === state.chromeBrowserWs) {
          const browser = await new CdpClient(version.webSocketDebuggerUrl).connect()
          try { await browser.send('Browser.close') } catch { /* connection closes */ }
          browser.close()
          closedWithCdp = true
        }
      } else {
        const browser = await new CdpClient(version.webSocketDebuggerUrl).connect()
        try { await browser.send('Browser.close') } catch { /* connection closes */ }
        browser.close()
        closedWithCdp = true
      }
    } catch {
      // Fall back to the recorded PID when the endpoint is already gone.
    }
  }
  if (!(await waitForExit(state.chromePid, 2500))) {
    try { process.kill(state.chromePid, 'SIGTERM') } catch { /* ignore */ }
    if (!(await waitForExit(state.chromePid, 2500))) {
      try { process.kill(state.chromePid, 'SIGKILL') } catch { /* ignore */ }
      await waitForExit(state.chromePid, 1000)
    }
  }
  return { stopped: true, pid: state.chromePid, closedWithCdp }
}

async function cleanupState(state, options = {}) {
  const stoppedChrome = await stopChrome(state)
  const stoppedDsh = await stopDsh(state)
  if (options.removeRuntime !== false && state.runtimeRoot) {
    const expectedName = `reply-language-verify-${state.runId}`
    if (path.basename(state.runtimeRoot) !== expectedName || !state.runtimeRoot.startsWith(TMP_BASE)) {
      fail(`Refusing to remove unexpected runtime path: ${state.runtimeRoot}`)
    }
    await rm(state.runtimeRoot, { recursive: true, force: true })
  }
  return { chrome: stoppedChrome, dsh: stoppedDsh, runtimeRemoved: await !existsSync(state.runtimeRoot) }
}

async function listEvidenceFiles(evidenceDir) {
  const files = []
  const walk = async (dir, prefix = '') => {
    let entries
    try { entries = await readdir(dir, { withFileTypes: true }) } catch { return }
    for (const entry of entries) {
      const rel = prefix === '' ? entry.name : `${prefix}/${entry.name}`
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) await walk(full, rel)
      else {
        const info = await import('node:fs/promises').then(fs => fs.stat(full))
        files.push({ path: rel, bytes: info.size })
      }
    }
  }
  await walk(evidenceDir)
  files.sort((left, right) => left.path.localeCompare(right.path))
  return files
}

function evidenceBase(state, name) {
  if (typeof name !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/u.test(name)) {
    fail(`Evidence name must match [A-Za-z0-9._-]+: ${JSON.stringify(name)}`)
  }
  return path.join(state.evidenceDir, name)
}

function formatAxSnapshot(nodes) {
  const lines = []
  for (const node of nodes) {
    const role = axRole(node)
    const name = axName(node).replace(/\s+/gu, ' ').trim()
    if (role === '' || role === 'none' || role === 'generic' || role === 'InlineTextBox') continue
    if (name === '' && role !== 'dialog') continue
    if (role === 'RootWebArea' && name === '') continue
    const parts = [role, name]
    const value = axValue(node)
    if (typeof value === 'string' && value !== '') parts.push(`value=${value}`)
    const properties = {}
    for (const property of node.properties ?? []) properties[property.name] = property.value?.value
    for (const key of ['checked', 'disabled', 'expanded', 'selected', 'invalid']) {
      if (String(properties[key]) === 'true') parts.push(`${key}=true`)
    }
    lines.push(parts.join('\t'))
  }
  return lines.join('\n')
}

function axSnapshotJson(nodes) {
  const output = []
  for (const node of nodes) {
    const role = axRole(node)
    if (node.ignored === true || role === '' || role === 'none' || role === 'generic' || role === 'InlineTextBox') continue
    const name = axName(node).replace(/\s+/gu, ' ').trim()
    if (name === '' && role !== 'dialog') continue
    const properties = {}
    for (const property of node.properties ?? []) properties[property.name] = property.value?.value
    const item = { role, name }
    const value = axValue(node)
    if (value !== undefined) item.value = value
    for (const key of ['checked', 'disabled', 'expanded', 'selected', 'invalid']) {
      if (properties[key] !== undefined) item[key] = properties[key]
    }
    output.push(item)
  }
  return output
}

async function captureSnapshot(page, state, name) {
  const base = evidenceBase(state, name)
  const nodes = await getAxNodes(page)
  const snapshot = axSnapshotJson(nodes)
  const text = await bodyText(page)
  const meta = await evaluate(page, `({
    url: location.href,
    title: document.title,
    htmlLang: document.documentElement.lang,
    background: getComputedStyle(document.body).backgroundColor,
    colorScheme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
    capturedAt: new Date().toISOString()
  })`)
  await writeFile(`${base}.aria.json`, `${JSON.stringify(snapshot, null, 2)}\n`)
  await writeFile(`${base}.aria.txt`, `${formatAxSnapshot(nodes)}\n`)
  await writeFile(`${base}.text.txt`, `${text}\n`)
  await writeFile(`${base}.meta.json`, `${JSON.stringify(meta, null, 2)}\n`)
  return { base, aria: `${base}.aria.json`, text: `${base}.text.txt`, meta: `${base}.meta.json` }
}

async function captureScreenshot(page, state, name) {
  const base = evidenceBase(state, name)
  const screenshot = await page.send('Page.captureScreenshot', {
    format: 'png',
    fromSurface: true,
    captureBeyondViewport: false,
  })
  await writeFile(`${base}.png`, Buffer.from(screenshot.data, 'base64'))
  return `${base}.png`
}

async function commandLaunch(flags) {
  const runId = assertRunId(flag(flags.run) ?? makeRunId('run'))
  const paths = runPaths(runId)
  if (existsSync(paths.runtimeRoot)) fail(`Runtime already exists for ${runId}. Run cleanup or choose another run id.`)

  const state = {
    version: 1,
    runId,
    startedAt: now(),
    repoRoot: REPO,
    runtimeRoot: paths.runtimeRoot,
    evidenceDir: paths.evidenceDir,
    home: path.join(paths.runtimeRoot, 'home'),
    documentsDir: path.join(paths.runtimeRoot, 'documents'),
    logsDir: path.join(paths.runtimeRoot, 'logs'),
    chromeUserDataDir: path.join(paths.runtimeRoot, 'chrome'),
    dshPid: null,
    chromePid: null,
  }

  try {
    const launcher = resolveLauncher()
    await mkdir(state.logsDir, { recursive: true })
    await mkdir(state.documentsDir, { recursive: true })
    await mkdir(state.evidenceDir, { recursive: true })
    state.dshVersion = getDshVersion(launcher)
    state.pluginVersion = readPackageJsonSync().version

    await runRepoCheck(state)
    state.hashes = hashBuild()

    const install = runLauncher(launcher, ['plugin', '--profile', 'web', 'add', REPO], {
      env: { DSH_HOME: state.home },
      timeout: 180000,
    })
    await writeFile(
      path.join(state.logsDir, 'install.log'),
      `$ dsh plugin --profile web add ${REPO}\n${install.stdout ?? ''}${install.stderr ?? ''}`,
    )
    if (install.status !== 0) {
      fail(`Plugin install failed. Read ${path.join(state.logsDir, 'install.log')}.\n${(install.stderr || install.stdout || '').slice(-4000)}`)
    }

    const profileDir = path.join(state.home, 'profiles', 'web')
    const profilePackage = JSON.parse(await readFile(path.join(profileDir, 'package.json'), 'utf8'))
    const bundles = profilePackage?.dsh?.profile?.bundles ?? []
    if (!bundles.includes('dsh-plugin-reply-language')) {
      fail('Installed Web profile does not list dsh-plugin-reply-language as a bundle')
    }

    const patchPath = path.join(profileDir, 'cordis.patch.yml')
    const existing = existsSync(patchPath) ? await readFile(patchPath, 'utf8') : ''
    const kept = existing.split('\n').filter(line => line.trim() !== '[]').join('\n').trimEnd()
    const documentsEntry = [
      '- id: workspace-controller',
      '  name: "@deepseek-ai/dsh-api-workspace-controller"',
      '  config:',
      `    documentsDirectory: ${JSON.stringify(state.documentsDir)}`,
    ].join('\n')
    await writeFile(patchPath, `${kept === '' ? '' : `${kept}\n`}${documentsEntry}\n`)

    const dshLog = path.join(state.logsDir, 'dsh.log')
    state.dshPid = startDetached(
      launcher.node,
      [launcher.cli, '--profile', 'web', '--host', '127.0.0.1', '--port', '0', '--no-open'],
      { logPath: dshLog, env: cleanEnv({ DSH_HOME: state.home }) },
    )
    state.dshUrl = await waitForDshUrl(state)
    state.origin = new URL(state.dshUrl).origin
    state.port = Number(new URL(state.dshUrl).port)
    await waitUntil(async () => {
      try { await verifyDshAuth(state); return true } catch { return false }
    }, { timeout: 20000, label: 'DSH token authentication' })

    await mkdir(state.chromeUserDataDir, { recursive: true })
    const chromeLog = path.join(state.logsDir, 'chrome.log')
    state.chromePid = startDetached(
      chromePath(),
      [
        '--headless=new',
        '--no-sandbox',
        '--disable-gpu',
        '--disable-breakpad',
        '--disable-dev-shm-usage',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-background-networking',
        '--disable-component-update',
        '--disable-sync',
        '--disable-extensions',
        '--disable-features=Translate,MediaRouter,OptimizationHints',
        '--window-size=1440,900',
        '--remote-debugging-port=0',
        `--user-data-dir=${state.chromeUserDataDir}`,
        'about:blank',
      ],
      { logPath: chromeLog, env: process.env },
    )
    const devtools = await waitForDevToolsPort(state)
    state.chromePort = devtools.port
    state.chromeBrowserWs = (await fetchJson(`http://127.0.0.1:${state.chromePort}/json/version`)).webSocketDebuggerUrl
    const target = await waitForChromeTarget(state)
    state.chromeTargetId = target.id
    await writeState(state)

    const overlays = await navigateAndPrepare(state, 'navigate')
    if (overlays.length > 0) {
      await writeFile(path.join(state.evidenceDir, '00-first-use.txt'), `${overlays.join('\n')}\n`)
      state.overlaysDismissed = overlays
    }
    await waitUntil(async () => {
      const page = await connectPage(state)
      try {
        return await bodyText(page).then(text => text.includes('Default workspace'))
      } finally {
        page.close()
      }
    }, { timeout: 20000, label: 'the disposable Default workspace' })

    const page = await connectPage(state)
    try {
      await captureSnapshot(page, state, '00-launched')
      await captureScreenshot(page, state, '00-launched')
    } finally {
      page.close()
    }
    state.readyAt = now()
    state.workspaceDir = path.join(state.documentsDir, 'deepseek-harness', 'default-workspace')
    if (!existsSync(state.workspaceDir)) {
      fail(`DSH did not create the default workspace at ${state.workspaceDir}`)
    }
    await writeState(state)
    await writeLatest(runId)
    console.log(JSON.stringify({
      ok: true,
      runId,
      evidenceDir: state.evidenceDir,
      origin: state.origin,
      dshVersion: state.dshVersion,
      pluginVersion: state.pluginVersion,
    }))
  } catch (error) {
    try { await cleanupState(state) } catch { /* preserve the original error */ }
    throw error
  }
}

async function commandDoctor(flags) {
  const runId = await resolveRunId(flags)
  const state = await loadState(runId)
  const checks = {}

  if (!isAlive(state.dshPid)) fail('DSH Web process from this run is not alive')
  checks.dshProcess = state.dshPid
  if (!isAlive(state.chromePid)) fail('Chrome process from this run is not alive')
  checks.chromeProcess = state.chromePid
  if (!existsSync(state.runtimeRoot)) fail('Run runtime directory is missing')
  if (!existsSync(state.workspaceDir)) fail('Run workspace is missing')
  checks.runtime = state.runtimeRoot

  const launcher = resolveLauncher()
  const currentDshVersion = getDshVersion(launcher)
  if (currentDshVersion !== state.dshVersion) {
    fail(`DSH version changed after launch: state=${state.dshVersion}, current=${currentDshVersion}`)
  }
  checks.dshVersion = currentDshVersion

  const currentHashes = hashBuild()
  if (!sameFileHashes(currentHashes, state.hashes)) fail('Built bundles changed after launch. Start a new run.')
  checks.build = currentHashes

  const packageJson = readPackageJsonSync()
  if (packageJson.version !== state.pluginVersion) fail('Plugin package version changed after launch. Start a new run.')
  checks.pluginVersion = packageJson.version

  const profileDir = path.join(state.home, 'profiles', 'web')
  const profilePackage = JSON.parse(await readFile(path.join(profileDir, 'package.json'), 'utf8'))
  const bundles = profilePackage?.dsh?.profile?.bundles ?? []
  if (!bundles.includes('dsh-plugin-reply-language')) fail('Profile bundle list is missing dsh-plugin-reply-language')
  const linkedPlugin = path.join(profileDir, 'node_modules', 'dsh-plugin-reply-language')
  if (!existsSync(linkedPlugin) || realpathSync(linkedPlugin) !== REPO) {
    fail('Profile plugin link does not point at this repository')
  }
  checks.profileBundle = 'dsh-plugin-reply-language'

  const profile = await readProfileConfig(state)
  const pluginRow = profile.rows.find(row => row.id === 'reply-language')
  if (pluginRow === undefined) {
    const bundlePatch = await readFile(path.join(REPO, 'cordis.patch.yml'), 'utf8')
    if (!bundlePatch.includes('id: reply-language')) {
      fail('The installed bundle patch has no reply-language row')
    }
    checks.replyLanguageRow = 'bundle patch'
  } else {
    checks.replyLanguageRow = 'profile patch'
  }
  const workspaceRow = profile.rows.find(row => row.id === 'workspace-controller')
  if (workspaceRow?.config?.documentsDirectory !== state.documentsDir) {
    fail('Profile workspace-controller documentsDirectory is not the run-local directory')
  }
  checks.profileConfig = 'workspace-controller + reply-language'

  const targets = await fetchJson(`http://127.0.0.1:${state.chromePort}/json/list`)
  const target = targets.find(candidate => candidate.id === state.chromeTargetId && candidate.type === 'page')
  if (target === undefined) fail('Chrome page target from this run is missing')
  if (new URL(target.url).origin !== state.origin) fail('Chrome page target is not on this run origin')
  const page = await connectPage(state, { setViewport: false })
  let pageState
  try {
    pageState = await evaluate(page, `(async () => {
      const chip = document.querySelector('.rl-chip');
      const rect = chip?.getBoundingClientRect();
      const response = await fetch(new URL('/', location.origin).href, {
        cache: 'no-store',
        credentials: 'same-origin'
      });
      const html = await response.text();
      return {
        title: document.title,
        origin: location.origin,
        href: location.href,
        chip: Boolean(chip && rect.width > 0 && rect.height > 0),
        chipLabel: chip?.getAttribute('aria-label') ?? null,
        dialogs: [...document.querySelectorAll('[role=dialog]')].filter(el => el.getBoundingClientRect().width > 0).length,
        authStatus: response.status,
        authShell: html.includes('DeepSeek Harness'),
      };
    })()`)
  } finally {
    page.close()
  }
  if (pageState.title !== 'DeepSeek Harness' || pageState.origin !== state.origin) {
    fail('DSH Web page is not on the expected run origin')
  }
  if (pageState.authStatus !== 200 || !pageState.authShell) {
    fail('The existing browser session is not authenticated to this run')
  }
  if (!pageState.chip) {
    fail(`Reply language composer control is not visible on ${pageState.href}. The control renders only on the conversation view. On the Plugins page, run reload to return to the conversation view, then run doctor again. Otherwise reload or launch a fresh run.`)
  }
  checks.browserPage = pageState.chipLabel ?? 'visible .rl-chip'
  checks.browserAuth = 'existing session GET / returns 200'

  console.log(JSON.stringify({ ok: true, runId, checks }))
}

async function commandCleanup(flags) {
  const runId = await resolveRunId(flags)
  const paths = runPaths(runId)
  let state = null
  try { state = await loadState(runId) } catch { /* already cleaned */ }
  if (state === null) {
    if (existsSync(paths.runtimeRoot)) {
      fail(`Runtime exists without state for ${runId}; inspect ${paths.runtimeRoot} before removing it.`)
    }
    if (!existsSync(paths.evidenceDir)) fail(`No evidence directory exists for ${runId}`)
    console.log(JSON.stringify({ ok: true, runId, alreadyClean: true, evidenceDir: paths.evidenceDir, evidenceFiles: await listEvidenceFiles(paths.evidenceDir) }))
    return
  }
  const stopped = await cleanupState(state)
  if (!existsSync(state.evidenceDir)) fail('Cleanup removed the evidence directory')
  console.log(JSON.stringify({
    ok: true,
    runId,
    stopped,
    runtimeRemoved: stopped.runtimeRemoved,
    evidenceDir: state.evidenceDir,
    evidenceFiles: await listEvidenceFiles(state.evidenceDir),
  }))
}

async function commandSnapshot(flags) {
  const runId = await resolveRunId(flags)
  const state = await loadState(runId)
  const name = flag(flags.name)
  if (!name) fail('snapshot requires --name <name>')
  const page = await connectPage(state)
  try {
    const files = await captureSnapshot(page, state, name)
    console.log(JSON.stringify({ ok: true, runId, ...files }))
  } finally {
    page.close()
  }
}

async function commandScreenshot(flags) {
  const runId = await resolveRunId(flags)
  const state = await loadState(runId)
  const name = flag(flags.name)
  if (!name) fail('screenshot requires --name <name>')
  const page = await connectPage(state)
  try {
    const file = await captureScreenshot(page, state, name)
    console.log(JSON.stringify({ ok: true, runId, path: file }))
  } finally {
    page.close()
  }
}

function ariaSpecFromFlags(flags) {
  const spec = {}
  if (flags.role !== undefined) spec.role = flag(flags.role)
  if (flags.name !== undefined) spec.name = flag(flags.name)
  if (flags['name-contains'] !== undefined) spec.nameContains = flag(flags['name-contains'])
  if (spec.role === undefined && spec.name === undefined && spec.nameContains === undefined) {
    fail('Provide --role, --name, or --name-contains')
  }
  return spec
}

async function commandClick(flags) {
  const runId = await resolveRunId(flags)
  const state = await loadState(runId)
  const spec = ariaSpecFromFlags(flags)
  const page = await connectPage(state)
  try {
    await clickAx(page, spec, { timeout: Number(flag(flags.timeout, 8000)) })
    console.log(JSON.stringify({ ok: true, runId, role: spec.role ?? null, name: spec.name ?? null, nameContains: spec.nameContains ?? null }))
  } finally {
    page.close()
  }
}

async function commandFill(flags) {
  const runId = await resolveRunId(flags)
  const state = await loadState(runId)
  const spec = ariaSpecFromFlags(flags)
  if (typeof flags.value !== 'string') fail('fill requires --value <text>')
  const page = await connectPage(state)
  try {
    await fillAx(page, spec, flags.value)
    console.log(JSON.stringify({ ok: true, runId, role: spec.role ?? null, name: spec.name ?? null, nameContains: spec.nameContains ?? null }))
  } finally {
    page.close()
  }
}

async function commandPress(flags) {
  const runId = await resolveRunId(flags)
  const state = await loadState(runId)
  const key = flag(flags.key)
  if (!key) fail('press requires --key <key>')
  const page = await connectPage(state)
  try {
    await pressKey(page, key)
    console.log(JSON.stringify({ ok: true, runId, key }))
  } finally {
    page.close()
  }
}

async function commandExpectAria(flags) {
  const runId = await resolveRunId(flags)
  const state = await loadState(runId)
  const spec = ariaSpecFromFlags(flags)
  const present = !hasFlag(flags.not)
  const page = await connectPage(state)
  try {
    await waitForAria(page, spec, present, { timeout: Number(flag(flags.timeout, 10000)) })
    console.log(JSON.stringify({ ok: true, runId, present, spec }))
  } finally {
    page.close()
  }
}

async function commandExpectText(flags) {
  const runId = await resolveRunId(flags)
  const state = await loadState(runId)
  const text = flag(flags.text)
  if (text === undefined) fail('expect-text requires --text <text>')
  const present = !hasFlag(flags.not)
  const page = await connectPage(state)
  try {
    await waitForText(page, text, present, { timeout: Number(flag(flags.timeout, 10000)) })
    console.log(JSON.stringify({ ok: true, runId, present, text }))
  } finally {
    page.close()
  }
}

async function commandReload(flags) {
  const runId = await resolveRunId(flags)
  const state = await loadState(runId)
  await navigateAndPrepare(state, 'reload')
  console.log(JSON.stringify({ ok: true, runId, url: state.origin }))
}

async function commandInspect(flags) {
  const runId = await resolveRunId(flags)
  const state = await loadState(runId)
  console.log(JSON.stringify(await collectInspect(state), null, 2))
}

async function snapshotTree(root, exclude = new Set()) {
  const output = []
  const walk = (dir) => {
    let entries
    try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const entry of entries) {
      if (exclude.has(entry.name)) continue
      const full = path.join(dir, entry.name)
      const rel = path.relative(root, full)
      let info
      try { info = lstatSync(full, { bigint: true }) } catch { continue }
      if (info.isDirectory()) {
        walk(full)
      } else if (info.isSymbolicLink()) {
        let target = ''
        try { target = readlinkSync(full) } catch { /* ignore */ }
        output.push(`${rel}|symlink|${target}|${info.mtimeNs.toString()}`)
      } else {
        output.push(`${rel}|file|${info.size.toString()}|${info.mtimeNs.toString()}`)
      }
    }
  }
  walk(root)
  output.sort()
  return output
}

async function readOnlySnapshot(state) {
  const repo = await snapshotTree(REPO, new Set(['.git', 'node_modules', '.pnpm-store', 'coverage']))
  const runtime = await snapshotTree(state.runtimeRoot, new Set(['chrome', 'chrome.log']))
  return { repo, runtime }
}

function differences(before, after) {
  const changed = []
  const left = new Set([...before.repo.map(line => `repo:${line}`), ...before.runtime.map(line => `runtime:${line}`)])
  const right = new Set([...after.repo.map(line => `repo:${line}`), ...after.runtime.map(line => `runtime:${line}`)])
  for (const line of right) if (!left.has(line)) changed.push(`added ${line}`)
  for (const line of left) if (!right.has(line)) changed.push(`removed ${line}`)
  return changed
}

async function commandProof(flags) {
  const runId = assertRunId(flag(flags.run) ?? makeRunId('proof'))
  const paths = runPaths(runId)
  const evidenceDir = paths.evidenceDir
  const summaryPath = path.join(evidenceDir, 'proof-summary.json')
  await mkdir(evidenceDir, { recursive: true })
  const summary = {
    ok: false,
    runId,
    startedAt: now(),
    completedAt: null,
    repo: REPO,
    evidenceDir,
    actions: [],
    checks: [],
    cleanup: null,
  }
  const ambientNames = ['DSH_HOME', 'DSH_PROFILE', 'DSH_PROFILE_DIR', 'DSH_SESSION_ID', 'DSH_WEB_URL']
  summary.ambientAtStart = Object.fromEntries(ambientNames.map(name => [name, process.env[name] ?? null]))
  let failure = null
  let currentStep = 'setup'
  const run = (label, args, options = {}) => {
    currentStep = label
    const fullArgs = [args[0], '--run', runId, ...args.slice(1)]
    const result = spawnSync(process.execPath, [SELF, ...fullArgs], {
      cwd: REPO,
      env: process.env,
      encoding: 'utf8',
      timeout: options.timeout ?? 240000,
      maxBuffer: 100 * 1024 * 1024,
    })
    const record = {
      label,
      command: `node ${path.relative(REPO, SELF)} ${fullArgs.map(part => JSON.stringify(part)).join(' ')}`,
      exitCode: result.status,
    }
    summary.actions.push(record)
    if (result.status !== 0) {
      record.stderr = result.stderr?.slice(-6000)
      record.stdout = result.stdout?.slice(-3000)
      throw new Error(`${label} failed (exit ${result.status})\n${record.stderr ?? ''}`)
    }
    return result.stdout.trim()
  }
  const check = (name, detail = null) => {
    summary.checks.push({ name, ok: true, ...(detail === null ? {} : { detail }) })
  }
  const inspect = () => JSON.parse(run('inspect', ['inspect']))
  const saveInspect = async (name, value) => {
    await writeFile(path.join(evidenceDir, name), `${JSON.stringify(value, null, 2)}\n`)
  }
  const evidenceJson = async (name) => JSON.parse(await readFile(path.join(evidenceDir, name), 'utf8'))

  try {
    currentStep = 'launch'
    const launch = JSON.parse(run('launch', ['launch']))
    const state = await loadState(runId)
    summary.dshVersion = state.dshVersion
    summary.pluginVersion = state.pluginVersion
    summary.origin = state.origin
    const ambient = summary.ambientAtStart
    const selectedHome = state.home
    const isolatedHome = selectedHome.startsWith(path.join(TMP_BASE, 'reply-language-verify-'))
    const ambientHomeIgnored = ambient.DSH_HOME === null || ambient.DSH_HOME !== selectedHome
    let ambientWebUrlIgnored = true
    if (ambient.DSH_WEB_URL !== null) {
      try { ambientWebUrlIgnored = new URL(ambient.DSH_WEB_URL).origin !== state.origin } catch { /* ignore malformed ambient value */ }
    }
    summary.ambientIsolation = {
      ok: isolatedHome && ambientHomeIgnored && ambientWebUrlIgnored,
      isolatedHome,
      ambientHomeIgnored,
      ambientWebUrlIgnored,
      selectedHome,
      selectedOrigin: state.origin,
    }
    if (!summary.ambientIsolation.ok) fail(`Ambient DSH variables changed the target instance: ${JSON.stringify(summary.ambientIsolation)}`)
    check('launch returns a run id and origin', { runId: launch.runId, origin: launch.origin })
    check('default workspace exists', state.workspaceDir)
    check('ambient DSH variables do not select the target', summary.ambientIsolation)
    await run('expect baseline Automatic Default', ['expect-aria', '--role', 'button', '--name-contains', 'Reply language: Automatic (global default)'])
    check('baseline composer control is Automatic Default')

    const beforeDoctor = await readOnlySnapshot(state)
    await run('doctor', ['doctor'])
    const afterDoctor = await readOnlySnapshot(state)
    const changed = differences(beforeDoctor, afterDoctor)
    if (changed.length !== 0) {
      const error = new Error(`Doctor changed repository or runtime state:\n${changed.slice(0, 40).join('\n')}`)
      summary.doctorReadOnly = { ok: false, changed }
      throw error
    }
    summary.doctorReadOnly = {
      ok: true,
      repoEntries: beforeDoctor.repo.length,
      runtimeEntries: beforeDoctor.runtime.length,
      changed: [],
      excluded: ['repo: .git, node_modules, .pnpm-store, coverage', 'runtime: chrome, chrome.log'],
    }
    check('doctor is read-only', summary.doctorReadOnly)

    await run('open Settings', ['click', '--role', 'button', '--name', 'Account menu'])
    await run('choose Settings', ['click', '--role', 'menuitem', '--name', 'Settings'])
    await run('open Reply language section', ['click', '--role', 'button', '--name', 'Reply language'])
    await run('snapshot settings baseline', ['snapshot', '--name', '01-settings-baseline'])
    await run('screenshot settings baseline', ['screenshot', '--name', '01-settings-baseline'])
    const baselineSettingsAria = await evidenceJson('01-settings-baseline.aria.json')
    const baselineSave = baselineSettingsAria.find(item => item.role === 'button' && item.name === 'Save')
    if (String(baselineSave?.disabled) !== 'true') fail('Settings baseline Save button is not disabled')
    check('settings page opens')

    await run('select specific global language', ['click', '--role', 'radio', '--name', 'Specific language'])
    await run('fill global language', ['fill', '--role', 'combobox', '--name', 'Language', '--value', 'French'])
    await run('save global language', ['click', '--role', 'button', '--name', 'Save'])
    await run('expect save status', ['expect-text', '--text', 'Saved.'])
    await run('snapshot saved settings', ['snapshot', '--name', '02-settings-saved'])
    await run('screenshot saved settings', ['screenshot', '--name', '02-settings-saved'])
    const afterSettings = await inspect()
    await saveInspect('state-after-settings.json', afterSettings)
    if (afterSettings.settings.defaultLanguage !== 'French' || afterSettings.settings.includeSubagents !== true) {
      fail(`Unexpected saved settings: ${JSON.stringify(afterSettings.settings)}`)
    }
    check('saved global default and includeSubagents are durable', afterSettings.settings)
    const savedSettingsAria = await evidenceJson('02-settings-saved.aria.json')
    if (!savedSettingsAria.some(item => item.name === 'Saved.')) {
      fail('Settings snapshot has no Saved. feedback')
    }
    check('settings snapshot captures Saved. feedback')

    await run('close Settings with Escape', ['press', '--key', 'Escape'])
    await run('expect Settings dialog closed', ['expect-aria', '--role', 'dialog', '--name', 'Settings', '--not'])
    await run('expect French global default', ['expect-aria', '--role', 'button', '--name-contains', 'Reply language: French (global default)'])
    await run('snapshot French global default', ['snapshot', '--name', '03-home-global-default'])
    await run('screenshot French global default', ['screenshot', '--name', '03-home-global-default'])
    await run('reload global default', ['reload'])
    await run('expect French global default after reload', ['expect-aria', '--role', 'button', '--name-contains', 'Reply language: French (global default)'])
    await run('snapshot reloaded global default', ['snapshot', '--name', '04-reload-global-default'])
    await run('screenshot reloaded global default', ['screenshot', '--name', '04-reload-global-default'])
    check('global default survives reload and updates composer control')

    await run('reopen Settings', ['click', '--role', 'button', '--name', 'Account menu'])
    await run('choose Settings again', ['click', '--role', 'menuitem', '--name', 'Settings'])
    await run('open Reply language section again', ['click', '--role', 'button', '--name', 'Reply language'])
    await run('select specific language for validation', ['click', '--role', 'radio', '--name', 'Specific language'])
    await run('clear language field', ['fill', '--role', 'combobox', '--name', 'Language', '--value', ''])
    await run('save blank language', ['click', '--role', 'button', '--name', 'Save'])
    await run('expect validation error', ['expect-text', '--text', 'Enter a language name or tag.'])
    await run('snapshot settings validation', ['snapshot', '--name', '05-settings-validation'])
    await run('screenshot settings validation', ['screenshot', '--name', '05-settings-validation'])
    check('blank fixed language shows validation feedback')

    await run('fill draft language', ['fill', '--role', 'combobox', '--name', 'Language', '--value', 'Spanish'])
    await run('expect validation error to clear', ['expect-text', '--text', 'Enter a language name or tag.', '--not'])
    await run('discard draft global language', ['click', '--role', 'button', '--name', 'Discard changes'])
    await run('snapshot discarded settings', ['snapshot', '--name', '06-settings-discarded'])
    const discardedAria = await evidenceJson('06-settings-discarded.aria.json')
    const languageDraft = discardedAria.find(item => item.role === 'combobox' && item.name === 'Language')
    if (languageDraft?.value !== 'French') fail('Discard did not restore the saved French language')
    check('Discard changes clears the error and restores French')

    await run('toggle Include subagents', ['click', '--role', 'checkbox', '--name-contains', 'Include subagents'])
    await run('save subagent setting', ['click', '--role', 'button', '--name', 'Save'])
    await run('expect subagent save status', ['expect-text', '--text', 'Saved.'])
    await run('snapshot subagents off', ['snapshot', '--name', '07-settings-subagents-off'])
    await run('screenshot subagents off', ['screenshot', '--name', '07-settings-subagents-off'])
    const afterSubagents = await inspect()
    await saveInspect('state-after-subagents.json', afterSubagents)
    if (afterSubagents.settings.includeSubagents !== false || afterSubagents.settings.defaultLanguage !== 'French') {
      fail(`Unexpected settings after subagent toggle: ${JSON.stringify(afterSubagents.settings)}`)
    }
    check('Include subagents saves false without changing the global default')
    await run('close Settings after subagent check', ['press', '--key', 'Escape'])

    await run('open conversation control', ['click', '--role', 'button', '--name-contains', 'Reply language:'])
    await run('snapshot conversation dialog', ['snapshot', '--name', '08-dialog-baseline'])
    await run('screenshot conversation dialog', ['screenshot', '--name', '08-dialog-baseline'])
    check('conversation dialog opens from the composer control')

    await run('select fixed override for validation', ['click', '--role', 'radio', '--name', 'Specific language'])
    await run('save empty override', ['click', '--role', 'button', '--name', 'Save'])
    await run('expect override validation error', ['expect-text', '--text', 'Enter a language name or tag.'])
    await run('snapshot override validation', ['snapshot', '--name', '09-dialog-validation'])
    await run('screenshot override validation', ['screenshot', '--name', '09-dialog-validation'])
    const validationAria = await evidenceJson('09-dialog-validation.aria.json')
    const invalidInput = validationAria.find(item => item.role === 'combobox' && item.name === 'Language')
    if (String(invalidInput?.invalid) !== 'true') fail('Override validation snapshot has no invalid Language field')
    check('empty conversation language sets aria-invalid and shows an alert')

    await run('fill fixed override', ['fill', '--role', 'combobox', '--name', 'Language', '--value', 'Japanese'])
    await run('expect override error to clear', ['expect-text', '--text', 'Enter a language name or tag.', '--not'])
    await run('save fixed override', ['click', '--role', 'button', '--name', 'Save'])
    await run('expect fixed override feedback', ['expect-text', '--text', 'Reply language updated.'])
    await run('expect fixed override chip', ['expect-aria', '--role', 'button', '--name-contains', 'Reply language: Japanese (conversation override)'])
    await run('snapshot fixed override', ['snapshot', '--name', '10-override-fixed'])
    await run('screenshot fixed override', ['screenshot', '--name', '10-override-fixed'])
    const fixedInspect = await inspect()
    await saveInspect('state-after-fixed.json', fixedInspect)
    const fixedSession = fixedInspect.sessions[0]
    if (fixedSession?.override?.mode !== 'fixed' || fixedSession.override.language !== 'Japanese') {
      fail('Session projection did not store the fixed Japanese override')
    }
    const fixedDone = fixedSession.commandEvents?.find(event => event.type === 'command/done' && event.kind === 'success')
    if (fixedDone?.text !== 'Reply language is now fixed to Japanese.') {
      fail('Session log has no successful fixed override command event')
    }
    check('fixed override is visible and stored in the session projection and log', {
      override: fixedSession.override,
      commandDone: fixedDone,
    })

    await run('reload fixed override', ['reload'])
    await run('expect fixed override after reload', ['expect-aria', '--role', 'button', '--name-contains', 'Reply language: Japanese (conversation override)'])
    await run('snapshot reloaded fixed override', ['snapshot', '--name', '11-reload-override-fixed'])
    await run('screenshot reloaded fixed override', ['screenshot', '--name', '11-reload-override-fixed'])
    check('fixed override survives reload')

    await run('open override for automatic', ['click', '--role', 'button', '--name-contains', 'Reply language:'])
    await run('select automatic override', ['click', '--role', 'radio', '--name', 'Automatic'])
    await run('save automatic override', ['click', '--role', 'button', '--name', 'Save'])
    await run('expect automatic feedback', ['expect-text', '--text', 'Reply language updated.'])
    await run('expect automatic override chip', ['expect-aria', '--role', 'button', '--name-contains', 'Reply language: Automatic (conversation override)'])
    await run('snapshot automatic override', ['snapshot', '--name', '12-override-automatic'])
    await run('screenshot automatic override', ['screenshot', '--name', '12-override-automatic'])
    const automaticInspect = await inspect()
    if (automaticInspect.sessions[0]?.override?.mode !== 'automatic') fail('Session override is not automatic')
    check('Automatic override is visible and stored', automaticInspect.sessions[0].override)

    await run('open override to clear', ['click', '--role', 'button', '--name-contains', 'Reply language:'])
    await run('select global default for override', ['click', '--role', 'radio', '--name', 'Use global default'])
    await run('save cleared override', ['click', '--role', 'button', '--name', 'Save'])
    await run('expect clear feedback', ['expect-text', '--text', 'Reply language updated.'])
    await run('expect cleared override chip', ['expect-aria', '--role', 'button', '--name-contains', 'Reply language: French (global default)'])
    await run('snapshot cleared override', ['snapshot', '--name', '13-override-cleared'])
    await run('screenshot cleared override', ['screenshot', '--name', '13-override-cleared'])
    const clearedInspect = await inspect()
    await saveInspect('state-after-clear.json', clearedInspect)
    if ((clearedInspect.sessions[0]?.override ?? null) !== null) fail('Clearing the override did not remove it')
    const doneEvents = clearedInspect.sessions[0].commandEvents?.filter(event => event.type === 'command/done' && event.kind === 'success') ?? []
    if (doneEvents.length < 3) fail('Session log does not contain all three successful override commands')
    check('Use global default clears the override and falls back to French', {
      override: null,
      successfulCommands: doneEvents.map(event => event.text),
    })

    await run('open override for Escape', ['click', '--role', 'button', '--name-contains', 'Reply language:'])
    await run('select automatic before Escape', ['click', '--role', 'radio', '--name', 'Automatic'])
    await run('press Escape in conversation dialog', ['press', '--key', 'Escape'])
    await run('expect override unchanged after Escape', ['expect-aria', '--role', 'button', '--name-contains', 'Reply language: French (global default)'])
    await run('snapshot after Escape', ['snapshot', '--name', '14-dialog-escape'])
    await run('screenshot after Escape', ['screenshot', '--name', '14-dialog-escape'])
    const escapeAria = await evidenceJson('14-dialog-escape.aria.json')
    if (escapeAria.some(item => item.role === 'dialog' && item.name === 'Reply language')) {
      fail('Escape did not close the conversation dialog')
    }
    const escapeInspect = await inspect()
    if ((escapeInspect.sessions[0]?.override ?? null) !== null) fail('Escape changed the conversation override')
    check('Escape closes the dialog without changing the saved override')

    await run('open Settings for locale matrix', ['click', '--role', 'button', '--name', 'Account menu'])
    await run('choose Settings for locale matrix', ['click', '--role', 'menuitem', '--name', 'Settings'])
    await run('open General settings', ['click', '--role', 'button', '--name', 'General'])
    await run('open UI language menu', ['click', '--role', 'button', '--name', 'English'])
    await run('choose Simplified Chinese', ['click', '--role', 'menuitem', '--name', '中文'])
    await run('select dark theme', ['click', '--role', 'button', '--name', '深色'])
    await run('open Chinese Reply language settings', ['click', '--role', 'button', '--name', '回复语言'])
    await run('expect Chinese settings heading', ['expect-text', '--text', '全局默认'])
    await run('snapshot Chinese dark settings', ['snapshot', '--name', '15-zh-dark-settings'])
    await run('screenshot Chinese dark settings', ['screenshot', '--name', '15-zh-dark-settings'])
    const uiInspect = await inspect()
    await saveInspect('state-after-locale-theme.json', uiInspect)
    if (uiInspect.settings.uiLanguage !== 'zh' || uiInspect.settings.uiTheme !== 'dark') {
      fail(`Locale/theme did not persist: ${JSON.stringify(uiInspect.settings)}`)
    }
    const zhSettingsAria = await evidenceJson('15-zh-dark-settings.aria.json')
    if (!zhSettingsAria.some(item => item.role === 'heading' && item.name === '回复语言')) {
      fail('Chinese dark settings snapshot has no 回复语言 heading')
    }
    const lightMeta = await evidenceJson('01-settings-baseline.meta.json')
    const zhMeta = await evidenceJson('15-zh-dark-settings.meta.json')
    if (!String(zhMeta.htmlLang).startsWith('zh') || zhMeta.background === lightMeta.background) {
      fail('Chinese dark snapshots do not show the localized dark surface')
    }
    check('Simplified Chinese UI and dark theme show localized settings', {
      ...uiInspect.settings,
      htmlLang: zhMeta.htmlLang,
      lightBackground: lightMeta.background,
      darkBackground: zhMeta.background,
    })

    await run('close Chinese Settings with Escape', ['press', '--key', 'Escape'])
    await run('expect Chinese dark composer chip', ['expect-aria', '--role', 'button', '--name-contains', '回复语言: French (全局默认)'])
    await run('snapshot Chinese dark home', ['snapshot', '--name', '16-zh-dark-home'])
    await run('screenshot Chinese dark home', ['screenshot', '--name', '16-zh-dark-home'])
    const zhHomeText = await evidenceJson('16-zh-dark-home.aria.json')
    if (!zhHomeText.some(item => item.role === 'button' && item.name.includes('回复语言: French (全局默认)'))) {
      fail('Chinese dark home snapshot has no localized global-default control')
    }
    check('Simplified Chinese and dark theme reach the composer control')

    await run('open Settings for Chinese light', ['click', '--role', 'button', '--name', '账号菜单'])
    await run('choose Chinese Settings for light', ['click', '--role', 'menuitem', '--name', '设置'])
    await run('open Chinese General for light', ['click', '--role', 'button', '--name', '通用设置'])
    await run('select Chinese light theme', ['click', '--role', 'button', '--name', '浅色'])
    await run('open Chinese Reply language for light', ['click', '--role', 'button', '--name', '回复语言'])
    await run('snapshot Chinese light settings', ['snapshot', '--name', '17-zh-light-settings'])
    await run('screenshot Chinese light settings', ['screenshot', '--name', '17-zh-light-settings'])
    await run('close Chinese light Settings', ['press', '--key', 'Escape'])
    await run('expect Chinese light composer chip', ['expect-aria', '--role', 'button', '--name-contains', '回复语言: French (全局默认)'])
    await run('snapshot Chinese light home', ['snapshot', '--name', '18-zh-light-home'])
    await run('screenshot Chinese light home', ['screenshot', '--name', '18-zh-light-home'])
    const zhLightMeta = await evidenceJson('17-zh-light-settings.meta.json')
    if (!String(zhLightMeta.htmlLang).startsWith('zh') || zhLightMeta.background !== lightMeta.background) {
      fail('Chinese light snapshot does not show the localized light surface')
    }

    await run('open Settings for English dark', ['click', '--role', 'button', '--name', '账号菜单'])
    await run('choose Chinese Settings for English dark', ['click', '--role', 'menuitem', '--name', '设置'])
    await run('open Chinese General for English dark', ['click', '--role', 'button', '--name', '通用设置'])
    await run('open Chinese language menu for English', ['click', '--role', 'button', '--name', '中文'])
    await run('choose English for dark theme', ['click', '--role', 'menuitem', '--name', 'English'])
    await run('select English dark theme', ['click', '--role', 'button', '--name', 'Dark'])
    await run('open English Reply language for dark', ['click', '--role', 'button', '--name', 'Reply language'])
    await run('snapshot English dark settings', ['snapshot', '--name', '19-en-dark-settings'])
    await run('screenshot English dark settings', ['screenshot', '--name', '19-en-dark-settings'])
    const enDarkInspect = await inspect()
    await saveInspect('state-after-en-dark.json', enDarkInspect)
    if (enDarkInspect.settings.uiLanguage !== 'en' || enDarkInspect.settings.uiTheme !== 'dark') {
      fail(`English dark did not persist: ${JSON.stringify(enDarkInspect.settings)}`)
    }
    const enDarkMeta = await evidenceJson('19-en-dark-settings.meta.json')
    if (enDarkMeta.htmlLang !== 'en' || enDarkMeta.background !== zhMeta.background) {
      fail('English dark snapshot does not show the English dark surface')
    }
    await run('close English dark Settings', ['press', '--key', 'Escape'])
    await run('expect English dark composer chip', ['expect-aria', '--role', 'button', '--name-contains', 'Reply language: French (global default)'])
    await run('snapshot English dark home', ['snapshot', '--name', '20-en-dark-home'])
    await run('screenshot English dark home', ['screenshot', '--name', '20-en-dark-home'])
    check('UI matrix shows English and Simplified Chinese in light and dark', {
      enLight: lightMeta.background,
      enDark: enDarkMeta.background,
      zhDark: zhMeta.background,
      zhLight: zhLightMeta.background,
    })

    await run('reload after both global fields changed', ['reload'])
    await run('expect French global default after both-field reload', ['expect-aria', '--role', 'button', '--name-contains', 'Reply language: French (global default)'])
    await run('open Settings after both-field reload', ['click', '--role', 'button', '--name', 'Account menu'])
    await run('choose Settings after both-field reload', ['click', '--role', 'menuitem', '--name', 'Settings'])
    await run('open Reply language after both-field reload', ['click', '--role', 'button', '--name', 'Reply language'])
    await run('snapshot settings after both-field reload', ['snapshot', '--name', '21-settings-reload-both'])
    await run('screenshot settings after both-field reload', ['screenshot', '--name', '21-settings-reload-both'])
    const reloadBothAria = await evidenceJson('21-settings-reload-both.aria.json')
    const reloadBothFixed = reloadBothAria.find(item => item.role === 'radio' && item.name === 'Specific language')
    const reloadBothLanguage = reloadBothAria.find(item => item.role === 'combobox' && item.name === 'Language')
    const reloadBothSubagents = reloadBothAria.find(item => item.role === 'checkbox' && item.name.includes('Include subagents'))
    const reloadBothSave = reloadBothAria.find(item => item.role === 'button' && item.name === 'Save')
    if (String(reloadBothFixed?.checked) !== 'true' || reloadBothLanguage?.value !== 'French') {
      fail(`Specific language and French did not survive reload: ${JSON.stringify([reloadBothFixed, reloadBothLanguage])}`)
    }
    if (String(reloadBothSubagents?.checked) !== 'false' || String(reloadBothSave?.disabled) !== 'true') {
      fail(`Include subagents or Save state did not survive reload: ${JSON.stringify([reloadBothSubagents, reloadBothSave])}`)
    }
    check('both global fields survive a reload', {
      fixedChecked: reloadBothFixed.checked,
      language: reloadBothLanguage.value,
      includeSubagents: reloadBothSubagents.checked,
      saveDisabled: reloadBothSave.disabled,
    })

    await run('select Automatic global default', ['click', '--role', 'radio', '--name', 'Automatic'])
    await run('save Automatic global default', ['click', '--role', 'button', '--name', 'Save'])
    await run('expect Automatic save status', ['expect-text', '--text', 'Saved.'])
    await run('snapshot Automatic global default', ['snapshot', '--name', '22-settings-automatic'])
    const automaticAria = await evidenceJson('22-settings-automatic.aria.json')
    if (automaticAria.some(item => item.role === 'combobox' && item.name === 'Language')) {
      fail('Automatic settings still shows the Language input')
    }
    const automaticSettings = await inspect()
    await saveInspect('state-after-automatic.json', automaticSettings)
    if (automaticSettings.settings.defaultLanguage !== '' || automaticSettings.settings.includeSubagents !== false) {
      fail(`Unexpected settings after Automatic save: ${JSON.stringify(automaticSettings.settings)}`)
    }
    await run('close Settings after Automatic save', ['press', '--key', 'Escape'])
    await run('expect Automatic global default chip', ['expect-aria', '--role', 'button', '--name-contains', 'Reply language: Automatic (global default)'])
    await run('snapshot home Automatic global default', ['snapshot', '--name', '23-home-automatic-default'])
    check('Automatic global default saves without a Language input and updates the composer control', automaticSettings.settings)

    summary.ok = true
  } catch (error) {
    failure = error
    summary.ok = false
    summary.error = error.message
    summary.failedStep = currentStep
    try {
      await run('capture failure screenshot', ['screenshot', '--name', 'failure'])
      await run('capture failure snapshot', ['snapshot', '--name', 'failure'])
    } catch {
      // A launch failure can leave no browser to capture.
    }
  } finally {
    summary.completedAt = now()
    summary.artifacts = await listEvidenceFiles(evidenceDir)
    await writeFile(summaryPath, `${JSON.stringify(summary, null, 2)}\n`)

    currentStep = 'cleanup'
    const cleanupArgs = ['cleanup', '--run', runId]
    const cleanupResult = spawnSync(process.execPath, [SELF, ...cleanupArgs], {
      cwd: REPO,
      env: process.env,
      encoding: 'utf8',
      timeout: 60000,
      maxBuffer: 10 * 1024 * 1024,
    })
    summary.actions.push({
      label: 'cleanup',
      command: `node ${path.relative(REPO, SELF)} ${cleanupArgs.map(part => JSON.stringify(part)).join(' ')}`,
      exitCode: cleanupResult.status,
      ...(cleanupResult.status === 0 ? {} : { stderr: cleanupResult.stderr?.slice(-4000) }),
    })
    let cleanupOutput = null
    if (cleanupResult.status === 0) {
      try { cleanupOutput = JSON.parse(cleanupResult.stdout.trim()) } catch { cleanupOutput = cleanupResult.stdout.trim() }
    }
    summary.cleanup = {
      ok: cleanupResult.status === 0,
      output: cleanupOutput,
      ...(cleanupResult.status === 0 ? {} : { error: cleanupResult.stderr?.slice(-4000) }),
    }
    summary.evidenceAfterCleanup = existsSync(evidenceDir)
    summary.artifacts = await listEvidenceFiles(evidenceDir)
    summary.completedAt = now()
    await writeFile(summaryPath, `${JSON.stringify(summary, null, 2)}\n`)
    if (!summary.cleanup.ok && failure === null) {
      failure = new Error(`Cleanup failed. Read ${summaryPath}.`)
    }
    if (!summary.evidenceAfterCleanup && failure === null) {
      failure = new Error(`Evidence did not survive cleanup. Read ${summaryPath}.`)
    }
  }

  if (failure !== null) throw failure
  console.log(JSON.stringify({
    ok: true,
    runId,
    evidenceDir,
    summaryPath,
    checks: summary.checks.length,
    artifacts: summary.artifacts.length,
  }))
}

function printHelp() {
  console.log(`Usage:
  node .dsh/skills/verify-reply-language/scripts/verify.mjs launch [--run <id>]
  node .dsh/skills/verify-reply-language/scripts/verify.mjs doctor [--run <id>]
  node .dsh/skills/verify-reply-language/scripts/verify.mjs reload [--run <id>]
  node .dsh/skills/verify-reply-language/scripts/verify.mjs screenshot --name <name> [--run <id>]
  node .dsh/skills/verify-reply-language/scripts/verify.mjs snapshot --name <name> [--run <id>]
  node .dsh/skills/verify-reply-language/scripts/verify.mjs click --role <role> (--name <name> | --name-contains <text>) [--run <id>]
  node .dsh/skills/verify-reply-language/scripts/verify.mjs fill --role combobox --name <name> --value <text> [--run <id>]
  node .dsh/skills/verify-reply-language/scripts/verify.mjs press --key <key> [--run <id>]
  node .dsh/skills/verify-reply-language/scripts/verify.mjs expect-text --text <text> [--not] [--run <id>]
  node .dsh/skills/verify-reply-language/scripts/verify.mjs expect-aria --role <role> (--name <name> | --name-contains <text>) [--not] [--run <id>]
  node .dsh/skills/verify-reply-language/scripts/verify.mjs inspect [--run <id>]
  node .dsh/skills/verify-reply-language/scripts/verify.mjs cleanup [--run <id>]
  node .dsh/skills/verify-reply-language/scripts/verify.mjs proof [--run <id>]

The helper resolves the latest run from .verify-artifacts/reply-language/latest.
All browser commands use Chrome accessibility roles and visible accessible names.
Run from the repository root. Use --run for every command in a multi-run session.`)
}

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2))
  const command = positional[0]
  if (command === undefined || command === '--help' || command === '-h' || command === 'help') {
    printHelp()
    return
  }
  switch (command) {
    case 'launch': await commandLaunch(flags); break
    case 'doctor': await commandDoctor(flags); break
    case 'reload': await commandReload(flags); break
    case 'screenshot': await commandScreenshot(flags); break
    case 'snapshot': await commandSnapshot(flags); break
    case 'click': await commandClick(flags); break
    case 'fill': await commandFill(flags); break
    case 'press': await commandPress(flags); break
    case 'expect-text': await commandExpectText(flags); break
    case 'expect-aria': await commandExpectAria(flags); break
    case 'inspect': await commandInspect(flags); break
    case 'cleanup': await commandCleanup(flags); break
    case 'proof': await commandProof(flags); break
    default: fail(`Unknown command: ${command}\nRun with --help to see commands.`)
  }
}

main().catch(error => {
  console.error(error?.stack ?? String(error))
  process.exitCode = 1
})
