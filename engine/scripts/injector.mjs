import fs from "node:fs/promises";
import { normalizeWallpaperFraming, readThemeTransparency, themePreferencesPath } from "../assets/theme-preferences.mjs";
import { constants as fsConstants } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { readImageMetadata } from "./image-metadata.mjs";
import { usageResult } from "./desktop-actions.mjs";
import { makeUsageMonitor } from "./rl09-limits.mjs";
import { createFirstRun } from "./first-run.mjs";
import { attachOpening, openingBridge, sendOpening } from "./opening.mjs";
import {
  normalizeThemeColor,
  normalizeThemeText,
} from "../assets/theme-package-validator.mjs";
import { decodeAndValidateSafeCss } from "../assets/safe-css-validator.mjs";
import { loadArrival, loadPrint, nightLayoutCss, paperStyle, workspaceStyle } from "./print.mjs";
import {
  earlySurfaceGuard, inspectTargetWindow, isMainLaunchUrl, mainApp,
  MIN_RENDERER_VIEWPORT_HEIGHT, MIN_RENDERER_VIEWPORT_WIDTH,
  probeSession, revealWorkspace, selectorLiterals, waitForCodexProbe, watchProbe, workspaceUrl,
} from "./workspace-surface.mjs";

export { inspectTargetWindow };

const scriptPath = fileURLToPath(import.meta.url);
const here = path.dirname(scriptPath);
const root = path.resolve(here, "..");
const SKIN_VERSION = "1.10.2";
// .github/workflows/ci.yml's version-consistency check greps this file for a
// literal `const SKIN_VERSION = "...";` line, so the export stays a separate
// statement rather than an inline `export const`.
export { SKIN_VERSION };
const MAX_ART_BYTES = 16 * 1024 * 1024;
const MAX_SAFE_CSS_BYTES = 256 * 1024;
const MAX_VIDEO_BYTES = 128 * 1024 * 1024;
const VIDEO_CHUNK_BYTES = 512 * 1024;
const STRONG_THEME_AUDIT_MS = 30000;
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);
const BROWSER_ID_PATTERN = /^[A-Za-z0-9._-]{1,200}$/;
const WALLPAPER_ENGINE_CONTENT_SUFFIX = path.join("steamapps", "workshop", "content", "431960");
const OPERATION_UI_HOST_ID = "chatgpt-dream-skin-operation";
const OPERATION_UI_REGISTRY_KEY = "__CHATGPT_DREAM_SKIN_OPERATION_UI__";
const OPERATION_KINDS = new Set(["apply", "pause", "switch"]);
const OPERATION_UI_STATES = new Set(["success", "error", "cancelled"]);
// Remote desktop sessions composite through WARP (software D3D): a
// full-window video wallpaper there burns CPU in Chromium's "GPU" process
// and floods the remote stream. When the start script sets
// CODEX_DREAM_SKIN_POSTER=1 before spawning us, video themes degrade to a
// single captured poster frame in the renderer instead of continuous
// playback. Managed here as module state so tests can drive it directly.
let posterTransport = process.env.CODEX_DREAM_SKIN_POSTER === "1";
export function setPosterTransport(enabled) {
  posterTransport = enabled === true;
}
// Shared with macOS: in-renderer progress for pause/apply so both platforms feel the same.
const OPERATION_UI_CSS = `
  :host {
    all: initial;
    position: fixed;
    top: var(--dream-skin-operation-top, 0px);
    left: var(--dream-skin-operation-left, 0px);
    width: var(--dream-skin-operation-width, 100vw);
    height: var(--dream-skin-operation-height, 100vh);
    z-index: 2147483647;
    pointer-events: none;
    opacity: 0;
    display: grid;
    place-items: center;
    transition: opacity 180ms cubic-bezier(0.16, 1, 0.3, 1);
    font-family: "Segoe UI Variable Text", "Segoe UI", "Microsoft YaHei UI", system-ui, sans-serif;
  }
  :host([data-visible="true"]) { opacity: 1; }
  .status {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
    width: min(220px, calc(100% - 32px));
    min-height: 112px;
    padding: 18px 20px;
    border: 1px solid rgba(238, 239, 244, 0.16);
    border-radius: 8px;
    background: rgba(32, 33, 38, 0.94);
    color: #f3f3f6;
    box-shadow: 0 8px 24px rgba(12, 14, 19, 0.22);
    font-size: 13px;
    font-weight: 550;
    line-height: 1.35;
    text-align: center;
    transform: translateY(-4px) scale(0.98);
    transition: transform 180ms cubic-bezier(0.16, 1, 0.3, 1);
  }
  :host([data-visible="true"]) .status { transform: translateY(0) scale(1); }
  :host([data-tone="light"]) .status {
    border-color: #d9dbe3;
    background: rgba(248, 248, 251, 0.96);
    color: #25262c;
    box-shadow: 0 8px 24px rgba(31, 35, 48, 0.14);
  }
  .indicator {
    box-sizing: border-box;
    flex: 0 0 22px;
    width: 22px;
    height: 22px;
    color: #78a8f5;
  }
  :host([data-state="loading"]) .indicator {
    border: 2px solid currentColor;
    border-top-color: transparent;
    border-radius: 50%;
    animation: dream-skin-operation-spin 720ms linear infinite;
  }
  :host([data-state="success"]) .indicator,
  :host([data-state="error"]) .indicator,
  :host([data-state="cancelled"]) .indicator {
    display: grid;
    place-items: center;
    border-radius: 50%;
    font-size: 16px;
    font-weight: 750;
  }
  :host([data-state="success"]) .indicator { color: #53b77b; }
  :host([data-state="success"]) .indicator::before { content: "✓"; }
  :host([data-state="error"]) .indicator { color: #e26d7e; }
  :host([data-state="error"]) .indicator::before { content: "!"; }
  :host([data-state="cancelled"]) .indicator { color: #a5a7b0; }
  :host([data-state="cancelled"]) .indicator::before { content: "×"; }
  .message { min-width: 0; overflow-wrap: anywhere; }
  @keyframes dream-skin-operation-spin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) {
    :host, .status { transition: none; }
    :host([data-state="loading"]) .indicator {
      animation: none;
      border-top-color: currentColor;
      opacity: 0.65;
    }
  }
`;
let operationSequence = 0;

class CdpIdentityMismatchError extends Error {}

function parseArgs(argv) {
  const options = {
    port: 9437,
    mode: "watch",
    timeoutMs: 30000,

    reload: false,
    browserId: null,
    themeDir: path.join(root, "assets"),
    pauseFile: null,
    operationKind: null,
    operationUiState: null,
    operationMessage: null,
    operationToken: null,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--port") options.port = Number(argv[++i]);
    else if (arg === "--once") options.mode = "once";
    else if (arg === "--watch") options.mode = "watch";
    else if (arg === "--cold-opening") options.coldOpening = true;
    else if (arg === "--verify") options.mode = "verify";
    else if (arg === "--from-tray") options.fromTray = true;
    else if (arg === "--verify-meter") {
      const state = argv[++i];
      if (state !== "on" && state !== "off") throw new Error("Invalid meter display");
      options.verifyMeter = state === "on";
    }
    else if (arg === "--remove") options.mode = "remove";
    else if (arg === "--begin-operation") options.mode = "begin-operation";
    else if (arg === "--finish-operation") options.mode = "finish-operation";
    else if (arg === "--timeout-ms") options.timeoutMs = Number(argv[++i]);
    else if (arg === "--browser-id") options.browserId = argv[++i];
    else if (arg === "--theme-dir") options.themeDir = path.resolve(argv[++i]);
    else if (arg === "--pause-file") options.pauseFile = path.resolve(argv[++i]);

    else if (arg === "--operation-kind") options.operationKind = argv[++i];
    else if (arg === "--operation-ui-state") options.operationUiState = argv[++i];
    else if (arg === "--operation-message") options.operationMessage = argv[++i];
    else if (arg === "--operation-token") options.operationToken = argv[++i];
    else if (arg === "--reload") options.reload = true;
    else if (arg === "--self-test") options.mode = "self-test";
    else if (arg === "--check-payload") options.mode = "check-payload";
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (options.fromTray && (options.mode !== "verify" || options.reload || options.port !== 9437)) {
    throw new Error("Tray activation requires an isolated window with no reload");
  }
  if (options.verifyMeter !== undefined && options.mode !== "verify") {
    throw new Error("--verify-meter is only for --verify");
  }
  if (!Number.isInteger(options.port) || options.port < 1024 || options.port > 65535) {
    throw new Error(`Invalid port: ${options.port}`);
  }
  if (!Number.isInteger(options.timeoutMs) || options.timeoutMs < 250 || options.timeoutMs > 120000) {
    throw new Error(`Invalid timeout: ${options.timeoutMs}`);
  }
  if (options.browserId !== null && !BROWSER_ID_PATTERN.test(options.browserId)) {
    throw new Error(`Invalid browser ID: ${options.browserId}`);
  }
  if (options.operationToken !== null && !/^\d{1,12}:\d{13}:\d{1,8}$/.test(options.operationToken)) {
    throw new Error("Invalid operation token");
  }
  if (options.mode === "begin-operation") {
    if (!OPERATION_KINDS.has(options.operationKind)) {
      throw new Error("Begin operation requires --operation-kind apply, pause, or switch");
    }
    if (!options.browserId) throw new Error("--browser-id is required in begin-operation mode");
  }
  if (options.mode === "finish-operation") {
    if (!OPERATION_UI_STATES.has(options.operationUiState)) {
      throw new Error("Finish operation requires --operation-ui-state success, error, or cancelled");
    }
    if (!options.operationToken) throw new Error("Finish operation requires --operation-token");
    if (typeof options.operationMessage !== "string" || options.operationMessage.length > 240
      || /[\r\n]/.test(options.operationMessage)) {
      throw new Error("Finish operation requires a single-line --operation-message up to 240 characters");
    }
    if (!options.browserId) throw new Error("--browser-id is required in finish-operation mode");
  }
  if (["watch", "once", "verify", "remove"].includes(options.mode) && !options.browserId) {
    throw new Error(`--browser-id is required in ${options.mode} mode`);
  }
  return options;
}

function validatedDebuggerUrl(target, port) {
  const url = new URL(target.webSocketDebuggerUrl);
  const pathIsValid = /^\/devtools\/(?:page|browser)\/[A-Za-z0-9._-]{1,200}$/.test(url.pathname);
  if (url.protocol !== "ws:" || !LOOPBACK_HOSTS.has(url.hostname) || Number(url.port) !== port ||
      url.username || url.password || url.search || url.hash || !pathIsValid) {
    throw new Error("Rejected a CDP WebSocket URL outside the allowed loopback endpoint shape");
  }
  return url.href;
}

function parseCdpMessage(data) {
  try {
    const message = JSON.parse(String(data));
    return message && typeof message === "object" ? message : null;
  } catch {
    return null;
  }
}

function browserIdFromVersion(version, port) {
  const url = validatedDebuggerUrl(version, port);
  const parsed = new URL(url);
  const match = parsed.pathname.match(/^\/devtools\/browser\/([A-Za-z0-9._-]{1,200})$/);
  if (!match || parsed.search || parsed.hash || !BROWSER_ID_PATTERN.test(match[1])) {
    throw new Error("Rejected an invalid CDP browser identity URL");
  }
  return match[1];
}

function isValidCdpPageTarget(item, port) {
  if (item?.type !== "page" || typeof item.url !== "string" || !workspaceUrl.test(item.url) || typeof item.id !== "string" ||
      !BROWSER_ID_PATTERN.test(item.id) || !item.webSocketDebuggerUrl) return false;
  try {
    const debuggerUrl = new URL(validatedDebuggerUrl(item, port));
    return debuggerUrl.pathname === `/devtools/page/${item.id}`;
  } catch {
    return false;
  }
}

class CdpSession {
  constructor(target, port) {
    this.target = target;
    this.ws = new WebSocket(validatedDebuggerUrl(target, port));
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    this.closed = false;
  }

  async open() {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        try { this.ws.close(); } catch {}
        reject(new Error("CDP WebSocket open timed out"));
      }, 5000);
      this.ws.addEventListener("open", () => { clearTimeout(timeout); resolve(); }, { once: true });
      this.ws.addEventListener("error", () => { clearTimeout(timeout); reject(new Error("CDP WebSocket open failed")); }, { once: true });
    });
    this.ws.addEventListener("message", (event) => this.onMessage(event));
    this.ws.addEventListener("error", () => this.close());
    this.ws.addEventListener("close", () => {
      this.closed = true;
      for (const waiter of this.pending.values()) {
        clearTimeout(waiter.timeout);
        waiter.reject(new Error("CDP socket closed"));
      }
      this.pending.clear();
    });
    await this.send("Runtime.enable");
    await this.send("Page.enable");
    return this;
  }

  onMessage(event) {
    const message = parseCdpMessage(event.data);
    if (!message) {
      this.close();
      return;
    }
    if (message.id) {
      const waiter = this.pending.get(message.id);
      if (!waiter) return;
      clearTimeout(waiter.timeout);
      this.pending.delete(message.id);
      if (message.error) {
        // Keep the numeric CDP code on the rejection: classifyNativeWindowError
        // reads it directly instead of re-parsing the human-readable message,
        // which Codex builds are free to reword at any time.
        const error = new Error(`${message.error.message} (${message.error.code})`);
        error.cdpCode = message.error.code;
        waiter.reject(error);
      } else waiter.resolve(message.result);
      return;
    }
    for (const listener of this.listeners.get(message.method) ?? []) listener(message.params ?? {});
  }

  on(method, listener) {
    const listeners = this.listeners.get(method) ?? [];
    listeners.push(listener);
    this.listeners.set(method, listeners);
  }

  send(method, params = {}) {
    if (this.closed) return Promise.reject(new Error("CDP session is closed"));
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP command timed out: ${method}`));
      }, 10000);
      this.pending.set(id, { resolve, reject, timeout });
      try {
        this.ws.send(JSON.stringify({ id, method, params }));
      } catch (error) {
        clearTimeout(timeout);
        this.pending.delete(id);
        reject(error);
      }
    });
  }

  async evaluate(expression) {
    const result = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: false,
    });
    if (result.exceptionDetails) {
      const detail = result.exceptionDetails.exception?.description ?? result.exceptionDetails.text;
      throw new Error(`Renderer evaluation failed: ${detail}`);
    }
    return result.result?.value;
  }

  close() {
    for (const waiter of this.pending.values()) {
      clearTimeout(waiter.timeout);
      waiter.reject(new Error("CDP session closed"));
    }
    this.pending.clear();
    if (!this.closed) {
      try { this.ws.close(); } catch {}
    }
    this.closed = true;
  }
}

class BrowserIdentityAnchor {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.lifetime = new AbortController();
    this.ws.addEventListener("close", () => this.lifetime.abort());
    this.ws.addEventListener("error", () => this.close());
  }

  get signal() { return this.lifetime.signal; }
  get closed() { return this.signal.aborted; }

  async open() {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.close();
        reject(new Error("CDP browser identity WebSocket open timed out"));
      }, 5000);
      this.ws.addEventListener("open", () => { clearTimeout(timeout); resolve(); }, { once: true });
      this.ws.addEventListener("error", () => {
        clearTimeout(timeout);
        reject(new Error("CDP browser identity WebSocket open failed"));
      }, { once: true });
      this.ws.addEventListener("close", () => {
        clearTimeout(timeout);
        reject(new Error("CDP browser identity WebSocket closed during startup"));
      }, { once: true });
    });
    if (this.closed) throw new Error("CDP browser identity WebSocket is already closed");
    return this;
  }

  close() {
    if (!this.closed) {
      this.lifetime.abort();
      try { this.ws.close(); } catch {}
    }
  }
}

async function fetchCdpJson(port, resource, lifetime) {
  const timeout = AbortSignal.timeout(2000);
  const response = await fetch(`http://127.0.0.1:${port}${resource}`, {
    redirect: "error",
    signal: lifetime ? AbortSignal.any([lifetime, timeout]) : timeout,
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return await response.json();
}

