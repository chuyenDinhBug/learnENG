# Keyboard Shortcuts Settings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the app's keyboard shortcuts (dictation trainer + flashcard review) viewable, rebindable via a record-keypress UI, and persisted locally; add `Cmd+R` replay as a configurable default.

**Architecture:** A central keybinding domain module owns the action registry, binding serialization/normalization/matching, and conflict detection. A repository layer persists bindings to `localStorage` (merged over defaults). Components stop hardcoding keys and match against the registry via `matchesBinding`; a new settings panel provides the record/rebind UI rendered in the existing settings screen.

**Tech Stack:** React 19 + TypeScript + Vite + Vitest (jsdom). Existing patterns: domain modules under `src/domain`, repositories under `src/repositories`, panels under `src/features/*`, localStorage with `try/catch` fallback like `navigationPersistence`.

**Spec:** `docs/superpowers/specs/2026-09-12-keyboard-shortcuts-settings-design.md`

## Global Constraints

- Binding format: `Mod+Mod+Key` canonical string (`Enter`, `Space`, `Tab`, `Escape`, `ArrowLeft`, `1`, `Meta+r`, `Shift+Tab`, `Control+Meta+Shift+Alt+x`).
- Modifier order in serialized/normalized strings is fixed: `Control`, `Meta`, `Shift`, `Alt`, then key.
- Letter keys lowercase; `event.key === " "` serializes to `Space`.
- Space auto-advance inside word slots and Backspace editing stay non-configurable (hardcoded).
- Conflict detection is per-group (`dictation` vs `review`); cross-group duplicates are allowed.
- Escape cannot be assigned via the recorder (it cancels recording). Escape remains the default for `dictation.closeOverlay` and `review.exit`.
- All copy in the UI is Vietnamese.
- Cleanup must fix syntax/syntactic anything: run `npx tsc --noEmit` and `npx vitest run` before committing each task.

---

### Task 1: Keybinding domain module

**Files:**
- Create: `src/domain/keybindings.ts`
- Test: `tests/unit/keybindings.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces (used by every later task):
  - `export type ActionGroup = "dictation" | "review"`
  - `export type KeyBindingAction = { id: string; label: string; description: string; group: ActionGroup; default: string }`
  - `export const KEYBINDING_ACTIONS: readonly KeyBindingAction[]`
  - `export function defaultKeyBindings(): Record<string, string>`
  - `export function serializeEvent(event: { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }): string | null`
  - `export function normalizeBinding(input: string): string | null`
  - `export function matchesBinding(binding: string | undefined, event: { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }): boolean`
  - `export function displayBinding(binding: string | undefined): string`
  - `export function findConflict(bindings: Record<string, string>, actionId: string, binding: string): string | null`
- Action ids referenced by later tasks: `dictation.proceed`, `dictation.nextSlot`, `dictation.previousSlot`, `dictation.replaySegment`, `dictation.closeOverlay`, `review.reveal`, `review.rate1`..`review.rate4`, `review.examplePrevious`, `review.exampleNext`, `review.exit`.

- [ ] **Step 1: Write the failing test**

`tests/unit/keybindings.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  KEYBINDING_ACTIONS,
  defaultKeyBindings,
  displayBinding,
  findConflict,
  matchesBinding,
  normalizeBinding,
  serializeEvent,
} from "../../src/domain/keybindings";

const event = (init: {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
}) => new KeyboardEvent("keydown", init);

describe("serializeEvent", () => {
  it("serializes plain keys", () => {
    expect(serializeEvent(event({ key: "e" }))).toBe("e");
    expect(serializeEvent(event({ key: "E" }))).toBe("e");
    expect(serializeEvent(event({ key: "Enter" }))).toBe("Enter");
    expect(serializeEvent(event({ key: " " }))).toBe("Space");
    expect(serializeEvent(event({ key: "1" }))).toBe("1");
  });
  it("serializes modifiers in canonical order", () => {
    expect(serializeEvent(event({ key: "r", metaKey: true }))).toBe("Meta+r");
    expect(serializeEvent(event({ key: "Tab", shiftKey: true }))).toBe("Shift+Tab");
    expect(
      serializeEvent(
        event({ key: "x", ctrlKey: true, metaKey: true, shiftKey: true, altKey: true }),
      ),
    ).toBe("Control+Meta+Shift+Alt+x");
  });
  it("rejects unassignable keys", () => {
    expect(serializeEvent(event({ key: "Shift" }))).toBeNull();
    expect(serializeEvent(event({ key: "Dead" }))).toBeNull();
  });
});

describe("normalizeBinding", () => {
  it("normalizes canonical and mixed-case input", () => {
    expect(normalizeBinding("Enter")).toBe("Enter");
    expect(normalizeBinding("shift+tab")).toBe("Shift+Tab");
    expect(normalizeBinding("meta+r")).toBe("Meta+r");
    expect(normalizeBinding("Space")).toBe("Space");
    expect(normalizeBinding("1")).toBe("1");
  });
  it("rejects invalid bindings", () => {
    expect(normalizeBinding("Shift")).toBeNull();
    expect(normalizeBinding("NotAKey")).toBeNull();
    expect(normalizeBinding("Meta+")).toBeNull();
    expect(normalizeBinding("Ctrl+r")).toBeNull();
    expect(normalizeBinding("Meta+Meta+r")).toBeNull();
  });
});

