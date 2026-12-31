// Independent macOS task completion & approval audio player for Morning Dew.
// Uses /usr/bin/afplay with locally prepared 48 kHz stereo padded WAV clips
// (650 ms lead-in for USB audio devices), completely decoupled from Electron's
// renderer lifecycle, background throttling, and conversation switches.
// Also maintains a privacy-safe rotating diagnostic log (notification.log).

import fs from 'node:fs'
import path from 'node:path'
import {spawn} from 'node:child_process'

const LOG_LIMIT = 32 * 1024
const MAX_QUEUE = 4
const VALID_VOICES = new Set(['ja', 'zh', 'en'])
const VALID_KINDS = new Set(['complete', 'approval'])

function sanitizeToken(value, maxLen = 48) {
  return String(value ?? '')
    .replace(/[\x00-\x1f\x7f\r\n]+/g, ' ')
    .replace(/(?:[A-Za-z]:\\|\/Users\/|\/home\/)[^\s]+/g, '[path]')
    .replace(/https?:\/\/\S+/g, '[url]')
    .trim()
    .slice(0, maxLen)
}

export function createAlertLogger(dataDir) {
  const logFile = path.join(dataDir, 'notification.log')
  function trace(line) {
    try {
      fs.mkdirSync(dataDir, {recursive: true})
      const entry = `${new Date().toISOString()} ${sanitizeToken(line, 240)}\n`
      const st = fs.lstatSync(logFile, {throwIfNoEntry: false})
      if (st && (!st.isFile() || st.isSymbolicLink() || st.nlink !== 1)) return
      const {O_WRONLY, O_CREAT, O_APPEND, O_TRUNC, O_NOFOLLOW = 0} = fs.constants
      const flag = O_WRONLY | O_CREAT | O_NOFOLLOW | (st?.size > LOG_LIMIT ? O_TRUNC : O_APPEND)
      fs.writeFileSync(logFile, entry, {encoding: 'utf8', mode: 0o600, flag})
    } catch {
      // Never let a logging error block playback or sidecar operation.
    }
  }
  return {logFile, trace}
}

function listCandidateFiles(root, data, voice, kind, effectsOnly) {
  if (effectsOnly || !VALID_VOICES.has(voice) || !VALID_KINDS.has(kind)) return []
  const sources = [[data, voice], [root, voice]]
  if (voice === 'ja') sources.splice(1, 0, [data, ''])
  for (const [base, language] of sources) {
    let dir = base
    try {
      for (const seg of ['', 'audio', 'completion', language]) {
        dir = path.join(dir, seg)
        const st = fs.lstatSync(dir)
        if (!st.isDirectory() || st.isSymbolicLink()) throw Error('unsafe dir')
      }
    } catch {
      continue
    }
    const found = []
    if (base === root) {
      const stems = kind === 'complete'
        ? ['complete-01', 'complete-02']
        : (language === 'zh' ? ['approval-01', 'approval-02', 'approval-03'] : ['approval-01'])
      for (const stem of stems) {
        // Prefer 48 kHz stereo padded WAV for USB audio device compatibility;
        // fall back to original MP3 if WAV conversion was unavailable.
        for (const ext of ['.wav', '.mp3']) {
          const file = path.join(dir, stem + ext)
          try {
            const st = fs.lstatSync(file)
            if (st.isFile() && !st.isSymbolicLink() && st.size > 44 && st.size <= 4 * 1024 * 1024) {
              found.push(file)
              break
            }
          } catch {}
        }
      }
    } else {
      let names = []
      try {
        names = fs.readdirSync(dir).sort((a, b) => a.localeCompare(b))
      } catch {
        continue
      }
      const prefix = new RegExp(`^${kind}[^\\\\/:*?"<>|\\x00-\\x1f]*\\.(wav|mp3|ogg|m4a|aiff)$`, 'i')
      for (const name of names) {
        if (!prefix.test(name) || found.length >= 8) continue
        const file = path.join(dir, name)
        try {
          const st = fs.lstatSync(file)
          if (st.isFile() && !st.isSymbolicLink() && st.size > 44 && st.size <= 4 * 1024 * 1024) {
            found.push(file)
          }
        } catch {}
      }
    }
    if (found.length) return found
  }
  return []
}

