import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CambridgeEnrichmentPanel } from '../../src/features/enrichments/CambridgeEnrichmentPanel';
import { MISSING_VI_PLACEHOLDER } from '../../src/domain/cambridgeEnrichment';

const word = (id: string, lemma: string, overrides: Record<string, unknown> = {}) => ({
  id,
  lemma,
  cefr: 'B2',
  pos: 'verb',
  vi: MISSING_VI_PLACEHOLDER,
  uk: '—',
  us: '—',
  example: 'Nội dung học đang được bổ sung.',
  exampleVi: '',
  ...overrides,
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('CambridgeEnrichmentPanel', () => {
  it('generates a prompt that lists only pending words', async () => {
    const words = [
      word('oxford-3000.0067', 'abandon'),
      word('oxford-3000.0068', 'accept', { vi: 'chấp nhận', example: 'a', exampleVi: 'b' }),
    ];
    render(
      <CambridgeEnrichmentPanel
        candidates={words}
        allWords={words}
        onRefresh={async () => undefined}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Tạo prompt' }));
    const prompt = screen.getByLabelText('Prompt') as HTMLTextAreaElement;
    expect(prompt.value).toContain('abandon');
    expect(prompt.value).not.toContain('accept');
  });

  it('shows an error when pasted JSON is invalid', async () => {
    const words = [word('oxford-3000.0067', 'abandon')];
    render(
      <CambridgeEnrichmentPanel
        candidates={words}
        allWords={words}
        onRefresh={async () => undefined}
      />,
    );
    const json = screen.getByLabelText('JSON kết quả');
    await userEvent.click(json);
    await userEvent.paste('{broken json');
    await userEvent.click(screen.getByRole('button', { name: 'Import' }));
    expect(await screen.findByText('JSON không hợp lệ')).toBeInTheDocument();
  });

  it('confirms when the prompt has been copied to the clipboard', async () => {
    vi.stubGlobal('navigator', {
      ...globalThis.navigator,
      clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
    const words = [word('oxford-3000.0067', 'abandon')];
    render(
      <CambridgeEnrichmentPanel
        candidates={words}
        allWords={words}
        onRefresh={async () => undefined}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Tạo prompt' }));
    await userEvent.click(screen.getByRole('button', { name: 'Copy prompt' }));
    expect(await screen.findByText('Đã sao chép prompt vào clipboard.')).toBeInTheDocument();
  });
});