describe("matchesBinding", () => {
  it("matches exact combinations", () => {
    expect(matchesBinding("Meta+r", event({ key: "r", metaKey: true }))).toBe(true);
    expect(matchesBinding("Enter", event({ key: "Enter" }))).toBe(true);
    expect(matchesBinding("Space", event({ key: " " }))).toBe(true);
  });
  it("does not match different modifier combos", () => {
    expect(matchesBinding("Meta+r", event({ key: "r" }))).toBe(false);
    expect(matchesBinding("Enter", event({ key: "Enter", shiftKey: true }))).toBe(false);
    expect(matchesBinding("x", event({ key: "x", altKey: true }))).toBe(false);
  });
  it("handles undefined and invalid bindings", () => {
    expect(matchesBinding(undefined, event({ key: "x" }))).toBe(false);
    expect(matchesBinding("not-a-key", event({ key: "x" }))).toBe(false);
  });
});

describe("displayBinding", () => {
  it("renders human-readable labels", () => {
    expect(displayBinding("Meta+r")).toBe("⌘ R");
    expect(displayBinding("Enter")).toBe("↵");
    expect(displayBinding("Shift+Tab")).toBe("⇧ ⇥");
    expect(displayBinding("1")).toBe("1");
    expect(displayBinding("x")).toBe("X");
    expect(displayBinding("Space")).toBe("Space");
    expect(displayBinding("not-a-key")).toBe("—");
  });
});

describe("registry", () => {
  it("has unique default bindings per group", () => {
    for (const group of ["dictation", "review"] as const) {
      const seen = new Set<string>();
      for (const action of KEYBINDING_ACTIONS.filter((a) => a.group === group)) {
        expect(seen.has(action.default)).toBe(false);
        seen.add(action.default);
      }
    }
  });
  it("defaultKeyBindings covers every action", () => {
    const bindings = defaultKeyBindings();
    expect(Object.keys(bindings)).toHaveLength(KEYBINDING_ACTIONS.length);
    for (const action of KEYBINDING_ACTIONS) {
      expect(bindings[action.id]).toBe(action.default);
    }
  });
});

