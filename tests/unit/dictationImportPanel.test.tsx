import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DictationImportPanel } from '../../src/features/dictation/DictationImportPanel';
import { requestYoutubeImport } from '../../src/features/dictation/youtubeImportClient';

vi.mock('../../src/features/dictation/youtubeImportClient', () => ({
  requestYoutubeImport: vi.fn(),
}));

const previewFixture = {
  lesson: {
    id: 'youtube-iG9CE55wbtY',
    source: 'youtube-import' as const,
    title: 'Fixture talk',
    speaker: 'Fixture channel',
    level: 'Tự chọn',
    youtubeId: 'iG9CE55wbtY',
    sourceUrl: 'https://youtu.be/iG9CE55wbtY',
    segments: Array.from({ length: 12 }, (_, index) => ({
      id: `segment-${index + 1}`,
      startSeconds: index * 4,
      endSeconds: index * 4 + 3,
      text: `Fixture sentence ${index + 1}.`,
    })),
  },
  durationSeconds: 48,
  thumbnail: 'https://images.example/fixture.jpg',
  caption: { kind: 'manual' as const, language: 'en' },
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('DictationImportPanel', () => {
  it('requires confirmation before saving an automatic preview', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    vi.mocked(requestYoutubeImport).mockResolvedValue(previewFixture);
    const onSaved = vi.fn();
    const user = userEvent.setup();

    const { container } = render(<DictationImportPanel onSaved={onSaved} onClose={() => undefined} />);
    await user.type(screen.getByLabelText('URL YouTube'), 'https://youtu.be/iG9CE55wbtY');
    await user.click(screen.getByRole('button', { name: 'Lấy thông tin video' }));

    expect(await screen.findByText('Fixture talk')).toBeVisible();
    expect(screen.getByText(/12 câu luyện/)).toBeVisible();
    expect(screen.getByText('Phụ đề thủ công')).toBeVisible();
    expect(screen.getByText('Fixture channel')).toBeVisible();
    expect(screen.getByText('0:48')).toBeVisible();
    expect(container.querySelector('.youtube-import-preview iframe')).toHaveAttribute('title', 'Preview segment 1');
    expect(screen.getByText('0:00 – 0:03')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Xem segment 1' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Xem segment 3' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Xem segment 5' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Xem segment 8' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Xem segment 10' })).toBeVisible();
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
    expect(onSaved).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Lưu vào thư viện' }));
    expect(onSaved).toHaveBeenCalledWith(previewFixture.lesson);
  });

  it('previews every segment without duplicates when the lesson has fewer than five', async () => {
    const shortPreview = {
      ...previewFixture,
      lesson: {
        ...previewFixture.lesson,
        segments: previewFixture.lesson.segments.slice(0, 3),
      },
    };
    vi.mocked(requestYoutubeImport).mockResolvedValue(shortPreview);
    const user = userEvent.setup();

    render(<DictationImportPanel onSaved={() => undefined} onClose={() => undefined} />);
    await user.type(screen.getByLabelText('URL YouTube'), 'https://youtu.be/iG9CE55wbtY');
    await user.click(screen.getByRole('button', { name: 'Lấy thông tin video' }));

    expect(await screen.findAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Xem segment 1' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Xem segment 2' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Xem segment 3' })).toBeVisible();
  });

  it('edits a sampled segment timing before saving the lesson', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    vi.mocked(requestYoutubeImport).mockResolvedValue(previewFixture);
    const onSaved = vi.fn();
    const user = userEvent.setup();

    render(<DictationImportPanel onSaved={onSaved} onClose={() => undefined} />);
    await user.type(screen.getByLabelText('URL YouTube'), 'https://youtu.be/iG9CE55wbtY');
    await user.click(screen.getByRole('button', { name: 'Lấy thông tin video' }));
    await user.click(await screen.findByRole('button', { name: 'Xem segment 1' }));

    const start = screen.getByLabelText('Bắt đầu segment 1');
    const end = screen.getByLabelText('Kết thúc segment 1');
    fireEvent.change(start, { target: { value: '0.5' } });
    fireEvent.change(end, { target: { value: '3.5' } });

    expect(screen.getByTitle('Preview segment 1')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Phát segment 1' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Preview ngẫu nhiên lại' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Lưu vào thư viện' }));

    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({
      segments: expect.arrayContaining([
        expect.objectContaining({ id: 'segment-1', startSeconds: 0.5, endSeconds: 3.5 }),
      ]),
    }));
  });

  it('moves between sampled segments from the timing editor', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    vi.mocked(requestYoutubeImport).mockResolvedValue(previewFixture);
    const user = userEvent.setup();

    render(<DictationImportPanel onSaved={() => undefined} onClose={() => undefined} />);
    await user.type(screen.getByLabelText('URL YouTube'), 'https://youtu.be/iG9CE55wbtY');
    await user.click(screen.getByRole('button', { name: 'Lấy thông tin video' }));
    await user.click(await screen.findByRole('button', { name: 'Segment sau' }));

    expect(screen.getByTitle('Preview segment 3')).toBeVisible();
    expect(screen.getByLabelText('Bắt đầu segment 3')).toHaveValue(8);
    await user.click(screen.getByRole('button', { name: 'Segment trước' }));
    expect(screen.getByTitle('Preview segment 1')).toBeVisible();
  });

  it('blocks saving when an edited segment overlaps the next one', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    vi.mocked(requestYoutubeImport).mockResolvedValue(previewFixture);
    const onSaved = vi.fn();
    const user = userEvent.setup();

    render(<DictationImportPanel onSaved={onSaved} onClose={() => undefined} />);
    await user.type(screen.getByLabelText('URL YouTube'), 'https://youtu.be/iG9CE55wbtY');
    await user.click(screen.getByRole('button', { name: 'Lấy thông tin video' }));
    fireEvent.change(await screen.findByLabelText('Kết thúc segment 1'), {
      target: { value: '4.5' },
    });
    await user.click(screen.getByRole('button', { name: 'Lưu vào thư viện' }));

    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Segment 1 đang chồng lên segment 2.');
  });

  it('disables the automatic-import button while the preview is loading', async () => {
    let resolvePreview: (value: typeof previewFixture) => void = () => undefined;
    vi.mocked(requestYoutubeImport).mockReturnValue(new Promise(resolve => { resolvePreview = resolve; }));
    const user = userEvent.setup();

    render(<DictationImportPanel onSaved={() => undefined} onClose={() => undefined} />);
    await user.type(screen.getByLabelText('URL YouTube'), 'https://youtu.be/iG9CE55wbtY');
    await user.click(screen.getByRole('button', { name: 'Lấy thông tin video' }));

    expect(screen.getByRole('button', { name: 'Đang lấy thông tin…' })).toBeDisabled();
    resolvePreview(previewFixture);
    expect(await screen.findByText('Fixture talk')).toBeVisible();
  });

  it('shows a public error and allows retrying the automatic import', async () => {
    vi.mocked(requestYoutubeImport)
      .mockRejectedValueOnce(Object.assign(new Error('Không tìm thấy phụ đề tiếng Anh.'), { isSafeForUser: true }))
      .mockResolvedValueOnce(previewFixture);
    const user = userEvent.setup();

    render(<DictationImportPanel onSaved={() => undefined} onClose={() => undefined} />);
    await user.type(screen.getByLabelText('URL YouTube'), 'https://youtu.be/iG9CE55wbtY');
    await user.click(screen.getByRole('button', { name: 'Lấy thông tin video' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Không tìm thấy phụ đề tiếng Anh.');
    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Fixture talk')).toBeVisible();
  });

  it('uses the generic public message when the automatic client throws an arbitrary error', async () => {
    vi.mocked(requestYoutubeImport).mockRejectedValue(new TypeError('network socket unavailable'));
    const user = userEvent.setup();

    render(<DictationImportPanel onSaved={() => undefined} onClose={() => undefined} />);
    await user.type(screen.getByLabelText('URL YouTube'), 'https://youtu.be/iG9CE55wbtY');
    await user.click(screen.getByRole('button', { name: 'Lấy thông tin video' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Không thể lấy phụ đề video lúc này.');
    expect(screen.queryByText('network socket unavailable')).toBeNull();
  });

  it('seeks and plays the selected segment automatically in the preview player', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    vi.mocked(requestYoutubeImport).mockResolvedValue(previewFixture);
    const user = userEvent.setup();

    const { container } = render(<DictationImportPanel onSaved={() => undefined} onClose={() => undefined} />);
    await user.type(screen.getByLabelText('URL YouTube'), 'https://youtu.be/iG9CE55wbtY');
    await user.click(screen.getByRole('button', { name: 'Lấy thông tin video' }));
    await screen.findByText('Fixture talk');

    const iframe = container.querySelector('.youtube-import-preview iframe') as HTMLIFrameElement | null;
    expect(iframe).not.toBeNull();
    const contentWindow = iframe?.contentWindow as Window | null;
    const postMessageSpy = contentWindow
      ? vi.spyOn(contentWindow, 'postMessage').mockImplementation(() => undefined)
      : null;

    await user.click(screen.getByRole('button', { name: 'Xem segment 3' }));

    const commands = (postMessageSpy?.mock.calls ?? [])
      .map(([payload]) => {
        try { return JSON.parse(String(payload)); } catch { return null; }
      })
      .filter((message) => message?.event === 'command');
    expect(commands).toEqual(expect.arrayContaining([
      expect.objectContaining({ func: 'seekTo', args: [8, true] }),
      expect.objectContaining({ func: 'playVideo' }),
    ]));
  });

  it('keeps the manually pasted VTT lesson marked as a YouTube import', async () => {
    const onSaved = vi.fn();
    const user = userEvent.setup();

    render(<DictationImportPanel onSaved={onSaved} onClose={() => undefined} />);
    await user.click(screen.getByRole('button', { name: 'Nhập transcript thủ công' }));
    await user.type(screen.getByLabelText('Tên bài'), 'Manual fixture');
    await user.type(screen.getByLabelText('URL video YouTube'), 'https://youtu.be/iG9CE55wbtY');
    await user.selectOptions(screen.getByLabelText('Định dạng'), 'vtt');
    await user.type(screen.getByLabelText('Transcript'), `WEBVTT\n\n00:00:01.000 --> 00:00:04.000\nWelcome to the fixture talk.`);
    await user.click(screen.getByRole('button', { name: 'Lưu bài nghe' }));

    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({
      source: 'youtube-import',
      title: 'Manual fixture',
      youtubeId: 'iG9CE55wbtY',
      segments: [{ id: 'segment-1', startSeconds: 1, endSeconds: 4, text: 'Welcome to the fixture talk.' }],
    }));
  });
});