async function listAppTargets(port, expectedBrowserId = null, lifetime) {
  const targets = await fetchCdpJson(port, "/json/list", lifetime);
  if (!Array.isArray(targets)) throw new Error("CDP target list is not an array");
  if (expectedBrowserId) {
    const version = await fetchCdpJson(port, "/json/version");
    const actualBrowserId = browserIdFromVersion(version, port);
    if (actualBrowserId !== expectedBrowserId) {
      throw new CdpIdentityMismatchError(
        `CDP browser identity changed from ${expectedBrowserId} to ${actualBrowserId}`,
      );
    }
  }
  return targets.filter((item) => isValidCdpPageTarget(item, port));
}

async function connectBrowserIdentityAnchor(port, expectedBrowserId) {
  const version = await fetchCdpJson(port, "/json/version");
  const actualBrowserId = browserIdFromVersion(version, port);
  if (actualBrowserId !== expectedBrowserId) {
    throw new CdpIdentityMismatchError(
      `CDP browser identity changed from ${expectedBrowserId} to ${actualBrowserId}`,
    );
  }
  return new BrowserIdentityAnchor(validatedDebuggerUrl(version, port)).open();
}

const THEME_CHOICES = {
  // "none" keeps the PowerShell side entirely away from Codex config.toml:
  // no appearanceTheme pin, no managed light-code/chrome keys, no transaction.
  // It renders like "auto" (the shell follows Codex/OS natively).
  appearance: new Set(["auto", "light", "dark", "none"]),
  ui: new Set(["wallpaper-only", "full"]),
  safeArea: new Set(["auto", "left", "right", "center", "none"]),
  taskMode: new Set(["auto", "ambient", "banner", "full", "off"]),
};

function normalizedUnit(value, name) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > 1) {
    throw new Error(`${name} must be null or a number between 0 and 1`);
  }
  return number;
}

function normalizedChoice(value, name, choices, fallback) {
  if (value === null || value === undefined || value === "") return fallback;
  if (!choices.has(value)) throw new Error(`${name} has an unsupported value: ${value}`);
  return value;
}

function normalizedText(value, name, fallback, maxLength = 120) {
  if (value === null || value === undefined || value === "") return fallback;
  if (typeof value !== "string" || value.length > maxLength || /[\u0000-\u001f]/.test(value)) {
    throw new Error(`${name} must be a short single-line string`);
  }
  return value;
}

function normalizedLoopbackStreamUrl(value) {
  if (value === null || value === undefined || value === "") return null;
  const text = normalizedText(value, "media.streamUrl", null, 400);
  let parsed;
  try {
    parsed = new URL(text);
  } catch {
    throw new Error("media.streamUrl must be an absolute URL");
  }
  const safePath = /^\/[A-Za-z0-9_-]{16,128}\/stream\.mp4$/.test(parsed.pathname);
  if (parsed.protocol !== "http:" || !LOOPBACK_HOSTS.has(parsed.hostname) || !parsed.port ||
      parsed.username || parsed.password || parsed.search || parsed.hash || !safePath) {
    throw new Error("media.streamUrl must be a tokenized loopback HTTP MP4 endpoint");
  }
  return parsed.href;
}

function isPathInside(rootPath, candidatePath) {
  const relative = path.relative(rootPath, candidatePath);
  return Boolean(relative) && !relative.startsWith(`..${path.sep}`) && relative !== ".." &&
    !path.isAbsolute(relative);
}

function normalizeRelativeMediaPath(value, name) {
  const relativePath = normalizedText(value, name, null, 240);
  if (!relativePath || path.isAbsolute(relativePath)) {
    throw new Error(`${name} must be a relative path`);
  }
  const normalized = path.normalize(relativePath);
  if (!isPathInside(".", normalized)) {
    throw new Error(`${name} must remain inside the Wallpaper Engine item directory`);
  }
  return normalized;
}

function normalizeWallpaperEngineReference(rawMedia) {
  if (rawMedia.source === null || rawMedia.source === undefined || rawMedia.source === "") {
    return null;
  }
  if (rawMedia.source !== "wallpaper-engine-local") {
    throw new Error("media.source has an unsupported value");
  }
  const workshopId = normalizedText(rawMedia.workshopId, "media.workshopId", null, 20);
  if (!workshopId || !/^\d{1,20}$/.test(workshopId)) {
    throw new Error("media.workshopId must be a numeric Workshop item ID");
  }
  const workshopRoot = normalizedText(rawMedia.workshopRoot, "media.workshopRoot", null, 1024);
  if (!workshopRoot || !path.isAbsolute(workshopRoot)) {
    throw new Error("media.workshopRoot must be an absolute Steam Workshop content path");
  }
  const normalizedRoot = path.normalize(workshopRoot).replace(/[\\/]+$/, "");
  if (!normalizedRoot.toLowerCase().endsWith(WALLPAPER_ENGINE_CONTENT_SUFFIX.toLowerCase())) {
    throw new Error("media.workshopRoot is not the Wallpaper Engine Workshop content directory");
  }
  return {
    workshopId,
    workshopRoot: normalizedRoot,
    relativePath: normalizeRelativeMediaPath(rawMedia.relativePath, "media.relativePath"),
  };
}

async function resolveWallpaperEngineMedia(reference) {
  const realWorkshopRoot = await fs.realpath(reference.workshopRoot);
  const workshopDirectory = path.resolve(reference.workshopRoot, reference.workshopId);
  if (!isPathInside(reference.workshopRoot, workshopDirectory)) {
    throw new Error("Wallpaper Engine Workshop item directory escaped its content root");
  }
  const realWorkshopDirectory = await fs.realpath(workshopDirectory);
  if (!isPathInside(realWorkshopRoot, realWorkshopDirectory)) {
    throw new Error("Wallpaper Engine Workshop item directory escaped through a link or junction");
  }
  const mediaPath = path.resolve(workshopDirectory, reference.relativePath);
  if (!isPathInside(workshopDirectory, mediaPath)) {
    throw new Error("Wallpaper Engine media escaped its item directory");
  }
  const realMediaPath = await fs.realpath(mediaPath);
  if (!isPathInside(realWorkshopDirectory, realMediaPath)) {
    throw new Error("Wallpaper Engine media escaped through a link or junction");
  }
  return realMediaPath;
}

async function resolvePerformanceProxy(rawMedia, themeDir) {
  if (rawMedia.proxy === null || rawMedia.proxy === undefined || rawMedia.proxy === "") return null;
  const relativePath = normalizeRelativeMediaPath(rawMedia.proxy, "media.proxy");
  const parts = relativePath.split(/[\\/]+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== "media-cache") {
    throw new Error("media.proxy must be a file directly inside media-cache");
  }
  const directoryName = path.basename(themeDir).toLowerCase();
  const parent = path.dirname(themeDir);
  const stateRoot = directoryName === "active-theme" ? parent
    : path.basename(parent).toLowerCase() === "themes" ? path.dirname(parent)
    : null;
  if (!stateRoot) throw new Error("media.proxy requires a managed theme directory");
  const cacheRoot = path.resolve(stateRoot, "media-cache");
  const proxyPath = path.resolve(stateRoot, relativePath);
  if (!isPathInside(cacheRoot, proxyPath)) {
    throw new Error("media.proxy escaped media-cache");
  }
  const [realCacheRoot, realProxyPath] = await Promise.all([
    fs.realpath(cacheRoot),
    fs.realpath(proxyPath),
  ]);
  if (!isPathInside(realCacheRoot, realProxyPath)) {
    throw new Error("media.proxy escaped media-cache through a link or junction");
  }
  if (!new Set([".mp4", ".webm"]).has(path.extname(realProxyPath).toLowerCase())) {
    throw new Error("media.proxy must be an MP4 or WebM video");
  }
  return realProxyPath;
}

async function readVideoSignature(videoPath, extension) {
  const handle = await fs.open(videoPath, "r");
  try {
    const buffer = Buffer.alloc(64);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    const header = buffer.subarray(0, bytesRead);
    if (extension === ".mp4" && header.length >= 12 && header.toString("ascii", 4, 8) === "ftyp") {
      return "video/mp4";
    }
    if (extension === ".webm" && header.length >= 4 &&
        header[0] === 0x1a && header[1] === 0x45 && header[2] === 0xdf && header[3] === 0xa3) {
      return "video/webm";
    }
  throw new Error(`Video container signature does not match ${extension}`);
  } finally {
    await handle.close();
  }
}

function sameFileStat(left, right) {
  return left.isFile() && right.isFile()
    && left.dev === right.dev
    && left.ino === right.ino
    && left.size === right.size
    && left.mtimeMs === right.mtimeMs
    && left.ctimeMs === right.ctimeMs;
}

function isContainedRelativePath(relativePath) {
  return relativePath !== ""
    && !path.isAbsolute(relativePath)
    && relativePath !== ".."
    && !relativePath.startsWith(`..${path.sep}`);
}

async function loadSafeCss(themeRoot) {
  const cssPath = path.join(themeRoot, "theme.css");
  let handle;
  try {
    handle = await fs.open(cssPath, fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW ?? 0));
  } catch (error) {
    if (error.code === "ENOENT") return null;
    if (error.code === "ELOOP") throw new Error("Theme Safe CSS must not be a symbolic link");
    throw error;
  }
  try {
    const before = await handle.stat();
    if (!before.isFile() || before.size < 1 || before.size > MAX_SAFE_CSS_BYTES) {
      throw new Error(`Theme Safe CSS must be a non-empty file no larger than ${MAX_SAFE_CSS_BYTES} bytes`);
    }
    const bytes = await handle.readFile();
    const after = await handle.stat();
    if (!sameFileStat(before, after) || bytes.length !== after.size) {
      throw new Error("Theme Safe CSS changed while being loaded");
    }
    const { source, runtimeSource, validation } = decodeAndValidateSafeCss(bytes);
    return { path: cssPath, runtimeSource, source, stat: after, validation };
  } finally {
    await handle.close();
  }
}

