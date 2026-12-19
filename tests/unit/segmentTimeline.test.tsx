import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SegmentTimeline } from '../../src/features/dictation/SegmentTimeline';

const base = { linked: true, onMove: vi.fn(), onNudge: vi.fn() };

describe('SegmentTimeline', () => {
  afterEach(cleanup);

  it('shows both edges with their times and the adjacent neighbours', () => {
    render(
      <SegmentTimeline
        {...base}
        current={{ startSeconds: 10, endSeconds: 13 }}
        previous={{ startSeconds: 7, endSeconds: 10, text: 'Before.' }}
        next={{ startSeconds: 13.1, endSeconds: 16, text: 'After.' }}
      />,
    );
    expect(screen.getByLabelText('Mép bắt đầu của câu đang gõ')).toHaveTextContent('10.00s');
    expect(screen.getByLabelText('Mép kết thúc của câu đang gõ')).toHaveTextContent('13.00s');
    expect(screen.getByText('Câu trước')).toBeInTheDocument();
    expect(screen.getByText('Câu sau')).toBeInTheDocument();
  });

  it('does not draw a neighbour that lies entirely outside the zoomed stretch', () => {
    render(
      <SegmentTimeline
        {...base}
        current={{ startSeconds: 15, endSeconds: 18 }}
        next={{ startSeconds: 30, endSeconds: 30.4, text: 'Far away.' }}
      />,
    );
    expect(screen.queryByText('Câu sau')).not.toBeInTheDocument();
    expect(screen.getByText('Câu đang gõ')).toBeInTheDocument();
  });
});
