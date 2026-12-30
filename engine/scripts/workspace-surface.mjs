import { readFile } from "node:fs/promises";

// Keep upstream UI recognition independent of transport and theme installation.
const SELECTOR_CONTRACT = JSON.parse(await readFile(
  new URL("../assets/selectors.json", import.meta.url), "utf8",
));
if (SELECTOR_CONTRACT.schema !== "codex-dream-skin-selectors/1" ||
  !Array.isArray(SELECTOR_CONTRACT.selectors)) {
  throw new Error("assets/selectors.json has an unsupported schema");
}
const SELECTOR_MAP = new Map();
for (const entry of SELECTOR_CONTRACT.selectors) {
  if (!entry?.key || !entry.selector || SELECTOR_MAP.has(entry.key)) {
    throw new Error(`assets/selectors.json has an invalid selector key: ${entry?.key || "<missing>"}`);
  }
  SELECTOR_MAP.set(entry.key, entry.selector);
}
const selectorFor = (key) => {
  const selector = SELECTOR_MAP.get(key);
  if (!selector) throw new Error(`Selector contract is missing ${key}`);
  return selector;
};
const selectorLiteral = (key) => JSON.stringify(selectorFor(key));
const stableTestidLiteral = (testid) => {
  if (!SELECTOR_CONTRACT.stableTestids?.includes(testid)) {
    throw new Error(`Selector contract is missing stable testid ${testid}`);
  }
  return JSON.stringify(`[data-testid="${testid}"]`);
};

// These are quoted JavaScript literals shared by the probe and layout verification.
export const selectorLiterals = Object.freeze({
  shell: selectorLiteral("shell-main"),
  sidebar: selectorLiteral("left-panel"),
  composer: selectorLiteral("composer-chrome"),
  home: selectorLiteral("home-route"),
  homeContainer: selectorLiteral("home-route-css"),
  homeIcon: selectorLiteral("home-icon"),
  gameSource: selectorLiteral("game-source"),
  suggestions: selectorLiteral("home-suggestions"),
  banners: selectorLiteral("home-banners"),
  settings: selectorLiteral("settings-panel"),
  appearance: selectorLiteral("appearance-radio"),
  preview: stableTestidLiteral("theme-preview"),
  header: stableTestidLiteral("app-shell-header-context-menu-surface"),
  thread: JSON.stringify(selectorFor("shell-main") + " " + selectorFor("thread-surface")),
  inactivePage: JSON.stringify('[data-app-shell-active-page="false"]'),
});

