import { describe, expect, it } from "vitest";
import {
  KEYBINDING_ACTIONS,
  blockedBindingReason,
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

describe("blockedBindingReason", () => {
  it("blocks a lone letter in the dictation group", () => {
    expect(blockedBindingReason("x", "dictation")).toContain("chữ cái");
    expect(blockedBindingReason("X", "dictation")).toContain("chữ cái");
  });
  it("allows a letter with a modifier in the dictation group", () => {
    expect(blockedBindingReason("Alt+q", "dictation")).toBeNull();
    expect(blockedBindingReason("Meta+r", "dictation")).toBeNull();
  });
  it("allows lone letters and digits outside the dictation group", () => {
    expect(blockedBindingReason("x", "review")).toBeNull();
    expect(blockedBindingReason("1", "review")).toBeNull();
  });
  it("allows non-letter lone keys in the dictation group", () => {
    expect(blockedBindingReason("Enter", "dictation")).toBeNull();
    expect(blockedBindingReason("Space", "dictation")).toBeNull();
    expect(blockedBindingReason("1", "dictation")).toBeNull();
  });
  it("returns null for invalid bindings", () => {
    expect(blockedBindingReason("not-a-key", "dictation")).toBeNull();
  });
});