export async function loadTheme(themeDir, preferenceOptions = {}) {
  const realThemeDir = await fs.realpath(themeDir);
  const themePath = path.join(realThemeDir, "theme.json");
  const themeText = await fs.readFile(themePath, "utf8");
  const raw = JSON.parse(themeText);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Theme root must be an object");
  }
  if (raw.schemaVersion !== 1) {
    throw new Error("Theme must use schemaVersion 1");
  }
  const image = normalizedText(raw.image, "image", null, 240);
  if (!image || path.isAbsolute(image)) throw new Error("Theme image must be a relative path");
  const imagePath = path.resolve(realThemeDir, image);
  const relativeImage = path.relative(realThemeDir, imagePath);
  if (!isContainedRelativePath(relativeImage)) {
    throw new Error("Theme image must remain inside the selected theme directory");
  }
  const rawMedia = raw.media && typeof raw.media === "object" && !Array.isArray(raw.media)
    ? raw.media : {};
  const streamUrl = normalizedLoopbackStreamUrl(rawMedia.streamUrl);
  const sceneStream = rawMedia.type === "scene";
  if (sceneStream !== Boolean(streamUrl)) {
    throw new Error("media.type scene and media.streamUrl must be used together");
  }
  if (sceneStream && (typeof rawMedia.codec !== "string" ||
      !/^avc1\.[0-9a-f]{6}$/.test(rawMedia.codec))) {
    throw new Error(
      "Scene streams require media.codec avc1.XXYYZZ as measured from the stream's avcC box",
    );
  }
  const wallpaperEngineReference = normalizeWallpaperEngineReference(rawMedia);
  const mediaFile = normalizedText(raw.image, "image", null, 240);
  if (!mediaFile || path.isAbsolute(mediaFile)) throw new Error("Theme media must be a relative path");
  const imageExtensions = new Set([".png", ".jpg", ".jpeg", ".webp"]);
  const videoExtensions = new Set([".mp4", ".webm"]);
  const expectedRelativePath = wallpaperEngineReference?.relativePath;
  if (expectedRelativePath && path.normalize(mediaFile) !== expectedRelativePath) {
    throw new Error("Theme image must match media.relativePath for Wallpaper Engine media");
  }
  let sourceMediaPath;
  if (wallpaperEngineReference) {
    try {
      sourceMediaPath = await resolveWallpaperEngineMedia(wallpaperEngineReference);
    } catch (error) {
      // The Steam Workshop item can disappear after the theme was captured
      // (Steam uninstalled or the subscription removed). Fall back to the
      // managed media inside the theme directory; every containment check
      // below still applies to the fallback path.
      sourceMediaPath = path.resolve(realThemeDir, mediaFile);
      if (!isPathInside(realThemeDir, sourceMediaPath) || !await fileExists(sourceMediaPath)) {
        throw error;
      }
    }
  } else {
    sourceMediaPath = path.resolve(realThemeDir, mediaFile);
  }
  if (!wallpaperEngineReference && !isPathInside(realThemeDir, sourceMediaPath)) {
    throw new Error("Theme media must remain inside the selected theme directory");
  }
  const sourceExtension = path.extname(sourceMediaPath).toLowerCase();
  if (!imageExtensions.has(sourceExtension) && !videoExtensions.has(sourceExtension)) {
    throw new Error(`Unsupported theme media format: ${sourceExtension || "missing"}`);
  }
  if (wallpaperEngineReference && sceneStream) {
    throw new Error("Scene stream previews must be copied into the managed theme directory");
  }
  if (wallpaperEngineReference && !videoExtensions.has(sourceExtension)) {
    throw new Error("Wallpaper Engine direct references only support MP4 or WebM video media");
  }
  const realMediaPath = wallpaperEngineReference
    ? await resolvePerformanceProxy(rawMedia, realThemeDir) || sourceMediaPath
    : await fs.realpath(sourceMediaPath);
  const extension = path.extname(realMediaPath).toLowerCase();
  if (!wallpaperEngineReference && !isPathInside(realThemeDir, realMediaPath)) {
    throw new Error("Theme media cannot escape through a link or junction");
  }
  const sourceMediaType = videoExtensions.has(extension) ? "video" : "image";
  const inferredMediaType = sceneStream ? "stream" : sourceMediaType;
  const requestedMediaType = normalizedChoice(
    rawMedia.type,
    "media.type",
    new Set(["image", "video", "scene"]),
    sourceMediaType,
  );
  if ((!sceneStream && requestedMediaType !== sourceMediaType) ||
      (sceneStream && sourceMediaType !== "image")) {
    throw new Error(`Theme media type ${requestedMediaType} does not match ${extension}`);
  }
  const playbackRate = rawMedia.playbackRate === null || rawMedia.playbackRate === undefined
    ? 1 : Number(rawMedia.playbackRate);
  if (!Number.isFinite(playbackRate) || playbackRate < 0.25 || playbackRate > 2) {
    throw new Error("media.playbackRate must be between 0.25 and 2");
  }
  const opacity = rawMedia.opacity === null || rawMedia.opacity === undefined
    ? 1 : Number(rawMedia.opacity);
  if (!Number.isFinite(opacity) || opacity < 0 || opacity > 1) {
    throw new Error("media.opacity must be between 0 and 1");
  }
  const art = raw.art && typeof raw.art === "object" && !Array.isArray(raw.art) ? raw.art : {};
  const palette = raw.palette && typeof raw.palette === "object" && !Array.isArray(raw.palette)
    ? { ...raw.palette } : {};
  const legacyColors = raw.colors && typeof raw.colors === "object" && !Array.isArray(raw.colors)
    ? raw.colors : {};
  if (palette.accent === undefined && legacyColors.accent !== undefined) {
    // macOS Theme v1 packs name this field `colors`; Windows renders the same value as `palette`.
    palette.accent = legacyColors.accent;
  } else if (typeof palette.accent === "string" && typeof legacyColors.accent === "string"
    && palette.accent.trim() !== legacyColors.accent.trim()) {
    throw new Error("Theme palette.accent conflicts with colors.accent");
  }
  const rawColors = raw.colors && typeof raw.colors === "object" && !Array.isArray(raw.colors)
    ? raw.colors : null;
  const colorKeys = [
    "background", "panel", "panelAlt", "accent", "accentAlt", "secondary",
    "highlight", "text", "muted", "line",
  ];
  const colors = {
    background: normalizeThemeColor(rawColors?.background, "#071116"),
    panel: normalizeThemeColor(rawColors?.panel, "#0b1a20"),
    panelAlt: normalizeThemeColor(rawColors?.panelAlt, "#10272c"),
    accent: normalizeThemeColor(rawColors?.accent, "#7cff46"),
    accentAlt: normalizeThemeColor(rawColors?.accentAlt, "#b8ff3d"),
    secondary: normalizeThemeColor(rawColors?.secondary, "#36d7e8"),
    highlight: normalizeThemeColor(rawColors?.highlight, "#642a8c"),
    text: normalizeThemeColor(rawColors?.text, "#e9fff1"),
    muted: normalizeThemeColor(rawColors?.muted, "#9ebdb3"),
    line: normalizeThemeColor(rawColors?.line, "rgba(124, 255, 70, .28)"),
  };
  let themeAccent = null;
  if (typeof palette.accent === "string" && palette.accent.trim()) {
    themeAccent = palette.accent.trim();
    if (!/^(?:#[\da-f]{3,8}|(?:rgb|hsl|oklch|oklab)\([^;{}]{1,96}\))$/i.test(themeAccent)) {
      throw new Error("palette.accent is not a supported CSS color");
    }
  }
  const theme = {
    schemaVersion: 1,
    id: normalizeThemeText(raw.id, "custom", 80, "id", themePath),
    name: normalizeThemeText(raw.name, "Codex Dream Skin", 80, "name", themePath),
    brandSubtitle: normalizeThemeText(raw.brandSubtitle, "CODEX DREAM SKIN", 120, "brandSubtitle", themePath),
    tagline: normalizeThemeText(raw.tagline, "Make something wonderful.", 120, "tagline", themePath),
    projectPrefix: normalizeThemeText(raw.projectPrefix, "选择项目 · ", 120, "projectPrefix", themePath),
    projectLabel: normalizeThemeText(raw.projectLabel, "◉  选择项目", 120, "projectLabel", themePath),
    statusText: normalizeThemeText(raw.statusText, "DREAM SKIN ONLINE", 120, "statusText", themePath),
    quote: normalizeThemeText(raw.quote, "MAKE SOMETHING WONDERFUL", 120, "quote", themePath),
    image: mediaFile,
    appearance: normalizedChoice(raw.appearance, "appearance", THEME_CHOICES.appearance, "none"),
    ui: normalizedChoice(raw.ui, "ui", THEME_CHOICES.ui, "wallpaper-only"),
    wallpaperFraming: normalizeWallpaperFraming(raw.wallpaperFraming),
    art: {
      focusX: normalizedUnit(art.focusX, "art.focusX"),
      focusY: normalizedUnit(art.focusY, "art.focusY"),
      safeArea: normalizedChoice(art.safeArea, "art.safeArea", THEME_CHOICES.safeArea, "auto"),
      taskMode: normalizedChoice(art.taskMode, "art.taskMode", THEME_CHOICES.taskMode, "auto"),
    },
    ...(themeAccent ? { palette: { accent: themeAccent } } : {}),
    media: {
      type: sceneStream ? "video" : inferredMediaType,
      playbackRate,
      opacity,
    },
    colorMode: rawColors ? "explicit" : "auto",
    explicitColorKeys: rawColors ? colorKeys.filter((key) => Object.hasOwn(rawColors, key)) : [],
    colors,
  };
  if (sceneStream) {
    theme.media.streamUrl = streamUrl;
    // The theme's codec was measured from the stream's avcC box when the
    // scene theme was written; pass it through instead of assuming a constant.
    theme.media.codec = rawMedia.codec;
  }
  if (wallpaperEngineReference) {
    theme.media.source = "wallpaper-engine-local";
  }
  const userTransparency = await readThemeTransparency(theme.id, { preferencesPath: themePreferencesPath("win32"), ...preferenceOptions });
  if (userTransparency !== undefined) theme.userTransparency = userTransparency;
  const [themeStat, mediaStat, safeCss] = await Promise.all([
    fs.stat(themePath),
    fs.stat(realMediaPath),
    loadSafeCss(realThemeDir),
  ]);
  if (!mediaStat.isFile()) throw new Error("Theme media is not a file");
  if (mediaStat.size < 1) throw new Error("Theme media cannot be empty");
  const fingerprintHash = createHash("sha256").update(themeText, "utf8").update("\0");
  let mediaBytes = null;
  let mediaMime = null;
  let artMime = null;
  if (sourceMediaType === "image") {
    if (mediaStat.size > MAX_ART_BYTES) {
      throw new Error(`Theme image exceeds the ${MAX_ART_BYTES / 1024 / 1024} MB limit`);
    }
    mediaBytes = await fs.readFile(realMediaPath);
    if (mediaBytes.length < 1 || mediaBytes.length > MAX_ART_BYTES) {
      throw new Error(`Theme image must be between 1 byte and ${MAX_ART_BYTES / 1024 / 1024} MB`);
    }
    const artMetadata = readImageMetadata(mediaBytes, extension);
    if (!artMetadata) {
      throw new Error("Theme image metadata is invalid or exceeds the 16384px / 50MP safety limit");
    }
    theme.artMetadata = artMetadata;
    artMime = extension === ".jpg" || extension === ".jpeg" ? "image/jpeg"
      : extension === ".webp" ? "image/webp" : "image/png";
    mediaMime = sceneStream ? "video/mp4" : artMime;
    fingerprintHash.update(mediaBytes);
  } else {
    if (mediaStat.size > MAX_VIDEO_BYTES) {
      throw new Error(`Theme video exceeds the ${MAX_VIDEO_BYTES / 1024 / 1024} MB limit`);
    }
    mediaMime = await readVideoSignature(realMediaPath, extension);
    theme.artMetadata = { ratio: 16 / 9 };
    fingerprintHash
      .update(String(mediaStat.size))
      .update("\0")
      .update(String(mediaStat.mtimeMs));
  }
  theme.media.mime = mediaMime;
  theme.media.size = mediaStat.size;
  fingerprintHash
    .update(JSON.stringify({ userTransparency: theme.userTransparency }))
    .update("\0");
  // A palette upgrade must invalidate the rendering cache without orphaning
  // the saved layout of a user's fixed night print.
  const layoutCss = theme.id === "leafvein" && nightLayoutCss(safeCss?.source);
  if (layoutCss && layoutCss !== safeCss.source) {
    theme.layoutKey = fingerprintHash.copy().update(layoutCss).digest("hex").slice(0, 20);
  }
  const fingerprint = fingerprintHash.update(safeCss?.source ?? "").digest("hex");
  return {
    theme,
    themePath,
    imagePath: realMediaPath,
    mediaPath: realMediaPath,
    imageBytes: sourceMediaType === "image" ? mediaBytes : null,
    safeCss: safeCss?.source ?? "",
    safeCssRuntime: safeCss?.runtimeSource ?? "",
    safeCssPath: safeCss?.path ?? null,
    safeCssStatus: safeCss ? "validated" : "none",
    mediaBytes,
    artMime,
    mediaMime,
    mediaSize: mediaStat.size,
    mediaType: inferredMediaType,
    mediaStreamUrl: streamUrl,
    fingerprint,
    sourceStamp: `${themeStat.size}:${themeStat.mtimeMs}:${mediaStat.size}:${mediaStat.mtimeMs}:` +
      (safeCss ? `${safeCss.stat.size}:${safeCss.stat.mtimeMs}` : "none"),
  };
}

export async function loadPayload(themeDir = path.join(root, "assets"), candidateTheme = null, meterDisplay = Boolean(process.env.LEAFVEIN_USAGE_CLI)) {
  const loadedTheme = candidateTheme ?? await loadTheme(themeDir);
  const [css, template, paper] = await Promise.all([
    fs.readFile(path.join(root, "assets", "dream-skin.css"), "utf8"),
    loadPrint(root,meterDisplay,loadedTheme.imageBytes),
    paperStyle(root,loadedTheme),
  ]);
  // The wallpaper never enters full UI mode. Exclude its inactive selectors
  // before the renderer builds :has() markers or Chromium indexes the rules.
  // Apply the block delimiters to the bundled stylesheet only.
  const workspaceOnly = loadedTheme.theme.id === "leafvein" && loadedTheme.theme.ui === "wallpaper-only";
  const baseCss = workspaceOnly
    ? css.replace(/\/\* @full-ui \*\/[\s\S]*?\/\* @end-full-ui \*\//g, "")
    : css;
  const styled = paper.css ? `${baseCss}\n${paper.css}\n` : baseCss;
  const combinedCss = workspaceOnly ? workspaceStyle(styled) : styled;
  // Static image themes ship their wallpaper as the CSS art layer. Scene
  // stream themes must NOT: the staged poster can be a placeholder (it has
  // shipped as the bundled reference portrait), and painting it on the body
  // replaces Codex's own loading page with an unrelated picture until the
  // video layer attaches. Streams carry the wallpaper through
  // #codex-dream-skin-media; runtime poster transport still swaps in a real
  // captured frame if the video element is ever reclaimed.
  const isImageArt = loadedTheme.mediaType === "image" && Boolean(loadedTheme.imageBytes);
  const artDataUrl = isImageArt
    ? `data:${loadedTheme.artMime ?? "image/png"};base64,${loadedTheme.imageBytes.toString("base64")}`
    : "";
  const styleRevision = createHash("sha256").update(combinedCss).digest("hex").slice(0, 20);
  // Stable for both image and video themes; loadTheme already folds media bytes
  // (or size+mtime for video) plus Safe CSS into the fingerprint.
  loadedTheme.theme.artKey = loadedTheme.fingerprint.slice(0, 20);
  if (posterTransport) {
    loadedTheme.theme.media = { ...(loadedTheme.theme.media || {}), transport: "poster" };
  }
  const revision = createHash("sha256")
    .update(SKIN_VERSION)
    .update(combinedCss)
    .update(paper.night || "")
    .update(template)
    .update(JSON.stringify(loadedTheme.theme))
    .digest("hex")
    .slice(0, 20);
  // Every replacement uses a function so String.prototype.replace never
  // interprets $$, $&, $` or $' inside the substituted JSON. Theme text is
  // user-controlled (theme.json legitimately allows "$"), and a literal-string
  // replacement would splice the template source back into the payload -- a
  // stray "$`" produced a SyntaxError, while "$&"/"$$" silently corrupted the
  // theme name. Verified compat-profile overrides (if any landed before this
  // build) are folded in first via the same function-replacement discipline.
  const payload = template
    .replace("__DREAM_SKIN_CSS_JSON__", () => JSON.stringify(combinedCss))
    .replace("__DREAM_SKIN_ART_JSON__", () => JSON.stringify(artDataUrl))
    .replace("__DREAM_SKIN_NIGHT_JSON__", () => JSON.stringify(paper.night ? "data:image/png;base64," + paper.night.toString("base64") : ""))
    .replace("__DREAM_SKIN_THEME_JSON__", () => JSON.stringify(loadedTheme.theme))
    .replace("__DREAM_SKIN_VERSION_JSON__", () => JSON.stringify(SKIN_VERSION))
    .replace("__DREAM_SKIN_STYLE_REVISION_JSON__", () => JSON.stringify(styleRevision))
    .replace("__DREAM_SKIN_PAYLOAD_REVISION_JSON__", () => JSON.stringify(revision));
  // Defence in depth for every caller, not just --check-payload: a template
  // splice leaves an unreplaced placeholder token behind and usually breaks the
  // syntax outright, so refuse to hand a corrupted script to the renderer.
  if (/__DREAM_SKIN_[A-Z0-9_]+_JSON__/.test(payload)) {
    throw new Error("Payload placeholders were not fully replaced");
  }
  try {
    // Compile-only: this parses the payload and discards the result. It never
    // runs the renderer script here.
    new Function(payload);
  } catch (error) {
    throw new Error(`Payload failed to parse as JavaScript: ${error.message}`);
  }
  const { imageBytes: _imageBytes, mediaBytes: _mediaBytes, ...themeState } = loadedTheme;
  return { ...themeState, payload, revision };
}

export function isOpacityOnlyThemeChange(previous, next) {
  if (!previous || !next ||
      previous.mediaPath !== next.mediaPath ||
      previous.mediaType !== next.mediaType ||
      previous.mediaMime !== next.mediaMime ||
      previous.mediaSize !== next.mediaSize) return false;
  const withoutOpacity = (theme) => {
    const comparable = structuredClone(theme);
    if (comparable.media) delete comparable.media.opacity;
    return comparable;
  };
  return JSON.stringify(withoutOpacity(previous.theme)) === JSON.stringify(withoutOpacity(next.theme)) &&
    previous.theme?.media?.opacity !== next.theme?.media?.opacity;
}

async function fileExists(filePath) {
  if (!filePath) return false;
  try {
    return (await fs.stat(filePath)).isFile();
  } catch (error) {
    if (error?.code === "ENOENT") return false;
    throw error;
  }
}

async function readThemeSourceStamp(loadedTheme) {
  const [themeStat, imageStat, cssStat] = await Promise.all([
    fs.stat(loadedTheme.themePath),
    fs.stat(loadedTheme.mediaPath ?? loadedTheme.imagePath),
    fs.stat(path.join(path.dirname(loadedTheme.themePath), "theme.css")).catch((error) => {
      if (error.code === "ENOENT") return null;
      throw error;
    }),
  ]);
  return `${themeStat.size}:${themeStat.mtimeMs}:${imageStat.size}:${imageStat.mtimeMs}:` +
    (cssStat ? `${cssStat.size}:${cssStat.mtimeMs}` : "none");
}

async function connectTarget(target, port) {
  return new CdpSession(target, port).open();
}

async function connectCodexTargets(port, timeoutMs, expectedBrowserId, reportOnboarding = false) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const targets = await listAppTargets(port, expectedBrowserId);
      const connected = [];
      let onboarding = false;
      for (const target of targets) {
        let session;
        try {
          session = await connectTarget(target, port);
          const probe = await probeSession(session);
          if (probe?.codex) connected.push({ target, session, probe });
          else {
            if (probe?.onboarding) onboarding = true;
            if (probe?.excludedPetSurface && !await cleanupExcludedSurface(session)) {
              throw new Error("Excluded Pet surface cleanup did not verify");
            }
            session.close();
          }
        } catch (error) {
          session?.close();
          lastError = error;
        }
      }
      if (connected.length) return connected;
      if (reportOnboarding && expectedBrowserId && onboarding) return null;
      lastError = new Error("No page matched the expected Codex shell markers");
    } catch (error) {
      if (error instanceof CdpIdentityMismatchError ||
          (expectedBrowserId && error.cause?.code === "ECONNREFUSED")) throw error;
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 350));
  }
  throw new Error(`No verified Codex renderer on 127.0.0.1:${port}: ${lastError?.message ?? "timed out"}`);
}