// Browser tabs, tool viewers and other app documents can share the process.
export const workspaceUrl = /^app:\/\/(?:-\/index\.html|codex\/(?:index\.html)?)(?:[?#]|$)/;
const petRoute = /^\/avatar-overlay(?:\/|$)/;
export const mainApp = `location.protocol === 'app:' && location.host === '-' &&
      location.pathname === '/index.html' && window.top === window.self`;

// Cold arrival is restricted to the primary desktop entry point.
export function isMainLaunchUrl(url) {
  if (typeof url !== "string" || !/^app:\/\/-\/index\.html(?:[?#]|$)/.test(url)) return false;
  try {
    return !petRoute.test(new URL(url).searchParams.get("initialRoute") || "");
  } catch {
    return false;
  }
}

// New-document scripts also run inside nested frames. Reject them before
// installing timers, state or observers, even if their DOM matches.
export const earlySurfaceGuard = `if (window.top !== window.self || !${workspaceUrl}.test(location.href)) return;
    const route = new URLSearchParams(location.search).get("initialRoute") || "";
    if (${petRoute}.test(route)) return;`;

// SW_SHOW can leave Electron's WebContents suspended after BrowserWindow.hide().
// For the verified Windows host below, its main-window open handler consumes
// this fixed, path-free launch intent locally and calls show()/focus(). Never
// pass a URL from the caller, invoke a shell or try it on an unknown host.
const recall = `(() => {
  ${earlySurfaceGuard}
  if (!document.hidden) return 'visible';
  const bridge = window.electronBridge;
  if (bridge?.windowType !== 'electron' ||
      bridge.desktopUserAgent !== 'Codex Desktop/26.1218.102019 (Windows NT 10.0; x64)') return 'unsupported';
  window.open('https://chatgpt.com/codex/open-app?target=launch', '_blank', 'noopener,noreferrer');
  return 'requested';
})()`;

export async function revealWorkspace(sessions) {
  const live = [...sessions].filter(session => !session.closed);
  if (live.length !== 1) return false;
  const [session] = live;
  const response = await session.evaluate(recall);
  if (response === 'visible') return true;
  if (response !== 'requested') return false;
  for (let n = 0; n < 20 && !session.closed; n++) {
    await new Promise(resolve => setTimeout(resolve, 50));
    if (await session.evaluate(`(() => { ${earlySurfaceGuard} return !document.hidden; })()`) === true) return true;
  }
  return false;
}

export function surfaceProbe() {
  return `(() => {
    const initialRoute = new URLSearchParams(String(location.search || ''))
      .get('initialRoute') || '';
    const pathname = String(location.pathname || '');
    const excludedPetSurface = location.protocol === 'app:' && (
      pathname.endsWith('/avatar-overlay-composition-surface.html') ||
      ${petRoute}.test(initialRoute)
    );
    const branded = Boolean(document.querySelector(${selectorLiterals.header}));
    const markers = {
      shell: Boolean(document.querySelector(${selectorLiterals.shell})),
      sidebar: Boolean(document.querySelector(${selectorLiterals.sidebar})),
      composer: Boolean(document.querySelector(${selectorLiterals.composer})),
      main: Boolean(document.querySelector(${selectorLiterals.home})),
      // Restored read-only threads may have neither a sidebar nor an editor.
      thread: Boolean(branded && ${mainApp} && document.querySelector(${selectorLiterals.thread})),
      generic: Boolean(branded && document.querySelector('main, [role="main"]') &&
        document.querySelector('textarea, [contenteditable="true"], [role="textbox"]')),
    };
    const settings = Boolean(document.querySelector(${selectorLiterals.settings})) ||
      Boolean(document.querySelector(${selectorLiterals.appearance})) ||
      Boolean(document.querySelector(${selectorLiterals.preview}));
    const codex = !excludedPetSurface && window.top === window.self && ${workspaceUrl}.test(location.href) &&
      ((markers.shell && markers.sidebar) || settings || markers.main || markers.thread || markers.generic);
    // Account setup can only defer a check. It never authorizes a theme or bindings.
    const onboarding = !codex && !excludedPetSurface && (${mainApp}) &&
      !Object.values(markers).some(Boolean) &&
      Boolean(document.querySelector('#root button.text-onboarding-body'));
    return { markers, excludedPetSurface, codex, onboarding };
  })()`;
}

export async function probeSession(session) {
  return session.evaluate(surfaceProbe());
}

// A login form can arrive during movie transfer. Retire only our unattached
// plate (including the receiver). One-shot verification stays read-only.
export const watchProbe = `(() => {
  const surface = ${surfaceProbe()};
  if (surface.onboarding) {
    const plate = document[Symbol.for("leafvein.arrival.v1")];
    if (plate && !plate.adopted) plate.dismiss?.();
  }
  return surface;
})()`;

export async function waitForCodexProbe(session, timeoutMs = 1800) {
  const start = Date.now(), deadline = start + timeoutMs;
  let probe = null;
  while (Date.now() < deadline) {
    try {
      probe = await session.evaluate(watchProbe);
      if (probe?.codex || probe?.onboarding || probe?.excludedPetSurface || session.closed) return probe;
    } catch {
      // The renderer may be between documents while the early payload waits.
      if (session.closed) break;
    }
    await new Promise((resolve) => setTimeout(resolve, Date.now() - start < 1800 ? 50 : 200));
  }
  return probe;
}

export const MIN_RENDERER_VIEWPORT_WIDTH = 320;
export const MIN_RENDERER_VIEWPORT_HEIGHT = 240;
const VISIBLE_WINDOW_STATES = new Set(["normal", "maximized", "fullscreen"]);
const TARGET_ID_PATTERN = /^[A-Za-z0-9._-]{1,200}$/;

function unavailableNativeWindow(error) {
  const message = String(error?.message ?? "");
  const cdpCode = Number(error?.cdpCode);
  const withoutCode = message.replace(/\s*\(-?\d+\)\s*$/, "").trim();
  const domainUnsupported = cdpCode === -32601
    || /\(-32601\)\s*$/.test(message)
    || /^method(?: ['"]Browser\.getWindowForTarget['"])? not found$/i.test(withoutCode)
    || /^['"]?Browser\.getWindowForTarget['"]? (?:wasn't|was not) found$/i.test(withoutCode);
  // Codex 26.721.x (Chrome/150) can report -32000 for a focused window.
  // Both unsupported cases defer to renderer visibility and viewport checks.
  const windowNotFound = cdpCode === -32000
    || /\(-32000\)\s*$/.test(message)
    || /^browser window not found$/i.test(withoutCode)
    || /^no window with given target found$/i.test(withoutCode);
  return {
    pass: false,
    bound: false,
    unsupported: domainUnsupported || windowNotFound,
    reason: domainUnsupported ? "browser-window-api-unavailable"
      : windowNotFound ? "browser-window-not-found"
      : "target-window-unavailable",
  };
}

export async function inspectTargetWindow(session, targetId) {
  if (typeof targetId !== "string" || !TARGET_ID_PATTERN.test(targetId)) {
    return { pass: false, bound: false, reason: "invalid-target-id" };
  }

  let binding;
  try {
    binding = await session.send("Browser.getWindowForTarget", { targetId });
  } catch (error) {
    return unavailableNativeWindow(error);
  }
  if (!Number.isInteger(binding?.windowId) || binding.windowId <= 0) {
    return { pass: false, bound: false, reason: "invalid-window-binding" };
  }

  let latest;
  try {
    latest = await session.send("Browser.getWindowBounds", { windowId: binding.windowId });
  } catch (error) {
    return unavailableNativeWindow(error);
  }
  const bounds = { ...(binding.bounds ?? {}), ...(latest?.bounds ?? {}) };
  const state = typeof bounds.windowState === "string" ? bounds.windowState : null;
  const width = Number.isFinite(bounds.width) ? Number(bounds.width) : null;
  const height = Number.isFinite(bounds.height) ? Number(bounds.height) : null;
  const statePass = VISIBLE_WINDOW_STATES.has(state);
  const boundsPass = width !== null && height !== null &&
    width >= MIN_RENDERER_VIEWPORT_WIDTH && height >= MIN_RENDERER_VIEWPORT_HEIGHT;
  return {
    pass: statePass && boundsPass,
    bound: true,
    windowId: binding.windowId,
    state,
    width,
    height,
    reason: !statePass ? "window-not-visible" : !boundsPass ? "window-bounds-too-small" : null,
  };
}