describe("findConflict", () => {
  const bindings = {
    ...defaultKeyBindings(),
    "dictation.nextSlot": "x",
    "review.reveal": "x",
  };
  it("reports a duplicate within the same group", () => {
    expect(findConflict(bindings, "dictation.proceed", "x")).toBe("dictation.nextSlot");
  });
  it("allows the same binding across groups", () => {
    expect(findConflict(bindings, "dictation.proceed", "e")).toBeNull();
  });
  it("returns null when the action is unknown", () => {
    expect(findConflict(bindings, "ghost.action", "x")).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/keybindings.test.ts`
Expected: FAIL — module `../../src/domain/keybindings` not found.

- [ ] **Step 3: Write the implementation**

`src/domain/keybindings.ts`:

```ts
export type ActionGroup = "dictation" | "review";

export type KeyBindingAction = {
  id: string;
  label: string;
  description: string;
  group: ActionGroup;
  default: string;
};

const NAMED_KEYS: Record<string, string> = {
  enter: "Enter",
  space: "Space",
  tab: "Tab",
  escape: "Escape",
  backspace: "Backspace",
  delete: "Delete",
  arrowleft: "ArrowLeft",
  arrowright: "ArrowRight",
  arrowup: "ArrowUp",
  arrowdown: "ArrowDown",
  home: "Home",
  end: "End",
  pageup: "PageUp",
  pagedown: "PageDown",
};
for (let i = 1; i <= 12; i += 1) NAMED_KEYS[`f${i}`] = `F${i}`;

const MODIFIER_KEYS = new Set(["control", "meta", "shift", "alt"]);
const MODIFIER_ORDER: Array<[string, string]> = [
  ["control", "Control"],
  ["meta", "Meta"],
  ["shift", "Shift"],
  ["alt", "Alt"],
];

const KEY_LABELS: Record<string, string> = {
  Enter: "↵",
  Space: "Space",
  Tab: "⇥",
  Escape: "Esc",
  Backspace: "⌫",
  Delete: "Del",
  ArrowLeft: "←",
  ArrowRight: "→",
  ArrowUp: "↑",
  ArrowDown: "↓",
  Home: "Home",
  End: "End",
  PageUp: "PgUp",
  PageDown: "PgDn",
};

const MOD_LABELS: Record<string, string> = {
  Control: "⌃",
  Meta: "⌘",
  Shift: "⇧",
  Alt: "⌥",
};

export const KEYBINDING_ACTIONS: readonly KeyBindingAction[] = [
  {
    id: "dictation.proceed",
    label: "Kiểm tra / sang segment kế tiếp",
    description: "Khi gõ: kiểm tra câu trả lời. Khi kết quả hiển thị: chuyển sang segment tiếp theo.",
    group: "dictation",
    default: "Enter",
  },
  {
    id: "dictation.nextSlot",
    label: "Nhảy tới ô gõ sau",
    description: "Khung từ, chữ đầu và điền từ: chuyển đến ô gõ kế tiếp.",
    group: "dictation",
    default: "Tab",
  },
  {
    id: "dictation.previousSlot",
    label: "Về ô gõ trước",
    description: "Quay lại ô gõ trước đó trong khung từ, chữ đầu và điền từ.",
    group: "dictation",
    default: "Shift+Tab",
  },
  {
    id: "dictation.replaySegment",
    label: "Nghe lại",
    description: "Phát lại đoạn audio hiện tại.",
    group: "dictation",
    default: "Meta+r",
  },
  {
    id: "dictation.closeOverlay",
    label: "Đóng từ điển",
    description: "Đóng cửa sổ tra từ trong luyện nghe.",
    group: "dictation",
    default: "Escape",
  },
  {
    id: "review.reveal",
    label: "Lật đáp án",
    description: "Hiện / ẩn nghĩa và thông tin từ trong flashcard.",
    group: "review",
    default: "Space",
  },
  {
    id: "review.rate1",
    label: "Đánh giá Lại",
    description: "Chấm “Lại” khi đã lật đáp án.",
    group: "review",
    default: "1",
  },
  {
    id: "review.rate2",
    label: "Đánh giá Khó",
    description: "Chấm “Khó” khi đã lật đáp án.",
    group: "review",
    default: "2",
  },
  {
    id: "review.rate3",
    label: "Đánh giá Được",
    description: "Chấm “Được” khi đã lật đáp án.",
    group: "review",
    default: "3",
  },
  {
    id: "review.rate4",
    label: "Đánh giá Dễ",
    description: "Chấm “Dễ” khi đã lật đáp án.",
    group: "review",
    default: "4",
  },
  {
    id: "review.examplePrevious",
    label: "Ví dụ trước",
    description: "Chuyển đến ví dụ trước trong flashcard.",
    group: "review",
    default: "ArrowLeft",
  },
  {
    id: "review.exampleNext",
    label: "Ví dụ sau",
    description: "Chuyển đến ví dụ sau trong flashcard.",
    group: "review",
    default: "ArrowRight",
  },
  {
    id: "review.exit",
    label: "Thoát phiên / đóng chi tiết",
    description: "Thoát phiên ôn tập hoặc đóng chi tiết từ.",
    group: "review",
    default: "Escape",
  },
];

export function defaultKeyBindings(): Record<string, string> {
  return Object.fromEntries(KEYBINDING_ACTIONS.map((action) => [action.id, action.default]));
}

function normalizeKey(input: string): string | null {
  const trimmed = input.trim();
  if (trimmed === " ") return "Space";
  const lower = trimmed.toLowerCase();
  if (NAMED_KEYS[lower]) return NAMED_KEYS[lower];
  if (/^[a-z0-9]$/.test(lower)) return lower;
  return null;
}

export function serializeEvent(event: {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}): string | null {
  const key = normalizeKey(event.key);
  if (!key) return null;
  const flags: Array<[boolean, string]> = [
    [event.ctrlKey, "Control"],
    [event.metaKey, "Meta"],
    [event.shiftKey, "Shift"],
    [event.altKey, "Alt"],
  ];
  const modifiers = flags.filter(([on]) => on).map(([, name]) => name);
  return [...modifiers, key].join("+");
}

export function normalizeBinding(input: string): string | null {
  const parts = input.split("+").map((part) => part.trim());
  if (!parts.length) return null;
  const key = normalizeKey(parts[parts.length - 1]);
  if (!key) return null;
  const modifiers = parts.slice(0, -1);
  if (modifiers.some((mod) => !MODIFIER_KEYS.has(mod.toLowerCase()))) return null;
  if (new Set(modifiers.map((mod) => mod.toLowerCase())).size !== modifiers.length) return null;
  const canonical = MODIFIER_ORDER.filter(([lower]) =>
    modifiers.some((mod) => mod.toLowerCase() === lower),
  ).map(([, name]) => name);
  if (canonical.length !== modifiers.length) return null;
  return [...canonical, key].join("+");
}

export function matchesBinding(
  binding: string | undefined,
  event: { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean },
): boolean {
  if (!binding) return false;
  const normalized = normalizeBinding(binding);
  if (!normalized) return false;
  return serializeEvent(event) === normalized;
}

export function displayBinding(binding: string | undefined): string {
  const normalized = normalizeBinding(binding ?? "");
  if (!normalized) return "—";
  const parts = normalized.split("+");
  const key = parts[parts.length - 1];
  const modifiers = parts.slice(0, -1);
  const keyLabel = KEY_LABELS[key] ?? (/^[a-z]$/.test(key) ? key.toUpperCase() : key);
  return [...modifiers.map((mod) => MOD_LABELS[mod]), keyLabel].join(" ");
}

export function findConflict(
  bindings: Record<string, string>,
  actionId: string,
  binding: string,
): string | null {
  const target = KEYBINDING_ACTIONS.find((action) => action.id === actionId);
  if (!target) return null;
  const normalized = normalizeBinding(binding);
  if (!normalized) return null;
  const sameGroup = KEYBINDING_ACTIONS.filter(
    (action) => action.group === target.group && action.id !== actionId,
  );
  return (
    sameGroup.find(
      (other) => normalizeBinding(bindings[other.id]) === normalized,
    )?.id ?? null
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/keybindings.test.ts`
Expected: PASS (all `it` blocks).

- [ ] **Step 5: Run typecheck**

Run: `npx tsc --noEmit`
Expected: no output.

- [ ] **Step 6: Commit**

```bash
git add src/domain/keybindings.ts tests/unit/keybindings.test.ts
git commit -m "feat: add keybinding registry and matching helpers"
```

---

### Task 2: Keybinding persistence

**Files:**
- Create: `src/repositories/keybindingRepository.ts`
- Test: `tests/unit/keybindingsRepository.test.ts`

**Interfaces:**
- Consumes: `KEYBINDING_ACTIONS`, `defaultKeyBindings`, `normalizeBinding` from `src/domain/keybindings`.
- Produces:
  - `export function loadKeyBindings(storage?: Pick<Storage, "getItem">): Record<string, string>`
  - `export function saveKeyBindings(bindings: Record<string, string>, storage?: Pick<Storage, "setItem">): void`
- Storage key: `"vocab-study:keybindings"`.

- [ ] **Step 1: Write the failing test**

`tests/unit/keybindingsRepository.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { defaultKeyBindings } from "../../src/domain/keybindings";
import {
  loadKeyBindings,
  saveKeyBindings,
} from "../../src/repositories/keybindingRepository";

type MemoryStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const memoryStorage = (): MemoryStorage => {
  let data = "";
  return {
    getItem: () => data,
    setItem: (_key: string, value: string) => {
      data = value;
    },
    removeItem: () => {
      data = "";
    },
  };
};

describe("keybindingRepository", () => {
  it("returns defaults when nothing is stored", () => {
    expect(loadKeyBindings(memoryStorage())).toEqual(defaultKeyBindings());
  });

  it("round-trips a partial save on top of defaults", () => {
    const storage = memoryStorage();
    const custom = {
      ...defaultKeyBindings(),
      "dictation.replaySegment": "Space",
    };
    saveKeyBindings(custom, storage);
    expect(loadKeyBindings(storage)).toEqual(custom);
  });

  it("drops invalid entries and unknown ids on load", () => {
    const storage = memoryStorage();
    saveKeyBindings(
      {
        ...defaultKeyBindings(),
        "dictation.replaySegment": "not-a-key",
        "ghost.action": "x",
      },
      storage,
    );
    const loaded = loadKeyBindings(storage);
    expect(loaded["dictation.replaySegment"]).toBe("Meta+r");
    expect(loaded["ghost.action"]).toBeUndefined();
  });

  it("returns defaults when stored value is corrupted", () => {
    const storage: MemoryStorage = {
      getItem: () => "{not json",
      setItem: () => undefined,
      removeItem: () => undefined,
    };
    expect(loadKeyBindings(storage)).toEqual(defaultKeyBindings());
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/keybindingsRepository.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write the implementation**

`src/repositories/keybindingRepository.ts`:

```ts
import {
  KEYBINDING_ACTIONS,
  defaultKeyBindings,
  normalizeBinding,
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/keybindingsRepository.test.ts`
Expected: PASS.

- [ ] **Step 5: Run typecheck**

Run: `npx tsc --noEmit`
Expected: no output.

- [ ] **Step 6: Commit**

```bash
git add src/repositories/keybindingRepository.ts tests/unit/keybindingsRepository.test.ts
git commit -m "feat: persist keybinding customizations in localStorage"
```

---

### Task 3: Keyboard shortcuts settings panel

**Files:**
- Create: `src/features/settings/KeyboardShortcutsPanel.tsx`
- Test: `tests/unit/KeyboardShortcutsPanel.test.tsx`
- Modify: `src/styles.css` (append panel styles near `settings-page`, ~line 3066)

**Interfaces:**
- Consumes: `KEYBINDING_ACTIONS`, `defaultKeyBindings`, `displayBinding`, `findConflict`, `serializeEvent` from `src/domain/keybindings`.
- Produces:
  - `export function KeyboardShortcutsPanel(props: { bindings: Record<string, string>; onChange: (bindings: Record<string, string>) => void }): ReactElement`
- Record buttons get `aria-label={"Gán phím " + action.label}`; reset buttons get `aria-label={"Đặt lại " + action.label}`; "reset all" button text is `Đặt lại tất cả phím tắt`; error `<p role="alert">`.

- [ ] **Step 1: Write the failing test**

`tests/unit/KeyboardShortcutsPanel.test.tsx`:

```tsx
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { defaultKeyBindings } from "../../src/domain/keybindings";
import { KeyboardShortcutsPanel } from "../../src/features/settings/KeyboardShortcutsPanel";

describe("KeyboardShortcutsPanel", () => {
  afterEach(() => cleanup());

  it("records a new binding for an action", () => {
    const bindings = defaultKeyBindings();
    const onChange = vi.fn();
    render(<KeyboardShortcutsPanel bindings={bindings} onChange={onChange} />);
    fireEvent.click(
      screen.getByRole("button", { name: "Gán phím Kiểm tra / sang segment kế tiếp" }),
    );
    fireEvent.keyDown(document, { key: "q" });
    expect(onChange).toHaveBeenCalledWith({ ...bindings, "dictation.proceed": "q" });
  });

  it("rejects a binding that duplicates another action in the same group", () => {
    const bindings = { ...defaultKeyBindings(), "dictation.nextSlot": "x" };
    const onChange = vi.fn();
    render(<KeyboardShortcutsPanel bindings={bindings} onChange={onChange} />);
    fireEvent.click(
      screen.getByRole("button", { name: "Gán phím Kiểm tra / sang segment kế tiếp" }),
    );
    fireEvent.keyDown(document, { key: "x" });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Trùng phím");
  });

  it("allows the same binding across different groups", () => {
    const bindings = { ...defaultKeyBindings(), "review.reveal": "x" };
    const onChange = vi.fn();
    render(<KeyboardShortcutsPanel bindings={bindings} onChange={onChange} />);
    fireEvent.click(
      screen.getByRole("button", { name: "Gán phím Kiểm tra / sang segment kế tiếp" }),
    );
    fireEvent.keyDown(document, { key: "x" });
    expect(onChange).toHaveBeenCalledWith({ ...bindings, "dictation.proceed": "x" });
  });

  it("cancels recording with Escape", () => {
    const onChange = vi.fn();
    render(<KeyboardShortcutsPanel bindings={defaultKeyBindings()} onChange={onChange} />);
    fireEvent.click(
      screen.getByRole("button", { name: "Gán phím Kiểm tra / sang segment kế tiếp" }),
    );
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("resets a single action to its default", () => {
    const bindings = { ...defaultKeyBindings(), "dictation.proceed": "q" };
    const onChange = vi.fn();
    render(<KeyboardShortcutsPanel bindings={bindings} onChange={onChange} />);
    fireEvent.click(
      screen.getByRole("button", { name: "Đặt lại Kiểm tra / sang segment kế tiếp" }),
    );
    expect(onChange).toHaveBeenCalledWith({ ...bindings, "dictation.proceed": "Enter" });
  });

  it("resets all bindings to defaults", () => {
    const bindings = { ...defaultKeyBindings(), "dictation.proceed": "q" };
    const onChange = vi.fn();
    render(<KeyboardShortcutsPanel bindings={bindings} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Đặt lại tất cả phím tắt" }));
    expect(onChange).toHaveBeenCalledWith(defaultKeyBindings());
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/KeyboardShortcutsPanel.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 3: Write the implementation**

`src/features/settings/KeyboardShortcutsPanel.tsx`:

```tsx
import { useEffect, useState } from "react";
import {
  KEYBINDING_ACTIONS,
  defaultKeyBindings,
  displayBinding,
  findConflict,
  serializeEvent,
  type ActionGroup,
} from "../../domain/keybindings";

const GROUP_ORDER: ActionGroup[] = ["dictation", "review"];
const GROUP_TITLES: Record<ActionGroup, string> = {
  dictation: "Luyện nghe",
  review: "Flashcard",
};

export function KeyboardShortcutsPanel({
  bindings,
  onChange,
}: {
  bindings: Record<string, string>;
  onChange: (bindings: Record<string, string>) => void;
}) {
  const [recording, setRecording] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!recording) return;
    const capture = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setRecording(null);
        setError(null);
        return;
      }
      const binding = serializeEvent(event);
      if (!binding) return;
      event.preventDefault();
      event.stopPropagation();
      const conflict = findConflict(
        { ...bindings, [recording]: binding },
        recording,
        binding,
      );
      if (conflict) {
        const label =
          KEYBINDING_ACTIONS.find((action) => action.id === conflict)?.label ?? conflict;
        setError(`Trùng phím với “${label}”. Giữ nguyên phím cũ.`);
        setRecording(null);
        return;
      }
      onChange({ ...bindings, [recording]: binding });
      setRecording(null);
      setError(null);
    };
    document.addEventListener("keydown", capture, true);
    return () => document.removeEventListener("keydown", capture, true);
  }, [recording, bindings, onChange]);

  return (
    <article className="card settings-card keybind-panel">
      <h2>Phím tắt</h2>
      {GROUP_ORDER.map((group) => (
        <section className="keybind-group" key={group}>
          <h3>{GROUP_TITLES[group]}</h3>
          {KEYBINDING_ACTIONS.filter((action) => action.group === group).map((action) => (
            <div className="keybind-row" key={action.id}>
              <div className="keybind-row-label">
                <b>{action.label}</b>
                <span>{action.description}</span>
              </div>
              <div className="keybind-row-controls">
                <kbd>{displayBinding(bindings[action.id])}</kbd>
                <button
                  type="button"
                  className="outline-button"
                  onClick={() => {
                    setRecording(action.id);
                    setError(null);
                  }}
                  disabled={recording !== null && recording !== action.id}
                  aria-label={`Gán phím ${action.label}`}
                >
                  {recording === action.id ? "Nhấn phím…" : "Gán phím"}
                </button>
                <button
                  type="button"
                  className="quiet-button"
                  onClick={() =>
                    onChange({ ...bindings, [action.id]: defaultKeyBindings()[action.id] })
                  }
                  aria-label={`Đặt lại ${action.label}`}
                >
                  Đặt lại
                </button>
              </div>
            </div>
          ))}
        </section>
      ))}
      {error && (
        <p className="keybind-error" role="alert">
          {error}
        </p>
      )}
      <button
        type="button"
        className="outline-button"
        onClick={() => onChange(defaultKeyBindings())}
      >
        Đặt lại tất cả phím tắt
      </button>
    </article>
  );
}
```

- [ ] **Step 4: Append panel styles to `src/styles.css`**

Add at the end of the file:

```css
.keybind-panel {
  display: grid;
  gap: 16px;
}
.keybind-panel > h2 {
  margin: 0;
  font: 600 20px/1.3 Literata, Georgia, serif;
}
.keybind-group {
  display: grid;
  gap: 0;
}
.keybind-group h3 {
  margin: 0 0 4px;
  font: 700 14px/1.4 "Plus Jakarta Sans", sans-serif;
  color: var(--muted);
}
.keybind-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 12px 0;
  border-top: 1px solid var(--border);
}
.keybind-row-label b,
.keybind-row-label span {
  display: block;
}
.keybind-row-label span {
  color: var(--muted);
  font-size: 12.5px;
  margin-top: 2px;
}
.keybind-row-controls {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}
.keybind-row-controls kbd {
  font: 700 13px/1 ui-monospace, SFMono-Regular, Menlo, monospace;
  padding: 6px 9px;
  border-radius: 8px;
  background: var(--brand-tint);
  border: 1px solid var(--brand-border);
  min-width: 44px;
  text-align: center;
  white-space: nowrap;
}
.keybind-error {
  color: var(--danger);
  font-size: 12.5px;
  margin: 0;
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run tests/unit/KeyboardShortcutsPanel.test.tsx`
Expected: PASS.

- [ ] **Step 6: Run typecheck**

Run: `npx tsc --noEmit`
Expected: no output.

- [ ] **Step 7: Commit**

```bash
git add src/features/settings/KeyboardShortcutsPanel.tsx tests/unit/KeyboardShortcutsPanel.test.tsx src/styles.css
git commit -m "feat: add keyboard shortcuts settings panel"
```

---

### Task 4: Dictation trainer keybindings integration

**Files:**
- Modify: `src/features/dictation/DictationTrainer.tsx`
- Modify: `tests/unit/dictationTrainer.test.tsx`

**Interfaces:**
- Consumes: `matchesBinding`, `displayBinding` from `src/domain/keybindings`; `loadKeyBindings` from `src/repositories/keybindingRepository`.
- Produces (for App): a new optional prop `keyBindings?: Record<string, string>` on `DictationTrainer`. When absent, the trainer loads defaults from the repository.

- [ ] **Step 1: Add imports and the `bindings` source**

At the top of `DictationTrainer.tsx`, after the existing `dictationWordDiff` import (line 23-26), add:

```ts
import { matchesBinding, displayBinding } from "../../domain/keybindings";
import { loadKeyBindings } from "../../repositories/keybindingRepository";
```

Change the component signature (line 57-67):

```tsx
export function DictationTrainer({
  lesson,
  onExit,
  onStudyWord,
  onVocabularyChanged,
  keyBindings,
}: {
  lesson: DictationLesson;
  onExit: () => void;
  onStudyWord?: (word: Word) => void;
  onVocabularyChanged?: () => void;
  keyBindings?: Record<string, string>;
}) {
```

Add right after the component body opens (after the opening `{` of the function, before the first `useState`):

```tsx
  const bindings = useMemo(
    () => keyBindings ?? loadKeyBindings(),
    [keyBindings],
  );
```

(`useMemo` is already imported at line 1.)

- [ ] **Step 2: Write the failing tests**

Append these tests inside the `describe("DictationTrainer")` block in `tests/unit/dictationTrainer.test.tsx`:

```tsx
it("replays the segment when the default replay shortcut fires", () => {
  render(<DictationTrainer lesson={lesson} onExit={() => undefined} />);
  const player = screen.getByTitle("Đoạn 1 của TED starter");
  const postMessage = vi.spyOn(player.contentWindow!, "postMessage");
  postMessage.mockClear();
  fireEvent.keyDown(document, { key: "r", metaKey: true });
  const commands = postMessage.mock.calls
    .map(([message]) => JSON.parse(String(message)))
    .filter((payload) => payload.event === "command");
  expect(commands.some((command) => command.func === "playVideo")).toBe(true);
});

it("respects a custom replay shortcut binding", () => {
  render(
    <DictationTrainer
      lesson={lesson}
      onExit={() => undefined}
      keyBindings={{ ...defaultKeyBindings(), "dictation.replaySegment": "x" }}
    />,
  );
  const player = screen.getByTitle("Đoạn 1 của TED starter");
  const postMessage = vi.spyOn(player.contentWindow!, "postMessage");
  postMessage.mockClear();
  fireEvent.keyDown(document, { key: "r", metaKey: true });
  let commands = postMessage.mock.calls
    .map(([message]) => JSON.parse(String(message)))
    .filter((payload) => payload.event === "command");
  expect(commands.some((command) => command.func === "playVideo")).toBe(false);
  fireEvent.keyDown(document, { key: "x" });
  commands = postMessage.mock.calls
    .map(([message]) => JSON.parse(String(message)))
    .filter((payload) => payload.event === "command");
  expect(commands.some((command) => command.func === "playVideo")).toBe(true);
});
```

Add the import `defaultKeyBindings` at the top of the test file:

```ts
import { defaultKeyBindings } from "../../src/domain/keybindings";
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `npx vitest run tests/unit/dictationTrainer.test.tsx`
Expected: FAIL — the replay tests fail (replay handler not implemented / import missing).

- [ ] **Step 4: Implement binding-driven handlers**

In `DictationTrainer.tsx`:

**a) `closeOnEscape` effect (line 589-602)** — gate on the close binding:

```tsx
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (!matchesBinding(bindings["dictation.closeOverlay"], event)) return;
      setSelectedWord((current) => {
        if (current) {
          event.preventDefault();
          event.stopPropagation();
        }
        return null;
      });
    };
    document.addEventListener("keydown", closeOnEscape, true);
    return () => document.removeEventListener("keydown", closeOnEscape, true);
  }, [bindings]);
```

**b) `advanceOnEnter` effect (line 609-620)** — gate on `dictation.proceed`:

```tsx
  useEffect(() => {
    const advanceOnEnter = (event: KeyboardEvent) => {
      if (!matchesBinding(bindings["dictation.proceed"], event)) return;
      if (!checked && !revealed) return;
      if (selectedWord) return;
      event.preventDefault();
      event.stopPropagation();
      continueLessonRef.current(!checked?.correct);
    };
    document.addEventListener("keydown", advanceOnEnter, true);
    return () => document.removeEventListener("keydown", advanceOnEnter, true);
  }, [checked, revealed, selectedWord, bindings]);
```

**c) New replay effect + ref.** Immediately after the `advanceOnEnter` effect add:

```tsx
  const replaySegmentRef = useRef(replaySegment);
  useEffect(() => {
    replaySegmentRef.current = replaySegment;
  }, [replaySegment]);

  useEffect(() => {
    const replayOnShortcut = (event: KeyboardEvent) => {
      if (!matchesBinding(bindings["dictation.replaySegment"], event)) return;
      if (finished) return;
      event.preventDefault();
      event.stopPropagation();
      replaySegmentRef.current();
    };
    document.addEventListener("keydown", replayOnShortcut, true);
    return () => document.removeEventListener("keydown", replayOnShortcut, true);
  }, [bindings, finished]);
```

**d) Free-form answer input (lines 742-751).** Replace the condition:

```tsx
                          onKeyDown={(event) => {
                            if (
                              matchesBinding(bindings["dictation.proceed"], event) &&
                              hasAttempt
                            ) {
                              event.preventDefault();
                              check();
                            }
                          }}
```

**e) Word-frame input (lines 865-893).** Replace the `onKeyDown` handler body's key checks:

```tsx
                                  onKeyDown={(event) => {
                                    if (
                                      matchesBinding(bindings["dictation.proceed"], event) &&
                                      hasAttempt
                                    ) {
                                      event.preventDefault();
                                      check();
                                    } else if (
                                      matchesBinding(bindings["dictation.nextSlot"], event) &&
                                      !(event.key === " " && value.trim())
                                    ) {
                                      event.preventDefault();
                                      setActiveSlot((current) =>
                                        Math.min(current + 1, words.length - 1),
                                      );
                                    } else if (
                                      matchesBinding(bindings["dictation.previousSlot"], event)
                                    ) {
                                      event.preventDefault();
                                      setActiveSlot((current) =>
                                        Math.max(current - 1, 0),
                                      );
                                    } else if (
                                      event.key === " " && value.trim()
                                    ) {
                                      event.preventDefault();
                                      setActiveSlot((current) =>
                                        Math.min(
                                          current + 1,
                                          words.length - 1,
                                        ),
                                      );
                                    }
                                    if (event.key === "Backspace") {
                                      event.preventDefault();
                                      const next = [...slotAnswer];
                                      if (value) {
                                        next[index] = value.slice(0, -1);
                                      } else if (index > 0) {
                                        next[index - 1] = (
                                          next[index - 1] ?? ""
                                        ).slice(0, -1);
                                        setActiveSlot(index - 1);
                                      }
                                      setSlotAnswer(next);
                                      setChecked(null);
                                    }
                                  }}
```

**f) First-letter input (lines 1095-1117).** Replace the `onKeyDown` body:

```tsx
                                  onKeyDown={(event) => {
                                    if (
                                      matchesBinding(bindings["dictation.proceed"], event) &&
                                      hasAttempt
                                    ) {
                                      event.preventDefault();
                                      check();
                                    } else if (
                                      matchesBinding(bindings["dictation.nextSlot"], event)
                                    ) {
                                      event.preventDefault();
                                      const nextSlot = nextHintSlot(index);
                                      if (nextSlot >= 0) setActiveSlot(nextSlot);
                                    } else if (
                                      matchesBinding(bindings["dictation.previousSlot"], event)
                                    ) {
                                      event.preventDefault();
                                      const previousSlot = previousHintSlot(index);
                                      if (previousSlot >= 0) setActiveSlot(previousSlot);
                                    } else if (event.key === "Backspace") {
                                      event.preventDefault();
                                      const next = [...hintAnswer];
                                      if (value) {
                                        next[index] = value.slice(0, -1);
                                      } else {
                                        const previousSlot =
                                          previousHintSlot(index);
                                        if (previousSlot >= 0) {
                                          next[previousSlot] = (
                                            next[previousSlot] ?? ""
                                          ).slice(0, -1);
                                          setActiveSlot(previousSlot);
                                        }
                                      }
                                      setHintAnswer(next);
                                      setChecked(null);
                                    }
                                  }}
```

**g) Fill-word input (lines 1265-1294).** Replace the `onKeyDown` body's key checks (keep Backspace unchanged):

