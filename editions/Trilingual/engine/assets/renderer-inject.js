// Canonical cross-platform renderer. Run tools/sync-runtime-assets.mjs after editing.
((cssText, artDataUrl, themeConfig, nightDataUrl) => {
  const SELECTOR_CONTRACT = {"schema":"codex-dream-skin-selectors/1","selectors":[{"key":"shell-main","selector":"main:is(.main-surface, [data-app-shell-main-surface], [class*=\"MainContentSurface\"])","tier":"L1","scope":"all","required":true},{"key":"left-panel","selector":"aside.app-shell-left-panel","tier":"L1","scope":"all","required":true},{"key":"header-tint","selector":"header:is(.app-header-tint, [data-app-shell-header-edge-scroll], [class*=\"_Header_\"], .h-toolbar, .draggable)","tier":"L1","scope":"all","required":false},{"key":"main-content-top-fade","selector":":is(.app-shell-main-content-top-fade, [data-app-shell-main-content-top-fade]:not(:has(*)), [class*=\"MainContentTopFade\"])","tier":"L2","scope":"all","required":false},{"key":"home-icon","selector":"[data-testid=\"home-icon\"]","tier":"L1","scope":"home","required":true},{"key":"home-route","selector":"[role=\"main\"]:has([data-testid=\"home-icon\"])","tier":"L1","scope":"home","required":true},{"key":"home-route-css","selector":"[role=\"main\"]","tier":"L1","scope":"home","required":true},{"key":"home-banners","selector":".home-banners","tier":"L2","scope":"home","required":false},{"key":"composer-chrome","selector":":is(.composer-surface-chrome, [class*=\"ComposerLayoutRoot\"], [data-composer-surface-variant][data-composer-radius-variant])","tier":"L2","scope":"home+thread","required":false},{"key":"composer-toolbar","selector":":is(.composer-surface-chrome [class*=\"_footer_\"], [class*=\"ComposerLayoutRoot\"] [class*=\"ComposerLayoutFooter\"], [data-composer-surface-variant][data-composer-radius-variant] :is([data-composer-footer-responsive], [class*=\"ComposerLayoutFooter\"], [class*=\"_footer_\"]))","tier":"L2","scope":"home+thread","required":false},{"key":"home-utility","selector":":is([class*=\"_homeUtilityBar_\"], [class*=\"_ComposerHomeUtilityBar_\"])","tier":"L2","scope":"home","required":false},{"key":"game-source","selector":"[data-feature=\"game-source\"]","tier":"L2","scope":"home","required":false},{"key":"home-suggestions","selector":".group\\/home-suggestions","tier":"L2","scope":"home","required":false},{"key":"project-selector","selector":".group\\/project-selector","tier":"L2","scope":"home config","required":false},{"key":"markdown","selector":":is([class*=\"_markdown\"], [class*=\"MarkdownRoot\"])","tier":"L2","scope":"thread","required":false},{"key":"thread-surface","selector":".thread-scroll-container","tier":"L2","scope":"thread","required":false},{"key":"floating-dock","selector":"[class*=\"app-shell-panel-background\"]","tier":"L2","scope":"thread","required":false},{"key":"titlebar-capsule","selector":"[data-app-shell-titlebar=\"true\"] [data-control-group]","tier":"L2","scope":"all","required":false},{"key":"message","selector":":is([data-message-author-role], [data-local-conversation-user-anchor], [data-local-conversation-final-assistant])","tier":"L2","scope":"thread","required":false},{"key":"settings-panel","selector":"[data-settings-panel-slug=\"general-settings\"]","tier":"L2","scope":"settings","required":false},{"key":"appearance-radio","selector":"input[name=\"appearance-theme\"]","tier":"L2","scope":"settings","required":false},{"key":"overlay-menu","selector":"[role=\"menu\"]","tier":"L2","scope":"overlay","required":false},{"key":"overlay-dialog","selector":"[role=\"dialog\"]","tier":"L2","scope":"overlay","required":false},{"key":"overlay-popper","selector":"[data-radix-popper-content-wrapper]","tier":"L2","scope":"overlay","required":false}],"stableTestids":["app-shell-header-context-menu-surface","home-icon","theme-preview"]};
  // Remote compat-profile selector overrides (dreamskin-compat-profile/1).
  // tools/sync-runtime-assets.mjs substitutes this token with {} (no
  // overrides); the injector substitutes the verified {key: selector} mapping
  // only after the whole fail-closed validation chain passed. Only the
  // selector string of keys that already exist in the built-in contract may be
  // replaced — tier/scope/required stay owned by the built-in contract and no
  // key is ever added — so every downstream consumer (selectorByKey, L1 scans,
  // shell probes) reads one merged contract.
  const COMPAT_PROFILE_OVERRIDES = {};
  if (COMPAT_PROFILE_OVERRIDES && typeof COMPAT_PROFILE_OVERRIDES === "object") {
    for (const entry of SELECTOR_CONTRACT.selectors) {
      const override = COMPAT_PROFILE_OVERRIDES[entry.key];
      if (typeof override === "string" && override) entry.selector = override;
    }
  }
  const STATE_KEY = "__CODEX_DREAM_SKIN_STATE__";
  const DISABLED_KEY = "__CODEX_DREAM_SKIN_DISABLED__";
  const STYLE_REGISTRY_KEY = "__CODEX_DREAM_SKIN_STYLE_SHEETS__";
  // Page-level (cross-install) registries: the revival heartbeat and the
  // scene-stream ownership slot survive cleanup/reinstall by design.
  const HEARTBEAT_KEY = "__CODEX_DREAM_SKIN_HEARTBEAT__";
  const STREAM_OWNER_KEY = "__CODEX_DREAM_SKIN_STREAM_OWNER__";
  const STYLE_ID = "codex-dream-skin-style";
  const MEDIA_ID = "codex-dream-skin-media";
  const SHELL_ATTR = "data-dream-shell";
  const PART_ATTR = "data-ds-part";
  const BOUNDARY_ATTR = "data-lv-boundary";
  const COMPOSER_BORDER_BRIDGES = [
    "border-color", "border-top-color", "border-right-color", "border-bottom-color",
    "border-left-color", "border-width", "border-top-width", "border-right-width",
    "border-bottom-width", "border-left-width", "border-style", "border-top-style",
    "border-right-style", "border-bottom-style", "border-left-style",
  ].map((property) => ({
    property,
    variable: `--ds-community-composer-${property}`,
  })).filter(({ variable }) => cssText.includes(`${variable}:`));
  const ROOT_ATTRS = [
    "data-dream-skin", SHELL_ATTR, "data-dream-ui", "data-dream-upload-alpha",
    "data-dream-art-wide", "data-dream-art-safe", "data-dream-task-mode",
    "data-dream-art-safe-area", "data-dream-art-task-mode", "data-dream-art-aspect",
    "data-dream-art-ready", "data-dream-animation", "data-dream-motion",
  ];
  const initialRoute = new URLSearchParams(String(location.search || ""))
    .get("initialRoute") || "";
  const pathname = String(location.pathname || "");
  const excludedPetSurface = location.protocol === "app:" && (
    pathname.endsWith("/avatar-overlay-composition-surface.html") ||
    initialRoute === "/avatar-overlay" || initialRoute.startsWith("/avatar-overlay/")
  );
  if (excludedPetSurface) {
    const previous = window[STATE_KEY];
    if (typeof previous?.cleanup === "function") previous.cleanup();
    window[DISABLED_KEY] = true;
    return;
  }
  const VERSION = __DREAM_SKIN_VERSION_JSON__;
  const STYLE_REVISION = __DREAM_SKIN_STYLE_REVISION_JSON__;
  const PAYLOAD_REVISION = __DREAM_SKIN_PAYLOAD_REVISION_JSON__;
  const THEME = themeConfig && typeof themeConfig === "object" ? themeConfig : {};
  // "wallpaper-only" (default) keeps the official UI untouched: the renderer
  // only writes the wallpaper layers and the surface-transparency knobs, and
  // the CSS gates every color/font/layout override behind
  // html[data-dream-ui="full"]. "full" restores the complete reskin.
  const UI_MODE = THEME.ui === "full" ? "full" : "wallpaper-only";
  const rl09Entry = THEME.id === "leafvein" && UI_MODE === "wallpaper-only";
  /* LEAFVEIN_PRINT */
  // Only adapt declarations in the already validated community layer. Keep
  // foregrounds, borders and element opacity intact. Relative colors preserve
  // authored RGB/alpha (including percentages); local preferences replace alpha
  // rather than multiplying it. Opaque legacy literals use the same 30% default
  // as public background tokens. Explicit `transparent` remains an empty layer.
  const communityStart = cssText.indexOf("@layer dreamskin-community {");
  if (communityStart >= 0) {
    const communityCss = cssText.slice(communityStart).replace(
      /(^[ \t]*background-color:\s*)([^;]+?)(\s*!important;)/gm,
      (declaration, prefix, color, suffix) => {
        const value = color.trim();
        if (value.toLowerCase() === "transparent") return declaration;
        const hasAlpha = /^#(?:[0-9a-f]{4}|[0-9a-f]{8})$/i.test(value)
          || /^rgba\(/i.test(value) || /^var\(/i.test(value);
        return `${prefix}rgb(from ${value} r g b / var(--ds-user-surface-alpha, ${hasAlpha ? "alpha" : "0.70"}))${suffix}`;
      },
    );
    cssText = cssText.slice(0, communityStart) + communityCss;
  }
  // Cache structural :has() predicates as element markers. Chromium otherwise
  // re-evaluates these stylesheet conditions during every native hover update.
  const CSS_PREDICATES = [{"selector":":has([role=\"main\"])","attribute":"data-dream-has-0","branches":[{"selector":"[role=\"main\"]","relation":"descendant"}],"replacement":":is(:where([data-dream-has-0]), :is(* [role=\"main\"]):not(*))"},{"selector":":has(main:is(.main-surface, [data-app-shell-main-surface], [class*=\"MainContentSurface\"]))","attribute":"data-dream-has-1","branches":[{"selector":"main:is(.main-surface, [data-app-shell-main-surface], [class*=\"MainContentSurface\"])","relation":"descendant"}],"replacement":":is(:where([data-dream-has-1]), :is(* main:is(.main-surface, [data-app-shell-main-surface], [class*=\"MainContentSurface\"])):not(*))"},{"selector":":has(main:is(.main-surface, [data-app-shell-main-surface], [class*=\"MainContentSurface\"]):not([data-app-shell-active-page=\"false\"], [data-app-shell-active-page=\"false\"] *) [role=\"main\"])","attribute":"data-dream-has-2","branches":[{"selector":"main:is(.main-surface, [data-app-shell-main-surface], [class*=\"MainContentSurface\"]):not([data-app-shell-active-page=\"false\"], [data-app-shell-active-page=\"false\"] *) [role=\"main\"]","relation":"descendant"}],"replacement":":is(:where([data-dream-has-2]), :is(* main:is(.main-surface, [data-app-shell-main-surface], [class*=\"MainContentSurface\"]):not([data-app-shell-active-page=\"false\"], [data-app-shell-active-page=\"false\"] *) [role=\"main\"]):not(*))"},{"selector":":has([data-testid=\"home-icon\"])","attribute":"data-dream-has-3","branches":[{"selector":"[data-testid=\"home-icon\"]","relation":"descendant"}],"replacement":":is(:where([data-dream-has-3]), :is(* [data-testid=\"home-icon\"]):not(*))"},{"selector":":has(> .home-banners)","attribute":"data-dream-has-4","branches":[{"selector":".home-banners","relation":"child"}],"replacement":":is(:where([data-dream-has-4]), :is(* > .home-banners):not(*))"},{"selector":":has([data-ds-part=\"main\"])","attribute":"data-dream-has-5","branches":[{"selector":"[data-ds-part=\"main\"]","relation":"descendant"}],"replacement":":is(:where([data-dream-has-5]), :is(* [data-ds-part=\"main\"]):not(*))"},{"selector":":has([data-ds-part=\"main\"], [data-ds-part=\"home\"])","attribute":"data-dream-has-6","branches":[{"selector":"[data-ds-part=\"main\"]","relation":"descendant"},{"selector":"[data-ds-part=\"home\"]","relation":"descendant"}],"replacement":":is(:where([data-dream-has-6]), :is(* [data-ds-part=\"main\"], * [data-ds-part=\"home\"]):not(*))"},{"selector":":has(:is([class*=\"_homeUtilityBar_\"], [class*=\"_ComposerHomeUtilityBar_\"]))","attribute":"data-dream-has-7","branches":[{"selector":":is([class*=\"_homeUtilityBar_\"], [class*=\"_ComposerHomeUtilityBar_\"])","relation":"descendant"}],"replacement":":is(:where([data-dream-has-7]), :is(* :is([class*=\"_homeUtilityBar_\"], [class*=\"_ComposerHomeUtilityBar_\"])):not(*))"},{"selector":":has(input[type=\"text\"])","attribute":"data-dream-has-8","branches":[{"selector":"input[type=\"text\"]","relation":"descendant"}],"replacement":":is(:where([data-dream-has-8]), :is(* input[type=\"text\"]):not(*))"},{"selector":":has(> input[type=\"text\"])","attribute":"data-dream-has-9","branches":[{"selector":"input[type=\"text\"]","relation":"child"}],"replacement":":is(:where([data-dream-has-9]), :is(* > input[type=\"text\"]):not(*))"},{"selector":":has([data-codex-composer-root])","attribute":"data-dream-has-10","branches":[{"selector":"[data-codex-composer-root]","relation":"descendant"}],"replacement":":is(:where([data-dream-has-10]), :is(* [data-codex-composer-root]):not(*))"},{"selector":":has(*)","attribute":"data-dream-has-11","branches":[{"selector":"*","relation":"descendant"}],"replacement":":is(:where([data-dream-has-11]), :is(* *):not(*))"},{"selector":":has(> .horizontal-scroll-fade-mask .group\\/project-selector)","attribute":"data-dream-has-12","branches":[{"selector":".horizontal-scroll-fade-mask .group\\/project-selector","relation":"child"}],"replacement":":is(:where([data-dream-has-12]), :is(* > .horizontal-scroll-fade-mask .group\\/project-selector):not(*))"},{"selector":":has([data-ds-part=\"home\"])","attribute":"data-dream-has-13","branches":[{"selector":"[data-ds-part=\"home\"]","relation":"descendant"}],"replacement":":is(:where([data-dream-has-13]), :is(* [data-ds-part=\"home\"]):not(*))"},{"selector":":has(#codex-dream-skin-media)","attribute":"data-dream-has-14","branches":[{"selector":"#codex-dream-skin-media","relation":"descendant"}],"replacement":":is(:where([data-dream-has-14]), :is(* #codex-dream-skin-media):not(*))"},{"selector":":has(> [data-mention-list-scroll-area])","attribute":"data-dream-has-15","branches":[{"selector":"[data-mention-list-scroll-area]","relation":"child"}],"replacement":":is(:where([data-dream-has-15]), :is(* > [data-mention-list-scroll-area]):not(*))"},{"selector":":has(~ [role=\"dialog\"] [data-testid=\"image-preview-dismiss-area\"] table)","attribute":"data-dream-has-16","branches":[{"selector":"[role=\"dialog\"] [data-testid=\"image-preview-dismiss-area\"] table","relation":"sibling"}],"replacement":":is(:where([data-dream-has-16]), :is(* ~ [role=\"dialog\"] [data-testid=\"image-preview-dismiss-area\"] table):not(*))"},{"selector":":has([data-testid=\"image-preview-dismiss-area\"] table)","attribute":"data-dream-has-17","branches":[{"selector":"[data-testid=\"image-preview-dismiss-area\"] table","relation":"descendant"}],"replacement":":is(:where([data-dream-has-17]), :is(* [data-testid=\"image-preview-dismiss-area\"] table):not(*))"},{"selector":":has(table)","attribute":"data-dream-has-18","branches":[{"selector":"table","relation":"descendant"}],"replacement":":is(:where([data-dream-has-18]), :is(* table):not(*))"}]
    // Only a top-fade element uses :has(*) in the wallpaper. Let Chromium
    // check that element directly. Expanding '*' here walks every ancestor
    // of every node, including conversations retained in the background.
    .filter((item) => !(rl09Entry && item.selector === ":has(*)") && cssText.includes(item.selector));
  for (const { selector, replacement } of CSS_PREDICATES) {
    cssText = cssText.replaceAll(selector, replacement);
  }
  // Local built-in effects only. Unknown settings cannot activate motion or
  // inject arbitrary style/markup through the renderer.
  const ANIMATION = THEME.animation || {};
  const animationEnabled = ANIMATION.enabled === true &&
    ["aurora", "starfield"].includes(ANIMATION.preset) &&
    ["auto", "low"].includes(ANIMATION.power);
  const ART = THEME.art && typeof THEME.art === "object" ? THEME.art : {};
  const ART_METADATA = THEME.artMetadata && typeof THEME.artMetadata === "object"
    ? THEME.artMetadata : null;
  const ANALYSIS_CACHE_KEY = "__CODEX_DREAM_SKIN_ANALYSIS_CACHE__";
  const THEME_VARIABLES = [
    "--ds-upload-panel-alpha", "--ds-upload-bg-alpha", "--ds-upload-panel-alt-alpha",
    "--ds-user-surface-alpha",
    "--ds-bg", "--ds-panel", "--ds-panel-2", "--ds-green", "--ds-lime", "--ds-on-accent",
    "--ds-cyan", "--ds-purple", "--ds-text", "--ds-muted", "--ds-line",
    "--ds-bg-rgb", "--ds-panel-rgb", "--ds-panel-2-rgb", "--ds-accent-rgb",
    "--ds-accent-alt-rgb", "--ds-secondary-rgb", "--ds-highlight-rgb",
    "--ds-text-rgb", "--ds-muted-rgb", "--ds-line-rgb",
    "--dream-art-focus-x", "--dream-art-focus-y", "--dream-art-position",
    "--dream-skin-focus-x", "--dream-skin-focus-y", "--dream-skin-art-position",
    "--dream-skin-name", "--dream-skin-tagline", "--dream-skin-project-prefix",
    "--dream-skin-project-label", "--dream-skin-brand-subtitle", "--dream-skin-status",
    "--dream-skin-quote", "--dream-skin-art",
    "--dream-wallpaper-fit", "--dream-wallpaper-position", "--ds-art-position",
    "--dream-wallpaper-image-size", "--dream-wallpaper-view-box",
    "--ds-theme-color-background", "--ds-theme-color-panel",
    "--ds-theme-color-panel-alt", "--ds-theme-color-accent",
    "--ds-theme-color-accent-alt", "--ds-theme-color-secondary",
    "--ds-theme-color-highlight", "--ds-theme-color-text",
    "--ds-theme-color-muted", "--ds-theme-color-line",
    "--ds-theme-font-family", "--ds-theme-font-scale",
    "--ds-theme-surface-radius", "--ds-theme-surface-opacity",
    "--ds-theme-surface-blur", "--ds-theme-surface-border-alpha",
    "--ds-theme-surface-shadow", "--ds-theme-image-focus-x",
    "--ds-theme-image-focus-y", "--ds-theme-image-zoom",
    "--ds-theme-image-dim", "--ds-theme-image-task-intensity",
    "--ds-theme-density-scale", "--ds-theme-motion-level",
  ];
  const selectorByKey = new Map(SELECTOR_CONTRACT.selectors.map((entry) => [entry.key, entry]));
  const stableTestidSelector = (testid) => SELECTOR_CONTRACT.stableTestids?.includes(testid)
    ? `[data-testid="${testid}"]` : null;
  const installToken = {};
  const existingAnalysisCache = window[ANALYSIS_CACHE_KEY];
  const analysisCache = existingAnalysisCache && typeof existingAnalysisCache.get === "function" &&
    typeof existingAnalysisCache.set === "function" ? existingAnalysisCache : new Map();
  window[ANALYSIS_CACHE_KEY] = analysisCache;
  let artAnalysis = typeof THEME.artKey === "string" ? analysisCache.get(THEME.artKey) ?? null : null;
  let analysisTimer = null;
  let rootObserver = null;
  let partObserver = null;
  let bodyReadyHandler = null;
  let styleMode = null;
  let styleNode = null;
  let styleSheet = null;
  const now = () => typeof performance === "object" && typeof performance.now === "function"
    ? performance.now() : Date.now();
  const metrics = {
    ensureCalls: 0,
    rootPasses: 0,
    routePasses: 0,
    layoutReads: 0,
    attributeWrites: 0,
    styleWrites: 0,
    styleRepairs: 0,
    partPasses: 0,
    partWrites: 0,
    predicatePasses: 0,
    predicateWrites: 0,
    predicateMs: 0,
    navigationEvents: 0,
    safetyPasses: 0,
    analysisRuns: 0,
    analysisCacheHits: artAnalysis ? 1 : 0,
    firstEnsureMs: null,
    analysisMs: null,
  };

  const previous = window[STATE_KEY];
  if (typeof previous?.cleanup === "function") previous.cleanup();
  window[DISABLED_KEY] = false;

  // Page-level revival heartbeat. Every install-scoped driver — the 30s
  // safety timer, the visibilitychange handler, the MutationObservers — dies
  // with its own cleanup, and a re-install race (the daemon watcher and a
  // Manager one-shot apply hitting the same page) can tear the live install
  // down without the successor ever publishing state. A Codex 26.1106 session
  // died exactly that way: the wallpaper was cleared at re-apply time and,
  // with the page visible for minutes, no driver ever fired again —
  // syncStreamState (and with it the whole revive loop) simply never ran.
  // This interval therefore lives on `window`, is armed idempotently by every
  // install and is NEVER cleared by cleanup; pause stays enforced through
  // DISABLED_KEY plus the absence of STATE_KEY. Each tick drives the current
  // owner's ensure; if a successor died mid-install (STATE_KEY missing while
  // DISABLED_KEY is already false again), the last known state keeps the
  // wallpaper alive on the previous theme until the next apply lands. The
  // 10s cadence plus the <=24s restart backoff bounds visible-state recovery
  // under the 30s incident SLA.
  const HEARTBEAT_INTERVAL_MS = 10000;
  const armHeartbeat = () => {
    let heartbeat = window[HEARTBEAT_KEY];
    if (heartbeat && typeof heartbeat.tick === "function") return;
    heartbeat = {
      state: null,
      tick: () => {
        const current = window[STATE_KEY];
        if (current && typeof current.ensure === "function") {
          heartbeat.state = current;
        } else if (window[DISABLED_KEY]) {
          heartbeat.state = null;
          return;
        }
        const target = current && typeof current.ensure === "function"
          ? current
          : heartbeat.state;
        if (!target || typeof target.ensure !== "function" || window[DISABLED_KEY]) return;
        if (!current) {
          // Resurrection: the last known install was torn down by a successor
          // that died before publishing its own state. Re-publish it so its
          // installToken guards (syncMediaElement, poster timers, stream
          // bookkeeping) pass again and a future successful install can run
          // its cleanup before replacing it.
          window[STATE_KEY] = target;
        }
        try {
          target.ensure({ root: true });
        } catch {}
      },
    };
    heartbeat.timer = typeof setInterval === "function"
      ? setInterval(() => heartbeat.tick(), HEARTBEAT_INTERVAL_MS)
      : null;
    window[HEARTBEAT_KEY] = heartbeat;
  };
  armHeartbeat();

  const existingStyleRegistry = window[STYLE_REGISTRY_KEY];
  const styleRegistry = existingStyleRegistry instanceof Set ? existingStyleRegistry : new Set();
  window[STYLE_REGISTRY_KEY] = styleRegistry;
  const makeArtUrl = (dataUrl) => {
    if (!dataUrl) return null;
    const comma = dataUrl.indexOf(",");
    if (comma < 0) return null;
    const mime = /^data:([^;,]+)/.exec(dataUrl)?.[1] || "image/png";
    const encoded = dataUrl.slice(comma + 1);
    let bytes;
    if (typeof Uint8Array.fromBase64 === "function") {
      bytes = Uint8Array.fromBase64(encoded);
    } else {
      const binary = atob(encoded);
      bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    }
    return URL.createObjectURL(new Blob([bytes], { type: mime }));
  };
  const artUrl = makeArtUrl(artDataUrl);
  const customWallpaper = !nightDataUrl;
  let nightArtUrl = null;

  const rawMedia = THEME.media && typeof THEME.media === "object" ? THEME.media : {};
  const numberIn = (value, min, max, fallback) => {
    const numeric = Number(value);
    return Number.isFinite(numeric) && numeric >= min && numeric <= max ? numeric : fallback;
  };
  const videoConfig = {
    mediaType: rawMedia.type === "video" ? "video" : "image",
    transport: rawMedia.transport === "poster" ? "poster" : "video",
    posterTime: numberIn(rawMedia.posterTime, 0, 7200, 2),
    mediaMime: typeof rawMedia.mime === "string" ? rawMedia.mime : null,
    mediaSize: Number.isSafeInteger(rawMedia.size) ? rawMedia.size : -1,
    playbackRate: numberIn(rawMedia.playbackRate, 0.25, 2, 1),
    streamUrl: typeof rawMedia.streamUrl === "string" ? rawMedia.streamUrl : null,
    streamCodec: typeof rawMedia.codec === "string" ? rawMedia.codec : "avc1.42c01f",
    wallpaperReveal: numberIn(rawMedia.opacity, 0, 1, 1),
  };
  let mediaUrl = null;
  let posterArtUrl = null;
  let posterAspect = null;
  let posterCaptureStarted = false;
  let posterTimer = null;
  let mediaTransfer = null;
  let streamController = null;
  // Wallpaper revival bookkeeping. A scene-stream controller survives its own
  // failure (the finally in startStream only clears aborted runs), so its
  // liveness is judged from stats instead of from mere existence. mediaWatch
  // records the last observed currentTime while playback is expected: a
  // wallpaper must always advance, so a frozen element is a stalled decode
  // pipeline, not a paused one.
  const MEDIA_STALL_MS = 10000;
  const STREAM_CONNECT_TIMEOUT_MS = 15000;
  const STREAM_APPEND_TIMEOUT_MS = 20000;
  // A freshly assigned source with no decoded frame yet is loading, not dead:
  // only a silent window this long (no playback, no readyState movement) may
  // be judged stalled so the first buffer gets a fair chance.
  const STREAM_LOAD_TIMEOUT_MS = 15000;
  const STREAM_RETRY_MAX_MS = 30000;
  const streamRetry = { failures: 0, lastAttempt: 0 };
  const mediaWatch = { time: null, at: 0 };
  let streamReviveRequested = false;
  // "mse" pipes the scene stream through MediaSource; "direct" hands the
  // stream URL straight to the media element. Newer Codex builds tighten CSP
  // and reject the fMP4 fragments in SourceBuffer even though the element
  // decodes the same bytes natively, so an append-level failure switches the
  // session to direct playback. MSE stays the default so older builds keep
  // their chunk accounting and buffer eviction unchanged.
  let streamMode = "mse";

  const cssString = (value) => JSON.stringify(String(value ?? ""));

  const setStyleProperty = (root, name, value) => {
    if (root.style.getPropertyValue(name) !== value) {
      root.style.setProperty(name, value);
      metrics.styleWrites += 1;
    }
  };

  const setAttribute = (root, name, value) => {
    const normalized = String(value);
    if (root.getAttribute(name) !== normalized) {
      root.setAttribute(name, normalized);
      metrics.attributeWrites += 1;
    }
  };

  const parseRgb = (value) => {
    if (!value || value === "transparent") return null;
    const hex = String(value).trim().match(/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
    if (hex) {
      const digits = hex[1];
      const rgbHex = digits.length <= 4
        ? digits.slice(0, 3).split("").map((digit) => `${digit}${digit}`).join("")
        : digits.slice(0, 6);
      const alphaHex = digits.length === 4
        ? `${digits[3]}${digits[3]}`
        : digits.length === 8 ? digits.slice(6, 8) : "ff";
      const number = Number.parseInt(rgbHex, 16);
      return {
        r: number >> 16,
        g: (number >> 8) & 255,
        b: number & 255,
        alpha: Number.parseInt(alphaHex, 16) / 255,
      };
    }
    const m = String(value).trim().match(
      /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i,
    );
    if (!m) return null;
    return {
      r: Number(m[1]),
      g: Number(m[2]),
      b: Number(m[3]),
      alpha: m[4] === undefined ? 1 : Math.min(1, Math.max(0, Number(m[4]))),
    };
  };

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  const rgbString = (value) => {
    const rgb = parseRgb(value);
    return rgb ? [rgb.r, rgb.g, rgb.b]
      .map((channel) => Math.round(clamp(channel, 0, 255)))
      .join(" ") : null;
  };

  const rgbToHex = ({ r, g, b }) => `#${[r, g, b]
    .map((value) => clamp(Math.round(value), 0, 255).toString(16).padStart(2, "0"))
    .join("")}`;

  const relativeLuminance = ({ r, g, b }) => {
    const channels = [r, g, b].map((value) => {
      const normalized = clamp(value, 0, 255) / 255;
      return normalized <= 0.04045
        ? normalized / 12.92
        : ((normalized + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  };

  const compositeColor = (value, background, alphaOverride = null) => {
    const foreground = parseRgb(value);
    if (!foreground) return background;
    const alpha = clamp(alphaOverride ?? foreground.alpha ?? 1, 0, 1);
    return {
      r: clamp(foreground.r, 0, 255) * alpha + background.r * (1 - alpha),
      g: clamp(foreground.g, 0, 255) * alpha + background.g * (1 - alpha),
      b: clamp(foreground.b, 0, 255) * alpha + background.b * (1 - alpha),
    };
  };

  const readableAccentInk = (accent, panel, panelAlpha = 0.94) => {
    // Match the composer background alpha and compare both possible backdrop
    // extremes so artwork cannot flip the decision.
    const luminances = [0, 255].map((backdrop) => {
      const surface = compositeColor(
        panel,
        { r: backdrop, g: backdrop, b: backdrop },
        panelAlpha,
      );
      return relativeLuminance(compositeColor(accent, surface));
    });
    const whiteContrast = Math.min(...luminances.map((value) => 1.05 / (value + 0.05)));
    const blackContrast = Math.min(...luminances.map((value) => (value + 0.05) / 0.05));
    return whiteContrast >= blackContrast ? "rgb(255 255 255)" : "rgb(0 0 0)";
  };

  const rgbToHsl = ({ r, g, b }) => {
    const values = [r, g, b].map((value) => value / 255);
    const max = Math.max(...values);
    const min = Math.min(...values);
    const lightness = (max + min) / 2;
    if (max === min) return { h: 0, s: 0, l: lightness };
    const delta = max - min;
    const saturation = lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min);
    let hue;
    if (max === values[0]) hue = (values[1] - values[2]) / delta + (values[1] < values[2] ? 6 : 0);
    else if (max === values[1]) hue = (values[2] - values[0]) / delta + 2;
    else hue = (values[0] - values[1]) / delta + 4;
    return { h: hue * 60, s: saturation, l: lightness };
  };

  const hslToRgb = ({ h, s, l }) => {
    const hue = ((h % 360) + 360) % 360 / 360;
    if (s === 0) {
      const neutral = Math.round(l * 255);
      return { r: neutral, g: neutral, b: neutral };
    }
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const channel = (offset) => {
      let t = hue + offset;
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    return { r: channel(1 / 3) * 255, g: channel(0) * 255, b: channel(-1 / 3) * 255 };
  };

  const detectShellAppearance = () => {
    const root = document.documentElement;
    const nativeTheme = root?.getAttribute("data-theme");
    if (nativeTheme === "dark" || nativeTheme === "light") return nativeTheme;
    if (root?.classList?.contains("electron-dark")) return "dark";
    if (root?.classList?.contains("electron-light")) return "light";
    try { return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"; } catch {}
    return "light";
  };

  const makeAdaptivePalette = (sample, shell) => {
    const source = sample || { r: 108, g: 126, b: 136 };
    const hsl = rgbToHsl(source);
    const hue = hsl.s < 0.12 ? 214 : hsl.h;
    const saturation = clamp(hsl.s, 0.38, 0.72);
    const accent = hslToRgb({ h: hue, s: saturation, l: shell === "light" ? 0.42 : 0.66 });
    const accentAlt = hslToRgb({ h: hue + 12, s: saturation * 0.82, l: shell === "light" ? 0.52 : 0.73 });
    const secondary = hslToRgb({ h: hue - 24, s: saturation * 0.64, l: shell === "light" ? 0.56 : 0.62 });
    const highlight = hslToRgb({ h: hue + 24, s: saturation * 0.76, l: shell === "light" ? 0.36 : 0.58 });
    const neutral = (lightness, chroma = 0.08) => rgbToHex(hslToRgb({ h: hue, s: chroma, l: lightness }));
    return shell === "light" ? {
      background: neutral(0.965, 0.07),
      panel: neutral(0.987, 0.035),
      panelAlt: neutral(0.945, 0.09),
      accent: rgbToHex(accent),
      accentAlt: rgbToHex(accentAlt),
      secondary: rgbToHex(secondary),
      highlight: rgbToHex(highlight),
      text: neutral(0.13, 0.10),
      muted: neutral(0.42, 0.08),
      line: `rgba(${Math.round(accent.r)}, ${Math.round(accent.g)}, ${Math.round(accent.b)}, .24)`,
    } : {
      background: neutral(0.055, 0.045),
      panel: neutral(0.085, 0.04),
      panelAlt: neutral(0.125, 0.05),
      accent: rgbToHex(accent),
      accentAlt: rgbToHex(accentAlt),
      secondary: rgbToHex(secondary),
      highlight: rgbToHex(highlight),
      text: neutral(0.93, 0.025),
      muted: neutral(0.69, 0.03),
      line: `rgba(${Math.round(accent.r)}, ${Math.round(accent.g)}, ${Math.round(accent.b)}, .28)`,
    };
  };

  const resolvedShell = () => {
    const override = document.documentElement?.dataset.dreamAppearance;
    if (rl09Entry && (override === "light" || override === "dark")) return override;
    if (THEME.appearance === "light" || THEME.appearance === "dark") return THEME.appearance;
    // Image luminance may tune accents and scrims, but auto appearance follows
    // Codex/ChatGPT (or the OS fallback) so a bright wallpaper cannot flip a
    // native dark session back to a light shell after analysis.
    return detectShellAppearance();
  };

  const typography = rl09Entry ? leafTypographyModel() : null;
  let readingPrefs;
  let readingCss = "";
  const applyTypography = (root, shell) => {
    if (!readingPrefs) return;
    const { font, monoFont, cjk, mono, scale, message, code } = readingPrefs;
    const fonts = cjk || mono || scale !== 100;
    const panels = message || code;
    // Keep the same installed sheet for the injector and its cleanup. Only
    // reparse when a group enters or leaves, never per switch or slider step.
    const next = (fonts ? leafFontCss : "") + (panels ? leafPanelCss : "");
    if (readingCss !== next) {
      if (styleSheet) styleSheet.replaceSync(next + cssText);
      else styleNode.textContent = next + cssText;
      readingCss = next;
    }
    const attr = (key, value) => {
      const name = "data-dream-" + key;
      if (value) setAttribute(root, name, value);
      else root.removeAttribute(name);
    };
    attr("font", cjk && font);
    attr("body-font", cjk && font);
    attr("mono-font", mono && monoFont);
    attr("cjk", cjk);
    attr("mono", mono);
    attr("scale", scale !== 100);
    attr("message", Boolean(message));
    attr("code", Boolean(code));
    for (const [name, value] of Object.entries(typography.variables(readingPrefs, shell))) {
      if (value === null) root.style.removeProperty(name);
      else setStyleProperty(root, name, value);
    }
  };
  const applyTheme = (root, shell) => {
    const declaredColors = THEME.colors && typeof THEME.colors === "object" ? THEME.colors : {};
    const legacyPalette = THEME.palette && typeof THEME.palette === "object" ? THEME.palette : {};
    // macOS themes use the full `colors` contract; older Windows themes used
    // `palette.accent`. Accept both while keeping one renderer source.
    const colors = Object.keys(declaredColors).length ? declaredColors : legacyPalette;
    const hasExplicitKeyList = Array.isArray(THEME.explicitColorKeys);
    const explicit = new Set(hasExplicitKeyList ? THEME.explicitColorKeys : []);
    if (!hasExplicitKeyList && (THEME.colorMode === "explicit" || !Object.hasOwn(THEME, "colorMode"))) {
      for (const key of Object.keys(declaredColors)) explicit.add(key);
    }
    if (typeof legacyPalette.accent === "string") explicit.add("accent");
    const explicitAlpha = (name) => {
      const value = declaredColors[name];
      if (!explicit.has(name) || typeof value !== "string") return null;
      const source = value.trim();
      const supplied = /^#(?:[0-9a-f]{4}|[0-9a-f]{8})$/i.test(source)
        || /^rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*\)$/i.test(source);
      return supplied ? parseRgb(source)?.alpha ?? null : null;
    };
    // Preferences are supplied by the local injector, never by the theme ZIP.
    // Transparency is the visible wallpaper percentage (30 => alpha .70).
    const userAlpha = typeof THEME.userTransparency === "number"
      && Number.isFinite(THEME.userTransparency)
      && THEME.userTransparency >= 0 && THEME.userTransparency <= 100
      ? (100 - THEME.userTransparency) / 100 : null;
    const panelAlpha = userAlpha ?? explicitAlpha("panel") ?? 0.70;
    const backgroundAlpha = userAlpha ?? explicitAlpha("background") ?? panelAlpha;
    const panelAltAlpha = userAlpha ?? explicitAlpha("panelAlt") ?? panelAlpha;
    if (userAlpha !== null) setStyleProperty(root, "--ds-user-surface-alpha", String(userAlpha));
    else root.style.removeProperty("--ds-user-surface-alpha");
    const uploadAlphas = {
      "--ds-upload-panel-alpha": panelAlpha,
      "--ds-upload-bg-alpha": backgroundAlpha,
      "--ds-upload-panel-alt-alpha": panelAltAlpha,
    };
    for (const [name, alpha] of Object.entries(uploadAlphas)) {
      if (alpha !== null) setStyleProperty(root, name, String(alpha));
      else root.style.removeProperty(name);
    }
    if (Object.values(uploadAlphas).some((alpha) => alpha !== null)) {
      setAttribute(root, "data-dream-upload-alpha", "true");
    } else root.removeAttribute("data-dream-upload-alpha");
    // Only LeafVein's local reading choices can opt into typography here.
    if (UI_MODE === "wallpaper-only") {
      applyTypography(root, shell);
      return;
    }

    const adaptive = makeAdaptivePalette(artAnalysis?.accentRgb, shell);
    const legacyLight = (THEME.appearance === undefined || THEME.appearance === "auto"
      || THEME.appearance === "none")
      && THEME.colorMode !== "explicit" && shell === "light";
    const structural = new Set(["background", "panel", "panelAlt", "text", "muted"]);
    const pick = (name) => {
      const allowExplicit = explicit.has(name) && !(legacyLight && structural.has(name));
      return allowExplicit && typeof colors[name] === "string" ? colors[name] : adaptive[name];
    };
    const accent = pick("accent");
    const accentAlt = explicit.has("accentAlt") ? pick("accentAlt") : (explicit.has("accent") ? accent : adaptive.accentAlt);
    const variables = {
      "--ds-bg": pick("background"),
      "--ds-panel": pick("panel"),
      "--ds-panel-2": pick("panelAlt"),
      "--ds-green": accent,
      "--ds-lime": accentAlt,
      "--ds-cyan": pick("secondary"),
      "--ds-purple": pick("highlight"),
      "--ds-text": pick("text"),
      "--ds-muted": pick("muted"),
      "--ds-line": explicit.has("line") && typeof colors.line === "string" ? colors.line : adaptive.line,
    };

    for (const [name, value] of Object.entries(variables)) {
      if (typeof value === "string" && value) setStyleProperty(root, name, value);
    }
    if (explicit.has("accent")) {
      const accentInk = readableAccentInk(
        accent,
        variables["--ds-panel"],
        panelAlpha ?? 0.94,
      );
      if (accentInk) setStyleProperty(root, "--ds-on-accent", accentInk);
    }
    const publicColors = {
      "--ds-theme-color-background": `rgb(${rgbString(variables["--ds-bg"])} / ${backgroundAlpha})`,
      "--ds-theme-color-panel": `rgb(${rgbString(variables["--ds-panel"])} / ${panelAlpha})`,
      "--ds-theme-color-panel-alt": `rgb(${rgbString(variables["--ds-panel-2"])} / ${panelAltAlpha})`,
      "--ds-theme-color-accent": variables["--ds-green"],
      "--ds-theme-color-accent-alt": variables["--ds-lime"],
      "--ds-theme-color-secondary": variables["--ds-cyan"],
      "--ds-theme-color-highlight": variables["--ds-purple"],
      "--ds-theme-color-text": variables["--ds-text"],
      "--ds-theme-color-muted": variables["--ds-muted"],
      "--ds-theme-color-line": variables["--ds-line"],
    };
    for (const [name, value] of Object.entries(publicColors)) {
      if (typeof value === "string" && value) setStyleProperty(root, name, value);
    }
    setStyleProperty(root, "--ds-theme-surface-radius", "12px");
    setStyleProperty(root, "--ds-theme-surface-opacity", "1");
    setStyleProperty(root, "--ds-theme-surface-blur", "0px");
    setStyleProperty(root, "--ds-theme-font-family", "system");
    setStyleProperty(root, "--ds-theme-font-scale", "1");
    setStyleProperty(root, "--ds-theme-surface-border-alpha", "0.14");
    setStyleProperty(root, "--ds-theme-surface-shadow", "soft");
    setStyleProperty(root, "--ds-theme-image-zoom", "1");
    setStyleProperty(root, "--ds-theme-image-dim", "0");
    setStyleProperty(root, "--ds-theme-image-task-intensity", "0.35");
    setStyleProperty(root, "--ds-theme-density-scale", "standard");
    setStyleProperty(root, "--ds-theme-motion-level", "standard");
    const rgbVariables = {
      "--ds-bg-rgb": variables["--ds-bg"],
      "--ds-panel-rgb": variables["--ds-panel"],
      "--ds-panel-2-rgb": variables["--ds-panel-2"],
      "--ds-accent-rgb": variables["--ds-green"],
      "--ds-accent-alt-rgb": variables["--ds-lime"],
      "--ds-secondary-rgb": variables["--ds-cyan"],
      "--ds-highlight-rgb": variables["--ds-purple"],
      "--ds-text-rgb": variables["--ds-text"],
      "--ds-muted-rgb": variables["--ds-muted"],
      "--ds-line-rgb": variables["--ds-line"],
    };
    for (const [name, value] of Object.entries(rgbVariables)) {
      const rgb = rgbString(value);
      if (rgb) setStyleProperty(root, name, rgb);
    }
    setStyleProperty(root, "--dream-skin-name", cssString(THEME.name || "Codex 动态壁纸"));
    setStyleProperty(root, "--dream-skin-tagline", cssString(THEME.tagline || "Make something wonderful."));
    setStyleProperty(root, "--dream-skin-quote", cssString(THEME.quote || "MAKE SOMETHING WONDERFUL"));
    setStyleProperty(root, "--dream-skin-brand-subtitle", cssString(
      THEME.brandSubtitle || "CODEX DREAM SKIN",
    ));
    setStyleProperty(root, "--dream-skin-status", cssString(THEME.statusText || "DREAM SKIN ONLINE"));
    setStyleProperty(root, "--dream-skin-project-prefix", cssString(THEME.projectPrefix || "选择项目 · "));
    setStyleProperty(root, "--dream-skin-project-label", cssString(THEME.projectLabel || "◉  选择项目"));
  };

  const applyArtMetadata = (root) => {
    const profile = artAnalysis || ART_METADATA;
    const inferredSafe = profile?.safeArea || "center";
    const safeArea = ART.safeArea && ART.safeArea !== "auto" ? ART.safeArea : inferredSafe;
    const canonicalSafe = ["left", "right", "center", "none"].includes(safeArea)
      ? safeArea : "center";
    const focusX = typeof ART.focusX === "number" ? ART.focusX
      : profile?.focusX ?? (safeArea === "left" ? 0.72 : safeArea === "right" ? 0.28 : 0.5);
    const focusY = typeof ART.focusY === "number" ? ART.focusY : profile?.focusY ?? 0.5;
    const taskMode = ART.taskMode && ART.taskMode !== "auto"
      ? ART.taskMode : profile?.taskMode || "ambient";
    // Video wallpapers cover the full window like a wide artwork. Without
    // this, the shell keeps its opaque --ds-bg and the fixed video layer is
    // only visible around the content surfaces, never through them.
    const videoActive = videoConfig.mediaType === "video";
    const wide = videoActive || profile?.wide || profile?.aspect === "wide" || profile?.aspect === "ultrawide";
    const aspect = profile?.aspect || "unknown";
    const focusXValue = `${(clamp(focusX, 0, 1) * 100).toFixed(2)}%`;
    const focusYValue = `${(clamp(focusY, 0, 1) * 100).toFixed(2)}%`;

    setAttribute(root, "data-dream-art-wide", wide ? "true" : "false");
    setAttribute(root, "data-dream-art-safe", canonicalSafe);
    setAttribute(root, "data-dream-task-mode", taskMode);
    setAttribute(root, "data-dream-art-safe-area", safeArea);
    setAttribute(root, "data-dream-art-task-mode", taskMode);
    setAttribute(root, "data-dream-art-aspect", aspect);
    setAttribute(root, "data-dream-art-ready", artAnalysis ? "true" : "false");
    setStyleProperty(root, "--dream-art-focus-x", focusXValue);
    setStyleProperty(root, "--dream-art-focus-y", focusYValue);
    setStyleProperty(root, "--dream-art-position", `${focusXValue} ${focusYValue}`);
    setStyleProperty(root, "--dream-skin-focus-x", focusXValue);
    setStyleProperty(root, "--dream-skin-focus-y", focusYValue);
    setStyleProperty(root, "--dream-skin-art-position", `${focusXValue} ${focusYValue}`);
    setStyleProperty(root, "--ds-theme-image-focus-x", String(Number(focusX.toFixed(4))));
    setStyleProperty(root, "--ds-theme-image-focus-y", String(Number(focusY.toFixed(4))));
    const framing = THEME.wallpaperFraming;
    if (framing) {
      const { mode, zoom, x, y } = framing;
      const position = `${x * 100}% ${y * 100}%`;
      const ratio = posterAspect ?? profile?.ratio;
      const imageSize = zoom > 1 && ratio > 0
        ? `max(${100 * zoom}vw, ${100 * zoom * ratio}vh) auto` : mode;
      // Crop equal fractions of each dimension before object-fit. The
      // remaining rectangle keeps the source aspect ratio at every zoom.
      const inset = 100 * (1 - 1 / zoom);
      const viewBox = zoom === 1 ? "none"
        : `inset(${inset * y}% ${inset * (1 - x)}% ${inset * (1 - y)}% ${inset * x}%)`;
      setStyleProperty(root, "--dream-wallpaper-fit", mode);
      setStyleProperty(root, "--dream-wallpaper-position", position);
      if (UI_MODE === "full") setStyleProperty(root, "--ds-art-position", position);
      setStyleProperty(root, "--dream-wallpaper-image-size", imageSize);
      setStyleProperty(root, "--dream-wallpaper-view-box", viewBox);
    } else if (typeof ART.focusX === "number" || typeof ART.focusY === "number") {
      setStyleProperty(root, "--dream-wallpaper-position", `${focusXValue} ${focusYValue}`);
    }
  };

  const analyzeArt = () => new Promise((resolve) => {
    const startedAt = now();
    metrics.analysisRuns += 1;
    if (typeof window.Image !== "function" || !document?.createElement) {
      metrics.analysisMs = Number((now() - startedAt).toFixed(3));
      resolve(null);
      return;
    }
    const image = new window.Image();
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      if (analysisTimer) clearTimeout(analysisTimer);
      analysisTimer = null;
      metrics.analysisMs = Number((now() - startedAt).toFixed(3));
      resolve(value);
    };
    analysisTimer = setTimeout(() => finish(null), 6000);
    image.onerror = () => finish(null);
    image.onload = () => {
      try {
        const ratio = image.naturalWidth / image.naturalHeight;
        if (!Number.isFinite(ratio) || ratio <= 0) throw new Error("Invalid image dimensions");
        const maxDimension = 96;
        const width = Math.max(16, Math.round(ratio >= 1 ? maxDimension : maxDimension * ratio));
        const height = Math.max(16, Math.round(ratio >= 1 ? maxDimension / ratio : maxDimension));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext?.("2d", { willReadFrequently: true });
        if (!context) throw new Error("Canvas is unavailable");
        context.drawImage(image, 0, 0, width, height);
        const data = context.getImageData(0, 0, width, height).data;
        const samples = new Array(width * height);
        const bins = Array.from({ length: 24 }, () => ({ weight: 0, r: 0, g: 0, b: 0 }));
        let lightTotal = 0;
        let count = 0;

        for (let y = 0; y < height; y += 1) {
          for (let x = 0; x < width; x += 1) {
            const offset = (y * width + x) * 4;
            if (data[offset + 3] < 32) continue;
            const rgb = { r: data[offset], g: data[offset + 1], b: data[offset + 2] };
            const light = (0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b) / 255;
            const hsl = rgbToHsl(rgb);
            samples[y * width + x] = { light, saturation: hsl.s };
            lightTotal += light;
            count += 1;
            if (hsl.s >= 0.16 && hsl.l >= 0.16 && hsl.l <= 0.86) {
              const bin = bins[Math.min(23, Math.floor(hsl.h / 15))];
              const weight = hsl.s * (1 - Math.abs(hsl.l - 0.52) * 0.85);
              bin.weight += weight;
              bin.r += rgb.r * weight;
              bin.g += rgb.g * weight;
              bin.b += rgb.b * weight;
            }
          }
        }
        if (!count) throw new Error("Image has no visible pixels");
        const brightness = lightTotal / count;
        const information = (start, end) => {
          let total = 0;
          let totalSquared = 0;
          let edges = 0;
          let edgeCount = 0;
          let pixels = 0;
          for (let y = 0; y < height; y += 1) {
            for (let x = start; x < end; x += 1) {
              const sample = samples[y * width + x];
              if (!sample) continue;
              total += sample.light;
              totalSquared += sample.light * sample.light;
              pixels += 1;
              const previous = x > start ? samples[y * width + x - 1] : null;
              const above = y > 0 ? samples[(y - 1) * width + x] : null;
              if (previous) { edges += Math.abs(sample.light - previous.light); edgeCount += 1; }
              if (above) { edges += Math.abs(sample.light - above.light); edgeCount += 1; }
            }
          }
          const mean = pixels ? total / pixels : 0;
          const variance = pixels ? Math.max(0, totalSquared / pixels - mean * mean) : 1;
          return Math.sqrt(variance) * 0.58 + (edgeCount ? edges / edgeCount : 1) * 0.42;
        };
        const zoneWidth = Math.max(1, Math.floor(width * 0.38));
        const leftInformation = information(0, zoneWidth);
        const rightInformation = information(width - zoneWidth, width);
        let safeArea = "center";
        if (leftInformation < rightInformation * 0.86) safeArea = "left";
        else if (rightInformation < leftInformation * 0.86) safeArea = "right";

        let saliencyTotal = 0;
        let saliencyX = 0;
        let saliencyY = 0;
        for (let y = 0; y < height; y += 1) {
          for (let x = 0; x < width; x += 1) {
            const sample = samples[y * width + x];
            if (!sample) continue;
            const previous = x > 0 ? samples[y * width + x - 1] : null;
            const above = y > 0 ? samples[(y - 1) * width + x] : null;
            const edge = (previous ? Math.abs(sample.light - previous.light) : 0) +
              (above ? Math.abs(sample.light - above.light) : 0);
            const weight = 0.01 + Math.abs(sample.light - brightness) * 0.48 +
              sample.saturation * 0.34 + edge * 0.28;
            saliencyTotal += weight;
            saliencyX += (x + 0.5) / width * weight;
            saliencyY += (y + 0.5) / height * weight;
          }
        }
        let focusX = saliencyTotal ? saliencyX / saliencyTotal : 0.5;
        let focusY = saliencyTotal ? saliencyY / saliencyTotal : 0.5;
        if (safeArea === "left") focusX = Math.max(0.64, focusX);
        if (safeArea === "right") focusX = Math.min(0.36, focusX);
        focusX = clamp(focusX, 0.12, 0.88);
        focusY = clamp(focusY, 0.18, 0.82);

        const accentBin = bins.reduce((best, candidate) => candidate.weight > best.weight ? candidate : best, bins[0]);
        const accentRgb = accentBin.weight > 0 ? {
          r: accentBin.r / accentBin.weight,
          g: accentBin.g / accentBin.weight,
          b: accentBin.b / accentBin.weight,
        } : null;
        const aspect = ratio >= 2.25 ? "ultrawide" : ratio >= 1.45 ? "wide"
          : ratio >= 1.08 ? "landscape" : ratio >= 0.9 ? "square" : "portrait";
        finish({
          width: image.naturalWidth,
          height: image.naturalHeight,
          ratio,
          wide: ratio >= 1.75,
          aspect,
          brightness,
          shell: brightness >= 0.58 ? "light" : "dark",
          safeArea,
          focusX,
          focusY,
          taskMode: ratio >= 2.25 ? "banner" : "ambient",
          accentRgb,
        });
      } catch {
        finish(null);
      }
    };
    image.src = artUrl;
  });

  const installStyle = () => {
    try {
      if (!("adoptedStyleSheets" in document) || typeof CSSStyleSheet !== "function") {
        throw new Error("Constructable stylesheets are unavailable");
      }
      const sheet = new CSSStyleSheet();
      if (typeof sheet.replaceSync !== "function") throw new Error("replaceSync is unavailable");
      sheet.replaceSync(cssText);
      const retained = [...document.adoptedStyleSheets]
        .filter((candidate) => !styleRegistry.has(candidate));
      document.adoptedStyleSheets = [...retained, sheet];
      styleRegistry.clear();
      styleRegistry.add(sheet);
      document.getElementById(STYLE_ID)?.remove();
      styleSheet = sheet;
      styleMode = "adopted";
      return;
    } catch {
      styleSheet = null;
    }

    styleNode = document.getElementById(STYLE_ID) || document.createElement("style");
    styleNode.id = STYLE_ID;
    styleNode.textContent = cssText;
    if (!styleNode.parentElement) (document.head || document.documentElement).appendChild(styleNode);
    styleMode = "style";
  };

  const ensureStyle = () => {
    if (styleMode === "adopted" && styleSheet) {
      const current = [...document.adoptedStyleSheets];
      if (!current.includes(styleSheet)) {
        document.adoptedStyleSheets = [...current, styleSheet];
        metrics.styleRepairs += 1;
      }
      return;
    }
    if (styleNode && document.getElementById(STYLE_ID) !== styleNode) {
      document.getElementById(STYLE_ID)?.remove();
      (document.head || document.documentElement).appendChild(styleNode);
      metrics.styleRepairs += 1;
    }
  };

  installStyle();

  const applyRootState = (root) => {
    metrics.rootPasses += 1;
    ensureStyle();
    const shell = resolvedShell();
    setAttribute(root, "data-dream-skin", "active");
    setAttribute(root, SHELL_ATTR, shell);
    // The CSS gate: "full" opts into every reskin rule, "wallpaper-only"
    // (default) keeps only the wallpaper layers and surface transparency.
    setAttribute(root, "data-dream-ui", UI_MODE);
    // Video themes paint through #codex-dream-skin-media instead of the CSS art
    // layer; "none" keeps the upstream veil gradients translucent over it.
    // Poster transport swaps in one captured frame as static art once the
    // video element has been reclaimed.
    // Decode the second print once, at first use. A conversation switch
    // only reuses this URL and never reallocates a 4K print.
    if (shell === "dark" && nightDataUrl && !nightArtUrl) {
      nightArtUrl = makeArtUrl(nightDataUrl);
      nightDataUrl = null;
    }
    const effectiveArtUrl = posterArtUrl || (shell === "dark" && nightArtUrl) || artUrl;
    setStyleProperty(root, "--dream-skin-art", effectiveArtUrl ? `url("${effectiveArtUrl}")` : "none");
    // Apply the persisted wallpaper reveal on initial mount too, not only when
    // setWallpaperReveal() is called live, so saved media.opacity < 1 survives
    // restarts for both video and static image wallpapers.
    setStyleProperty(root, "--dream-wallpaper-reveal", videoConfig.wallpaperReveal.toFixed(2));
    setStyleProperty(root, "--dream-wallpaper-cover",
      `${Math.round((1 - videoConfig.wallpaperReveal) * 100)}%`);
    applyTheme(root, shell);
    applyArtMetadata(root);
    syncMediaElement();
    syncStreamState();
    return shell;
  };

  const shellElementPresent = () => {
    const selector = SELECTOR_CONTRACT.selectors.find((entry) => entry.key === "shell-main")?.selector;
    if (!selector) return false;
    try { return Boolean(document.querySelector(selector)); } catch { return false; }
  };

  const setStylePropertyIfChanged = (style, property, value) => {
    if (!style) return false;
    const current = style.getPropertyValue?.(property)?.trim?.() || "";
    if (current === value) return false;
    style.setProperty(property, value);
    return true;
  };

  const setWallpaperReveal = (value) => {
    const numeric = Number(value);
    if (!Number.isFinite(numeric) || numeric < 0 || numeric > 1) return null;
    videoConfig.wallpaperReveal = numeric;
    const root = document.documentElement;
    setStylePropertyIfChanged(root?.style, "--dream-wallpaper-reveal", numeric.toFixed(2));
    setStylePropertyIfChanged(root?.style, "--dream-wallpaper-cover",
      `${Math.round((1 - numeric) * 100)}%`);
    syncMediaElement();
    syncStreamState();
    return numeric;
  };

  // Poster transport (remote desktop sessions): decode exactly one frame out
  // of the transferred video, paint it as static CSS art, then drop the video
  // element and revoke the blob so nothing keeps decoding or compositing.
  const applyPosterFromMedia = (media) => {
    if (posterArtUrl || posterCaptureStarted ||
        videoConfig.transport !== "poster" || !media) return false;
    posterCaptureStarted = true;
    const duration = Number(media.duration);
    const targetTime = Number.isFinite(duration) && duration > 0
      ? Math.min(videoConfig.posterTime, Math.max(0, duration - 0.05))
      : videoConfig.posterTime;
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      if (posterTimer) clearTimeout(posterTimer);
      posterTimer = null;
      // A late seeked/timeout after cleanup (or a replacement install) must
      // neither repaint a cleaned root nor revive the reclaimed media.
      if (window[DISABLED_KEY]) return;
      const state = window[STATE_KEY];
      if (state?.installToken !== installToken) return;
      try {
        if (!media.isConnected || media.readyState < 2) throw new Error("poster frame unavailable");
        const canvas = document.createElement("canvas");
        canvas.width = media.videoWidth || 1920;
        canvas.height = media.videoHeight || 1080;
        canvas.getContext("2d").drawImage(media, 0, 0, canvas.width, canvas.height);
        posterArtUrl = canvas.toDataURL("image/jpeg", 0.86);
        posterAspect = canvas.width / canvas.height;
      } catch {
        // Capture failed (codec or canvas limits): keep the video playing
        // instead of leaving the session without a wallpaper. Mirror the
        // flip into the runtime state so verification reads the live
        // transport instead of the install-time poster snapshot.
        videoConfig.transport = "video";
        state.config.transport = "video";
        syncMediaElement();
        return;
      }
      state.posterArtUrl = posterArtUrl;
      media.pause?.();
      media.removeAttribute?.("src");
      media.load?.();
      if (mediaUrl) URL.revokeObjectURL(mediaUrl);
      mediaUrl = null;
      state.mediaUrl = null;
      document.getElementById(MEDIA_ID)?.remove();
      applyRootState(document.documentElement);
    };
    const seek = () => {
      if (settled) return;
      try {
        media.currentTime = targetTime;
      } catch {
        finish();
        return;
      }
      if (media.readyState >= 2 && Math.abs(media.currentTime - targetTime) < 0.01) finish();
    };
    media.addEventListener?.("seeked", finish, { once: true });
    if (media.readyState >= 1) seek();
    else media.addEventListener?.("loadeddata", seek, { once: true });
    // A hidden or throttled surface may never fire seeked; fall through to
    // the video fallback rather than waiting forever. Like analysisTimer, the
    // fallback handle is tracked so cleanup cancels it instead of letting it
    // fire on a torn-down session.
    if (posterTimer) clearTimeout(posterTimer);
    posterTimer = setTimeout(() => finish(), 6000);
    const currentState = window[STATE_KEY];
    if (currentState?.installToken === installToken) currentState.posterTimer = posterTimer;
    return true;
  };

  const syncMediaElement = () => {
    // Late poster callbacks (seeked or the fallback timeout) must not rebuild
    // the media element on a cleaned-up or replaced install.
    if (window[DISABLED_KEY] || window[STATE_KEY]?.installToken !== installToken) return null;
    let media = document.getElementById(MEDIA_ID);
    if (videoConfig.mediaType !== "video" || !shellElementPresent()) {
      media?.remove();
      return null;
    }
    if (videoConfig.transport === "poster") {
      // Nothing to keep around once the frame is painted.
      if (posterArtUrl || !mediaUrl) {
        media?.remove();
        return null;
      }
      if (!media || media.parentElement !== document.body) {
        media?.remove();
        media = document.createElement("video");
        media.id = MEDIA_ID;
        media.setAttribute("aria-hidden", "true");
        media.autoplay = false;
        media.controls = false;
        media.disablePictureInPicture = true;
        media.muted = true;
        media.playsInline = true;
        media.preload = "auto";
        document.body.appendChild(media);
      }
      if (!media.defaultMuted) media.defaultMuted = true;
      if (!media.muted) media.muted = true;
      if (media.src !== mediaUrl) {
        media.src = mediaUrl;
        media.load?.();
      }
      if (!media.paused) media.pause?.();
      applyPosterFromMedia(media);
      return media;
    }
    // Revival probe: every theme apply, resume, visibility change and the
    // safety timer arrive here. A missing element is rebuilt below, so the
    // remaining dead ends are an element that ended (an MSE pipeline that hit
    // endOfStream freezes on its last frame) or one whose decode stalled
    // (currentTime frozen while playback is expected, with a pending play()
    // that can never be satisfied by dead data). A source that has not yet
    // decoded its first frame (currentTime still at zero, readyState < 2, no
    // error) is loading rather than stalled, so the first buffer keeps a fair
    // window instead of being torn down mid-load. Blob-file wallpapers recover
    // by rebuilding the element; scene streams must be restarted as a whole
    // pipeline, which syncStreamState performs on the revive request.
    const shouldPlay = Boolean(mediaUrl) && !document.hidden && videoConfig.wallpaperReveal > 0;
    let rebuildMedia = false;
    if (media && shouldPlay) {
      const progressAt = Number(media.currentTime);
      const progressed = !Number.isFinite(progressAt) || progressAt !== mediaWatch.time;
      const firstLoad = Number.isFinite(progressAt) && progressAt === 0 &&
        Number(media.readyState) < 2 && !media.error;
      const frozen = !progressed && !firstLoad && Date.now() - mediaWatch.at > MEDIA_STALL_MS;
      if (frozen || media.ended === true) {
        if (videoConfig.streamUrl) streamReviveRequested = true;
        else rebuildMedia = true;
        mediaWatch.time = null;
      } else if (progressed) {
        mediaWatch.time = progressAt;
        mediaWatch.at = Date.now();
      }
    } else if (!shouldPlay) {
      mediaWatch.time = null;
    }
    if (rebuildMedia) {
      // A decode-stopped blob element is not trusted again: replace it and
      // reload the same media from scratch.
      media?.remove();
      media = null;
    }
    if (!media || media.parentElement !== document.body) {
      media?.remove();
      media = document.createElement("video");
      media.id = MEDIA_ID;
      media.setAttribute("aria-hidden", "true");
      media.autoplay = true;
      media.controls = false;
      media.disablePictureInPicture = true;
      media.loop = true;
      media.muted = true;
      media.playsInline = true;
      media.preload = "auto";
      document.body.appendChild(media);
    }
    if (!media.defaultMuted) media.defaultMuted = true;
    if (!media.muted) media.muted = true;
    const shouldLoop = !videoConfig.streamUrl;
    if (media.loop !== shouldLoop) media.loop = shouldLoop;
    if (media.playbackRate !== videoConfig.playbackRate) media.playbackRate = videoConfig.playbackRate;
    if (mediaUrl && media.src !== mediaUrl) {
      media.src = mediaUrl;
      media.load?.();
      // A freshly loaded pipeline restarts the stall clock and retires any
      // pending revive request from before the reload.
      mediaWatch.time = null;
      streamReviveRequested = false;
    }
    if (!mediaUrl || document.hidden || videoConfig.wallpaperReveal <= 0) {
      if (!media.paused) media.pause?.();
    } else if (media.paused) {
      media.play?.()?.catch?.(() => {});
    }
    return media;
  };

  const waitForSourceBuffer = (sourceBuffer) => {
    if (!sourceBuffer?.updating) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const done = () => {
        sourceBuffer.removeEventListener?.("error", failed);
        resolve();
      };
      const failed = () => {
        sourceBuffer.removeEventListener?.("updateend", done);
        reject(new Error("Media stream append failed"));
      };
      sourceBuffer.addEventListener?.("updateend", done, { once: true });
      sourceBuffer.addEventListener?.("error", failed, { once: true });
    });
  };

  const stopStream = () => {
    const controller = streamController;
    streamController = null;
    if (controller) {
      controller.abort?.abort?.();
      controller.reader?.cancel?.().catch?.(() => {});
    }
    if (window[STREAM_OWNER_KEY]?.token === installToken) {
      window[STREAM_OWNER_KEY] = null;
    }
    const media = document.getElementById(MEDIA_ID);
    media?.pause?.();
    media?.removeAttribute?.("src");
    media?.load?.();
    if (mediaUrl) URL.revokeObjectURL(mediaUrl);
    mediaUrl = null;
    const state = window[STATE_KEY];
    if (state?.installToken === installToken) state.mediaUrl = null;
    return Boolean(controller);
  };

  // Page-level ownership of the live scene-stream pipeline. It lets a newer
  // install stop a pipeline that belonged to a superseded closure (a
  // heartbeat-resurrected predecessor, see armHeartbeat) so at most one
  // fetch/append loop ever runs per page.
  const releaseOrphanStream = () => {
    const orphan = window[STREAM_OWNER_KEY];
    if (!orphan || orphan.token === installToken) return;
    orphan.abort?.abort?.();
    orphan.reader?.cancel?.().catch?.(() => {});
    window[STREAM_OWNER_KEY] = null;
  };
  const claimStreamOwner = (controller) => {
    releaseOrphanStream();
    window[STREAM_OWNER_KEY] = {
      token: installToken,
      abort: controller.abort ?? null,
      reader: null,
    };
  };
  const trackOwnedReader = (reader) => {
    const owner = window[STREAM_OWNER_KEY];
    if (owner?.token === installToken) owner.reader = reader;
  };

  const startStream = async () => {
    streamReviveRequested = false;
    if (videoConfig.mediaType !== "video" || !videoConfig.streamUrl ||
        typeof fetch !== "function" || typeof AbortController !== "function") return false;
    if (streamMode === "direct") return startDirectStream();
    if (typeof MediaSource !== "function") return false;
    const mime = `video/mp4; codecs="${videoConfig.streamCodec}"`;
    if (typeof MediaSource.isTypeSupported === "function" && !MediaSource.isTypeSupported(mime)) {
      return false;
    }
    stopStream();
    const controller = {
      abort: new AbortController(),
      reader: null,
      mediaSource: new MediaSource(),
      stats: {
        status: "connecting",
        chunks: 0,
        bytes: 0,
        startedAt: Date.now(),
        lastAppendAt: null,
        error: null,
      },
    };
    streamController = controller;
    claimStreamOwner(controller);
    if (mediaUrl) URL.revokeObjectURL(mediaUrl);
    mediaUrl = URL.createObjectURL(controller.mediaSource);
    const state = window[STATE_KEY];
    if (state?.installToken === installToken) {
      state.mediaUrl = mediaUrl;
      state.streamStats = controller.stats;
    }
    syncMediaElement();
    try {
      if (controller.mediaSource.readyState !== "open") {
        await new Promise((resolve, reject) => {
          controller.mediaSource.addEventListener("sourceopen", resolve, { once: true });
          controller.mediaSource.addEventListener("error", reject, { once: true });
        });
      }
      if (streamController !== controller) return false;
      const sourceBuffer = controller.mediaSource.addSourceBuffer(mime);
      controller.stats.status = "streaming";
      const response = await fetch(videoConfig.streamUrl, {
        cache: "no-store",
        credentials: "omit",
        signal: controller.abort.signal,
      });
      if (!response.ok || !response.body) throw new Error(`Stream request failed: ${response.status}`);
      controller.reader = response.body.getReader();
      trackOwnedReader(controller.reader);
      for (;;) {
        const { value, done } = await controller.reader.read();
        if (done || streamController !== controller) break;
        if (!(value instanceof Uint8Array) || value.byteLength === 0) continue;
        try {
          await waitForSourceBuffer(sourceBuffer);
          sourceBuffer.appendBuffer(value);
          await waitForSourceBuffer(sourceBuffer);
        } catch (error) {
          // SourceBuffer-level rejection (init segment or media fragment):
          // remember it so the session can fall back to the direct element
          // source, which decodes the same stream natively.
          controller.stats.appendFailed = true;
          throw error;
        }
        controller.stats.chunks += 1;
        controller.stats.bytes += value.byteLength;
        controller.stats.lastAppendAt = Date.now();
        if (controller.stats.chunks === 1) streamRetry.failures = 0;
        const media = document.getElementById(MEDIA_ID);
        const buffered = sourceBuffer.buffered;
        if (media && buffered?.length && media.currentTime > 20) {
          const removeBefore = media.currentTime - 10;
          if (buffered.start(0) < removeBefore - 5) {
            sourceBuffer.remove(0, removeBefore);
            await waitForSourceBuffer(sourceBuffer);
          }
        }
      }
      if (controller.abort.signal.aborted || streamController !== controller) {
        controller.stats.status = "aborted";
        return false;
      }
      if (streamController === controller && controller.mediaSource.readyState === "open") {
        controller.mediaSource.endOfStream();
      }
      controller.stats.status = "ended";
      return true;
    } catch (error) {
      controller.stats.status = controller.abort.signal.aborted ? "aborted" : "error";
      controller.stats.error = controller.abort.signal.aborted
        ? null
        : String(error?.message || error || "Unknown local stream error").slice(0, 500);
      if (!controller.abort.signal.aborted) {
        console.error(`[dream-skin] local stream failed: ${controller.stats.error}`);
        if (controller.stats.appendFailed && streamMode !== "direct") {
          // The element decodes this stream natively even when MediaSource
          // cannot: hand the URL straight to the media element. Retries stay
          // MSE-free for the rest of the session.
          streamMode = "direct";
          streamRetry.failures = 0;
          void startStream();
        }
      }
      return false;
    } finally {
      if (streamController === controller && controller.abort.signal.aborted) {
        streamController = null;
      }
    }
  };

  // Direct fallback: hand the stream URL straight to the media element by
  // reusing the mediaUrl slot, so pause/hidden/reveal gating and the src
  // assignment mechanism keep working unchanged. Liveness is judged from the
  // element itself (see directStreamAlive); resource timing is only a
  // byte-accounting bonus because some Codex builds never emit media
  // resource-timing entries at all.
  const startDirectStream = () => {
    stopStream();
    const controller = {
      abort: null,
      reader: null,
      mediaSource: null,
      direct: true,
      directSample: { time: null, bytes: 0, credited: 0, readyState: 0 },
      stats: {
        status: "direct",
        chunks: 0,
        bytes: 0,
        startedAt: Date.now(),
        lastAppendAt: null,
        error: null,
      },
    };
    streamController = controller;
    claimStreamOwner(controller);
    mediaUrl = videoConfig.streamUrl;
    const state = window[STATE_KEY];
    if (state?.installToken === installToken) {
      state.mediaUrl = mediaUrl;
      state.streamStats = controller.stats;
    }
    // A repeat start must actually reload the element even though the URL
    // stayed the same.
    const media = document.getElementById(MEDIA_ID);
    if (media && media.src === mediaUrl) {
      media.removeAttribute?.("src");
      media.load?.();
    }
    syncMediaElement();
    return true;
  };

  // A stream controller only counts as alive while its pipeline still makes
  // progress: "error"/"ended"/aborted leftovers, a connect that never opens
  // and a fetch or append that stopped advancing are all dead. Without this,
  // one failed fetch during a resume or hot theme apply would pin a dead
  // controller forever and no later path could restart the stream.
  const streamAlive = (controller) => {
    if (!controller || controller.abort.signal.aborted) return false;
    const stats = controller.stats;
    if (stats.status === "connecting") {
      return Date.now() - stats.startedAt <= STREAM_CONNECT_TIMEOUT_MS;
    }
    if (stats.status === "streaming") {
      return Date.now() - (stats.lastAppendAt ?? stats.startedAt) <= STREAM_APPEND_TIMEOUT_MS;
    }
    return false;
  };

  // Direct-mode liveness is judged from the media element ONLY: advancing
  // playback, decode-ready frames (readyState >= 2), a known duration or any
  // readyState movement each prove the pipeline is alive. Codex 26.1106 media
  // requests never enter resource timing, so entries may never be consulted
  // as death evidence — they only top up the byte/chunk counters for
  // verification. The paused/playing flag is deliberately NOT evidence: the
  // sync path re-issues play() on every pass, so a stream that never actually
  // starts would otherwise read as permanently alive. Without fresh evidence,
  // a source still loading its first buffer (assigned src, readyState < 2,
  // no decode error) gets the full load window before a stall is declared so
  // the revive path can rebuild it; a cleared source (mediaUrl lost to a
  // prior stop) is never alive — restart must reassign src and play.
  const directStreamAlive = (controller) => {
    if (!controller || controller.stats.appendFailed || !mediaUrl) return false;
    const stats = controller.stats;
    const sample = controller.directSample || (controller.directSample = {
      time: null, bytes: 0, credited: 0, readyState: 0,
    });
    const media = document.getElementById(MEDIA_ID);
    const time = Number(media?.currentTime);
    const readyState = Number(media?.readyState) || 0;
    const duration = Number(media?.duration);
    const advanced = Number.isFinite(time) && time !== sample.time;
    const decoding = readyState >= 2;
    const hasDuration = Number.isFinite(duration) && duration > 0;
    const readyStateChanged = readyState !== sample.readyState;
    const progressed = advanced || decoding || hasDuration || readyStateChanged;
    let observed = 0;
    try {
      const entries = typeof performance === "object" &&
        typeof performance.getEntriesByType === "function"
        ? performance.getEntriesByType("resource") || []
        : [];
      for (const entry of entries) {
        if (entry?.name !== videoConfig.streamUrl) continue;
        observed += Number(entry.transferSize) || Number(entry.encodedBodySize) ||
          Number(entry.decodedBodySize) || 0;
      }
    } catch {
      observed = 0;
    }
    const grewBytes = observed > sample.bytes;
    if (grewBytes) {
      stats.bytes = Math.max(stats.bytes, observed);
      sample.bytes = observed;
      stats.chunks += 1;
    }
    if (advanced) {
      if (time > sample.credited) {
        stats.bytes += Math.max(1, Math.round((time - sample.credited) * 1024));
        sample.credited = time;
      }
      sample.time = time;
      stats.chunks = Math.max(stats.chunks, 1);
    }
    sample.readyState = readyState;
    if (progressed || grewBytes) {
      stats.lastAppendAt = Date.now();
      if (progressed) streamRetry.failures = 0;
      return true;
    }
    // No evidence right now. While the first buffer is still loading, only a
    // fully silent load window counts as stalled; everything else uses the
    // regular evidence window before the revive path rebuilds the pipeline.
    const lastEvidence = stats.lastAppendAt ?? stats.startedAt;
    const loading = Boolean(media) && !media.error && readyState < 2;
    const quietWindow = loading ? STREAM_LOAD_TIMEOUT_MS : STREAM_APPEND_TIMEOUT_MS;
    return Date.now() - lastEvidence <= quietWindow;
  };

  const syncStreamState = () => {
    if (!videoConfig.streamUrl) return false;
    if (document.hidden || videoConfig.wallpaperReveal <= 0) return stopStream();
    if (streamController?.stats?.appendFailed) streamMode = "direct";
    const alive = streamMode === "direct"
      ? directStreamAlive(streamController)
      : streamAlive(streamController);
    if (!alive || streamReviveRequested) {
      const elapsed = Date.now() - streamRetry.lastAttempt;
      const delay = streamRetry.failures > 0
        ? Math.min(STREAM_RETRY_MAX_MS, 1500 * (2 ** Math.min(streamRetry.failures - 1, 4)))
        : 0;
      if (elapsed >= delay) {
        streamRetry.lastAttempt = Date.now();
        streamRetry.failures += 1;
        void startStream();
      }
    }
    return true;
  };

  const beginMedia = ({ mime, size } = {}) => {
    if (videoConfig.mediaType !== "video" || mime !== videoConfig.mediaMime ||
        !Number.isSafeInteger(size) || size !== videoConfig.mediaSize) return false;
    stopStream();
    mediaTransfer = { chunks: [], received: 0, expected: size, mime };
    if (mediaUrl) URL.revokeObjectURL(mediaUrl);
    mediaUrl = null;
    posterArtUrl = null;
    posterCaptureStarted = false;
    const media = syncMediaElement();
    if (media) {
      media.pause?.();
      media.removeAttribute?.("src");
      media.load?.();
    }
    const state = window[STATE_KEY];
    if (state?.installToken === installToken) state.mediaUrl = null;
    return true;
  };

  const appendMedia = (encoded) => {
    if (!mediaTransfer || typeof encoded !== "string" || encoded.length > 1024 * 1024) return false;
    let binary;
    try {
      binary = atob(encoded);
    } catch {
      return false;
    }
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    if (mediaTransfer.received + bytes.length > mediaTransfer.expected) return false;
    mediaTransfer.chunks.push(bytes);
    mediaTransfer.received += bytes.length;
    return true;
  };

  const commitMedia = () => {
    if (!mediaTransfer || mediaTransfer.received !== mediaTransfer.expected) return false;
    const nextUrl = URL.createObjectURL(new Blob(mediaTransfer.chunks, { type: mediaTransfer.mime }));
    mediaTransfer = null;
    if (mediaUrl) URL.revokeObjectURL(mediaUrl);
    mediaUrl = nextUrl;
    const state = window[STATE_KEY];
    if (state?.installToken === installToken) state.mediaUrl = mediaUrl;
    syncMediaElement();
    return true;
  };

  // Codex 26.930 retains previous routes in the DOM. Their anchors must not
  // select the active scope or receive public theme-part markers.
  const queryAll = (selector, root = document) => {
    if (!selector) return [];
    try {
      return [...root.querySelectorAll(selector)]
        .filter((node) => !node.closest?.('[data-app-shell-active-page="false"]'));
    } catch { return []; }
  };
  const activeMatch = (selector) => {
    if (!selector) return false;
    if (rl09Entry) {
      try {
        const first = document.querySelector(selector);
        if (!first) return false;
        if (!first.closest('[data-app-shell-active-page="false"]')) return true;
      } catch { return false; }
    }
    // A retained page can precede the active match in document order.
    return queryAll(selector).length > 0;
  };
  // Live tag collections walk every retained conversation again after
  // childList edits. Keep the few shell candidates in document order and
  // recheck their selector and active page every time they are consumed.
  const shellTags = new Map();
  let roleNodes = null;
  const roleLandmarks = '[role="main"],[role="menu"],[role="dialog"]';
  const landmarkSelector = 'main,header,input,' + roleLandmarks;
  const dropLandmarks = () => {
    shellTags.clear();
    roleNodes = null;
  };
  const changedLandmarks = (records) => {
    // Check removals against the short lists, not the detached transcript.
    // An insertion also covers a connected node moving to a different page.
    if (records.some(r => r.type === "childList" && r.removedNodes.length)) {
      const detached = node => node.getRootNode() !== document;
      if (roleNodes?.some(detached)) return true;
      for (const list of shellTags.values()) if (list.some(detached)) return true;
    }
    return records.some(record => {
      if (record.type !== "childList") return record.attributeName === "role";
      for (const node of record.addedNodes) {
        if (node.nodeType === 1 && (node.matches(landmarkSelector) ||
          (node.firstElementChild && node.querySelector(landmarkSelector)))) return true;
      }
      return false;
    });
  };
  const surfaceTags = { "shell-main": "main", "header-tint": "header", "appearance-radio": "input" };
  const indexedNodes = (key) => {
    if (!rl09Entry || COMPAT_PROFILE_OVERRIDES?.[key]) return null;
    // The stock home route requires :has([data-testid="home-icon"]).
    if (key === "home-route" && !document.querySelector('[data-testid="home-icon"]')) return [];
    const tag = surfaceTags[key];
    if (!tag || !document.getElementsByTagName) return null;
    const selector = selectorByKey.get(key).selector;
    if (!partObserver || !shellTags.has(tag)) shellTags.set(tag, Array.from(document.getElementsByTagName(tag)));
    return shellTags.get(tag).filter((node) =>
      node.matches(selector) && !node.closest('[data-app-shell-active-page="false"]'));
  };
  const selectorHit = (key) => !!(indexedNodes(key)?.length ?? activeMatch(selectorByKey.get(key)?.selector));
  const stableTestidHit = (testid) => activeMatch(stableTestidSelector(testid));

  const partNodes = new Set();
  const composerBorderRestores = new Map();
  const selectorNodes = (key, root) => (root ? null : indexedNodes(key)) ??
    queryAll(selectorByKey.get(key)?.selector, root);
  const genericNodes = (selector, root) => queryAll(selector, root)
    .filter((node) => node && typeof node.setAttribute === "function");
  const genericInputNodes = (root) => genericNodes(
    'textarea, [contenteditable="true"], [role="textbox"]', root,
  ).filter((node) => !node.closest?.('[role="dialog"], [aria-modal="true"]'));
  const resolvedMainNodes = () => {
    const exact = selectorNodes("shell-main");
    if (exact.length) return exact;
    for (const input of genericInputNodes()) {
      const main = input.closest?.('main, [role="main"]');
      if (main && typeof main.setAttribute === "function") return [main];
    }
    return genericNodes('main, [role="main"]')
      .filter((node) => !node.closest?.('[role="dialog"], [aria-modal="true"]')).slice(0, 1);
  };
  const resolvedSidebarNodes = (main) => {
    const exact = selectorNodes("left-panel");
    if (exact.length) return exact;
    const mainParent = main?.parentElement;
    if (!main || !mainParent) return [];
    const candidate = genericNodes('aside, nav[aria-label]')
      .filter((node) => !main.contains?.(node))
      .filter((node) => !node.closest?.('[role="dialog"], [aria-modal="true"]'))
      .find((node) => node.parentElement === mainParent
        || node.parentElement?.parentElement === mainParent
        || node.parentElement === mainParent.parentElement);
    return candidate ? [candidate] : [];
  };
  // A retained page can be much larger than the active page. Search the
  // active surface first, allowing a composer mounted outside it as well.
  const onPage = (key, root) => {
    const local = selectorNodes(key, root);
    return local.length || root === document ? local : selectorNodes(key);
  };
  const resolvedComposerNodes = (main, root) => {
    if (dotRoot) return queryAll("[data-dot-composer]", dotRoot);
    const exact = onPage("composer-chrome", root);
    if (exact.length) return exact;
    for (const input of genericInputNodes(main || document)) {
      const layoutRoot = input.closest?.('[class*="ComposerLayoutRoot"]');
      if (layoutRoot && (!main || main.contains?.(layoutRoot))) return [layoutRoot];
      const semanticOwner = input.closest?.(
        '.composer-surface-chrome, [data-composer-surface-variant][data-composer-radius-variant], ' +
        '[class*="ComposerLayoutRoot"]',
      );
      if (semanticOwner && (!main || main.contains?.(semanticOwner))) return [semanticOwner];
      const ownerSelector =
        '[data-testid*="composer" i], [data-testid*="prompt" i], ' +
        '[class*="composer" i], [class*="prompt" i]';
      const nearest = input.closest?.(ownerSelector);
      if (!nearest || (main && !main.contains?.(nearest))) continue;
      let owner = nearest;
      for (let parent = nearest.parentElement; parent && parent !== main;
        parent = parent.parentElement) {
        if (parent.matches?.(ownerSelector)) owner = parent;
      }
      return [owner];
    }
    return [];
  };
  const resolvedToolbarNodes = (composerNodes, root) => {
    // Every built-in toolbar selector starts at a composer. A miss must
    // not scan every syntax token on every retained page a second time.
    // A compatibility profile may supply a different relationship.
    const local = rl09Entry && !COMPAT_PROFILE_OVERRIDES?.["composer-chrome"] &&
      !COMPAT_PROFILE_OVERRIDES?.["composer-toolbar"];
    const exact = local ? composerNodes.flatMap((node) => selectorNodes("composer-toolbar", node))
      : onPage("composer-toolbar", root);
    if (exact.length || !composerNodes.length) return exact;
    return composerNodes.flatMap((node) => genericNodes(
      '[data-composer-footer-responsive], [class*="_ComposerLayoutFooter_"], [class*="_footer_"]', node,
    ));
  };
  const addPart = (desired, part, nodes) => {
    for (const node of nodes) {
      if (node && typeof node.setAttribute === "function" && !desired.has(node)) {
        desired.set(node, part);
      }
    }
  };
  const restoreComposerBorders = (node) => {
    const saved = composerBorderRestores.get(node);
    if (!saved) return;
    for (const [property, { value, priority }] of saved) {
      if (value) node.style.setProperty(property, value, priority);
      else node.style.removeProperty(property);
      metrics.styleWrites += 1;
    }
    composerBorderRestores.delete(node);
  };
  const refreshComposerBorders = (composerNodes) => {
    const desired = new Set(COMPOSER_BORDER_BRIDGES.length ? composerNodes : []);
    for (const node of composerBorderRestores.keys()) {
      if (!desired.has(node)) restoreComposerBorders(node);
    }
    for (const node of desired) {
      if (!node?.style || composerBorderRestores.has(node)) continue;
      const saved = new Map();
      for (const { property, variable } of COMPOSER_BORDER_BRIDGES) {
        saved.set(property, {
          value: node.style.getPropertyValue(property),
          priority: node.style.getPropertyPriority(property),
        });
        node.style.setProperty(property, `var(${variable})`, "important");
        metrics.styleWrites += 1;
      }
      composerBorderRestores.set(node, saved);
    }
  };
  const resolvedMessageNodes = (root) => selectorNodes("message", root).map((node) => {
    if (!node?.hasAttribute?.("data-local-conversation-user-anchor")) return node;
    // Current Codex user anchors span the conversation column. Prefer the
    // adaptive native bubble, while retaining the older anchor as a fallback.
    return node.querySelector?.(
      '[class*="max-w-"][class*="rounded-2xl"][class*="text-start"]',
    ) ?? node;
  });
  const pageParts = new Set(["home", "main", "thread"]);
  // The entry's :has() viewer guard used to depend on every page flip,
  // even in windows with no dialogs. Mirror inactivity only inside dialogs.
  const inactiveViewers = new Set();
  const syncViewerBoundaries = () => {
    const inactive = '[data-app-shell-active-page="false"]';
    const dialogs = document.querySelectorAll(".codex-dialog");
    // No viewer selector on ordinary documents. An unguarded root :has()
    // makes syntax highlighting in an unrelated pane invalidate the shell.
    document.documentElement.toggleAttribute("data-dream-dialog", dialogs.length > 0);
    if (!dialogs.length && !inactiveViewers.size) return;
    const next = new Set();
    for (const dialog of dialogs) {
      if (dialog.closest(inactive)) next.add(dialog);
      else for (const page of dialog.querySelectorAll(inactive)) next.add(page);
    }
    for (const node of inactiveViewers) {
      if (!next.has(node)) {
        node.removeAttribute("data-lv-inactive-viewer");
        inactiveViewers.delete(node);
      }
    }
    for (const node of next) {
      setAttribute(node, "data-lv-inactive-viewer", "true");
      inactiveViewers.add(node);
    }
  };
  const readingParts = new Set([...pageParts, "message", "header", "composer"]);
  // Dot shares the shell with Codex but embeds a second messaging root for
  // its timeline. A generic messaging thread, floating chat or panel is not
  // enough to opt in. Never read the composer value or any message text.
  const dotScroll = '.messages-scroll[data-role="messages-scroll"]';
  const dotMarker = '[data-dot-composer], [data-dot-header-controls], article.message-row[data-dot-message="true"]';
  const dotExcluded = '[data-app-shell-active-page="false"], [data-codex-inactive-chat-pane]:not([data-codex-inactive-chat-pane="false"]), ' +
    '[data-floating], [data-floating-chat-surface], [data-viewer-placement], [data-browser-sidebar-browser-tab-id], ' +
    '[data-dot-sidebar], [data-dot-entity-sidebar], [role="dialog"], dialog, aside, [hidden], ' +
    '[data-right-panel-composer-overlay-content]:not(.contents)';
  let dotRoot = null;
  let dotLayers = new Set();
  const syncDot = (main) => {
    const layers = new Set();
    let lane = null;
    dotRoot = null;
    if (main && (main.classList.contains("messaging-root") || main.querySelector(".messaging-root"))) {
      for (const scroll of main.getElementsByClassName("messages-scroll")) {
        if (!scroll.matches(dotScroll) || scroll.closest(dotExcluded)) continue;
        const pane = scroll.closest("main.thread-pane");
        const root = pane?.closest(".messaging-root.messaging-embedded");
        if (!root || !main.contains(root) || !pane.querySelector(dotMarker)) continue;
        dotRoot = root;
        lane = scroll;
        // Clear only layers on the path to this transcript. A sidebar,
        // popup or second chat in the same workspace owns its own background.
        for (let el = lane; el && el !== main; el = el.parentElement) {
          if (el.matches(".thread-pane, .messaging-root.messaging-embedded, .contents[data-right-panel-composer-overlay-content]") ||
              (el.parentElement === main && el.classList.contains("electron:before:bg-surface"))) layers.add(el);
        }
        const backing = main.closest("[data-app-shell-page-surface]")?.querySelector(":scope > [data-app-shell-surface-backing]");
        if (backing) layers.add(backing);
        break;
      }
    }
    for (const el of dotLayers) if (!layers.has(el)) el.removeAttribute("data-lv-dot");
    for (const el of layers) setAttribute(el, "data-lv-dot", el === dotRoot ? "root" : "layer");
    dotLayers = layers;
    return lane;
  };
  const openingSelector = "[data-thread-opening-pending]";
  let openingMarker = null, measuringBatch = null, waitingForRows = null, awaitingPage = false;
  // Virtualized histories keep populated turns in a hidden store and
  // retain off-range slots as absolutely positioned siblings of live rows.
  const hiddenTurn = ':is([hidden], [inert], [aria-hidden="true"], .invisible, [data-app-shell-active-page="false"], [data-virtualized-turn].absolute)';
  const shown = ':not(' + hiddenTurn + ', ' + hiddenTurn + ' *)';
  const openingScope = ':is([data-turn-key], [data-message-author-role], [data-local-conversation-user-anchor], [data-local-conversation-final-assistant]):not(:empty)' + shown;
  // A turn can contain just layout wrappers. Only look for text leaves or
  // media inside a live turn, never walk tokens in a hidden history.
  const rowContent = ':is(:not(:empty):not(:has(> *)), img, video, canvas, svg)' + shown;
  const contentIn = row => row.firstElementChild ? row.querySelector(rowContent) : row;
  const liveRows = {
    first(root) {
      const row = root?.querySelector(openingScope);
      if (!row) return;
      const first = contentIn(row);
      if (first) return first;
      for (const next of root.querySelectorAll(openingScope)) {
        if (next === row || row.contains(next)) continue;
        const content = contentIn(next);
        if (content) return content;
      }
    },
    visible: node => node.matches(rowContent)
  };
  const syncOpening = (main, lane, home) => {
    if (!leafLayout) return;
    // The marker itself can be hidden or screen-reader-only. Keep the
    // loader outside the host, including its inert first measurement pass.
    const marker = main && !dotRoot && queryAll(openingSelector, main).find(node =>
      node.parentElement && !node.parentElement.closest(dotExcluded + ', [inert], [aria-hidden="true"], article, .monaco-editor, .cm-editor, .xterm'));
    // In the native virtual list the busy batch and the loading marker
    // can arrive and disappear in different commits. An empty virtual turn
    // is not yet readable. Never treat a busy tool or preview as a page.
    // A portal can be the first active child and have no box. Prefer the
    // actual focus area inside the main pane, never an adjacent preview.
    const focus = !lane && !home && main?.querySelector(
      '[data-app-shell-focus-area="main"]:not([data-app-shell-active-page="false"] *)');
    const surface = lane || focus || marker?.parentElement;
    const batch = main && !dotRoot && !home && lane?.querySelector(
      '[data-thread-user-message-navigation-content] .contents.invisible[inert][aria-busy="true"]');
    measuringBatch = batch && !batch.closest(dotExcluded + ', article, .monaco-editor, .cm-editor, .xterm') ? batch : null;
    const visible = (marker || measuringBatch) && liveRows.first(surface);
    openingMarker = visible ? null : marker || measuringBatch || null;
    const emptyPage = !openingMarker && !lane && !home && (focus ||
      (main?.closest("[data-app-shell-shared-local-frame]") && main.querySelector('[data-app-shell-active-page="true"]')));
    // Only a pending user gesture needs a first-row lookup. An empty scroll
    // host may precede both the native marker and the actual batch.
    const requested = leafLayout.waiting(openingMarker ? surface : null,
      () => dotRoot || home || visible || liveRows.first(lane),
      lane || (emptyPage && !emptyPage.closest(dotExcluded) ? emptyPage : null), liveRows);
    waitingForRows = requested ? lane : null;
    awaitingPage = !!(openingMarker || requested);
  };
  const collectPage = (desired, mains = resolvedMainNodes()) => {
    // Route-specific parts win when a generic shell collapses home and main
    // onto the same element.
    const homes = selectorNodes("home-route");
    addPart(desired, "home", homes);
    addPart(desired, "main", mains);
    const dot = rl09Entry && syncDot(mains.length === 1 ? mains[0] : null);
    const threads = dot ? [dot] : selectorNodes("thread-surface");
    addPart(desired, "thread", threads);
    syncOpening(mains.length === 1 ? mains[0] : null, threads.length === 1 ? threads[0] : null, homes.length);
    // A known single pane saves two more searches through cached transcripts
    // in layout.mount. Ambiguous and home layouts still resolve by geometry.
    return !homes.length && threads.length === 1 && mains.length === 1 && desired.get(threads[0]) === "thread" &&
      mains[0].contains?.(threads[0]) ? threads[0] : null;
  };
  const pageRoot = (mains, thread) => {
    if (!rl09Entry || mains.length !== 1) return document;
    const main = mains[0];
    const page = thread?.closest?.('[data-app-shell-active-page="true"]');
    return page && main.contains(page) && !COMPAT_PROFILE_OVERRIDES?.message ? page : main;
  };
  // Keep subtree boundaries off the frequently updated public part attribute.
  // Otherwise every message change invalidates dialog scopes and the viewer
  // guard, even when the sidebar and all dialogs stayed in place.
  const syncPart = (node, part = null) => {
    if (node.getAttribute?.(PART_ATTR) !== part) {
      if (part) node.setAttribute(PART_ATTR, part);
      else node.removeAttribute?.(PART_ATTR);
      metrics.partWrites += 1;
    }
    if (part === "sidebar" || part === "dialog") setAttribute(node, BOUNDARY_ATTR, part);
    else if (node.hasAttribute?.(BOUNDARY_ATTR)) node.removeAttribute(BOUNDARY_ATTR);
  };
  // The immediate page pass only owns the three surface markers. Leave
  // message and toolbar reconciliation to the coalesced pass.
  const pageNodes = new Set();
  const applyParts = (desired, subset) => {
    for (const node of subset ? pageNodes : partNodes) {
      if (!desired.has(node) && (!subset || subset.has(node.getAttribute(PART_ATTR)))) {
        syncPart(node);
        partNodes.delete(node);
        pageNodes.delete(node);
      }
    }
    for (const [node, part] of desired) {
      syncPart(node, part);
      partNodes.add(node);
      if (pageParts.has(part)) pageNodes.add(node);
      else pageNodes.delete(node);
    }
  };
  const refreshVisiblePage = () => {
    const desired = new Map();
    const mains = resolvedMainNodes();
    const thread = collectPage(desired, mains);
    if (!readingPrefs || !(readingPrefs.cjk || readingPrefs.scale !== 100 || readingPrefs.message)) {
      applyParts(desired, pageParts);
      return thread;
    }
    // Messages and the adaptive user bubble need their reading style before
    // first paint. A shared main may also contain many inactive conversations.
    const root = pageRoot(mains, thread);
    addPart(desired, "header", selectorNodes("header-tint"));
    addPart(desired, "message", resolvedMessageNodes(root));
    addPart(desired, "composer", resolvedComposerNodes(mains[0], root));
    applyParts(desired, readingParts);
    return thread;
  };
  // A pure page flip changes visibility, not the identity of these roles.
  const scanRoles = () => {
    const roles = { mains: [], dialogs: [], menu: false };
    roleNodes ??= Array.from(document.querySelectorAll("[role]")).filter(node => node.matches(roleLandmarks));
    for (const node of roleNodes) {
      const role = node.getAttribute("role");
      // CSS predicates also need the main landmarks on inactive pages.
      if (role === "main") roles.mains.push(node);
      if ((role === "dialog" || role === "menu") && !node.closest('[data-app-shell-active-page="false"]')) {
        if (role === "dialog") roles.dialogs.push(node);
        else roles.menu = true;
      }
    }
    return roles;
  };
  const refreshParts = (roles) => {
    metrics.partPasses += 1;
    const desired = new Map();
    const mains = resolvedMainNodes();
    addPart(desired, "root", [document.documentElement]);
    addPart(desired, "sidebar", resolvedSidebarNodes(mains[0]));
    addPart(desired, "header", selectorNodes("header-tint"));
    const thread = collectPage(desired, mains);
    const root = pageRoot(mains, thread);
    addPart(desired, "project-list", selectorNodes("project-selector"));
    addPart(desired, "message", resolvedMessageNodes(root));
    const composerNodes = resolvedComposerNodes(mains[0], root);
    addPart(desired, "composer", composerNodes);
    addPart(desired, "composer-toolbar", resolvedToolbarNodes(composerNodes, root));
    addPart(desired, "dialog", roles?.dialogs ?? selectorNodes("overlay-dialog"));
    const homeHero = selectorNodes("game-source")[0] ??
      selectorNodes("home-icon")[0]?.parentElement;
    addPart(desired, "home-hero", homeHero ? [homeHero] : []);

    applyParts(desired);
    refreshComposerBorders(composerNodes);
    const composer = mains.length === 1 ?
      composerNodes.find(node => desired.get(node) === "composer" && mains[0].contains(node)) ?? null : undefined;
    return { thread, composer };
  };

  const predicateNodes = CSS_PREDICATES.map(() => new Set());
  const refreshPredicates = (roles) => {
    if (!CSS_PREDICATES.length) return;
    const startedAt = now();
    metrics.predicatePasses += 1;
    CSS_PREDICATES.forEach(({ selector, attribute, branches }, index) => {
      // Find the rare landmarks first. Running an unanchored :has() query over
      // every element repeats subtree searches, even when the landmark is absent.
      const candidates = new Set();
      for (const branch of branches) {
        const leaves = roles && branch.selector === '[role="main"]' ? roles.mains : document.querySelectorAll(branch.selector);
        for (const leaf of leaves) {
          if (branch.relation === "sibling" || branch.relation === "adjacent") {
            for (let ancestor = leaf; ancestor; ancestor = ancestor.parentElement) {
              for (let sibling = ancestor.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
                candidates.add(sibling);
              }
            }
          } else {
            for (let ancestor = leaf.parentElement; ancestor; ancestor = ancestor.parentElement) candidates.add(ancestor);
          }
        }
      }
      // For a plain descendant attribute, the upward walk already proves
      // :has([attr]). Running it again at every ancestor searches retained
      // transcripts repeatedly. Relative and compound selectors still need
      // their native scope check.
      const proven = branches.every(branch =>
        branch.relation === "descendant" && /^\[[\w-]+\]$/.test(branch.selector));
      // Native editor contents never own these structural skin surfaces.
      // Their mutation observer normalizes unexpected attribute writes.
      const desired = new Set([...candidates].filter((node) =>
        !node.closest?.('[contenteditable="true"], .ProseMirror') && (proven || node.matches(selector))));
      const previous = predicateNodes[index];
      for (const node of previous) {
        if (!desired.has(node)) {
          node.removeAttribute(attribute);
          metrics.predicateWrites += 1;
        }
      }
      for (const node of desired) {
        if (node.getAttribute(attribute) !== "true") {
          node.setAttribute(attribute, "true");
          metrics.predicateWrites += 1;
        }
      }
      predicateNodes[index] = desired;
    });
    metrics.predicateMs += now() - startedAt;
  };
  const removePredicates = () => {
    CSS_PREDICATES.forEach(({ attribute }, index) => {
      // Sets retain detached owners so cleanup also restores removed routes.
      const nodes = new Set([...predicateNodes[index], ...document.querySelectorAll(`[${attribute}]`)]);
      for (const node of nodes) node.removeAttribute(attribute);
      predicateNodes[index].clear();
    });
  };

  const removeParts = () => {
    for (const node of [...composerBorderRestores.keys()]) restoreComposerBorders(node);
    for (const node of partNodes) syncPart(node);
    partNodes.clear();
    pageNodes.clear();
    for (const node of document.querySelectorAll(`[${PART_ATTR}],[${BOUNDARY_ATTR}]`)) syncPart(node);
  };

  const scopeMatches = (scope, baseState, overlay) => {
    const active = new Set([baseState]);
    if (baseState !== "settings") active.add("all");
    if (overlay) active.add("overlay");
    const tokens = String(scope || "all").toLowerCase().match(/[a-z]+/g) || ["all"];
    return tokens.some((token) => token !== "config" && active.has(token));
  };

  const detectScope = (roles) => {
    const overlay = (roles ? roles.menu || roles.dialogs.length > 0 :
      selectorHit("overlay-menu") || selectorHit("overlay-dialog")) || selectorHit("overlay-popper");
    let baseState = "thread";
    if (selectorHit("settings-panel") || selectorHit("appearance-radio") ||
      stableTestidHit("theme-preview")) baseState = "settings";
    else if (selectorHit("home-icon") || selectorHit("home-route")) baseState = "home";
    else if (!selectorHit("shell-main") && !queryAll('main, [role="main"]').length) baseState = "settings";
    const missingL1 = SELECTOR_CONTRACT.selectors
      .filter((entry) => entry.tier === "L1" && entry.required &&
        scopeMatches(entry.scope, baseState, overlay) && !selectorHit(entry.key))
      .map((entry) => entry.key);
    return {
      state: overlay ? "overlay" : baseState,
      baseState,
      overlay,
      // Settings replaces (or partially replaces) the app shell on macOS and
      // can retain a shell on Windows.  It is therefore always an L0 scope;
      // never treat the absence of the home/thread L1 anchors as a failure.
      level: baseState === "settings" || missingL1.length ? "L0" : "L1",
      missingL1,
    };
  };

  const refreshScope = (roles) => {
    metrics.routePasses += 1;
    const scope = detectScope(roles);
    const state = window[STATE_KEY];
    if (state?.installToken === installToken) state.scope = scope;
    return scope;
  };

  let reducedMotionQuery = null;
  let pageSuspended = false;
  const connection = animationEnabled ? window.navigator?.connection : null;
  if (animationEnabled) {
    try { reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)"); } catch {}
  }
  const refreshMotion = () => {
    if (window[DISABLED_KEY]) return;
    const root = document.documentElement;
    if (!root) return;
    setAttribute(root, "data-dream-animation", animationEnabled ? ANIMATION.preset : "off");
    let motion = "off";
    if (animationEnabled) {
      const limitedDevice = (window.navigator?.hardwareConcurrency > 0 &&
        window.navigator.hardwareConcurrency <= 4) ||
        (window.navigator?.deviceMemory > 0 && window.navigator.deviceMemory <= 4);
      motion = pageSuspended ? "suspended"
        : document.hidden || document.visibilityState === "hidden" ? "hidden"
        : reducedMotionQuery?.matches ? "reduced"
        : ANIMATION.power === "low" || limitedDevice || connection?.saveData ? "low-power"
        : "running";
    }
    setAttribute(root, "data-dream-motion", motion);
  };
  const suspendMotion = () => { pageSuspended = true; refreshMotion(); };
  const resumeMotion = () => { pageSuspended = false; refreshMotion(); };

  const rl09Usage = rl09Entry ? rhineUsagePanel(false, () => leafLayout.refresh()) : null;
  const leafLayout = rl09Entry ? leafWindowLayout({
    css:leafLayoutCss,seed:leafLayoutSeed,storageKey:'leafvein.layout.v1.'+(THEME.layoutKey||THEME.artKey),
    desktop:{artUrl,custom:customWallpaper,modes:leafOpeningModes,meter:leafVeinMeter,metrics:rl09Usage,onTone:()=>{
      if(document.documentElement.getAttribute(SHELL_ATTR)!==resolvedShell())ensure({root:true});
    },onTypography:prefs=>{
      readingPrefs=typography.effective(prefs);
      applyTypography(document.documentElement,resolvedShell());
    }}
  }) : null;
  let deferredParts = false;
  const ensure = ({ root: rootPass = true, scope: scopePass = false, parts: partPass = false } = {}) => {
    if (window[DISABLED_KEY]) return;
    const root = document.documentElement;
    if (!root) return;
    metrics.ensureCalls += 1;
    if (rootPass) {
      applyRootState(root);
      // Appearance can change without a navigation or resize. Match the
      // existing controls without measuring the conversation or replaying it.
      if (!partPass) leafLayout?.syncAppearance();
    }
    refreshMotion();
    const roles = rl09Entry && scopePass && partPass && !Object.keys(COMPAT_PROFILE_OVERRIDES || {}).length
      ? scanRoles() : null;
    if (partPass) {
      const restoring = deferredParts;
      deferredParts = false;
      if (restoring) syncViewerBoundaries();
      const { thread, composer } = refreshParts(roles);
      refreshPredicates(roles);
      leafLayout?.mount(thread, { restoring, composer });
    }
    if (scopePass) refreshScope(roles);
  };

  const cleanup = () => {
    const state = window[STATE_KEY];
    if (state?.installToken !== installToken) return false;
    leafLayout?.remove();
    rl09Usage?.remove();
    window[DISABLED_KEY] = true;
    const root = document.documentElement;
    for (const name of ROOT_ATTRS) root?.removeAttribute(name);
    for (const attribute of [...(root?.attributes || [])]) {
      if (attribute.name.startsWith("data-dream-")) root.removeAttribute(attribute.name);
    }
    for (const name of THEME_VARIABLES) root?.style.removeProperty(name);
    for (const property of [...(root?.style || [])]) {
      if (property.startsWith("--dream-") || property.startsWith("--ds-")) {
        root.style.removeProperty(property);
      }
    }
    openingMarker = measuringBatch = waitingForRows = null;
    awaitingPage = false;
    dropLandmarks();
    syncDot(null);
    removeParts();
    removePredicates();
    for (const node of inactiveViewers) node.removeAttribute("data-lv-inactive-viewer");
    inactiveViewers.clear();
    state?.rootObserver?.disconnect();
    state?.partObserver?.disconnect();
    if (bodyReadyHandler && typeof document.removeEventListener === "function") {
      document.removeEventListener("DOMContentLoaded", bodyReadyHandler);
    }
    if (state?.timer) clearInterval(state.timer);
    if (state?.scheduler?.timeout) clearTimeout(state.scheduler.timeout);
    if (analysisTimer) clearTimeout(analysisTimer);
    if (posterTimer) clearTimeout(posterTimer);
    posterTimer = null;
    if (state?.mediaHandler && state?.mediaQuery) {
      try { state.mediaQuery.removeEventListener("change", state.mediaHandler); } catch {}
    }
    if (animationEnabled) {
      document.removeEventListener?.("visibilitychange", refreshMotion);
      window.removeEventListener?.("pagehide", suspendMotion);
      window.removeEventListener?.("pageshow", resumeMotion);
      reducedMotionQuery?.removeEventListener?.("change", refreshMotion);
      connection?.removeEventListener?.("change", refreshMotion);
    }
    if (state?.navigationHandler && state?.navigation) {
      try { state.navigation.removeEventListener("navigate", state.navigationHandler); } catch {}
    }
    if (styleSheet) {
      try {
        document.adoptedStyleSheets = [...document.adoptedStyleSheets]
          .filter((candidate) => candidate !== styleSheet);
      } catch {}
      styleRegistry.delete(styleSheet);
    }
    styleNode?.remove();
    if (document.getElementById(STYLE_ID) === styleNode) document.getElementById(STYLE_ID)?.remove();
    if (styleRegistry.size === 0) delete window[STYLE_REGISTRY_KEY];
    if (state?.artUrl) URL.revokeObjectURL(state.artUrl);
    if (nightArtUrl) URL.revokeObjectURL(nightArtUrl);
    if (state?.visibilityHandler) {
      document.removeEventListener?.("visibilitychange", state.visibilityHandler);
    }
    stopStream();
    if (mediaUrl) URL.revokeObjectURL(mediaUrl);
    mediaUrl = null;
    document.getElementById(MEDIA_ID)?.remove();
    delete window[STATE_KEY];
    return true;
  };

  const scheduler = { timeout: null, root: false, scope: false, parts: false, pageUntil: 0, waiting: false };
  const flushScheduledEnsure = () => {
    if (scheduler.timeout) clearTimeout(scheduler.timeout);
    scheduler.timeout = null;
    scheduler.pageUntil = 0;
    scheduler.waiting = false;
    const pending = { root: scheduler.root, scope: scheduler.scope, parts: scheduler.parts };
    scheduler.root = false;
    scheduler.scope = false;
    scheduler.parts = false;
    if (leafLayout && pending.parts && document.hidden) {
      deferredParts = true;
      if (pending.root) ensure({ root: true });
      return;
    }
    ensure(pending);
  };
  const navigationDelay = 180;
  const scheduleEnsure = ({ root = false, scope = false, parts = false, page = false, waiting = false } = {}, delay = 64) => {
    scheduler.root ||= root;
    scheduler.scope ||= scope;
    scheduler.parts ||= parts;
    // Page landmarks and reading styles have already been applied. During
    // navigation bursts, coalesce the deeper scan until a pause or the
    // existing navigation deadline. Never push back a pending root repair.
    if (scheduler.timeout) {
      if (!page || scheduler.root) return;
      // Sidebar selection can have queued a full scan just before the
      // loader appears. Park that scan once, even for a non-page timer.
      // Keep one deadline across shell, marker and virtual-list changes.
      if (waiting && !scheduler.waiting) {
        scheduler.waiting = true;
        scheduler.pageUntil = now() + delay;
      }
      const left = scheduler.pageUntil - now();
      if (left <= 0) return;
      clearTimeout(scheduler.timeout);
      delay = Math.min(left, delay);
    } else {
      scheduler.waiting = waiting;
      scheduler.pageUntil = page ? now() + Math.max(navigationDelay, delay) : 0;
    }
    scheduler.timeout = setTimeout(flushScheduledEnsure, delay);
  };
  if (typeof MutationObserver === "function") {
    rootObserver = new MutationObserver(() => scheduleEnsure({ root: true }));
    // SPA route changes are observable as DOM mutations even when Chromium's
    // Navigation API emits no event. Keep verification scope and public parts
    // derived from the same post-mutation tree.
    const predicateClass = /codex-dialog|main-surface|MainContentSurface|thread-scroll-container|messaging-root|messaging-embedded|messages-scroll|home-banners|_homeUtilityBar_|_ComposerHomeUtilityBar_|horizontal-scroll-fade-mask|group\/project-selector/;
    // A cached page can become visible without inserting even one DOM node.
    // Align the shared print before the first paint of the new page.
    // Keep normal message and toolbar edits on the existing delayed path.
    const leafSurface = [selectorByKey.get("shell-main")?.selector, selectorByKey.get("thread-surface")?.selector,
      ".messaging-root.messaging-embedded", dotScroll, "[data-dot-composer]", openingSelector].filter(Boolean).join(",");
    const rowChanged = r => {
      if (!waitingForRows.contains(r.target)) return false;
      if (r.type === "childList") return true;
      if (r.oldValue === r.target.getAttribute(r.attributeName)) return false;
      if (r.attributeName === "class") {
        const slot = r.target.hasAttribute("data-virtualized-turn");
        const hidden = value => /(?:^|\s)invisible(?:\s|$)/.test(value) || (slot && /(?:^|\s)absolute(?:\s|$)/.test(value));
        return hidden(r.oldValue) !== hidden(r.target.className);
      }
      return ["hidden", "inert", "aria-hidden", "aria-busy"].includes(r.attributeName);
    };
    const changedPage = (record) => {
      if (record.type === "attributes") {
        if (record.attributeName === "class") {
          return record.target.matches(leafSurface) && record.oldValue !== record.target.getAttribute("class");
        }
        return (record.attributeName === "data-app-shell-active-page" ||
          record.attributeName === "data-app-shell-main-surface" ||
          record.attributeName === "data-dot-composer" ||
          record.attributeName === "data-thread-opening-pending") &&
          record.oldValue !== record.target.getAttribute(record.attributeName);
      }
      for (const node of record.addedNodes) {
        if (node.nodeType === 1 && (node.matches(leafSurface) ||
          (node.firstElementChild && node.querySelector(leafSurface)))) return true;
      }
      return false;
    };
    // Skip plain inline text and code tokens only under the stock contract.
    // Nested nodes and host-supplied compatibility selectors still reconcile.
    const inlineText = /^(SPAN|EM|STRONG|B|I|BR|WBR)$/;
    const plainMessages = leafLayout && !Object.keys(COMPAT_PROFILE_OVERRIDES || {}).length;
    const structuralChange = (record) => {
      let inMessage, inCode;
      for (const list of [record.addedNodes, record.removedNodes]) {
        for (const node of list) {
          if (node.nodeType !== 1) continue;
          if (!plainMessages || node.firstElementChild || !inlineText.test(node.tagName)) return true;
          if (node.attributes.length) {
            // Highlighting writes leaf spans in bursts. A real toolbar,
            // message, dialog or page marker must still reach reconciliation.
            if (node.tagName !== "SPAN" || !node.classList.length ||
                predicateClass.test(node.className) || /ComposerLayout|_footer_|composer-surface-chrome/.test(node.className) ||
                node.attributes.length !== (node.hasAttribute("style") ? 2 : 1)) return true;
            inCode ??= !!record.target.closest?.("pre code, .monaco-editor, .cm-editor, .xterm");
            if (!inCode) return true;
            continue;
          }
          inMessage ??= !!record.target.closest?.('[data-ds-part="message"]');
          if (!inMessage) return true;
        }
      }
      return false;
    };
    partObserver = new MutationObserver((records) => {
      // Skip subtree and landmark searches while the host measures inert
      // rows. Rebuild the short index once on reveal, never in each batch.
      if (measuringBatch?.isConnected && openingMarker && measuringBatch.hasAttribute("inert") &&
          records.every(r => r.type === "childList" && measuringBatch.contains(r.target))) {
        dropLandmarks();
        return;
      }
      // Losing the outgoing row can be the only change before a long
      // history load. Reconcile the pane before paint even without a marker.
      const arrival = leafLayout?.departed() ||
        (waitingForRows && (!waitingForRows.isConnected || records.some(rowChanged)));
      const changed = arrival || records.some((record) => {
        if (record.type !== "attributes") return !leafLayout || structuralChange(record);
        if (record.attributeName === "aria-hidden") return false;
        if (record.attributeName === "inert" || record.attributeName === "aria-busy")
          return !!openingMarker && record.oldValue !== record.target.getAttribute(record.attributeName);
        if (record.attributeName === "hidden") {
          return record.target.classList.contains("messages-scroll") ||
            !!record.target.getElementsByClassName("messages-scroll").length;
        }
        if (record.attributeName === "data-role" && !record.target.classList.contains("messages-scroll")) return false;
        const current = record.target.getAttribute(record.attributeName);
        if (record.oldValue === current) return false;
        if (record.attributeName !== "class") return true;
        const structuralClasses = (value) => String(value || "").split(/\s+/)
          .filter((token) => predicateClass.test(token)).sort().join(" ");
        return structuralClasses(record.oldValue) !== structuralClasses(current);
      });
      if (!changed) return;
      if (leafLayout && (shellTags.size || roleNodes) && changedLandmarks(records)) dropLandmarks();
      let page = false;
      if (leafLayout && !window[DISABLED_KEY]) {
        // Keep notifications, timers and root recovery independent. A visible
        // unfocused window still needs its live layout; a hidden one can catch
        // up once, before its first visible paint, without replaying navigation.
        if (document.hidden) {
          deferredParts = true;
          return;
        }
        syncViewerBoundaries();
        page = !!arrival || !!openingMarker && (!openingMarker.isConnected || (measuringBatch && !measuringBatch.isConnected) || records.some(r =>
          r.attributeName === "inert" || r.attributeName === "aria-busy")) || records.some(changedPage);
        // Do not re-mark every measured row or scan the retained histories
        // between native loading and the first ready batch. Overlays outside
        // the opening area, and especially activation changes, still reconcile.
        if (!page && openingMarker && records.every(r => r.type === "childList" &&
            openingMarker.parentElement?.contains(r.target))) {
          const first = liveRows.first(openingMarker.parentElement);
          if (!first) return;
          page = true;
        }
        if (page) {
          const started = now();
          // Leave toolbars, overlays and predicates to the coalesced pass even
          // with a custom font. No intermediate frame with native text metrics.
          leafLayout.mount(refreshVisiblePage(), { started });
        }
      }
      // A sidebar-only commit often arrives before the route is active.
      // Give it the same bounded budget as the first batch. Overlays and
      // root repair remain independent, and ready rows advance the timer.
      const selection = !page && leafLayout?.selecting() &&
        records.every(r => r.target.closest?.('[data-ds-part="sidebar"]'));
      if ((page && awaitingPage) || selection) {
        scheduleEnsure({ scope: true, parts: true, page: true, waiting: true }, 1000);
        return;
      }
      scheduleEnsure({ scope: true, parts: true, page }, 80);
    });
  }

  let mediaQuery = null;
  let mediaHandler = null;
  try {
    mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    mediaHandler = () => scheduleEnsure({ root: true });
  } catch {}

  const navigationApi = window.navigation && typeof window.navigation.addEventListener === "function"
    ? window.navigation : null;
  const navigationHandler = navigationApi ? () => {
    metrics.navigationEvents += 1;
    scheduleEnsure({ scope: true, parts: true }, navigationDelay);
  } : null;

  window[STATE_KEY] = {
    ensure(options) { dropLandmarks(); return ensure(options); },
    rl09Usage,
    opening:leafLayout?.opening,
    cleanup,
    rootObserver,
    partObserver,
    timer: null,
    scheduler,
    mediaQuery,
    mediaHandler,
    navigation: navigationApi,
    navigationHandler,
    artUrl,
    get nightArtUrl() { return nightArtUrl; },
    posterArtUrl,
    installToken,
    styleMode,
    styleNode,
    styleSheet,
    styleRevision: STYLE_REVISION,
    analysis: artAnalysis,
    artMetadata: ART_METADATA,
    scope: null,
    selectorsSchema: SELECTOR_CONTRACT.schema,
    metrics,
    version: VERSION,
    themeId: THEME.id || "custom",
    ui: UI_MODE,
    revision: PAYLOAD_REVISION,
    config: {
      mediaType: videoConfig.mediaType,
      transport: videoConfig.transport,
      posterTime: videoConfig.posterTime,
      mediaMime: videoConfig.mediaMime,
      mediaSize: videoConfig.mediaSize,
      playbackRate: videoConfig.playbackRate,
      streamUrl: videoConfig.streamUrl,
      wallpaperReveal: videoConfig.wallpaperReveal,
    },
    mediaUrl: null,
    streamStats: null,
    beginMedia,
    appendMedia,
    commitMedia,
    setWallpaperReveal,
    stopStream,
    detectShellAppearance,
  };
  const firstEnsureStartedAt = now();
  if (leafLayout) syncViewerBoundaries();
  ensure({ root: true, parts: true });
  if (animationEnabled) {
    document.addEventListener?.("visibilitychange", refreshMotion);
    window.addEventListener?.("pagehide", suspendMotion);
    window.addEventListener?.("pageshow", resumeMotion);
    reducedMotionQuery?.addEventListener?.("change", refreshMotion);
    connection?.addEventListener?.("change", refreshMotion);
  }
  const initialScope = refreshScope();
  metrics.firstEnsureMs = Number((now() - firstEnsureStartedAt).toFixed(3));

  const observeAttributes = (node) => {
    if (!rootObserver || !node) return;
    rootObserver.observe(node, {
      attributes: true,
      attributeFilter: ["class", "data-theme", "data-appearance", "data-color-mode"],
    });
  };
  const observePartTree = (node) => {
    if (!partObserver || !node) return;
    partObserver.observe(node, {
      childList: true, subtree: true,
      attributes: true, attributeOldValue: true,
      attributeFilter: [
        "class", "role", "data-testid", "data-app-shell-main-surface",
        "data-app-shell-active-page", "data-thread-opening-pending", "inert", "aria-busy", "aria-hidden", "data-codex-composer-root", "type",
        "data-mention-list-scroll-area", "data-dot-composer", "data-dot-message", "data-dot-header-controls",
        "hidden", "data-role", "data-floating", "data-codex-inactive-chat-pane", "data-floating-chat-surface",
        "data-viewer-placement", "data-dot-sidebar", "data-dot-entity-sidebar", "data-right-panel-composer-overlay-content",
      ],
    });
  };
  observeAttributes(document.documentElement);
  const observeBody = () => {
    observeAttributes(document.body);
    // Some desktop portals are direct children of html, next to body.
    observePartTree(leafLayout ? document.documentElement : document.body);
  };
  if (document.body) observeBody();
  else if (typeof document.addEventListener === "function") {
    bodyReadyHandler = () => {
      if (!window[DISABLED_KEY]) {
        dropLandmarks();
        observeBody();
        if (leafLayout) syncViewerBoundaries();
        scheduleEnsure({ scope: true, parts: true }, 0);
      }
    };
    document.addEventListener("DOMContentLoaded", bodyReadyHandler, { once: true });
  }
  const timer = setInterval(() => {
    metrics.safetyPasses += 1;
    ensure({ root: true });
  }, 30000);
  window[STATE_KEY].timer = timer;
  const visibilityHandler = () => {
    if (deferredParts && !document.hidden) {
      scheduler.scope = scheduler.parts = true;
      flushScheduledEnsure();
    }
    syncMediaElement();
    syncStreamState();
  };
  if (typeof document.addEventListener === "function") {
    document.addEventListener("visibilitychange", visibilityHandler);
    window[STATE_KEY].visibilityHandler = visibilityHandler;
  }
  if (mediaHandler && mediaQuery && typeof mediaQuery.addEventListener === "function") {
    mediaQuery.addEventListener("change", mediaHandler);
  }
  if (navigationHandler && navigationApi) {
    navigationApi.addEventListener("navigate", navigationHandler);
  }
  const analysisPromise = artAnalysis ? Promise.resolve(null) : analyzeArt();
  window[STATE_KEY].analysisTimer = analysisTimer;
  analysisPromise.then((analysis) => {
    const state = window[STATE_KEY];
    if (!analysis || state?.installToken !== installToken || window[DISABLED_KEY]) return;
    artAnalysis = analysis;
    state.analysis = analysis;
    if (typeof THEME.artKey === "string") {
      analysisCache.set(THEME.artKey, analysis);
      while (analysisCache.size > 8) analysisCache.delete(analysisCache.keys().next().value);
    }
    ensure({ root: true });
  }).catch(() => {});
  return {
    installed: true,
    version: VERSION,
    themeId: THEME.id || "custom",
    ui: UI_MODE,
    revision: PAYLOAD_REVISION,
    shell: resolvedShell(),
    scope: initialScope,
    styleMode,
    analysis: artAnalysis,
  };
})(__DREAM_SKIN_CSS_JSON__, __DREAM_SKIN_ART_JSON__, __DREAM_SKIN_THEME_JSON__, __DREAM_SKIN_NIGHT_JSON__)
