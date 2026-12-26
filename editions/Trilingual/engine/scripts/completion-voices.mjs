import fs from "node:fs/promises";
import path from "node:path";

const MAX_BYTES = 512 * 1024;
const MAX_PER_CATEGORY = 8;
const MIME = Object.freeze({
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
});

function ascii(bytes, offset, length) {
  return String.fromCharCode(...bytes.subarray(offset, offset + length));
}

function hasMagic(bytes, extension) {
  if (extension === ".mp3") {
    return bytes.length >= 3 && (ascii(bytes, 0, 3) === "ID3" ||
      (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0));
  }
  if (extension === ".wav") {
    return bytes.length >= 12 && ascii(bytes, 0, 4) === "RIFF" &&
      ascii(bytes, 8, 4) === "WAVE";
  }
  return bytes.length >= 4 && ascii(bytes, 0, 4) === "OggS";
}

function category(name) {
  const lower = name.toLowerCase();
  if (lower.startsWith("complete")) return "complete";
  if (lower.startsWith("approval")) return "approval";
  return "";
}

async function localDirectory(parent, ...parts) {
  if (parent == null) return null;
  try {
    const directory = path.resolve(parent, ...parts);
    return (await fs.lstat(directory)).isDirectory() ? directory : null;
  } catch {
    return null;
  }
}

async function completionDirectory(root) {
  const audio = await localDirectory(root, "..", "audio");
  return localDirectory(audio, "completion");
}

async function readVoices(base, language) {
  const voices = { complete: [], approval: [] };
  const directory = language ? await localDirectory(base, language) : base;
  if (!directory) return voices;
  try {
    const entries = await fs.readdir(directory, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const kind = category(entry.name);
      if (!kind || voices[kind].length >= MAX_PER_CATEGORY) continue;
      const extension = path.extname(entry.name).toLowerCase();
      if (!MIME[extension]) continue;
      const file = path.join(directory, entry.name);
      try {
        const stat = await fs.lstat(file);
        if (!stat.isFile() || stat.size > MAX_BYTES) continue;
        const bytes = await fs.readFile(file);
        if (bytes.length > MAX_BYTES || !hasMagic(bytes, extension)) continue;
        voices[kind].push({kind, name: entry.name, mime: MIME[extension], data: bytes.toString("base64")});
      } catch {
        // A file can disappear or become inaccessible during the scan.
      }
    }
  } catch {
    // Missing or unreadable local voice directories are an empty voice pack.
  }
  return voices;
}

export async function loadCompletionVoices(root) {
  return readVoices(await completionDirectory(root));
}

export async function loadAlertLanguages(root) {
  const base = await completionDirectory(root);
  const [ja, zh, en] = await Promise.all([
    readVoices(base),
    readVoices(base, "zh"),
    readVoices(base, "en"),
  ]);
  return { ja, zh, en };
}
