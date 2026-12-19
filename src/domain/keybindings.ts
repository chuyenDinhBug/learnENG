const isApplePlatform =
  typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || "");
/** Cmd+R / Ctrl+R reload the page when focus is inside the YouTube iframe, so replay avoids them. */
export const DEFAULT_REPLAY_BINDING = isApplePlatform ? "Control+r" : "Alt+r";
/** Defaults from earlier versions that were replaced because they clash with the browser. */
export const RETIRED_DEFAULT_BINDINGS: Record<string, string> = { "dictation.replaySegment": "Meta+r" };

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
    label: "Kiểm tra / sang câu kế tiếp",
    description: "Khi gõ: kiểm tra câu trả lời. Khi gõ sai: hiện đáp án. Khi đã có đáp án hoặc gõ đúng: chuyển sang câu tiếp theo.",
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
    default: DEFAULT_REPLAY_BINDING,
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
  if (input === " ") return "Space";
  const trimmed = input.trim();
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

const LONE_LETTER_BLOCKED_REASON =
  "Màn hình luyện nghe có ô gõ chữ nên không thể dùng một chữ cái làm phím tắt. Hãy thêm tổ hợp (Ctrl, ⌘, Shift, Alt).";

export function blockedBindingReason(
  binding: string,
  group: ActionGroup,
): string | null {
  if (group !== "dictation") return null;
  const normalized = normalizeBinding(binding);
  if (!normalized) return null;
  const parts = normalized.split("+");
  if (parts.length === 1 && /^[a-z]$/.test(parts[0])) {
    return LONE_LETTER_BLOCKED_REASON;
  }
  return null;
}