```tsx
                                  onKeyDown={(event) => {
                                    if (
                                      matchesBinding(bindings["dictation.proceed"], event) &&
                                      hasAttempt
                                    ) {
                                      event.preventDefault();
                                      check();
                                    } else if (
                                      matchesBinding(bindings["dictation.nextSlot"], event) &&
                                      !(event.key === " " && value.trim())
                                    ) {
                                      event.preventDefault();
                                      const nextSlot = nextBlankIndex(index);
                                      if (nextSlot >= 0)
                                        setActiveFillSlot(nextSlot);
                                    } else if (
                                      matchesBinding(bindings["dictation.previousSlot"], event)
                                    ) {
                                      event.preventDefault();
                                      const previousSlot =
                                        previousBlankIndex(index);
                                      if (previousSlot >= 0)
                                        setActiveFillSlot(previousSlot);
                                    } else if (
                                      event.key === " " && value.trim()
                                    ) {
                                      event.preventDefault();
                                      const nextSlot = nextBlankIndex(index);
                                      if (nextSlot >= 0)
                                        setActiveFillSlot(nextSlot);
                                    }
```

**h) Keyboard hint chip (line ~1301).** Replace:

```tsx
                  <span className="keyboard-hint">
                    <kbd>↵</kbd> để kiểm tra
                  </span>
```

