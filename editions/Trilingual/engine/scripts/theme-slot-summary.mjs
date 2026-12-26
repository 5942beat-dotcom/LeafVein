import path from "node:path";
import { discoverThemeSlots } from "./theme-slots.mjs";

export async function loadThemeSlotSummary(root) {
  try {
    const { activeId, slots } = await discoverThemeSlots(path.resolve(root, "..", "themes"));
    if (slots.length) {
      return {
        activeId,
        slots: slots.map(({ id, light, dark }) => ({
          id,
          label: id === "default" ? "默认" : id,
          hasLight: Boolean(light),
          hasDark: Boolean(dark)
        }))
      };
    }
  } catch {
    // Discovery requires at least one usable built-in wallpaper.
  }
  return {
    activeId: "default",
    slots: [{ id: "default", label: "默认", hasLight: false, hasDark: false }]
  };
}
