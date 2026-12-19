# Keyboard Shortcuts Settings Design

## Goal

Let the user view, customize, and reset the keyboard shortcuts used across the app (dictation trainer and flashcard review), with settings persisted locally. A new `Cmd+R` (replay segment) shortcut is introduced as a configurable default.

## Scope

1. A central keybinding registry that is the single source of truth for every configurable shortcut.
2. A settings panel listing shortcuts grouped by context, with a per-action "record" flow (press keys to rebind).
3. Rebinding with conflict validation limited to the same context group.
4. Refactor existing hardcoded key handlers (dictation trainer, review session) to read from the registry.
5. Local persistence of customized bindings, merge-on-top of defaults.
6. No change to core typing behavior: Space auto-advance inside word slots and Backspace editing stay non-configurable.

## Binding model

A binding is a normalized string `Mod+Mod+Key`:

- `Enter`, `Space`, `Tab`, `Escape`, `ArrowLeft`, `ArrowRight`, `Backspace`
- `1`..`9`, `a`..`z` (single lowercase letter)
- Modifiers prefixed: `Shift+Tab`, `Meta+r`, `Control+ForwardSlash`

Helpers in the domain module:

- `serializeEvent(event)` — produce a binding string from a `KeyboardEvent` (modifiers in fixed order `Control`, `Meta`, `Shift`, `Alt`, then key; `key === " "` becomes `Space`).
- `normalizeBinding(input: string)` — parse/validate a stored string, return canonical form or null.
- `matchesBinding(binding, event)` — true when the event equals the binding.

## Registry

`src/domain/keybindings.ts` exports `KEYBINDING_ACTIONS`, grouped:

### Dictation ("Luyện nghe")

| Action id                  | Label                                          | Default binding |
| -------------------------- | ---------------------------------------------- | --------------- |
| `dictation.proceed`        | Kiểm tra / sang segment kế tiếp                | `Enter`         |
| `dictation.nextSlot`       | Nhảy tới ô gõ sau (khung từ, chữ đầu, điền từ) | `Tab`           |
| `dictation.previousSlot`   | Về ô gõ trước                                  | `Shift+Tab`     |
| `dictation.replaySegment`  | Nghe lại                                       | `Meta+r`        |
| `dictation.closeOverlay`   | Đóng từ điển                                   | `Escape`        |

### Flashcard ("Flashcard")

| Action id                   | Label                | Default binding |
| --------------------------- | -------------------- | --------------- |
| `review.reveal`             | Lật đáp án           | `Space`         |
| `review.rate1` … `review.rate4` | Đánh giá Lại / Khó / Được / Dễ | `1` `2` `3` `4` |
| `review.examplePrevious`    | Ví dụ trước          | `ArrowLeft`     |
| `review.exampleNext`        | Ví dụ sau            | `ArrowRight`    |
| `review.exit`               | Thoát phiên / chi tiết | `Escape`        |

All defaults are unique within their group. `dictation.proceed` merges the two-phase Enter flow (check when typing, advance when a result is shown) into one configurable action.

## Persistence

`src/repositories/keybindingRepository.ts`:

- Storage key `vocab-study:keybindings`, `localStorage`.
- `loadKeyBindings()` returns `Record<ActionId, string>` with every action present — saved values merged over defaults, invalid entries dropped.
- `saveKeyBindings(bindings)` stores the full normalized record.
- Same defensive `try/catch` fallback pattern as `navigationPersistence`.

## Runtime integration

- `DictationTrainer.tsx`: replace `event.key === "Enter"`, `event.key === "Tab"`, `event.key === "Escape"` checks with `matchesBinding(bindings["dictation.proceed"], event)` etc. The existing capture-phase document handlers stay, now binding-driven.
- Replay: a capture-phase document handler intercepts `Meta+r`/`Control+r`, calls `preventDefault()` (blocking browser reload) and `stopPropagation()`, then replays the current segment. Skipped when the session is finished.
- `App.tsx` review hook: replace Space (reveal), digit keys (rating), arrows (example navigation) with binding matches. Escape still closes detail/session when `review.exit` matches.
- Bindings are loaded once at `App` level and passed down (avoid repeating `localStorage` reads per render).

## Settings UI

`src/features/settings/KeyboardShortcutsPanel.tsx`, rendered inside the existing settings screen next to `AiSettingsPanel`.

Per group (`article.card`), per action a row: label + description, current key chip, "Gán phím" toggle button.

- Recording state: clicking "Gán phím" switches the row to "Nhấn phím…". The next captured `keydown` (including modifiers) becomes the pending binding.
- Validation: if the pending binding duplicates another action **in the same group**, reject with a red error "Trùng phím với [action]", keep the previous binding, exit recording mode.
- `Escape` during recording cancels recording (unless it is the binding being recorded is what user intends — Escape cancels; rebinding Escape requires clicking record and pressing Escape, which is a single explicit action).
  - Simplification: Escape always cancels recording; to assign Escape, the user clicks record then presses Escape — the first Escape cancels. To avoid deadlock, the first press of a single non-modified `Escape` while recording is treated as "cancel", so Escape is not assignable. This is acceptable; the default for both overlay-close actions remains Escape.
- Per-action "đặt lại" resets that binding; a "Đặt lại tất cả" button restores all defaults.
- Changes save immediately through the repository; no save button.

## Failure handling

Invalid stored bindings are ignored on load. A recorded binding that fails normalization is rejected. Duplicate within a group is rejected with a visible message. Browser reload shortcuts are preventable via capture-phase `preventDefault`; if a browser refuses interception, the replay handler degrades to no-op without crashing.

## Testing

- Unit: `serializeEvent`, `normalizeBinding`, `matchesBinding` (modifiers, Space vs space char, invalid strings).
- Unit: repository round-trip (partial save, invalid entries dropped, defaults fallback).
- UI: panel record flow, duplicate-in-group rejection, per-action reset, reset-all.
- Dictation trainer: existing shortcut tests still pass on defaults; a new test rebinds `dictation.replaySegment` and verifies replay; a test asserts `Cmd+R` replays the segment.
- Review: rebind reveal/rating/arrows and verify behavior follows the new binding.

## Out of scope

- Multi-binding (a single action with several keys).
- Remapping core typing behavior (Space auto-advance, Backspace editing).
- Global shortcut help overlay/dialog.