export async function transferVideoToSession(session, loadedPayload, openingId = null, early = false, allowSound = false) {
  if (!loadedPayload?.mediaPath ||
      (loadedPayload.mediaType && loadedPayload.mediaType !== "video")) {
    throw new Error("Video transfer requires a loaded video theme");
  }
  const mediaPath = loadedPayload.mediaPath;
  const mediaMime = loadedPayload.mediaMime;
  const mediaSize = loadedPayload.mediaSize;
  if (!["video/mp4", "video/webm"].includes(mediaMime) ||
      !Number.isSafeInteger(mediaSize) || mediaSize < 1 || mediaSize > MAX_VIDEO_BYTES) {
    throw new Error("Video transfer metadata is invalid");
  }
  const stat = await fs.stat(mediaPath);
  if (!stat.isFile() || stat.size !== mediaSize) {
    throw new Error("Theme video changed before transfer completed");
  }
  let stateExpression = "window.__CODEX_DREAM_SKIN_STATE__";
  if (openingId !== null) {
    if (typeof openingId !== 'string' || !/^[a-f0-9]{24}$/.test(openingId)) throw new Error('Invalid opening id');
    stateExpression = openingBridge(early)+'?.receiver("'+openingId+'")';
  }
  const began = await session.evaluate(
    `${stateExpression}?.beginMedia(${JSON.stringify({ mime: mediaMime, size: mediaSize })}) === true`,
  );
  if (!began) throw new Error("Renderer rejected the video transfer");
  const handle = await fs.open(mediaPath, "r");
  let offset = 0;
  let chunks = 0;
  try {
    // Keep at most two opening chunks in flight. The receiver verifies the
    // byte position of each one. Other video themes retain their old protocol.
    const buffer = Buffer.alloc(VIDEO_CHUNK_BYTES * (openingId === null ? 1 : 2));
    while (offset < mediaSize) {
      const length = Math.min(buffer.length, mediaSize - offset);
      const { bytesRead } = await handle.read(buffer, 0, length, offset);
      if (bytesRead < 1) throw new Error("Theme video ended during transfer");
      const pending = [];
      for (let pos = 0; pos < bytesRead; pos += VIDEO_CHUNK_BYTES) {
        const encoded = buffer.toString("base64", pos, Math.min(pos + VIDEO_CHUNK_BYTES, bytesRead));
        const position = openingId === null ? "" : "," + (offset + pos);
        pending.push(session.evaluate(
          `${stateExpression}?.appendMedia(${JSON.stringify(encoded)}${position}) === true`,
        ));
      }
      const accepted = await Promise.all(pending);
      if (!accepted.every(Boolean)) throw new Error("Renderer rejected a video transfer chunk");
      offset += bytesRead;
      chunks += pending.length;
    }
  } finally {
    await handle.close();
  }
  const completedStat = await fs.stat(mediaPath);
  if (!completedStat.isFile() || completedStat.size !== stat.size ||
      completedStat.mtimeMs !== stat.mtimeMs) {
    throw new Error("Theme video changed during transfer");
  }
  const fallback = openingId !== null && allowSound === true;
  const committed = await session.evaluate(stateExpression + (fallback ? "?.commitMedia(true)" : "?.commitMedia() === true"));
  if (fallback && committed === "audio") return { bytes: offset, chunks, needsAudio: true };
  if (committed !== true) throw new Error("Renderer rejected the completed video transfer");
  return { bytes: offset, chunks };
}

export async function setOpacityOnSession(session, value) {
  const opacity = normalizedUnit(value, "media.opacity");
  if (opacity === null) throw new Error("media.opacity must be a number between 0 and 1");
  const applied = await session.evaluate(`(() => {
    const requested = ${JSON.stringify(opacity)};
    const actual = window.__CODEX_DREAM_SKIN_STATE__?.setWallpaperReveal?.(requested);
    return Number.isFinite(actual) && Math.abs(actual - requested) < 0.000001;
  })()`);
  if (!applied) throw new Error("Renderer rejected the wallpaper reveal update");
  return opacity;
}

export async function setStreamCspBypass(session, enabled) {
  const requested = enabled === true;
  if (session.dreamSkinStreamCspBypass === requested) return requested;
  await session.send("Page.setBypassCSP", { enabled: requested });
  session.dreamSkinStreamCspBypass = requested;
  // Re-enabling the bypass needs one more reload to reach the live document,
  // so the once-per-session reload marker resets with the bypass.
  if (!requested) session.dreamSkinStreamCspReloaded = false;
  return requested;
}

async function reloadForStreamCspBypass(session, streamEnabled, streamUrl) {
  // Chromium only applies Page.setBypassCSP to documents loaded after the
  // flag flips; the live document keeps its original CSP and still rejects
  // the loopback stream (measured on Codex 26.1103). Reload once per session
  // when a reinjection fallback is attached — the load fallback and the
  // registered early script reapply the theme on the next document. The
  // per-session marker prevents reload loops.
  if (!streamEnabled || session.dreamSkinStreamCspReloaded ||
      !session.dreamSkinStreamReinjectOnLoad) {
    return false;
  }
  // Documents born after a reload (or attached before load with the bypass
  // already set) can fetch the loopback stream; reloading those merely
  // flashes the UI on every theme re-apply. Probe first, reload only when
  // the live document is actually blocked.
  if (streamUrl) {
    try {
      const allowed = await session.evaluate(
        `(async () => {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 2500);
          try {
            await fetch(${JSON.stringify(streamUrl)}, { cache: 'no-store', signal: controller.signal });
            clearTimeout(timer);
            return true;
          } catch (error) {
            clearTimeout(timer);
            return error && error.name === 'AbortError';
          }
        })()`,
        { awaitPromise: true },
      );
      if (allowed === true) {
        session.dreamSkinStreamCspReloaded = true;
        return false;
      }
    } catch {
      // Probe failures fall through to the reload path.
    }
  }
  session.dreamSkinStreamCspReloaded = true;
  try {
    await session.send("Page.reload", { ignoreCache: false });
    console.log("[dream-skin] reloaded target once so the stream CSP bypass takes effect");
  } catch (error) {
    console.error(`[dream-skin] stream CSP reload failed: ${error.message}`);
  }
  return true;
}

async function applyToSession(session, loadedPayload) {
  const streamEnabled = Boolean(loadedPayload.mediaStreamUrl);
  await setStreamCspBypass(session, streamEnabled);
  if (await reloadForStreamCspBypass(session, streamEnabled, loadedPayload.mediaStreamUrl)) {
    // The bypass only reaches the next document; yield this pass and let the
    // load fallback plus the registered early script reapply the theme.
    return { reloaded: true };
  }
  try {
    const result = await session.evaluate(loadedPayload.payload);
    if (loadedPayload.mediaType === "video" && !streamEnabled) {
      await transferVideoToSession(session, loadedPayload);
    }
    return result;
  } catch (error) {
    if (streamEnabled) {
      await setStreamCspBypass(session, false).catch(() => {});
    }
    throw error;
  }
}

export function earlyPayloadFor(payload, revision) {
  return `(() => {
    ${earlySurfaceGuard}
    const cancelKey = "__CODEX_DREAM_SKIN_EARLY_CANCEL__";
    if (typeof window[cancelKey] === "function") window[cancelKey]();
    const generationKey = "__CODEX_DREAM_SKIN_EARLY_GENERATION__";
    const appliedKey = "__CODEX_DREAM_SKIN_EARLY_APPLIED__";
    const generation = ${JSON.stringify(revision)};
    window[generationKey] = generation;
    delete window[appliedKey];
    let observer = null;
    let bootstrapTimer = null;
    let timeout = null;
    let stopped = false;
    const stop = () => {
      stopped = true;
      observer?.disconnect();
      observer = null;
      document.removeEventListener?.("DOMContentLoaded", install);
      if (window[cancelKey] === stop) delete window[cancelKey];
      if (bootstrapTimer) clearInterval(bootstrapTimer);
      bootstrapTimer = null;
      if (timeout) clearTimeout(timeout);
      timeout = null;
    };
    const install = () => {
      if (stopped || window[generationKey] !== generation) { stop(); return true; }
      const root = document.documentElement;
      // The shared renderer can install against documentElement before body is
      // committed; requiring body here would create a visible unskinned first
      // frame on cold navigation.
      if (!root) return false;
      const surface = ${watchProbe};
      if (surface.onboarding) { stop(); return true; }
      if (!surface.codex) return false;
      stop();
      ${payload};
      window[appliedKey] = generation;
      return true;
    };
    window[cancelKey] = stop;
    if (install()) return;
    // A restored shell may be inserted in one commit, several seconds after
    // DOMContentLoaded. Apply before the first paint of the new workspace.
    if (typeof MutationObserver === "function") {
      observer = new MutationObserver(install);
      observer.observe(document, { childList: true, subtree: true });
    }
    document.addEventListener?.("DOMContentLoaded", install, { once: true });
    bootstrapTimer = setInterval(install, 250);
    timeout = setTimeout(stop, 10000);
  })()`;
}

// Resolve the race in one renderer task. Once the watcher takes over, a
// queued bootstrap must never replace the layout that adopted the playing film.
export function finishEarlyPayload(session, revision) {
  return session.evaluate(`(() => {
    window.__CODEX_DREAM_SKIN_EARLY_CANCEL__?.();
    return window.__CODEX_DREAM_SKIN_EARLY_APPLIED__ === ${JSON.stringify(revision)};
  })()`);
}

async function registerEarlyPayload(session, payload, revision) {
  const result = await session.send("Page.addScriptToEvaluateOnNewDocument", {
    source: earlyPayloadFor(payload, revision),
  });
  return result.identifier ?? null;
}

async function removeEarlyPayload(session, identifier) {
  if (!identifier || session.closed) return;
  await session.send("Page.removeScriptToEvaluateOnNewDocument", { identifier }).catch(() => {});
  // Removing the registration only affects future documents. A current
  // document awaiting the shell must not be able to re-apply after detach.
  await session.evaluate("window.__CODEX_DREAM_SKIN_EARLY_CANCEL__?.()").catch(() => {});
}


function nextOperationToken() {
  operationSequence += 1;
  return `${process.pid}:${Date.now()}:${operationSequence}`;
}

function operationKindMessage(kind) {
  if (kind === "pause") return "正在暂停皮肤…";
  if (kind === "switch") return "正在切换主题…";
  return "正在应用皮肤…";
}

function operationUiExpression(action, token, state = "loading", message = "") {
  const config = { action, token, state, message };
  return `(() => {
    const config = ${JSON.stringify(config)};
    const hostId = ${JSON.stringify(OPERATION_UI_HOST_ID)};
    const registryKey = ${JSON.stringify(OPERATION_UI_REGISTRY_KEY)};
    const css = ${JSON.stringify(OPERATION_UI_CSS)};
    const revealDelayMs = 16;
    const minimumLoadingMs = 700;
    const stateTtl = (value) => value === "loading" ? 180000
      : value === "success" ? 1800 : value === "cancelled" ? 2400 : 6000;
    const issuedAt = (value) => Number(String(value).split(":")[1]) || 0;
    const positionInMainArea = (host) => {
      const main = document.querySelector(${selectorLiterals.shell}) ||
        document.querySelector("main") ||
        document.querySelector('[role="main"]') || document.documentElement;
      const rect = main.getBoundingClientRect();
      const top = Math.max(0, rect.top);
      const left = Math.max(0, rect.left);
      const width = Math.max(1, Math.min(innerWidth - left, rect.width || innerWidth));
      const height = Math.max(1, Math.min(innerHeight - top, rect.height || innerHeight));
      host.style.setProperty("--dream-skin-operation-top", String(top) + "px");
      host.style.setProperty("--dream-skin-operation-left", String(left) + "px");
      host.style.setProperty("--dream-skin-operation-width", String(width) + "px");
      host.style.setProperty("--dream-skin-operation-height", String(height) + "px");
    };
    const clearTimer = (timer) => { if (timer) clearTimeout(timer); };
    const removeHost = (expectedToken, force = false) => {
      const host = document.getElementById(hostId);
      const registry = window[registryKey];
      if (!force && host?.dataset.operationToken !== expectedToken) return false;
      if (!force && registry?.token && registry.token !== expectedToken) return false;
      clearTimer(registry?.showTimer);
      clearTimer(registry?.expiryTimer);
      clearTimer(registry?.terminalTimer);
      host?.remove();
      if (force || registry?.token === expectedToken) delete window[registryKey];
      return true;
    };
    if (config.action === "clear") {
      removeHost("", true);
      return { visible: false, cleared: true };
    }
    if (config.action === "hide") {
      return { visible: false, removed: removeHost(config.token) };
    }
    let host = document.getElementById(hostId);
    if (config.action === "show") {
      const currentIssuedAt = Number(host?.dataset.operationIssuedAt || 0);
      if (host?.dataset.operationToken !== config.token && currentIssuedAt > issuedAt(config.token)) {
        return { visible: false, stale: true };
      }
      removeHost("", true);
      host = document.createElement("div");
      host.id = hostId;
      host.dataset.operationToken = config.token;
      host.dataset.operationIssuedAt = String(issuedAt(config.token));
      host.dataset.state = config.state;
      host.setAttribute("role", "status");
      host.setAttribute("aria-live", "polite");
      host.setAttribute("aria-atomic", "true");
      const rgb = getComputedStyle(document.body || document.documentElement).backgroundColor.match(/\\d+(?:\\.\\d+)?/g)?.map(Number);
      const light = rgb?.length >= 3
        ? (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) > 150
        : matchMedia("(prefers-color-scheme: light)").matches;
      host.dataset.tone = light ? "light" : "dark";
      positionInMainArea(host);
      const shadow = host.attachShadow({ mode: "open" });
      const styleNode = document.createElement("style");
      styleNode.textContent = css;
      const statusNode = document.createElement("div");
      statusNode.className = "status";
      const indicator = document.createElement("span");
      indicator.className = "indicator";
      indicator.setAttribute("aria-hidden", "true");
      const messageNode = document.createElement("span");
      messageNode.className = "message";
      messageNode.textContent = config.message;
      statusNode.append(indicator, messageNode);
      shadow.append(styleNode, statusNode);
      document.documentElement.append(host);
      const registry = {
        token: config.token,
        startedAt: Date.now(),
        showTimer: null,
        expiryTimer: null,
        terminalTimer: null,
      };
      registry.showTimer = setTimeout(() => {
        const current = document.getElementById(hostId);
        if (current?.dataset.operationToken === config.token) current.dataset.visible = "true";
      }, revealDelayMs);
      registry.expiryTimer = setTimeout(() => removeHost(config.token), stateTtl(config.state));
      window[registryKey] = registry;
      return { visible: true, state: config.state };
    }
    if (!host || host.dataset.operationToken !== config.token) {
      return { visible: false, stale: true };
    }
    const registry = window[registryKey];
    clearTimer(registry?.terminalTimer);
    clearTimer(registry?.expiryTimer);
    positionInMainArea(host);
    const terminal = config.state === "success" || config.state === "error" || config.state === "cancelled";
    const remainingLoadingMs = terminal && host.dataset.state === "loading" && registry?.startedAt
      ? Math.max(0, registry.startedAt + minimumLoadingMs - Date.now())
      : 0;
    if (remainingLoadingMs > 0 && registry?.token === config.token) {
      registry.terminalTimer = setTimeout(() => {
        const current = document.getElementById(hostId);
        const currentRegistry = window[registryKey];
        if (current?.dataset.operationToken !== config.token || currentRegistry?.token !== config.token) return;
        current.dataset.state = config.state;
        current.dataset.visible = "true";
        const currentMessage = current.shadowRoot?.querySelector(".message");
        if (currentMessage) currentMessage.textContent = config.message;
        clearTimer(currentRegistry.expiryTimer);
        currentRegistry.expiryTimer = setTimeout(() => removeHost(config.token), stateTtl(config.state));
      }, remainingLoadingMs);
      return { visible: true, state: "loading", deferred: true };
    }
    host.dataset.state = config.state;
    host.dataset.visible = "true";
    const messageNode = host.shadowRoot?.querySelector(".message");
    if (messageNode) messageNode.textContent = config.message;
    if (registry?.token === config.token) {
      registry.expiryTimer = setTimeout(() => removeHost(config.token), stateTtl(config.state));
    }
    return { visible: true, state: config.state };
  })()`;
}

