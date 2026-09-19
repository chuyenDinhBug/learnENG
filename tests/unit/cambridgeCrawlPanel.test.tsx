import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CambridgeCrawlPanel } from '../../src/features/enrichments/CambridgeCrawlPanel';

const mocks = vi.hoisted(() => ({
  status: vi.fn(),
  start: vi.fn(),
  pause: vi.fn(),
  resume: vi.fn(),
  stop: vi.fn(),
  prompt: vi.fn(),
}));

vi.mock('../../src/features/enrichments/cambridgeCrawlClient', async () => ({
  fetchCrawlStatus: mocks.status,
  startCrawl: mocks.start,
  pauseCrawl: mocks.pause,
  resumeCrawl: mocks.resume,
  stopCrawl: mocks.stop,
  fetchGd2Prompt: mocks.prompt,
  CrawlClientError: class CrawlClientError extends Error {},
}));

const idleStatus = { phase: 'idle', options: {}, counters: { done: 0, failed: 0 }, log: [], queue: 100, catalogueTotal: 3002, pendingByLevel: { B2: 40, B1: 30, A2: 20, A1: 10 } };

describe('CambridgeCrawlPanel', () => {
  afterEach(() => { cleanup(); vi.clearAllMocks(); });

  it('shows queue stats per level and a start button when idle', async () => {
    mocks.status.mockResolvedValue(idleStatus);
    render(<CambridgeCrawlPanel />);
    await waitFor(() => expect(screen.getByText(/B2/)).toBeTruthy());
    expect(screen.getByText('40')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Bắt đầu crawl/i })).toBeTruthy();
  });

  it('starts a crawl with the selected options', async () => {
    mocks.status.mockResolvedValue(idleStatus);
    mocks.start.mockResolvedValue({ ...idleStatus, phase: 'running' });
    render(<CambridgeCrawlPanel />);
    fireEvent.click(await screen.findByRole('button', { name: /Bắt đầu crawl/i }));
    expect(mocks.start).toHaveBeenCalled();
  });

  it('renders pause/resume/stop while running', async () => {
    mocks.status.mockResolvedValue({ ...idleStatus, phase: 'running' });
    render(<CambridgeCrawlPanel />);
    expect(await screen.findByRole('button', { name: /Tạm dừng/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Dừng hẳn/i })).toBeTruthy();
  });

it('generates and shows the GD2 prompt', async () => {
    mocks.status.mockResolvedValue(idleStatus);
    mocks.prompt.mockResolvedValue('GD2 PROMPT TEXT');
    render(<CambridgeCrawlPanel />);
    fireEvent.click(await screen.findByRole('button', { name: /Tạo prompt dịch/i }));
    expect(await screen.findByText('GD2 PROMPT TEXT')).toBeTruthy();
  });

  it('shows a stopping notice and no dead controls after requesting a full stop', async () => {
    mocks.status.mockResolvedValue({ ...idleStatus, phase: 'running' });
    mocks.stop.mockResolvedValue({ ...idleStatus, phase: 'stopping' });
    render(<CambridgeCrawlPanel />);
    fireEvent.click(await screen.findByRole('button', { name: /Dừng hẳn/i }));
    expect(mocks.stop).toHaveBeenCalled();
    expect(await screen.findByText(/đang dừng hẳn/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Bắt đầu crawl/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Tạm dừng/i })).toBeNull();
    expect(screen.getByRole('button', { name: /Tạo prompt dịch/i })).toBeTruthy();
  });

  it('brings the start button back once the job settles back to idle', async () => {
    mocks.status
      .mockResolvedValueOnce({ ...idleStatus, phase: 'running' })
      .mockResolvedValueOnce({ ...idleStatus, phase: 'stopping' })
      .mockResolvedValue(idleStatus);
    mocks.stop.mockResolvedValue({ ...idleStatus, phase: 'stopping' });
    render(<CambridgeCrawlPanel />);
    fireEvent.click(await screen.findByRole('button', { name: /Dừng hẳn/i }));
    expect(await screen.findByText(/đang dừng hẳn/)).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('button', { name: /Bắt đầu crawl/i })).toBeTruthy(), { timeout: 6000 });
  });

  it('keeps option inputs editable while stopping so the next crawl can be preconfigured', async () => {
    mocks.status.mockResolvedValue({ ...idleStatus, phase: 'stopping' });
    render(<CambridgeCrawlPanel />);
    expect(await screen.findByText(/đang dừng hẳn/)).toBeTruthy();
    expect((screen.getByLabelText(/Giới hạn từ/i) as HTMLInputElement).disabled).toBe(false);
    expect((screen.getByLabelText(/Browser song song/i) as HTMLInputElement).disabled).toBe(false);
    expect((screen.getByLabelText(/Delay/i) as HTMLInputElement).disabled).toBe(false);
    expect(screen.queryByRole('button', { name: /Bắt đầu crawl/i })).toBeNull();
  });
});