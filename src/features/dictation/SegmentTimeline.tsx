import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { nudgeLinked, timeAtPosition, zoomWindow } from "./lessonEdits";

type Span = { startSeconds: number; endSeconds: number };
export type TimelineSegment = Span & { text: string };
export type TimelineMove = { current: Span; previous?: Span; next?: Span };

/**
 * The current sentence and its neighbours laid out on a zoomed stretch of the video. Dragging an edge of the highlighted
 * block moves it (and, when linked, the neighbour's touching edge); the change is committed when the pointer lets go.
 */
export function SegmentTimeline({
  current,
  previous,
  next,
  linked,
  onMove,
  onNudge,
}: {
  current: Span;
  previous?: TimelineSegment;
  next?: TimelineSegment;
  linked: boolean;
  onMove: (move: TimelineMove) => void;
  onNudge: (edge: "start" | "end", delta: number) => void;
}) {
  // The window is fixed while an edge is dragged and re-centred on the sentence afterwards.
  const [window_, setWindow] = useState(() => zoomWindow(current));
  const stripRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ edge: "start" | "end"; origin: Span; move: TimelineMove } | null>(null);

  const shown: TimelineMove = drag ? drag.move : { current, previous, next };
  const length = window_.end - window_.start;
  const percent = (seconds: number) => `${Math.min(100, Math.max(0, ((seconds - window_.start) / length) * 100))}%`;
  // Position of a sentence inside the zoomed window, or null when it lies entirely outside (it would otherwise leave a
  // padded sliver hanging off the end of the strip).
  const block = (span: Span) => {
    const left = Math.min(100, Math.max(0, ((span.startSeconds - window_.start) / length) * 100));
    const right = Math.min(100, Math.max(0, ((span.endSeconds - window_.start) / length) * 100));
    return right - left > 0.5 ? { left: `${left}%`, width: `${right - left}%` } : null;
  };
  const previousBlock = shown.previous ? block(shown.previous) : null;
  const nextBlock = shown.next ? block(shown.next) : null;

  // Listen on the window for the whole drag instead of relying on pointer capture, and keep the latest position in a
  // ref so releasing quickly still commits what the pointer last reached (works the same for mouse, pen and touch).
  const dragRef = useRef<{ edge: "start" | "end"; origin: Span; move: TimelineMove } | null>(null);
  const latest = useRef({ previous, next, linked, onMove });
  latest.current = { previous, next, linked, onMove };
  const cleanup = useRef<(() => void) | null>(null);
  useEffect(() => () => cleanup.current?.(), []);

  const begin = (edge: "start" | "end") => (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== undefined && event.button > 0) return;
    event.preventDefault();
    cleanup.current?.();
    const origin = current;
    const start = { edge, origin, move: { current, previous, next } as TimelineMove };
    dragRef.current = start;
    setDrag(start);
    const move = (moveEvent: globalThis.PointerEvent) => {
      const state = dragRef.current;
      const box = stripRef.current?.getBoundingClientRect();
      if (!state || !box) return;
      const time = timeAtPosition(moveEvent.clientX, box.left, box.width, window_);
      const originEdge = state.edge === "start" ? state.origin.startSeconds : state.origin.endSeconds;
      const { previous: before, next: after, linked: follow } = latest.current;
      const updated = { ...state, move: nudgeLinked(state.origin, state.edge, time - originEdge, { previous: before, next: after }, follow) };
      dragRef.current = updated;
      setDrag(updated);
    };
    const end = () => {
      cleanup.current?.();
      const state = dragRef.current;
      dragRef.current = null;
      setDrag(null);
      if (!state) return;
      const changed =
        state.move.current.startSeconds !== state.origin.startSeconds ||
        state.move.current.endSeconds !== state.origin.endSeconds;
      if (changed) latest.current.onMove(state.move);
      setWindow(zoomWindow(state.move.current));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    cleanup.current = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      cleanup.current = null;
    };
  };
  const keys = (edge: "start" | "end") => (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    onNudge(edge, (event.key === "ArrowLeft" ? -1 : 1) * 0.1);
  };

  // Ruler marks at round times (every 0.5 s, 1 s or 2 s depending on the zoom) so positions can be read at a glance.
  const step = length <= 4 ? 0.5 : length <= 10 ? 1 : 2;
  const ticks: number[] = [];
  for (let tick = Math.ceil(window_.start / step) * step; tick <= window_.end + 1e-9; tick += step) ticks.push(Math.round(tick * 100) / 100);

  const handle = (edge: "start" | "end", seconds: number, label: string) => (
    <button
      type="button"
      className={`segment-range-handle is-${edge}${drag?.edge === edge ? " is-dragging" : ""}`}
      style={{ left: percent(seconds) }}
      role="slider"
      aria-label={label}
      aria-valuemin={window_.start}
      aria-valuemax={window_.end}
      aria-valuenow={seconds}
      aria-valuetext={`${seconds.toFixed(2)} giây`}
      onPointerDown={begin(edge)}
      onDragStart={(event) => event.preventDefault()}
      onKeyDown={keys(edge)}
    >
      <span className="segment-range-badge" aria-hidden="true">{seconds.toFixed(2)}s</span>
    </button>
  );

  return (
    <div className="segment-range" data-testid="segment-range">
      <div className="segment-range-strip" ref={stripRef}>
        {ticks.map((tick) => (
          <span className="segment-range-tick" key={tick} style={{ left: percent(tick) }} aria-hidden="true">
            <i />
            {Number.isInteger(tick) || step < 1 ? `${tick}s` : ""}
          </span>
        ))}
        {previousBlock && previous && (
          <div className="segment-range-block is-neighbour" style={previousBlock} title={previous.text}>
            <b>Câu trước</b>
            <span>{previous.text}</span>
          </div>
        )}
        <div className="segment-range-block is-current" style={block(shown.current) ?? undefined}>
          <b>Câu đang gõ</b>
          <span>{(shown.current.endSeconds - shown.current.startSeconds).toFixed(2)}s</span>
        </div>
        {nextBlock && next && (
          <div className="segment-range-block is-neighbour" style={nextBlock} title={next.text}>
            <b>Câu sau</b>
            <span>{next.text}</span>
          </div>
        )}
        {handle("start", shown.current.startSeconds, "Mép bắt đầu của câu đang gõ")}
        {handle("end", shown.current.endSeconds, "Mép kết thúc của câu đang gõ")}
      </div>
      <p className="segment-range-help">Kéo hai thanh đen để chỉnh đoạn nghe. Phím ← → khi chọn thanh để dịch từng 0.1 giây.</p>
    </div>
  );
}