async function updateOperationUi(session, action, token, state, message, timeoutMs = 10000) {
  if (session.closed) return false;
  const result = await session.evaluate(
    operationUiExpression(action, token, state, message),
    timeoutMs,
  );
  return Boolean(result?.visible || result?.cleared || result?.removed);
}

async function bestEffortOperationUi(session, action, token, state, message, timeoutMs = 10000) {
  try {
    return await updateOperationUi(session, action, token, state, message, timeoutMs);
  } catch (error) {
    console.error(`[dream-skin] client status unavailable: ${error.message}`);
    return false;
  }
}

async function presentOperationUi(session, token, state, message, timeoutMs = 10000) {
  const updated = await bestEffortOperationUi(
    session, "update", token, state, message, timeoutMs,
  );
  if (updated) return true;
  return bestEffortOperationUi(session, "show", token, state, message, timeoutMs);
}

async function removeFromSession(session) {
  try {
    return await session.evaluate(`(() => {
      window.__CODEX_DREAM_SKIN_EARLY_CANCEL__?.();
      delete window.__CODEX_DREAM_SKIN_EARLY_GENERATION__;
      delete window.__CODEX_DREAM_SKIN_EARLY_APPLIED__;
      window.__CODEX_DREAM_SKIN_DISABLED__ = true;
      const state = window.__CODEX_DREAM_SKIN_STATE__;
      let cleaned = false;
      try { cleaned = Boolean(state?.cleanup && state.cleanup()); } catch {}
      if (cleaned) return true;
      const root = document.documentElement;
      for (const attribute of [...(root?.attributes || [])]) {
        if (attribute.name.startsWith('data-dream-')) root.removeAttribute(attribute.name);
      }
      for (const property of [...(root?.style || [])]) {
        if (property.startsWith('--dream-') || property.startsWith('--ds-')) {
          root.style.removeProperty(property);
        }
      }
      for (const node of document.querySelectorAll('[data-ds-part]')) {
        node.removeAttribute('data-ds-part');
      }
      const sheets = window.__CODEX_DREAM_SKIN_STYLE_SHEETS__;
      if (sheets && 'adoptedStyleSheets' in document) {
        document.adoptedStyleSheets = [...document.adoptedStyleSheets]
          .filter((sheet) => !sheets.has(sheet));
      }
      delete window.__CODEX_DREAM_SKIN_STYLE_SHEETS__;
      try { if (state?.artUrl) URL.revokeObjectURL(state.artUrl); } catch {}
      try { if (state?.nightArtUrl) URL.revokeObjectURL(state.nightArtUrl); } catch {}
      document.getElementById('codex-dream-skin-style')?.remove();
      document.getElementById('codex-dream-skin-chrome')?.remove();
      document.getElementById('codex-dream-skin-media')?.remove();
      delete window.__CODEX_DREAM_SKIN_STATE__;
      return true;
    })()`);
  } finally {
    await setStreamCspBypass(session, false).catch(() => {});
  }
}

async function verifyRemovedSession(session) {
  return session.evaluate(`(() => {
    const root = document.documentElement;
    const hasAttributes = [...root.attributes].some((attribute) =>
      attribute.name.startsWith('data-dream-'));
    const hasVariables = [...root.style].some((property) =>
      property.startsWith('--dream-') || property.startsWith('--ds-'));
    const hasParts = Boolean(document.querySelector('[data-ds-part]'));
    const sheets = window.__CODEX_DREAM_SKIN_STYLE_SHEETS__;
    const hasSheets = Boolean(sheets?.size && 'adoptedStyleSheets' in document &&
      [...document.adoptedStyleSheets].some((sheet) => sheets.has(sheet)));
    return !hasAttributes && !hasVariables && !hasParts && !hasSheets &&
      !document.getElementById('codex-dream-skin-style') &&
      !document.getElementById('codex-dream-skin-media') &&
      !document.getElementById('leafvein-print') && !document.getElementById('leafvein-layout') &&
      !window.__CODEX_DREAM_SKIN_EARLY_CANCEL__ && !window.__CODEX_DREAM_SKIN_STATE__;
  })()`);
}

export async function cleanupExcludedSurface(session) {
  if (!await removeFromSession(session)) return false;
  return verifyRemovedSession(session);
}

export async function verifySession(
  session,
  targetId,
  expectedThemeId = null,
  expectedRevision = null,
) {
  const nativeWindow = await inspectTargetWindow(session, targetId);
  return session.evaluate(`(() => {
    const box = (node) => {
      if (!node) return null;
      const r = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      const opacity = Number.parseFloat(style.opacity);
      const right = Number.isFinite(r.right) ? r.right : r.x + r.width;
      const bottom = Number.isFinite(r.bottom) ? r.bottom : r.y + r.height;
      let cssVisible = r.width > 0 && r.height > 0 && style.display !== 'none' &&
        style.visibility !== 'hidden' && style.visibility !== 'collapse' &&
        style.contentVisibility !== 'hidden' && (!Number.isFinite(opacity) || opacity > 0);
      try {
        if (typeof node.checkVisibility === 'function') {
          cssVisible = cssVisible && node.checkVisibility({
            checkOpacity: true,
            checkVisibilityCSS: true,
          });
        }
      } catch {}
      const intersectsViewport = right > 0 && bottom > 0 && r.x < innerWidth && r.y < innerHeight;
      return {
        x: Math.round(r.x), y: Math.round(r.y),
        width: Math.round(r.width), height: Math.round(r.height),
        visible: Boolean(node.isConnected !== false && cssVisible && intersectsViewport),
        withinViewport: r.x >= 0 && r.y >= 0 && right <= innerWidth + 1 && bottom <= innerHeight + 1,
      };
    };
    const activeNodes = (selector) => [...document.querySelectorAll(selector)]
      .filter((node) => !node.closest?.(${selectorLiterals.inactivePage}));
    // Hidden home-icon is an intentional theme rule: use ancestry for signals,
    // and the existing visibility test only for measured layout landmarks.
    const firstActive = (selector) => activeNodes(selector)[0] ?? null;
    const firstVisible = (selector) => {
      const nodes = activeNodes(selector);
      return nodes.find((node) => box(node)?.visible) ?? nodes[0] ?? null;
    };
    const homeIndicator = firstActive(${selectorLiterals.homeIcon});
    const homeSignal = homeIndicator ?? firstActive(${selectorLiterals.gameSource}) ??
      firstActive(${selectorLiterals.suggestions});
    const homeRoute = homeSignal?.closest(${selectorLiterals.homeContainer}) ?? null;
    // Codex 26.721.x can render the home content before home-icon. Reuse the
    // already-resolved semantic home container so a healthy home session is
    // not rejected solely because the stricter home-icon selector is late.
    const home = firstVisible(${selectorLiterals.home}) ?? homeRoute;
    const suggestions = home?.querySelector(${selectorLiterals.suggestions}) ?? null;
    const cardButtons = suggestions ? [...suggestions.querySelectorAll('button')] : [];
    const cards = cardButtons.map(box);
    const visibleCards = cards.filter((item) => item?.visible);
    const suggestionLabels = cardButtons.flatMap((button) => {
      const expectedColor = getComputedStyle(button).color;
      return [...button.querySelectorAll('*')]
        .filter((node) => [...node.childNodes].some((child) =>
          child.nodeType === 3 && child.textContent.trim()))
        .map((node) => ({
          ...box(node),
          text: String(node.textContent ?? "").trim().slice(0, 80),
          color: getComputedStyle(node).color,
          expectedColor,
        }));
    });
    const visibleSuggestionLabels = suggestionLabels.filter((item) => item?.visible);
    const suggestionLabelColorsMatch = visibleSuggestionLabels.every((item) =>
      item.color === item.expectedColor);
    const settingsAnchor = firstVisible(${selectorLiterals.settings}) ||
      firstVisible(${selectorLiterals.appearance}) ||
      firstVisible(${selectorLiterals.preview});
    const runtime = window.__CODEX_DREAM_SKIN_STATE__;
    const adopted = runtime?.styleMode === 'adopted' &&
      [...document.adoptedStyleSheets].includes(runtime.styleSheet);
    const fallback = runtime?.styleMode === 'style' &&
      document.getElementById('codex-dream-skin-style') === runtime.styleNode;
    // Codex 26.721+ moved the real home content out of home.firstElementChild's
    // descendant chain: that wrapper now only holds the (usually empty) native
    // .home-banners slot, and the actual content became its sibling instead
    // (see #244). Prefer a sibling of the banner-holding wrapper when present;
    // fall back to the pre-26.721 first-child chain (deepest visible node)
    // otherwise, so older Codex builds keep working unchanged.
    const homeChildren = home?.children ? Array.from(home.children) : [];
    const bannerHolder = homeChildren.find((el) => el.querySelector(${selectorLiterals.banners}));
    const siblingCandidates = homeChildren.filter((el) => el !== bannerHolder).map(box);
    const heroChain = [];
    for (let node = home?.firstElementChild ?? null; node && heroChain.length < 3;
      node = node.firstElementChild) heroChain.push(node);
    const boxableChain = heroChain.filter((node) => typeof node?.getBoundingClientRect === "function");
    const chainCandidates = boxableChain.map(box);
    const hero = siblingCandidates.find((item) => item?.visible && item.width >= 280 && item.height >= 120)
      ?? chainCandidates.findLast((item) => item?.visible)
      ?? siblingCandidates.find((item) => item?.visible)
      ?? box(boxableChain[boxableChain.length - 1]);
    const result = {
      setupFailed: document[Symbol.for('leafvein.setup-failed.v1')] === true,
      installed: document.documentElement.getAttribute('data-dream-skin') === 'active',
      version: runtime?.version ?? null,
      expectedVersion: ${JSON.stringify(SKIN_VERSION)},
      themeId: runtime?.themeId ?? null,
      revision: runtime?.revision ?? null,
      styleMode: runtime?.styleMode ?? null,
      stylePresent: Boolean(adopted || fallback),
      scope: runtime?.scope ?? null,
      businessClassPollution: [...document.querySelectorAll('[class]')].filter((node) =>
        [...node.classList].some((name) => /^(?:dream-|codex-dream-skin(?:-|$))/.test(name))
      ).length,
      mediaType: window.__CODEX_DREAM_SKIN_STATE__?.config?.mediaType ?? 'image',
      transport: window.__CODEX_DREAM_SKIN_STATE__?.config?.transport ?? 'video',
      posterReady: Boolean(window.__CODEX_DREAM_SKIN_STATE__?.posterArtUrl),
      mediaStream: Boolean(window.__CODEX_DREAM_SKIN_STATE__?.config?.streamUrl),
      streamStats: window.__CODEX_DREAM_SKIN_STATE__?.streamStats ?? null,
      wallpaperReveal: window.__CODEX_DREAM_SKIN_STATE__?.config?.wallpaperReveal ?? null,
      mediaPresent: Boolean(document.getElementById('codex-dream-skin-media')),
      mediaReady: Boolean(window.__CODEX_DREAM_SKIN_STATE__?.mediaUrl),
      mediaElementOpacity: (() => {
        const media = document.getElementById('codex-dream-skin-media');
        const style = media ? getComputedStyle(media) : null;
        return style ? style.opacity : null;
      })(),
      homePresent: Boolean(home),
      suggestionsPresent: Boolean(suggestions),
      homeSurface: box(home),
      settingsAnchor: box(settingsAnchor),
      hero,
      cards,
      visibleCardCount: visibleCards.length,
      suggestionLabels,
      suggestionLabelColorsMatch,
      composer: box(firstVisible(${selectorLiterals.composer})),
      shell: box(firstVisible(${selectorLiterals.shell})),
      sidebar: box(firstVisible(${selectorLiterals.sidebar})),
      // Only the installed renderer can confirm an embedded Dot pane.
      // Keep the pre-install workspace eligibility probe independent.
      thread: box(firstVisible(${selectorLiterals.thread}) ??
        firstVisible('main[data-ds-part="main"] [data-lv-dot="root"] .messages-scroll[data-ds-part="thread"]')),
      header: box(firstVisible(${selectorLiterals.header})),
      genericMain: box(firstVisible('[data-ds-part="main"], [data-ds-part="home"]')),
      genericInput: box(firstVisible('[data-ds-part="composer"]')),
      nativeWindow: ${JSON.stringify(nativeWindow)},
      documentVisibility: document.visibilityState ?? null,
      documentHidden: document.hidden === true,
      viewport: { width: innerWidth, height: innerHeight },
      documentOverflow: {
        x: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        y: document.documentElement.scrollHeight > document.documentElement.clientHeight,
      },
    };
    const homeScope = result.scope?.baseState === 'home' || result.homePresent;
    const l1ScopePass = result.scope?.level === 'L1' &&
      Array.isArray(result.scope?.missingL1) && result.scope.missingL1.length === 0;
    const genericStructurePass = l1ScopePass && Boolean(result.genericMain?.visible) &&
      Boolean(result.genericInput?.visible || (homeScope && result.homeSurface?.visible));
    const l0SettingsPass = result.scope?.level === 'L0' &&
      result.scope?.baseState === 'settings' && Boolean(result.settingsAnchor?.visible);
    // Codex 26.11xx degrades Home and thread scopes to L0 because that build
    // omits the header tint marker, even though the shell, sidebar and the page
    // surface are plainly visible. Accept those L0 pages so a rendered
    // conversation is not reported as a structural failure that aborts the
    // whole start. A collapsed sidebar needs the page anchors below.
    const l0SurfacePass = result.scope?.level === 'L0' &&
      Boolean(result.shell?.visible && result.sidebar?.visible) &&
      (Boolean(result.settingsAnchor?.visible) ||
       Boolean(result.homeSurface?.visible) ||
       Boolean((result.composer ?? result.genericInput)?.visible));
    // When the app removes the sidebar entirely, only accept the main
    // renderer with its own header and visible page. Home must still pass
    // the full composer, viewport and suggestions checks below.
    const compactPass = ${mainApp} && Boolean(result.shell?.visible && result.header?.visible) &&
      ((result.scope?.baseState === 'thread' && Boolean(result.thread?.visible)) ||
       (result.scope?.baseState === 'home' && Boolean(result.homeSurface?.visible)));
    const structurePass = l0SettingsPass || l0SurfacePass || compactPass || (l1ScopePass &&
      (Boolean(result.shell?.visible && result.sidebar?.visible) || genericStructurePass));
    const documentPass = result.documentVisibility === 'visible' && !result.documentHidden;
    const viewportPass = result.viewport.width >= ${MIN_RENDERER_VIEWPORT_WIDTH} &&
      result.viewport.height >= ${MIN_RENDERER_VIEWPORT_HEIGHT};
    const nativeWindowPass = result.nativeWindow?.pass === true;
    // Codex 26.721.x (Chrome/150) cannot resolve a native window for our target
    // even when that window is real, focused and on-screen (-32000), and older
    // builds omit the Browser domain outright (-32601). The injector classifies
    // both as unsupported; in that case fall back to the renderer's own
    // visibility evidence instead of failing every install. documentPass and
    // viewportPass below stay hard requirements, so a genuinely hidden or
    // collapsed window still fails closed. Mirrors the macOS
    // assessRendererVerification fallbackWindowPass. See #256.
    const fallbackWindowPass = result.nativeWindow?.unsupported === true;
    const windowPass = nativeWindowPass || fallbackWindowPass;
    const expectedThemeId = ${JSON.stringify(expectedThemeId)};
    const expectedRevision = ${JSON.stringify(expectedRevision)};
    const payloadPass = (!expectedThemeId || result.themeId === expectedThemeId) &&
      (!expectedRevision || result.revision === expectedRevision);
    result.expectedThemeId = expectedThemeId;
    result.expectedRevision = expectedRevision;
    result.readiness = {
      windowPass, documentPass, viewportPass, structurePass,
      nativeWindowPass, fallbackWindowPass,
    };
    // A visible shell can coexist with a Home composer pushed below the window.
    // Mere intersection is insufficient: the observed Windows regression left
    // only 37px of a 98px composer inside a 600px viewport. Keep this requirement
    // scoped to Home, since tool/settings pages can legitimately omit input.
    const homeComposer = result.composer ?? result.genericInput;
    result.homeComposerPass = !homeScope || Boolean(
      homeComposer?.visible && homeComposer.withinViewport
    );
    const homePass = !homeScope || (
      result.homeComposerPass &&
      result.homePresent && Boolean(result.homeSurface?.visible) &&
      ((result.hero?.visible && result.hero.width >= 280 && result.hero.height >= 120) ||
        Boolean(result.genericMain?.visible)) &&
      (!result.suggestionsPresent || result.visibleCardCount === 0 || (
        result.suggestionLabels.filter((item) => item?.visible).length >= result.visibleCardCount &&
        result.suggestionLabelColorsMatch
      ))
    );
    // A hidden document whose shell is installed, structured and in-viewport
    // is a deferred-render session, not a failed one: the renderer's revival
    // machinery (stream revive / element rebuild on visibilitychange) starts
    // the wallpaper the moment the user actually looks at the window. Requiring
    // live visibility and streaming evidence here fails every start launched
    // while the user is in another maximized window.
    const visibilityDeferred = !documentPass && windowPass && viewportPass && structurePass &&
      result.installed && result.stylePresent;
    result.readiness.visibilityDeferred = visibilityDeferred;
    result.pass = result.installed && result.version === result.expectedVersion &&
      result.stylePresent && result.businessClassPollution === 0 && !result.documentOverflow.x &&
      windowPass && (documentPass || visibilityDeferred) && viewportPass && structurePass &&
      payloadPass && homePass &&
      (visibilityDeferred || result.mediaType !== 'video' ||
        (result.transport === 'poster'
          ? result.posterReady
          : (Number.isFinite(result.wallpaperReveal) && result.wallpaperReveal >= 0 &&
          result.wallpaperReveal <= 1 &&
          result.mediaPresent && result.mediaReady && result.mediaElementOpacity === '1' &&
          (!result.mediaStream ||
            (result.streamStats?.chunks > 0 && result.streamStats?.bytes > 0)))));
    return result;
  })()`);
}

