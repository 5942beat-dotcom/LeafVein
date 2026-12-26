import fs from "node:fs/promises";
import path from "node:path";

const RESERVED = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?: *\.|$)/i;

export function isValidSlotId(id) {
  return typeof id === "string" && id.length <= 64 &&
    /^[\p{L}\p{N}_-][\p{L}\p{N}\p{M}_. -]*$/u.test(id) &&
    !id.includes("..") && !/[. ]$/.test(id) && !RESERVED.test(id);
}

export function slotLayoutKey(id) {
  if (!isValidSlotId(id)) throw new Error("Invalid slot ID");
  return `leafvein.layout.v1.slot.${id}`;
}

function pngPath(dir, name) {
  if (name === undefined) return undefined;
  if (typeof name !== "string" || !/\.png$/i.test(name) || !isValidSlotId(name.slice(0, -4))) {
    throw new Error("Invalid slot PNG name");
  }
  const file = path.resolve(dir, name);
  if (path.relative(dir, file) !== name) throw new Error("PNG outside slot");
  return file;
}

function pair(id, light, dark) {
  if (!light && !dark) throw new Error("Missing slot PNG");
  return { id, light: light ?? dark, dark: dark ?? light };
}

export function switchThemeSlot({ slots }, id) {
  const activeId = slots.some(slot => slot.id === id) ? id : "default";
  return { slots, activeId };
}

export function resolveThemeWallpaper({ slots, activeId }, tone) {
  const slot = slots.find(item => item.id === activeId) ?? slots[0];
  return tone === "dark" ? slot.dark : slot.light;
}

/**
 * Parse <root>/slots.json (JSON text or object) without filesystem checks:
 * { schemaVersion: 1, activeId, slots: [{ id, light?, dark? }] }.
 * PNG names are relative to slots/<id>/; default is always built in.
 * For rendering, await discoverThemeSlots(root) in Node, then pass its state
 * to switchThemeSlot(state, id) and resolveThemeWallpaper(state, tone).
 * slotLayoutKey(state.activeId) returns the complete storage key for both tones.
 */
export function parseThemeSlots(root, metadata) {
  if (typeof root !== "string" || !path.isAbsolute(root) || root.includes("\0")) {
    throw new Error("Expected absolute theme root");
  }
  const builtin = pair("default", path.join(root, "background.png"), path.join(root, "dark", "background.png"));
  try {
    const data = typeof metadata === "string" ? JSON.parse(metadata) : metadata;
    if (data?.schemaVersion !== 1 || !Array.isArray(data.slots)) throw new Error("Invalid slot manifest");
    const ids = new Set([builtin.id]);
    const slots = [builtin];
    for (const { id, light, dark } of data.slots) {
      if (!isValidSlotId(id) || ids.has(id.toLowerCase())) throw new Error("Invalid or duplicate slot ID");
      ids.add(id.toLowerCase());
      const dir = path.join(root, "slots", id);
      slots.push(pair(id, pngPath(dir, light), pngPath(dir, dark)));
    }
    return switchThemeSlot({ slots }, data.activeId);
  } catch {
    return { slots: [builtin], activeId: builtin.id };
  }
}

// The caller supplies a trusted root. Check each child before descending so a
// symlink or Windows junction cannot redirect even the manifest read.
async function regularFile(root, file) {
  const relative = path.relative(root, file);
  const parts = relative.split(path.sep);
  if (!relative || path.isAbsolute(relative) || parts.includes("..")) throw new Error("Outside theme root");
  let current = root;
  for (const part of parts) {
    current = path.join(current, part);
    let stat;
    try {
      stat = await fs.lstat(current);
    } catch (error) {
      if (error.code === "ENOENT") return undefined;
      throw error;
    }
    if (stat.isSymbolicLink()) throw new Error("Linked theme path");
    if (current === file ? !stat.isFile() : !stat.isDirectory()) return undefined;
  }
  return file;
}

export async function discoverThemeSlots(root) {
  const fallback = parseThemeSlots(root);
  const builtin = fallback.slots[0];
  fallback.slots[0] = pair(builtin.id, await regularFile(root, builtin.light), await regularFile(root, builtin.dark));
  try {
    const manifest = await regularFile(root, path.join(root, "slots.json"));
    if (!manifest || (await fs.stat(manifest)).size > 256 * 1024) return fallback;
    const parsed = parseThemeSlots(root, await fs.readFile(manifest, "utf8"));
    const slots = [...fallback.slots];
    for (const { id, light, dark } of parsed.slots.slice(1)) {
      const day = await regularFile(root, light);
      const night = light === dark ? day : await regularFile(root, dark);
      if (day || night) slots.push(pair(id, day, night));
    }
    return switchThemeSlot({ slots }, parsed.activeId);
  } catch {
    return fallback;
  }
}
