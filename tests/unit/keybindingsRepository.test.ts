import { describe, expect, it } from "vitest";
import { DEFAULT_REPLAY_BINDING, defaultKeyBindings } from "../../src/domain/keybindings";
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
    expect(loaded["dictation.replaySegment"]).toBe(DEFAULT_REPLAY_BINDING);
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

describe("retired default bindings", () => {
  it("replaces the old Cmd+R replay default with the new default", () => {
    const store = new Map<string, string>([["vocab-study:keybindings", JSON.stringify({ "dictation.replaySegment": "Meta+r" })]]);
    const loaded = loadKeyBindings({ getItem: (key: string) => store.get(key) ?? null });
    expect(loaded["dictation.replaySegment"]).toBe(DEFAULT_REPLAY_BINDING);
  });
});