async function waitForVerifiedSession(
  session,
  targetId,
  timeoutMs,
  expectedThemeId = null,
  expectedRevision = null,
) {
  const deadline = Date.now() + timeoutMs;
  let lastResult;
  let lastError;
  while (Date.now() < deadline) {
    try {
      lastResult = await verifySession(session, targetId, expectedThemeId, expectedRevision);
      lastError = null;
      if (lastResult.pass) return lastResult;
    } catch (error) {
      lastError = error;
      if (session.closed) break;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  if (!lastResult && lastError) throw lastError;
  return lastResult;
}

async function runBeginOperation(options) {
  const connected = await connectCodexTargets(options.port, options.timeoutMs, options.browserId);
  const operationToken = options.operationToken ?? nextOperationToken();
  let shown = false;
  try {
    const results = await Promise.all(connected.map(({ session }) => presentOperationUi(
      session,
      operationToken,
      "loading",
      operationKindMessage(options.operationKind),
      Math.max(250, Math.floor(options.timeoutMs / 2)),
    )));
    shown = results.some(Boolean);
  } finally {
    for (const { session } of connected) session.close();
  }
  if (!shown) throw new Error("Could not show operation progress in the verified Codex renderer");
  process.stdout.write(`${operationToken}\n`);
}

async function runFinishOperation(options) {
  const connected = await connectCodexTargets(options.port, options.timeoutMs, options.browserId);
  let shown = false;
  try {
    const results = await Promise.all(connected.map(({ session }) => presentOperationUi(
      session,
      options.operationToken,
      options.operationUiState,
      options.operationMessage,
      Math.max(250, Math.floor(options.timeoutMs / 2)),
    )));
    shown = results.some(Boolean);
  } finally {
    for (const { session } of connected) session.close();
  }
  if (!shown) throw new Error("Could not show the completed operation state in the verified Codex renderer");
}

async function runOneShot(options) {
  const connected = await connectCodexTargets(options.port, options.timeoutMs, options.browserId,
    options.mode === "verify" && !options.reload);
  if (connected === null) {
    console.log(JSON.stringify({ mode: "verify", port: options.port, pending: options.fromTray ? "hidden" : "onboarding", targets: [] }));
    process.exitCode = 2;
    return;
  }
  const operationToken = options.mode === "once" || options.mode === "remove"
    ? options.operationToken ?? nextOperationToken()
    : null;
  if (operationToken) {
    const message = options.mode === "remove" ? "正在暂停皮肤…" : "正在准备皮肤…";
    const action = options.operationToken ? presentOperationUi : (session, token, state, text) =>
      bestEffortOperationUi(session, "show", token, state, text);
    await Promise.all(connected.map(({ session }) => action(
      session, operationToken, "loading", message,
    )));
  }
  let loadedPayload = null;
  try {
    loadedPayload = (options.mode === "once" || options.mode === "verify" || options.reload)
      ? await loadPayload(options.themeDir, null, options.mode === "verify" ? options.verifyMeter : undefined) : null;
  } catch (error) {
    if (operationToken) {
      await Promise.all(connected.map(({ session }) => presentOperationUi(
        session, operationToken, "error", "皮肤准备失败",
      )));
    }
    for (const { session } of connected) session.close();
    throw error;
  }
  const results = [];

  try {
    if (options.fromTray && !await revealWorkspace(connected.map(item => item.session)).catch(() => false)) {
      console.log(JSON.stringify({ mode: "verify", port: options.port, pending: "hidden", targets: [] }));
      process.exitCode = 2;
      return;
    }
    for (const { target, session, probe } of connected) {
      try {
        if (options.mode === "remove") await removeFromSession(session);
        else if (options.mode === "once") {
          if (operationToken) {
            await bestEffortOperationUi(
              session, "update", operationToken, "loading",
              `正在应用「${loadedPayload.theme.name}」…`,
            );
          }
          await applyToSession(session, loadedPayload);
          await new Promise((resolve) => setTimeout(resolve, 850));
        }
        if (options.reload) {
          await session.send("Page.reload", { ignoreCache: true });
          await new Promise((resolve) => setTimeout(resolve, 1600));
          if (options.mode !== "remove") {
            if (operationToken) {
              await presentOperationUi(
                session, operationToken, "loading",
                `正在应用「${loadedPayload.theme.name}」…`,
              );
            }
            await applyToSession(session, loadedPayload);
          }
        }
        if (operationToken) {
          await presentOperationUi(
            session,
            operationToken,
            "loading",
            options.mode === "remove" ? "正在确认皮肤已暂停…" : "正在检查显示效果…",
          );
        }
        const verified = options.mode === "remove"
          ? await verifyRemovedSession(session)
          : (options.reload || options.mode === "once" || options.mode === "verify")
            ? await waitForVerifiedSession(
              session,
              target.id,
              options.timeoutMs,
              loadedPayload?.theme.id ?? null,
              loadedPayload?.revision ?? null,
            )
            : await verifySession(session, target.id);
        results.push({ targetId: target.id, markers: probe.markers, result: verified });
        if (operationToken) {
          const passed = options.mode === "remove" ? verified === true : verified?.pass;
          await presentOperationUi(
            session,
            operationToken,
            passed ? "success" : "error",
            passed
              ? options.mode === "remove" ? "皮肤已暂停" : `已应用「${loadedPayload.theme.name}」`
              : options.mode === "remove" ? "暂停校验失败" : "显示校验失败",
          );
        }
      } catch (error) {
        if (operationToken) {
          await presentOperationUi(
            session,
            operationToken,
            "error",
            options.mode === "remove" ? "暂停失败，请重试" : "应用失败，请重试",
          );
        }
        results.push({ targetId: target.id, markers: probe?.markers, error: error.message });
      } finally {
        session.close();
      }
    }
  } finally {
    for (const { session } of connected) session.close();
  }
  console.log(JSON.stringify({ mode: options.mode, port: options.port, targets: results }, null, 2));
  const failed = results.length === 0 || results.some((item) =>
    item.error || (options.mode === "remove" ? item.result !== true : !item.result?.pass));
  if (failed) process.exitCode = 2;
}

const coldArrivalStateExpr = `(() => ({
  hidden: document.hidden === true,
  focused: typeof document.hasFocus === "function" ? document.hasFocus() : true,
  hasBeenActive: globalThis.navigator?.userActivation?.hasBeenActive === true,
  timeOrigin: globalThis.performance?.timeOrigin,
  seen: Boolean(document[Symbol.for("leafvein.intro.v1")] || document[Symbol.for("leafvein.arrival.v1")]),
}))()`;

const markOpeningSeen = 'document[Symbol.for("leafvein.intro.v1")] = true';

export function createColdOpeningGate({enabled,port,native=false,now=Date.now,windowMs=10000,maxPlateRetries=1}={}){
  const allowed=native===true||port===9437;
  let until=enabled&&allowed?now()+windowMs:0;
  let claimed=false,inFlight=false,failures=0,ownerTargetId=null;
  const appliesTo=(url,paused,themeId)=>Boolean(enabled && allowed && !paused && themeId==='leafvein' && isMainLaunchUrl(url));
  return {
    appliesTo,
    tryBegin(url,paused,themeId,targetId=null){
      if(claimed||inFlight||now()>=until||!appliesTo(url,paused,themeId))return false;
      if(ownerTargetId!==null&&targetId!==null&&targetId!==ownerTargetId)return false;
      if(ownerTargetId===null&&targetId!==null)ownerTargetId=targetId;
      inFlight=true;
      return true;
    },
    withinWindow:()=>until>0&&now()<until,
    remainingMs:()=>until>0?Math.max(0,until-now()):0,
    markOnboarding(){claimed=true;until=0;inFlight=false},
    markSettled(){claimed=true;until=0;inFlight=false},
    recordFailure({alreadyShown=false}={}){
      inFlight=false;
      if(alreadyShown||++failures>maxPlateRetries||now()>=until){
        claimed=true;until=0;return false;
      }
      return true;
    },
    release(){inFlight=false},
    state:()=>({until,claimed,inFlight,failures,ownerTargetId})
  };
}

export async function attemptColdArrival({
  session,
  target,
  root: arrivalRoot = root,
  coldGate,
  paused = false,
  themeId = "leafvein",
  isClosed: isWatchClosed = () => false,
  signal = null,
  prepareFn = null,
  loadArrivalFn = loadArrival,
  sendOpeningFn = sendOpening,
  transferFn = transferVideoToSession,
  retryDelayMs = 250,
  sleep = null,
} = {}) {
  const targetId = target?.id ?? null;
  const isClosed = () => signal?.aborted || isWatchClosed();
  if (!coldGate.tryBegin(target?.url, paused, themeId, targetId)) {
    return { status: "not-claimed", first: false };
  }
  const suppressLateOpening = async () => {
    if (!session?.closed) {
      await session.evaluate(markOpeningSeen).catch(() => {});
    }
  };
  const waitFor = async (wait) => {
    if (wait <= 0) return true;
    try {
      if (sleep) await sleep(wait);
      else await delay(wait, undefined, signal ? { signal } : undefined);
      return true;
    } catch (error) {
      if (error?.name === "AbortError") return false;
      throw error;
    }
  };
  const isValidWatchProbe = (value) => Boolean(
    value && typeof value === "object" && typeof value.onboarding === "boolean",
  );
  const isValidHostState = (value) => Boolean(
    value && typeof value === "object"
    && typeof value.hidden === "boolean"
    && typeof value.focused === "boolean"
    && typeof value.seen === "boolean",
  );
  let initialHost = null;
  const hostStopReason = (state) => {
    if (!isValidHostState(state)) return "unknown-state";
    if (state.seen) return "already-shown";
    initialHost ??= state;
    if (state.hasBeenActive || state.timeOrigin !== initialHost.timeOrigin ||
        (target?.id ?? null) !== targetId) return "skipped";
    return null;
  };
  const settleWithoutOpening = async (status) => {
    coldGate.markSettled();
    if (status !== "already-shown") await suppressLateOpening();
    return { status, first: false };
  };
  const retryOrStop = async (alreadyShown = false) => {
    const expiredBefore = !coldGate.withinWindow();
    if (!coldGate.recordFailure({ alreadyShown })) {
      if (!alreadyShown) await suppressLateOpening();
      return { retry: false, status: expiredBefore ? "expired" : "failed" };
    }
    const slept = await waitFor(Math.min(retryDelayMs, Math.floor(coldGate.remainingMs() / 2)));
    if (!slept || isClosed() || session.closed) return { retry: false, status: "closed" };
    const expiredAfterSleep = !coldGate.withinWindow();
    if (!coldGate.tryBegin(target?.url, paused, themeId, targetId)) {
      if (!coldGate.state().claimed) {
        coldGate.markSettled();
        await suppressLateOpening();
      }
      return { retry: false, status: expiredAfterSleep ? "expired" : "failed" };
    }
    return { retry: true, status: null };
  };
  try {
    let prepared = false;
    // The first document can precede native window activation. Bound grace
    // by both the gate clock and requested sleeps, even with a frozen clock.
    let focusGrace = { budget: 1500, floor: null };
    for (;;) {
      if (isClosed() || session.closed) {
        coldGate.release();
        return { status: "closed", first: false };
      }
      if (!coldGate.withinWindow()) {
        coldGate.markSettled();
        await suppressLateOpening();
        return { status: "expired", first: false };
      }
      const probe = await session.evaluate(watchProbe).catch(() => null);
      if (isClosed() || session.closed) {
        coldGate.release();
        return { status: "closed", first: false };
      }
      if (!coldGate.withinWindow()) {
        coldGate.markSettled();
        await suppressLateOpening();
        return { status: "expired", first: false };
      }
      if (!isValidWatchProbe(probe)) {
        const outcome = await retryOrStop(false);
        if (!outcome.retry) return { status: outcome.status, first: false };
        continue;
      }
      if (probe.onboarding) {
        coldGate.markOnboarding();
        return { status: "onboarding", first: false };
      }
      if (probe.excludedPetSurface) {
        coldGate.release();
        return { status: "excluded", first: false };
      }
      const state = await session.evaluate(coldArrivalStateExpr).catch(() => null);
      if (isClosed() || session.closed) {
        coldGate.release();
        return { status: "closed", first: false };
      }
      if (!coldGate.withinWindow()) {
        coldGate.markSettled();
        await suppressLateOpening();
        return { status: "expired", first: false };
      }
      const reason = hostStopReason(state);
      if (reason) return settleWithoutOpening(reason);
      if (state.hidden || !state.focused) {
        if (!focusGrace) return settleWithoutOpening("unfocused");
        const remaining = coldGate.remainingMs();
        focusGrace.floor ??= Math.max(0, remaining - focusGrace.budget);
        const budget = Math.min(focusGrace.budget, remaining - focusGrace.floor);
        if (!(budget > 0)) return settleWithoutOpening("unfocused");
        const wait = Math.min(80, budget);
        focusGrace.budget = budget - wait;
        if (!await waitFor(wait)) {
          coldGate.release();
          return { status: "closed", first: false };
        }
        // Keep ownership and repeat all surface checks without spending a retry.
        continue;
      }
      if (focusGrace?.floor != null && coldGate.remainingMs() < focusGrace.floor) {
        return settleWithoutOpening("unfocused");
      }
      // Once foreground was observed, even a plate retry must not wait for refocus.
      focusGrace = null;
      if (prepareFn && !prepared) {
        try {
          await prepareFn(session);
        } catch (error) {
          if (isClosed() || session.closed) {
            coldGate.release();
            return { status: "closed", first: false };
          }
          coldGate.markSettled();
          throw error;
        }
        prepared = true;
        if (isClosed() || session.closed) {
          coldGate.release();
          return { status: "closed", first: false };
        }
        if (!coldGate.withinWindow()) {
          coldGate.markSettled();
          await suppressLateOpening();
          return { status: "expired", first: false };
        }
      }
      let plate = null;
      try {
        plate = await loadArrivalFn(arrivalRoot);
      } catch {
        plate = null;
      }
      if (!plate) {
        const outcome = await retryOrStop(false);
        if (!outcome.retry) return { status: outcome.status, first: false };
        continue;
      }
      // Re-check original 10 s deadline and host state right after reading the plate.
      if (isClosed() || session.closed) {
        coldGate.release();
        return { status: "closed", first: false };
      }
      if (!coldGate.withinWindow()) {
        coldGate.markSettled();
        await suppressLateOpening();
        return { status: "expired", first: false };
      }
      const postProbe = await session.evaluate(watchProbe).catch(() => null);
      if (isClosed() || session.closed) {
        coldGate.release();
        return { status: "closed", first: false };
      }
      if (!coldGate.withinWindow()) {
        coldGate.markSettled();
        await suppressLateOpening();
        return { status: "expired", first: false };
      }
      if (!isValidWatchProbe(postProbe)) {
        coldGate.markSettled();
        await suppressLateOpening();
        return { status: "unknown-state", first: false };
      }
      if (postProbe.onboarding) {
        coldGate.markOnboarding();
        return { status: "onboarding", first: false };
      }
      if (postProbe.excludedPetSurface) {
        coldGate.release();
        return { status: "excluded", first: false };
      }
      const postState = await session.evaluate(coldArrivalStateExpr).catch(() => null);
      // Final synchronous gate right after the last await and before evaluate(plate).
      if (isClosed() || session.closed) {
        coldGate.release();
        return { status: "closed", first: false };
      }
      if (!coldGate.withinWindow()) {
        coldGate.markSettled();
        await suppressLateOpening();
        return { status: "expired", first: false };
      }
      const postReason = hostStopReason(postState);
      if (postReason) return settleWithoutOpening(postReason);
      if (postState.hidden || !postState.focused) {
        return settleWithoutOpening("unfocused");
      }
      let shown = false;
      let evalFailed = false;
      try {
        shown = Boolean(await session.evaluate(plate));
      } catch {
        evalFailed = true;
      }
      if (evalFailed) {
        const alreadyShown = Boolean(await session.evaluate(
          'Boolean(document[Symbol.for("leafvein.intro.v1")]||document[Symbol.for("leafvein.arrival.v1")])',
        ).catch(() => true));
        if (alreadyShown) {
          coldGate.markSettled();
          return { status: "already-shown", first: false };
        }
        const outcome = await retryOrStop(false);
        if (!outcome.retry) return { status: outcome.status, first: false };
        continue;
      }
      coldGate.markSettled();
      if (shown) {
        // Do not wait for the film to reach the renderer before probing
        // the workspace. Only the verified surface gets native bindings.
        void sendOpeningFn(session, arrivalRoot, transferFn, true);
        return { status: "shown", first: true };
      }
      return { status: "skipped", first: true };
    }
  } finally {
    if (coldGate.state().inFlight && coldGate.state().ownerTargetId === targetId) {
      coldGate.release();
    }
  }
}

export async function runWatch(options, native = null) {
  const identityAnchor = native?.pipe ?? await connectBrowserIdentityAnchor(options.port, options.browserId);
  const desktop = Boolean(native) || options.port === 9437;
  const exchange = desktop && process.env.LEAFVEIN_WORKSPACE_LIMITED!=='1' &&
    /^[0-9a-f]{32}$/.test(process.env.LEAFVEIN_RUN_ID||'') ? {
      scope:native?'workspace':'isolated',pending:process.env.LEAFVEIN_OPENING_PENDING==='1'
    } : null;
  const setup = process.env.LEAFVEIN_FIRST_RUN;
  delete process.env.LEAFVEIN_FIRST_RUN;
  // A hidden app still owns its connection. Its loss cancels this
  // watch, including any in-flight quota request.
  const { signal } = identityAnchor;
  // A slow first workspace can take longer than the ordinary surface probe.
  // Keep that session alive, so the opening bridge cannot arrive a retry late.
  const coldGate = createColdOpeningGate({
    enabled: Boolean(options.coldOpening),
    port: options.port,
    native: Boolean(native),
  });
  const sessions = new Map();
  const usage = desktop && process.env.LEAFVEIN_USAGE_CLI
    ? makeUsageMonitor(process.env.LEAFVEIN_USAGE_CLI, undefined, usageResult) : null;
  const earlyScripts = new Map();
  const fallbackTargets = new Map();
  const fallbackListeners = new Set();
  const targetFailures = new Map();
  let listFailures = 0;
  let lastListErrorLogAt = 0;
  let lastThemeErrorLogAt = 0;
  let lastThemeRequest = "", rejectedTheme = false;
  let lastStrongThemeAuditAt = 0;
  let loadedPayload = null;
  let paused = false;
  let pauseRequestId;
  let pauseAttempts = 0;
  const stop = () => identityAnchor.close();
  const rejectTarget = (target, baseDelayMs, error = null) => {
    const previous = targetFailures.get(target.id) ?? { failures: 0, lastLogAt: 0 };
    const failures = previous.failures + 1;
    const delayMs = Math.min(30000, baseDelayMs * (2 ** Math.min(failures - 1, 4)));
    const now = Date.now();
    if (error && (failures === 1 || now - previous.lastLogAt >= 30000)) {
      console.error(`[dream-skin] inject failed for ${target.id}: ${error.message}; retrying in ${delayMs}ms`);
      previous.lastLogAt = now;
    }
    targetFailures.set(target.id, { failures, lastLogAt: previous.lastLogAt, until: now + delayMs });
  };
  const attachLoadFallback = (id, target, session) => {
    if (fallbackListeners.has(id)) return;
    fallbackListeners.add(id);
    // Marks that this session re-injects the theme after a navigation, which
    // makes the one-shot stream CSP reload in applyToSession safe.
    session.dreamSkinStreamReinjectOnLoad = true;
    let lastReinjectErrorLogAt = 0;
    session.on("Page.loadEventFired", () => {
      if (!fallbackTargets.get(id) && loadedPayload?.mediaType !== "video" && !loadedPayload?.mediaStreamUrl) return;
      setTimeout(() => {
        if (session.closed || sessions.get(id) !== session) return;
        const operation = paused ? removeFromSession(session) : applyToSession(session, loadedPayload);
        operation.catch((error) => {
          if (Date.now() - lastReinjectErrorLogAt >= 30000) {
            console.error(`[dream-skin] reinject failed for ${target.id}: ${error.message}`);
            lastReinjectErrorLogAt = Date.now();
          }
        });
      }, 250);
    });
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);

  try {
    loadedPayload = await loadPayload(options.themeDir);
    const hasSetup = desktop && options.coldOpening && Boolean(setup);
    const firstRun = hasSetup ? await createFirstRun(root, setup, native ? 'workspace' : 'isolated') : null;
    if (hasSetup && !firstRun) throw new Error('LV-SETTINGS invalid setup');
    const prepare = firstRun ? async session => {
      await native?.prepare?.(session);
      await firstRun.prepare(session);
    } : native?.prepare ?? null;
    lastStrongThemeAuditAt = Date.now();
    paused = await fileExists(options.pauseFile);
    while (!identityAnchor.closed) {
      let targets = [];
      try {
        targets = native ? await native.pipe.listAppTargets() : await listAppTargets(options.port, null, signal);
        listFailures = 0;
      } catch (error) {
        if (signal.aborted) break;
        listFailures += 1;
        const retryMs = Math.min(10000, 1000 * (2 ** Math.min(listFailures - 1, 4)));
        if (listFailures === 1 || Date.now() - lastListErrorLogAt >= 30000) {
          console.error(`[dream-skin] ${new Date().toISOString()} ${error.message}; retrying in ${retryMs}ms`);
          lastListErrorLogAt = Date.now();
        }
        await delay(retryMs, undefined, { signal });
        continue;
      }

      // The standard workspace child has its own control channel. When the
      // user asks to suspend the theme, detach only the sessions we created.
      // Never acknowledge a pause until styles and early hooks are gone.
      const command = await native?.readControl?.();
      if (command?.paused) {
        if (!paused || pauseRequestId !== command.id) {
          pauseRequestId = command.id;
          pauseAttempts = 0;
        }
        // Suppress load reinjection during cleanup. A resume must also restore
        // hooks already removed from a session whose verification failed.
        paused = true;
        const listed = new Set(targets.map(target => target.id));
        const attempt = pauseAttempts < 2;
        if (attempt) pauseAttempts += 1;
        // WorkspacePipe bounds each call and rejects pending calls on detach.
        // Clean pages concurrently so their timeouts do not stack across windows.
        const reset = async (id, session) => {
          const identifier = earlyScripts.get(id);
          if (identifier) {
            await session.send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
            earlyScripts.delete(id);
          }
          if (session.closed) return true;
          return await cleanupExcludedSurface(session) === true &&
            session.dreamSkinStreamCspBypass === false;
        };
        await Promise.all([...sessions].map(async ([id, session]) => {
          if (!session.closed && listed.has(id)) {
            if (!attempt) return;
            const verified = await reset(id, session).catch(() => false);
            // A protocol error alone cannot establish that a page disappeared.
            // Retry once on a fresh listing, then wait for detach or a new request.
            if (!verified && !session.closed) return;
          }
          if (!session.closed) session.close();
          sessions.delete(id);
          earlyScripts.delete(id);
          fallbackListeners.delete(id);
          fallbackTargets.delete(id);
        }));
        if (signal.aborted) break;
        if (sessions.size) {
          await native.publish?.("pending");
        } else {
          targetFailures.clear();
          coldGate.markSettled();
          await native.progress(sessions);
        }
        await delay(1200, undefined, { signal });
        continue;
      }
      const nextPaused = command ? false : await fileExists(options.pauseFile);
      let nextPayload = loadedPayload;
      if (!nextPaused) {
        try {
          const now = Date.now();
          // A new request needs a fresh read even if an external replacement
          // preserved the file stamp. Reject stale data without closing the pipe.
          const requested = command?.id && command.id !== lastThemeRequest;
          let shouldAudit = requested || !loadedPayload || now - lastStrongThemeAuditAt >= STRONG_THEME_AUDIT_MS;
          if (!shouldAudit) {
            const userTransparency = await readThemeTransparency(loadedPayload.theme.id, {
              preferencesPath: themePreferencesPath("win32"),
            });
            shouldAudit = userTransparency !== loadedPayload.theme.userTransparency;
          }
          if (!shouldAudit) {
            try {
              shouldAudit = await readThemeSourceStamp(loadedPayload) !== loadedPayload.sourceStamp;
            } catch {
              shouldAudit = true;
            }
          }
          if (shouldAudit) {
            const candidateTheme = await loadTheme(options.themeDir);
            lastStrongThemeAuditAt = now;
            if (requested || rejectedTheme || !loadedPayload || candidateTheme.fingerprint !== loadedPayload.fingerprint) {
              const candidate = await loadPayload(options.themeDir, candidateTheme);
              if (candidate.revision !== loadedPayload?.revision || candidate.fingerprint !== loadedPayload?.fingerprint) {
                nextPayload = candidate;
              } else {
                loadedPayload.sourceStamp = candidate.sourceStamp;
              }
            } else {
              loadedPayload.sourceStamp = candidateTheme.sourceStamp;
            }
            rejectedTheme = false;
          }
        } catch (error) {
          rejectedTheme = true;
          if (Date.now() - lastThemeErrorLogAt >= 30000) {
            console.error(`[dream-skin] theme update rejected: ${error.message}; keeping the active theme`);
            lastThemeErrorLogAt = Date.now();
          }
        }
      }
      if (command?.id) lastThemeRequest = command.id;
      const pauseChanged = nextPaused !== paused;
      const payloadChanged = !nextPaused && nextPayload !== loadedPayload;
      const opacityOnlyChanged = !native?.progress && payloadChanged && !pauseChanged &&
        isOpacityOnlyThemeChange(loadedPayload, nextPayload);
      loadedPayload = nextPayload;
      paused = nextPaused;

      if (pauseChanged || payloadChanged) {
        for (const [id, session] of sessions) {
          try {
            const previousEarlyScript = earlyScripts.get(id);
            if (paused) {
              await removeFromSession(session);
              await removeEarlyPayload(session, previousEarlyScript);
              earlyScripts.delete(id);
              fallbackTargets.delete(id);
            } else {
              let nextEarlyScript = null;
              try {
                nextEarlyScript = await registerEarlyPayload(
                  session,
                  loadedPayload.payload,
                  loadedPayload.fingerprint,
                );
                if (!nextEarlyScript) throw new Error("CDP did not return an early-script identifier");
                fallbackTargets.set(id, false);
              } catch (error) {
                fallbackTargets.set(id, true);
                console.error(`[dream-skin] early theme refresh unavailable for ${id}: ${error.message}`);
                attachLoadFallback(id, { id }, session);
              }
              if (nextEarlyScript) earlyScripts.set(id, nextEarlyScript);
              else earlyScripts.delete(id);
              await removeEarlyPayload(session, previousEarlyScript);
              // Stream themes share the video need for the load fallback:
              // their one-shot CSP-bypass reload depends on its marker.
              if (loadedPayload.mediaType === "video" || loadedPayload.mediaStreamUrl) {
                attachLoadFallback(id, { id }, session);
              }
              if (opacityOnlyChanged) {
                await setOpacityOnSession(session, loadedPayload.theme.media.opacity);
              } else {
                await applyToSession(session, loadedPayload);
              }
            }
          } catch (error) {
            console.error(`[dream-skin] live theme update failed for ${id}: ${error.message}`);
            await removeEarlyPayload(session, earlyScripts.get(id));
            earlyScripts.delete(id);
            fallbackTargets.delete(id);
            fallbackListeners.delete(id);
            session.close();
            sessions.delete(id);
          }
        }
        console.log(paused ? "[dream-skin] paused" : `[dream-skin] active theme ${loadedPayload.theme.id}`);
      }

      let signInVisible = false;
      const activeIds = new Set(targets.map((target) => target.id));
      for (const id of targetFailures.keys()) {
        if (!activeIds.has(id)) targetFailures.delete(id);
      }
      for (const [id, session] of sessions) {
        if (!activeIds.has(id) || session.closed) {
          await removeEarlyPayload(session, earlyScripts.get(id));
          earlyScripts.delete(id);
          fallbackTargets.delete(id);
          fallbackListeners.delete(id);
          session.close();
          sessions.delete(id);
          targetFailures.delete(id);
        }
      }

      for (const target of targets) {
        if (identityAnchor.closed) break;
        if (sessions.has(target.id)) continue;
        if ((targetFailures.get(target.id)?.until ?? 0) > Date.now()) continue;
        let session;
        let earlyScriptId = null;
        try {
          session = native ? await native.pipe.connectTarget(target) : await connectTarget(target, options.port);
          if (identityAnchor.closed) throw new CdpIdentityMismatchError("Original CDP browser identity closed");
          // Check before sending the large early payload. Account setup is a
          // normal waiting state. Recheck at the watch cadence, without the
          // exponential failure delay or a new opening on every attempt.
          const arrival = await attemptColdArrival({
            session,
            target,
            root,
            coldGate,
            paused,
            themeId: loadedPayload.theme.id,
            isClosed: () => identityAnchor.closed,
            signal,
            prepareFn: prepare,
          });
          if (arrival.status === "closed") {
            session.close();
            if (identityAnchor.closed) break;
            continue;
          }
          if (arrival.status === "onboarding") {
            signInVisible = true;
            targetFailures.delete(target.id);
            session.close();
            continue;
          }
          if (arrival.status === "excluded") {
            if (!await cleanupExcludedSurface(session)) {
              throw new Error("Excluded Pet surface cleanup did not verify");
            }
            rejectTarget(target, 5000);
            session.close();
            continue;
          }
          if (arrival.status === "not-claimed") {
            const initialProbe = await session.evaluate(watchProbe).catch(() => null);
            if (initialProbe?.onboarding) {
              signInVisible = true;
              targetFailures.delete(target.id);
              session.close();
              continue;
            }
            // The renderer can start a film or trace as soon as the theme mounts.
            // Late, post-login and secondary windows must still get the theme.
            if (coldGate.appliesTo(target.url, paused, loadedPayload.theme.id) && !initialProbe?.excludedPetSurface) {
              if (!initialProbe) throw new Error("Waiting for a stable workspace before attaching the theme");
              await session.evaluate(markOpeningSeen);
            }
          }
          // Login and a missed opening deadline suppress the film. Keep the
          // confirmed choices for the first real workspace, before mounting its
          // controls. Never replay a completed selection on refresh or wake.
          const first = arrival.first;
          const skippedCold = arrival.status === "unfocused" || arrival.status === "skipped";
          const waitForWorkspace = () => waitForCodexProbe(session, first ? 35000 : skippedCold ? 10000 : 1800);
          const pendingSetup = firstRun?.pending && !paused && loadedPayload.theme.id === "leafvein" && workspaceUrl.test(target.url);
          let probe;
          if (pendingSetup) {
            probe = await waitForWorkspace();
            if (probe?.codex) {
              await firstRun.prepare(session);
              if (firstRun.pending) probe = null; // The page changed during setup.
            }
          }
          let earlyInjectionFallback = false;
          if (!paused && (!pendingSetup || probe?.codex)) {
            try {
              earlyScriptId = await registerEarlyPayload(
                session,
                loadedPayload.payload,
                loadedPayload.fingerprint,
              );
              if (!earlyScriptId) throw new Error("CDP did not return an early-script identifier");
              await session.evaluate(earlyPayloadFor(loadedPayload.payload, loadedPayload.fingerprint));
            } catch (error) {
              await removeEarlyPayload(session, earlyScriptId);
              earlyScriptId = null;
              earlyInjectionFallback = true;
              console.error(`[dream-skin] early injection unavailable for ${target.id}: ${error.message}`);
            }
          }
          // The skippable plate can expire first. Still attach the theme to
          // a late workspace without re-showing a dismissed introduction.
          // Suppressing a background/used opening must not detach the early
          // theme from the same slowly restored shell. No film or landing.
          if (!pendingSetup) probe = await waitForWorkspace();
          if (!probe?.codex) {
            await removeEarlyPayload(session, earlyScriptId);
            if (probe?.excludedPetSurface && !await cleanupExcludedSurface(session)) {
              throw new Error("Excluded Pet surface cleanup did not verify");
            }
            if (probe?.onboarding) {
              signInVisible = true;
              targetFailures.delete(target.id);
            }
            else rejectTarget(target, 5000);
            session.close();
            continue;
          }
          fallbackTargets.set(target.id, earlyInjectionFallback);
          const streamEnabledAtAttach = Boolean(loadedPayload.mediaStreamUrl);
          // Stream themes need the CSP bypass active before their document
          // loads; when the attach lands on an already-loaded page the bypass
          // only reaches the NEXT document, so the load fallback (which owns
          // the one-shot reload marker) must be attached for them too.
          if (earlyInjectionFallback || loadedPayload.mediaType === "video" || streamEnabledAtAttach) {
            attachLoadFallback(target.id, target, session);
          }
          // Codex 26.1103 enforces page CSP against the loopback stream:
          // enable the bypass as early as possible so a still-loading
          // document inherits it.
          if (!paused && streamEnabledAtAttach) {
            await setStreamCspBypass(session, true).catch(() => {});
          }
          if (identityAnchor.closed) throw new CdpIdentityMismatchError("Original CDP browser identity closed");
          let earlyApplied = false;
          if (!paused && !earlyInjectionFallback) {
            earlyApplied = await finishEarlyPayload(session, loadedPayload.fingerprint);
          }
          if (paused) await removeFromSession(session);
          // Stream themes always go through applyToSession even when the
          // early script already applied: it owns the CSP-bypass enable and
          // the one-shot reload decision for pages loaded before the bypass.
          else if (!earlyApplied || loadedPayload.mediaType === "video" || streamEnabledAtAttach) {
            await applyToSession(session, loadedPayload);
          }
          if (!identityAnchor.closed && desktop && loadedPayload?.theme?.id === "leafvein") {
            await attachOpening(session, root, transferVideoToSession, first, exchange)
              .catch(() => console.warn('[LeafVein] opening playback unavailable'));
          }
          sessions.set(target.id, session);
          if (native) native.attached?.(session);
          if (earlyScriptId) earlyScripts.set(target.id, earlyScriptId);
          targetFailures.delete(target.id);
          console.log(`[dream-skin] injected target ${target.id}`);
        } catch (error) {
          await removeEarlyPayload(session, earlyScriptId);
          fallbackTargets.delete(target.id);
          fallbackListeners.delete(target.id);
          session?.close();
          if (identityAnchor.closed || error instanceof CdpIdentityMismatchError) break;
          rejectTarget(target, 2500, error);
        }
      }
      if (usage && !paused && !identityAnchor.closed && loadedPayload?.theme?.id === "leafvein") {
        void usage(sessions, Date.now(), signal).catch(() => console.warn("[LeafVein] usage temporarily unavailable"));
      }
      exchange?.receiver?.prune(sessions,paused);
      await native?.progress?.(sessions, rejectedTheme || firstRun?.pending ? null : loadedPayload.revision,
        firstRun?.failed, signInVisible, revealWorkspace);
      // An empty native target list is normal while the first document
      // is being created. Never spend a full steady-state tick on it.
      const starting = Boolean(native) && !targets.length && coldGate.withinWindow();
      await delay(starting ? 120 : 1200, undefined, { signal });
    }
  } catch (error) {
    if (!signal.aborted || error.name !== "AbortError") throw error;
  } finally {
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
    exchange?.receiver?.close();
    identityAnchor.close();
    for (const [id, session] of sessions) {
      await removeEarlyPayload(session, earlyScripts.get(id));
      session.close();
    }
    earlyScripts.clear();
    fallbackTargets.clear();
    fallbackListeners.clear();
  }
}

if (path.resolve(process.argv[1] || "") === path.resolve(scriptPath)) {
  const options = parseArgs(process.argv.slice(2));

  if (options.mode === "self-test") {
  const valid = validatedDebuggerUrl({ webSocketDebuggerUrl: `ws://127.0.0.1:${options.port}/devtools/page/test` }, options.port);
  const browserId = browserIdFromVersion({
    webSocketDebuggerUrl: `ws://127.0.0.1:${options.port}/devtools/browser/test-browser`,
  }, options.port);
  const invalid = [
    "ws://example.com/devtools/page/test",
    `ws://127.0.0.1:${options.port + 1}/devtools/page/test`,
    `wss://127.0.0.1:${options.port}/devtools/page/test`,
    `ws://user@127.0.0.1:${options.port}/devtools/page/test`,
    `ws://127.0.0.1:${options.port}/unexpected/test`,
    `ws://127.0.0.1:${options.port}/devtools/page/test?query=1`,
  ];
  for (const value of invalid) {
    let rejected = false;
    try { validatedDebuggerUrl({ webSocketDebuggerUrl: value }, options.port); } catch { rejected = true; }
    if (!rejected) throw new Error(`CDP URL validation accepted an unsafe URL: ${value}`);
  }
  const invalidBrowserUrls = [
    `ws://127.0.0.1:${options.port}/devtools/page/not-a-browser`,
    `ws://127.0.0.1:${options.port}/devtools/browser/bad%20id`,
    `ws://127.0.0.1:${options.port}/devtools/browser/test?query=1`,
  ];
  for (const value of invalidBrowserUrls) {
    let rejected = false;
    try { browserIdFromVersion({ webSocketDebuggerUrl: value }, options.port); } catch { rejected = true; }
    if (!rejected) throw new Error(`Browser identity validation accepted an unsafe URL: ${value}`);
  }
  const validPageTarget = {
    id: "page-test",
    type: "page",
    url: "app://codex/",
    webSocketDebuggerUrl: `ws://127.0.0.1:${options.port}/devtools/page/page-test`,
  };
  const invalidPageTargets = [
    { ...validPageTarget, url: "app://-/viewer.html" },
    { ...validPageTarget, url: "app://tools/index.html" },
    { ...validPageTarget, url: "https://example.test/index.html" },
    { ...validPageTarget, url: "app://-/index.html.bak" },
    { ...validPageTarget, url: 1 },
    { ...validPageTarget, webSocketDebuggerUrl: `ws://127.0.0.1:${options.port}/devtools/browser/page-test` },
    { ...validPageTarget, id: "other-page" },
    { ...validPageTarget, id: 123 },
    { ...validPageTarget, type: "other" },
  ];
  if (!valid || browserId !== "test-browser" || !isValidCdpPageTarget(validPageTarget, options.port) ||
      invalidPageTargets.some((item) => isValidCdpPageTarget(item, options.port))) {
    throw new Error("CDP URL and target validation self-test failed");
  }
  const validMessage = parseCdpMessage('{"id":7,"result":{"ok":true}}');
  const invalidMessages = ["{not-json", "null", '"text"', "42", "true"];
  if (validMessage?.id !== 7 || validMessage.result?.ok !== true ||
      invalidMessages.some((value) => parseCdpMessage(value) !== null)) {
    throw new Error("CDP message validation self-test failed");
  }
  console.log(JSON.stringify({ pass: true, version: SKIN_VERSION, test: "loopback-cdp-validation" }));
  } else if (options.mode === "check-payload") {
    const loaded = await loadPayload(options.themeDir);
    const unresolved = /__DREAM_SKIN_[A-Z0-9_]+_JSON__/.test(loaded.payload);
    if (unresolved) {
      throw new Error("Payload placeholders were not fully replaced");
    }
    console.log(JSON.stringify({
      pass: true,
      version: SKIN_VERSION,
      payloadBytes: Buffer.byteLength(loaded.payload),
      themeId: loaded.theme.id,
      appearance: loaded.theme.appearance,
      ui: loaded.theme.ui,
      colorMode: loaded.theme.colorMode,
      explicitColorKeys: loaded.theme.explicitColorKeys,
      hasColors: !!loaded.theme.colors && typeof loaded.theme.colors === "object",
      hasPalette: Object.hasOwn(loaded.theme, "palette"),
      art: loaded.theme.art,
      palette: loaded.theme.palette,
      artMetadata: loaded.theme.artMetadata ?? null,
      media: loaded.theme.media,
      safeCssStatus: loaded.safeCssStatus,
    }));
  } else if (options.mode === "begin-operation") await runBeginOperation(options);
  else if (options.mode === "finish-operation") await runFinishOperation(options);
  else if (options.mode === "watch") await runWatch(options);
  else await runOneShot(options);
}
