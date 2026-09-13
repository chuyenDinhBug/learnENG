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
