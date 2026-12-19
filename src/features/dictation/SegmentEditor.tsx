import { useState } from "react";
import { SegmentTimeline, type TimelineMove } from "./SegmentTimeline";

const STEPS = [-0.5, -0.1, 0.1, 0.5];

type Neighbour = { text: string; startSeconds: number; endSeconds: number };

function range(neighbour: Neighbour) {
  return `${neighbour.startSeconds.toFixed(2)}–${neighbour.endSeconds.toFixed(2)}s`;
}

function stepLabel(delta: number) {
  return `${delta > 0 ? "+" : "−"}${Math.abs(delta)}`;
}

/**
 * Inline fix for a sentence whose subtitle does not match what is said: rewrite the text, or move the clip's start and
 * end a little (extra or cut-off words at the edges). Time changes apply and replay at once; text is saved explicitly.
 */
export function SegmentEditor({
  text,
  startSeconds,
  endSeconds,
  edited,
  previous,
  next,
  linked,
  onLinkedChange,
  onSaveText,
  onNudge,
  onMove,
  onPreview,
  onReset,
  onClose,
}: {
  text: string;
  startSeconds: number;
  endSeconds: number;
  edited: boolean;
  /** The sentences before and after this one in the video, shown dimmed so a stray word can be traced to its owner. */
  previous?: Neighbour;
  next?: Neighbour;
  /** When on, moving this sentence's edge also moves the touching edge of the neighbour. */
  linked: boolean;
  onLinkedChange: (linked: boolean) => void;
  onSaveText: (text: string) => void;
  onNudge: (edge: "start" | "end", delta: number) => void;
  onMove: (move: TimelineMove) => void;
  onPreview: () => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(text);
  const changed = draft.trim() !== text;
  const empty = !/[\p{L}\p{N}]/u.test(draft);

  const edgeRow = (edge: "start" | "end", label: string, value: number) => (
    <div className="segment-editor-time">
      <span>{label}</span>
      <b>{value.toFixed(2)}s</b>
      <span className="segment-editor-steps">
        {STEPS.map((delta) => (
          <button
            type="button"
            className="quiet-button"
            key={delta}
            aria-label={`${label} ${stepLabel(delta)} giây`}
            onClick={() => onNudge(edge, delta)}
          >
            {stepLabel(delta)}
          </button>
        ))}
      </span>
    </div>
  );

  return (
    <section className="segment-editor" aria-label="Chỉnh câu">
      <div className="segment-editor-context">
        {previous ? (
          <p className="segment-editor-neighbour" data-testid="segment-previous">
            <small>Câu trước · {range(previous)}</small>
            {previous.text}
          </p>
        ) : (
          <p className="segment-editor-neighbour is-empty"><small>Đây là câu đầu tiên</small></p>
        )}
        <div className="segment-editor-current">
          <label className="segment-editor-label" htmlFor="segment-editor-text">
            Câu đang gõ · {startSeconds.toFixed(2)}–{endSeconds.toFixed(2)}s
          </label>
          <textarea
            id="segment-editor-text"
            value={draft}
            rows={2}
            onChange={(event) => setDraft(event.target.value)}
          />
          <SegmentTimeline
            current={{ startSeconds, endSeconds }}
            previous={previous}
            next={next}
            linked={linked}
            onMove={onMove}
            onNudge={onNudge}
          />
          {edgeRow("start", "Bắt đầu", startSeconds)}
          {edgeRow("end", "Kết thúc", endSeconds)}
          <label className="segment-editor-link">
            <input type="checkbox" checked={linked} onChange={(event) => onLinkedChange(event.target.checked)} />
            Kéo theo ranh giới của câu liền kề
            <small>Tắt khi một đoạn nói bị cắt giữa hai câu và bạn cần chỉnh riêng từng câu.</small>
          </label>
        </div>
        {next ? (
          <p className="segment-editor-neighbour" data-testid="segment-next">
            <small>Câu sau · {range(next)}</small>
            {next.text}
          </p>
        ) : (
          <p className="segment-editor-neighbour is-empty"><small>Đây là câu cuối cùng</small></p>
        )}
      </div>
      <div className="segment-editor-hint">
        Chữ sai thì sửa trong ô rồi bấm "Lưu và đóng". Chữ thuộc câu trước hoặc câu sau lọt vào đoạn nghe thì kéo mốc thời gian, mốc giờ được lưu ngay khi bạn kéo.
      </div>
      <div className="segment-editor-actions">
        <button
          type="button"
          className="solid-button"
          disabled={changed && empty}
          onClick={() => {
            if (changed) onSaveText(draft.trim());
            onClose();
          }}
        >
          Lưu và đóng
        </button>
        <button type="button" className="outline-button" onClick={onPreview}>
          Nghe thử
        </button>
        {edited && (
          <button type="button" className="quiet-button" onClick={onReset}>
            Khôi phục bản gốc
          </button>
        )}
        <button type="button" className="text-button" onClick={onClose}>
          Hủy chữ đang sửa
        </button>
      </div>
    </section>
  );
}
