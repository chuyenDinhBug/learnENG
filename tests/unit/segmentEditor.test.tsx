import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SegmentEditor } from '../../src/features/dictation/SegmentEditor';

const props = () => ({
  text: 'Welcome to this video.',
  startSeconds: 1.2,
  endSeconds: 4.8,
  edited: false,
  linked: true,
  onLinkedChange: vi.fn(),
  onSaveText: vi.fn(),
  onNudge: vi.fn(),
  onMove: vi.fn(),
  onPreview: vi.fn(),
  onReset: vi.fn(),
  onClose: vi.fn(),
});

describe('SegmentEditor', () => {
  afterEach(cleanup);

  it('shows the neighbouring sentences with their times next to the current one', () => {
    render(
      <SegmentEditor
        {...props()}
        previous={{ text: 'Hey, everybody.', startSeconds: 0.2, endSeconds: 1.16 }}
        next={{ text: 'You can use this video.', startSeconds: 4.88, endSeconds: 9.28 }}
      />,
    );
    expect(screen.getByTestId('segment-previous')).toHaveTextContent('Hey, everybody.');
    expect(screen.getByTestId('segment-previous')).toHaveTextContent('0.20–1.16s');
    expect(screen.getByTestId('segment-next')).toHaveTextContent('You can use this video.');
    expect(screen.getByLabelText(/Câu đang gõ · 1.20–4.80s/)).toHaveValue('Welcome to this video.');
  });

  it('says so at the first and last sentence of a lesson', () => {
    render(<SegmentEditor {...props()} />);
    expect(screen.getByText('Đây là câu đầu tiên')).toBeInTheDocument();
    expect(screen.getByText('Đây là câu cuối cùng')).toBeInTheDocument();
  });

  it('nudges an edge and saves edited text', () => {
    const p = props();
    render(<SegmentEditor {...p} />);
    fireEvent.click(screen.getByLabelText('Kết thúc +0.5 giây'));
    expect(p.onNudge).toHaveBeenCalledWith('end', 0.5);
    fireEvent.change(screen.getByLabelText(/Câu đang gõ/), { target: { value: 'Welcome to the video.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu và đóng' }));
    expect(p.onSaveText).toHaveBeenCalledWith('Welcome to the video.');
    expect(p.onClose).toHaveBeenCalled();
  });

  it('lets the learner turn off following the neighbouring sentence boundary', () => {
    const p = props();
    render(<SegmentEditor {...p} />);
    fireEvent.click(screen.getByLabelText(/Kéo theo ranh giới/));
    expect(p.onLinkedChange).toHaveBeenCalledWith(false);
  });

  it('saves and closes even when only the timing changed or nothing changed', () => {
    const p = props();
    render(<SegmentEditor {...p} />);
    const save = screen.getByRole('button', { name: 'Lưu và đóng' });
    expect(save).toBeEnabled();
    fireEvent.click(save);
    expect(p.onSaveText).not.toHaveBeenCalled();
    expect(p.onClose).toHaveBeenCalledTimes(1);
  });

  it('refuses to save a text with no words but still lets the learner cancel', () => {
    const p = props();
    render(<SegmentEditor {...p} />);
    fireEvent.change(screen.getByLabelText(/Câu đang gõ/), { target: { value: '  ' } });
    expect(screen.getByRole('button', { name: 'Lưu và đóng' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Hủy chữ đang sửa' }));
    expect(p.onSaveText).not.toHaveBeenCalled();
    expect(p.onClose).toHaveBeenCalled();
  });
});