with:

```tsx
                  <span className="keyboard-hint">
                    <kbd>{displayBinding(bindings["dictation.proceed"])}</kbd> để kiểm tra ·{" "}
                    <kbd>{displayBinding(bindings["dictation.replaySegment"])}</kbd> để nghe lại
                  </span>
```

- [ ] **Step 5: Run the full trainer test file**

Run: `npx vitest run tests/unit/dictationTrainer.test.tsx`
Expected: PASS — all existing tests (Enter check, Enter advance, Tab/Shift+Tab jump, fill/first-letter navigation, replay tests) plus the two new replay tests.

- [ ] **Step 6: Run typecheck**

Run: `npx tsc --noEmit`
Expected: no output.

- [ ] **Step 7: Commit**

```bash
git add src/features/dictation/DictationTrainer.tsx tests/unit/dictationTrainer.test.tsx
git commit -m "feat: drive dictation shortcuts from keybinding config and add replay shortcut"
```

---

### Task 5: App integration — bindings state, review keys, settings panel render

**Files:**
- Modify: `src/App.tsx`

**Interfaces:**
- Consumes: `loadKeyBindings`/`saveKeyBindings` from `src/repositories/keybindingRepository`; `matchesBinding` from `src/domain/keybindings`; `KeyboardShortcutsPanel` from `src/features/settings/KeyboardShortcutsPanel`; the `keyBindings` prop on `DictationTrainer`.
- Produces: nothing new exported; App owns the `keyBindings` state and passes it down.

