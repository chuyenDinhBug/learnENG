import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { moveMask, resizeMask, type MaskRect } from './maskGeometry';

type Props = {
  rect: MaskRect;
  opacity: number;
  onChange: (rect: MaskRect) => void;
};

type Drag = { kind: 'move' | 'resize'; startX: number; startY: number; origin: MaskRect };

const KEY_STEP = 1;

// Frosted panel over the video that hides burned-in subtitles. It ignores the pointer (so YouTube's own buttons stay clickable
// through it); only the left grip moves it and the corner handle resizes it.
export function SubtitleMask({ rect, opacity, onChange }: Props) {
  const dragRef = useRef<Drag | null>(null);

  const begin = (kind: Drag['kind']) => (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragRef.current = { kind, startX: event.clientX, startY: event.clientY, origin: rect };
  };

  const track = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const box = event.currentTarget.closest('.video')?.getBoundingClientRect();
    if (!drag || !box || !box.width || !box.height) return;
    const dx = ((event.clientX - drag.startX) / box.width) * 100;
    const dy = ((event.clientY - drag.startY) / box.height) * 100;
    onChange(drag.kind === 'move' ? moveMask(drag.origin, dx, dy) : resizeMask(drag.origin, dx, dy));
  };

  const end = () => { dragRef.current = null; };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-KEY_STEP, 0], ArrowRight: [KEY_STEP, 0], ArrowUp: [0, -KEY_STEP], ArrowDown: [0, KEY_STEP],
    };
    const step = delta[event.key];
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    onChange(event.shiftKey ? resizeMask(rect, step[0], step[1]) : moveMask(rect, step[0], step[1]));
  };

  return (
    <div
      className="subtitle-mask"
      role="group"
      tabIndex={0}
      aria-label="Lớp phủ che phụ đề. Kéo để di chuyển, phím mũi tên để dịch, Shift cộng mũi tên để đổi cỡ."
      style={{ left: `${rect.x}%`, top: `${rect.y}%`, width: `${rect.w}%`, height: `${rect.h}%`, background: `rgba(255, 255, 255, ${opacity})` }}
      onKeyDown={onKeyDown}
    >
      <div
        className="subtitle-mask-grip"
        aria-hidden="true"
        title="Kéo để di chuyển"
        onPointerDown={begin('move')}
        onPointerMove={track}
        onPointerUp={end}
        onPointerCancel={end}
      />
      <div
        className="subtitle-mask-handle"
        aria-hidden="true"
        onPointerDown={begin('resize')}
        onPointerMove={track}
        onPointerUp={end}
        onPointerCancel={end}
      />
    </div>
  );
}
