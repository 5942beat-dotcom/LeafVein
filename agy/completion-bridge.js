// MIT License. The host supplies local clips and owns notification/audio output.
export const DEFAULT_COMPLETION_PREFS = Object.freeze({
  enabled: false,
  minDurationSec: 15,
  backgroundOnly: true,
  sound: false,
  volume: 30,
});

export function normalizeCompletionPrefs(raw) {
  const p = raw && typeof raw === 'object' ? raw : {};
  return {
    enabled: p.enabled === true,
    minDurationSec: [15, 30, 60].includes(p.minDurationSec)
      ? p.minDurationSec : DEFAULT_COMPLETION_PREFS.minDurationSec,
    backgroundOnly: p.backgroundOnly !== false,
    sound: p.sound === true,
    volume: Number.isInteger(p.volume) && p.volume >= 0 && p.volume <= 100
      ? p.volume : DEFAULT_COMPLETION_PREFS.volume,
  };
}

function isKind(kind) {
  return kind === 'complete' || kind === 'approval';
}

// Randomize the starting point, then visit every clip once per cycle.
export function createClipSelector(clipsByCategory, random = Math.random) {
  function cycle(clips) {
    if (!Array.isArray(clips)) return null;
    const pool = [...new Set(clips.filter(Boolean))];
    if (!pool.length) return null;
    if (pool.length === 1) return () => pool[0];
    let index = Math.floor(random() * pool.length);
    return () => {
      const clip = pool[index];
      index = (index + 1) % pool.length;
      return clip;
    };
  }

  const complete = cycle(clipsByCategory?.complete);
  // A missing approval pack shares the completion cursor, not just its clips.
  const approval = cycle(clipsByCategory?.approval) ?? complete;
  return kind => {
    if (!isKind(kind)) return null;
    const next = kind === 'approval' ? approval : complete;
    return next ? next() : null;
  };
}

// WebAudio frequencies in Hz, offsets and durations in seconds.
export function buildChimeDescriptor(kind, volume) {
  if (!isKind(kind) || !Number.isFinite(volume) || volume <= 0) return null;
  return {
    kind,
    gain: 0.055 * Math.min(volume, 100) / 100,
    notes: [740, 1110, 1480].map((frequency, i) => ({
      type: 'sine', frequency, offset: i * 0.035, duration: 0.62,
    })),
  };
}

/**
 * onNotify receives only the last accepted event's metadata. onPlayClip takes
 * (clip, volumePercent, kind); false, a throw or a rejection requests a chime.
 * Preview tests audio without enabling alerts or replacing the last notification.
 */
export function createCompletionBridge({
  prefs, isBlocked = () => false, onNotify, onPlayClip, onPlayChime, selector,
} = {}) {
  let settings = normalizeCompletionPrefs(prefs);
  let disposed = false;
  let lastStatus = null;
  let playback = 0;

  function isAllowed(id) {
    const current = () => !disposed && id === playback;
    return current() && !isBlocked() && current();
  }

  function play(kind, id) {
    if (!settings.sound || settings.volume === 0) return false;
    function fallback() {
      if (!onPlayChime || !isAllowed(id)) return false;
      try {
        const result = onPlayChime(buildChimeDescriptor(kind, settings.volume));
        result?.catch?.(() => {});
        return result !== false;
      } catch {
        return false; // Audio is best-effort; keep the visual notification.
      }
    }
    if (onPlayClip && selector) {
      try {
        const clip = selector(kind);
        if (clip != null) {
          if (!isAllowed(id)) return false;
          const result = onPlayClip(clip, settings.volume, kind);
          if (result !== false) {
            if (typeof result?.then === 'function') {
              Promise.resolve(result).then(ok => { if (ok === false) fallback(); }, fallback);
            }
            return true;
          }
        }
      } catch {
        // A missing or undecodable local file should not prevent the soft tone.
      }
    }
    return fallback();
  }

  function handleEvent(ev) {
    if (disposed || !settings.enabled) return null;
    const kind = ev?.type;
    if (!isKind(kind)) return null;
    const background = ev.background === true;
    if (settings.backgroundOnly && !background) return null;
    const elapsedMs = kind === 'complete' ? ev.elapsedMs : null;
    if (kind === 'complete' && (!Number.isFinite(elapsedMs) || elapsedMs < settings.minDurationSec * 1000)) {
      return null;
    }
    if (!isAllowed(playback)) return null;
    const at = Number.isFinite(ev.at) ? ev.at : Date.now();
    const status = Object.freeze({ kind, elapsedMs, background, at });
    lastStatus = status;
    const id = ++playback;
    onNotify?.(status);
    if (isAllowed(id)) play(kind, id);
    return status;
  }

  function updatePrefs(next) {
    if (disposed) return;
    settings = normalizeCompletionPrefs({ ...settings, ...next });
    playback++;
  }

  function preview(kind = 'complete') {
    return isKind(kind) && isAllowed(playback) && play(kind, ++playback);
  }

  function dispose() {
    disposed = true;
    lastStatus = null;
  }

  return { handleEvent, updatePrefs, preview, getLastStatus: () => lastStatus, dispose };
}