- [ ] **Step 1: Write the failing test (verification harness)**

There is no existing App test harness (App is Dexie-backed). The behavioral verification for the review key refactor lives in the domain tests (Task 1). For this task the acceptance is: existing unit tests still pass and the app typechecks. There is no new unit test file; the verification steps below are the gate.

- [ ] **Step 2: Add imports and bindings state**

In `src/App.tsx`:

Add imports near the dictation/handler imports (after line 26):

```ts
import { matchesBinding } from './domain/keybindings';
import { loadKeyBindings, saveKeyBindings } from './repositories/keybindingRepository';
import { KeyboardShortcutsPanel } from './features/settings/KeyboardShortcutsPanel';
```

Add state after `const [dictationLesson, ...]` (line 62):

```ts
  const [keyBindings, setKeyBindings] = useState<Record<string, string>>(loadKeyBindings);
```

- [ ] **Step 3: Refactor the review shortcut handler**

Replace the `onKey` effect body (lines 78-98):

```ts
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!session) return;
      if (matchesBinding(keyBindings["review.exit"], event)) {
        setDetail(null);
        setSession(null);
      }
      if (matchesBinding(keyBindings["review.reveal"], event)) {
        event.preventDefault();
        setRevealed((value) => !value);
      }
      if (
        (matchesBinding(keyBindings["review.examplePrevious"], event) ||
          matchesBinding(keyBindings["review.exampleNext"], event)) &&
        !(event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)
      ) {
        event.preventDefault();
        window.dispatchEvent(
          new Event(
            matchesBinding(keyBindings["review.examplePrevious"], event)
              ? 'flashcard-example-previous'
              : 'flashcard-example-next',
          ),
        );
      }
      for (let i = 0; i < ratings.length; i += 1) {
        if (revealed && matchesBinding(keyBindings[`review.rate${i + 1}`], event)) {
          void rate(ratings[i].id);
          break;
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
```

