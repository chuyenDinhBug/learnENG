import { useEffect, useState } from "react";
import {
  KEYBINDING_ACTIONS,
  blockedBindingReason,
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
      const action = KEYBINDING_ACTIONS.find((entry) => entry.id === recording);
      const blockReason = action ? blockedBindingReason(binding, action.group) : null;
      if (blockReason) {
        setError(blockReason);
        setRecording(null);
        return;
      }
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
