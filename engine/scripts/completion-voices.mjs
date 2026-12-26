import fs from "node:fs/promises";
import path from "node:path";

const MAX_BYTES = 512 * 1024;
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

export async function loadCompletionVoices(root) {
  const voices = { complete: [], approval: [] };
  try {
    const directory = path.resolve(root, "..", "audio", "completion");
    const entries = await fs.readdir(directory, { withFileTypes: true });
    const candidates = [];
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const kind = category(entry.name);
      const extension = path.extname(entry.name).toLowerCase();
      if (!kind || !MIME[extension]) continue;
      const file = path.join(directory, entry.name);
      let stat;
      try {
        stat = await fs.lstat(file);
        if (!stat.isFile() || stat.size > MAX_BYTES) continue;
        const bytes = await fs.readFile(file);
        if (bytes.length > MAX_BYTES || !hasMagic(bytes, extension)) continue;
        candidates.push({kind, name: entry.name, mime: MIME[extension], data: bytes.toString("base64")});
      } catch {
        // A file can disappear or become inaccessible during the scan.
      }
    }
    candidates.sort((a, b) => a.name.localeCompare(b.name));
    for (const voice of candidates) {
      if (voices[voice.kind].length < 8) voices[voice.kind].push(voice);
    }
  } catch {
    // Missing or unreadable local voice directories are an empty voice pack.
  }
  return voices;
}