export function createAlertPlayer({
  root,
  data,
  effectsOnly = false,
  spawnFn = spawn,
  getOptions = () => ({}),
  platform = process.platform,
} = {}) {
  const logger = createAlertLogger(data)
  const queue = []
  const cursors = new Map()
  let active = null // {child, preview, kind, startedAt}

  function pickFile(voice, kind, preview) {
    const pool = listCandidateFiles(root, data, voice, kind, effectsOnly)
    if (!pool.length) return null
    const key = `${voice}:${kind}:${preview ? 'preview' : 'auto'}`
    const idx = (cursors.get(key) || 0) % pool.length
    cursors.set(key, idx + 1)
    return pool[idx]
  }

  function pump() {
    if (active || !queue.length) return
    const item = queue.shift()
    const opts = getOptions() || {}
    if (!item.preview) {
      const ext = opts.ext || {}
      if (!ext.completionEnabled || !ext.completionSound) {
        logger.trace(`skip queued kind=${item.kind} reason=off`)
        pump()
        return
      }
    }
    const file = pickFile(item.voice, item.kind, item.preview)
    if (!file) {
      logger.trace(`skip kind=${item.kind} voice=${item.voice} reason=no-clip`)
      pump()
      return
    }
    const vol = Math.max(0, Math.min(1, item.volume / 100))
    if (vol <= 0) {
      logger.trace(`skip kind=${item.kind} reason=volume-0`)
      pump()
      return
    }
    if (platform !== 'darwin') {
      logger.trace(`skip kind=${item.kind} reason=non-darwin`)
      pump()
      return
    }

    const startedAt = Date.now()
    let child
    try {
      child = spawnFn('/usr/bin/afplay', ['-v', vol.toFixed(3), file], {
        stdio: ['ignore', 'ignore', 'ignore'],
        shell: false,
      })
    } catch (err) {
      logger.trace(`afplay launch-error kind=${item.kind} code=${sanitizeToken(err?.code || 'err', 24)}`)
      pump()
      return
    }

    const token = {child, preview: item.preview, kind: item.kind, startedAt}
    active = token
    const modeLabel = item.preview ? 'preview' : 'automatic'
    logger.trace(`play mode=${modeLabel} kind=${item.kind} voice=${item.voice} file=${path.basename(file)} volume=${item.volume}`)

    const done = (code, reason) => {
      if (active !== token) return
      active = null
      const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(2)
      logger.trace(`afplay exit=${code} elapsed=${elapsedSec}s${reason ? ' reason=' + reason : ''}`)
      pump()
    }
    child.once('error', () => done(-1, 'spawn-error'))
    child.once('close', code => done(code ?? -1, ''))
  }

  function stop(reason = 'stopped') {
    queue.length = 0
    if (!active) return
    const cur = active
    active = null
    try {
      if (cur.child && cur.child.exitCode === null) cur.child.kill('SIGTERM')
    } catch {}
    logger.trace(`stop kind=${cur.kind} reason=${sanitizeToken(reason, 24)}`)
  }

  function enqueue({kind, preview = false, voice = 'ja', volume = 30} = {}) {
    if (!VALID_KINDS.has(kind) || !VALID_VOICES.has(voice)) return false
    const vol = Number.isFinite(volume) ? Math.round(Math.max(0, Math.min(100, volume))) : 30
    if (preview && active?.preview && active.kind === kind) {
      stop('preview-toggle')
      return true
    }
    if (vol <= 0) {
      logger.trace(`skip mode=${preview ? 'preview' : 'automatic'} kind=${kind} reason=volume-0`)
      return false
    }
    if (queue.length >= MAX_QUEUE) {
      logger.trace(`skip mode=${preview ? 'preview' : 'automatic'} kind=${kind} reason=queue-full`)
      return false
    }
    queue.push({kind, preview: !!preview, voice, volume: vol})
    pump()
    return true
  }

  function recordDiag({kind = 'unknown', result = 'unknown', elapsedSec = 0, background = false} = {}) {
    const sec = Number.isFinite(elapsedSec) && elapsedSec >= 0 ? Math.round(elapsedSec) : 0
    logger.trace(
      `event kind=${sanitizeToken(kind, 16)} elapsed=${sec}s background=${background ? 1 : 0} result=${sanitizeToken(result, 32)}`
    )
  }

  return {
    enqueue,
    stop,
    recordDiag,
    trace: logger.trace,
    logFile: logger.logFile,
    busy: () => !!(active || queue.length),
  }
}