Note: the effect keeps an empty dependency array (runs every render), so `keyBindings`, `revealed`, `session`, `ratings`, and `rate` are always fresh.

- [ ] **Step 4: Pass keyBindings to the trainer**

At the `<DictationTrainer {...} />` call (line 203-224), add the prop:

```tsx
      <DictationTrainer
        lesson={dictationLesson}
        onExit={() => setDictationLesson(null)}
        keyBindings={keyBindings}
        ...
```

- [ ] **Step 5: Render the shortcuts panel in settings**

Replace the settings screen block (lines 344-352):

```tsx
        {screen === "settings" && (
          <div className="settings-page">
            <KeyboardShortcutsPanel
              bindings={keyBindings}
              onChange={(next) => {
                setKeyBindings(next);
                saveKeyBindings(next);
              }}
            />
            <AiSettingsPanel />
            <article className="card settings-card">
              <h2>Dữ liệu trên thiết bị</h2>
              <p>Tiến độ và cấu hình được lưu cục bộ trong trình duyệt.</p>
            </article>
          </div>
        )}
```

- [ ] **Step 6: Run all unit tests**

Run: `npx vitest run`
Expected: PASS — including the keybindings, repository, panel, and dictation trainer suites.

- [ ] **Step 7: Run typecheck**

Run: `npx tsc --noEmit`
Expected: no output.

- [ ] **Step 8: Commit**

```bash
git add src/App.tsx
git commit -m "feat: wire keybinding config into app and settings screen"
```

---

## Self-Review Notes

- **Spec coverage:** registry (Task 1) ✓; persistence (Task 2) ✓; settings panel with record flow + per-group conflict + reset-all (Task 3) ✓; trainer refactor + Cmd+R replay + preventDefault (Task 4) ✓; App review keys + panel render (Task 5) ✓. Escape-not-assignable rule lives in the panel recorder (Task 3) ✓. Space auto-advance/Backspace stay hardcoded (Tasks 4 & 5 keep `event.key === " "` and Backspace branches) ✓.
- **Type consistency:** `matchesBinding(binding, event)` signature is repeated verbatim in Tasks 1, 4, 5; `Record<string, string>` for bindings everywhere; action ids `dictation.*` / `review.*` match the registry.
- **Commit discipline:** commits stage only the task's own files. Note the repo has many untracked files; that is expected and unrelated.