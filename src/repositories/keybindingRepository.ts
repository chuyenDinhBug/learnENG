import {
  KEYBINDING_ACTIONS,
  defaultKeyBindings,
  normalizeBinding,
  RETIRED_DEFAULT_BINDINGS,
} from "../domain/keybindings";

const KEYBINDINGS_STORAGE_KEY = "vocab-study:keybindings";

export function loadKeyBindings(
  storage: Pick<Storage, "getItem"> = window.localStorage,
): Record<string, string> {
  const defaults = defaultKeyBindings();
  try {
    const raw = storage.getItem(KEYBINDINGS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return defaults;
    const result: Record<string, string> = { ...defaults };
    for (const [id, value] of Object.entries(parsed)) {
      if (typeof value !== "string") continue;
      if (!KEYBINDING_ACTIONS.some((action) => action.id === id)) continue;
      const normalized = normalizeBinding(value);
      if (!normalized) continue;
      if (RETIRED_DEFAULT_BINDINGS[id] === normalized) continue;
      result[id] = normalized;
    }
    return result;
  } catch {
    return defaults;
  }
}

export function saveKeyBindings(
  bindings: Record<string, string>,
  storage: Pick<Storage, "setItem"> = window.localStorage,
): void {
  try {
    storage.setItem(KEYBINDINGS_STORAGE_KEY, JSON.stringify(bindings));
  } catch {
    /* Keybinding persistence is optional when browser storage is unavailable. */
  }
}
