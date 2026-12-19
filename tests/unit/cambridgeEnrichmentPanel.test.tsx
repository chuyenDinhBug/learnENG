import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CambridgeEnrichmentPanel } from '../../src/features/enrichments/CambridgeEnrichmentPanel';
import { MISSING_VI_PLACEHOLDER } from '../../src/domain/cambridgeEnrichment';

vi.mock('../../src/features/enrichments/cambridgeRepository', () => ({
  saveCambridgeEnrichment: vi.fn().mockResolvedValue(undefined),
}));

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

const gd2Records = (overrides: Array<Record<string, unknown>> = []) => [
  {
    id: 'oxford-efficient',
    lemma: 'efficient',
    cefr: 'B2',
    cambridge: {
      ipa: { uk: '/ɪˈfɪʃ.ənt/', us: '/iːˈfɪʃ.ənt/' },
      entries: [{ id: 1, pos: 'adjective', cefr: 'B1', def: 'working quickly and effectively', examples: ['The system is efficient.'] }],
    },
  },
  ...overrides,
];

function jsonResponse(body: unknown, ok = true): Response {
  return { ok, json: async () => body } as unknown as Response;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('CambridgeEnrichmentPanel', () => {
  it('generates a GD2 prompt from crawled Cambridge records', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(gd2Records())));
    const words = [word('oxford-efficient', 'efficient')];
    render(
      <CambridgeEnrichmentPanel
        allWords={words}
        onRefresh={async () => undefined}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Tạo prompt dịch' }));
    const prompt = screen.getByLabelText('Prompt dịch (GD2)') as HTMLTextAreaElement;
    expect(prompt.value).toContain('efficient');
    expect(prompt.value).toContain('working quickly and effectively');
    expect(prompt.value).toContain('"vi"');
  });

  it('shows a report when crawled data cannot be loaded', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(null, false)));
    render(
      <CambridgeEnrichmentPanel
        allWords={[]}
        onRefresh={async () => undefined}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Tạo prompt dịch' }));
    expect(await screen.findByText(/Không đọc được dữ liệu crawl Cambridge/)).toBeInTheDocument();
  });

  it('shows an error when pasted JSON is invalid', async () => {
    const words = [word('oxford-efficient', 'efficient')];
    render(
      <CambridgeEnrichmentPanel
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
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(gd2Records())));
    render(
      <CambridgeEnrichmentPanel
        allWords={[word('oxford-efficient', 'efficient')]}
        onRefresh={async () => undefined}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Tạo prompt dịch' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Copy prompt' }));
    expect(await screen.findByText('Đã sao chép prompt vào clipboard.')).toBeInTheDocument();
  });

  it('defaults to an empty batch meaning all words', () => {
    render(
      <CambridgeEnrichmentPanel
        allWords={[]}
        onRefresh={async () => undefined}
      />,
    );
    const input = screen.getByLabelText('Số từ mỗi batch (trống = tất cả)') as HTMLInputElement;
    expect(input.value).toBe('');
  });

  it('applies the batch limit to the generated prompt', async () => {
    const records = Array.from({ length: 25 }, (_, index) => ({
      id: `w-${index}`,
      lemma: `word${index}`,
      cefr: 'B2',
      cambridge: { entries: [{ id: 1, cefr: 'B2', def: `definition ${index}`, examples: [] }] },
    }));
    const words = records.map(record => word(record.id, record.lemma));
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(records)));
    render(
      <CambridgeEnrichmentPanel
        allWords={words}
        onRefresh={async () => undefined}
      />,
    );
    const input = screen.getByLabelText('Số từ mỗi batch (trống = tất cả)') as HTMLInputElement;
    await userEvent.type(input, '10');
    await userEvent.click(screen.getByRole('button', { name: 'Tạo prompt dịch' }));
    const prompt = screen.getByLabelText('Prompt dịch (GD2)') as HTMLTextAreaElement;
    expect(prompt.value).toContain('word0');
    expect(prompt.value).not.toContain('word24');
  });

  it('excludes words that already have full meaning and examples from the prompt', async () => {
    const words = [
      word('oxford-efficient', 'efficient', {
        vi: 'hiệu quả',
        example: 'The system is efficient.',
        exampleVi: 'Hệ thống hoạt động hiệu quả.',
        examples: [{ en: 'The system is efficient.', vi: 'Hệ thống hoạt động hiệu quả.' }],
      }),
    ];
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(gd2Records())));
    render(
      <CambridgeEnrichmentPanel
        allWords={words}
        onRefresh={async () => undefined}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Tạo prompt dịch' }));
    expect(await screen.findByText((content) => content.includes('đã dịch đầy đủ'))).toBeInTheDocument();
    expect(screen.queryByLabelText('Prompt dịch (GD2)')).not.toBeInTheDocument();
  });

  it('keeps words that have a meaning but still miss translated examples in the prompt', async () => {
    const words = [word('oxford-efficient', 'efficient', { vi: 'hiệu quả' })];
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(gd2Records())));
    render(
      <CambridgeEnrichmentPanel
        allWords={words}
        onRefresh={async () => undefined}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Tạo prompt dịch' }));
    const prompt = await screen.findByLabelText('Prompt dịch (GD2)') as HTMLTextAreaElement;
    expect(prompt.value).toContain('efficient');
  });

  it('imports translated data directly from a JSON file', async () => {
    const words = [word('oxford-efficient', 'efficient')];
    render(
      <CambridgeEnrichmentPanel
        allWords={words}
        onRefresh={async () => undefined}
      />,
    );
    const file = new File(
      [
        JSON.stringify([
          {
            id: 'oxford-efficient',
            lemma: 'efficient',
            senses: [
              {
                id: 1,
                cefr: 'B2',
                senseEn: 'working quickly and effectively',
                vi: 'hiệu quả',
                examples: [{ en: 'The system is efficient.', vi: 'Hệ thống hoạt động hiệu quả.' }],
              },
            ],
          },
        ]),
      ],
      'gd2.json',
      { type: 'application/json' },
    );
    const input = screen.getByLabelText('Tải file JSON') as HTMLInputElement;
    await userEvent.upload(input, file);
    expect(await screen.findByText((content) => content.includes('Đã import'))).toBeInTheDocument();
    expect((screen.getByLabelText('JSON kết quả') as HTMLTextAreaElement).value).toBe('');
  });

  it('keeps the batch field empty when cleared instead of snapping back to a default', async () => {
    render(
      <CambridgeEnrichmentPanel
        allWords={[]}
        onRefresh={async () => undefined}
      />,
    );
    const input = screen.getByLabelText('Số từ mỗi batch (trống = tất cả)') as HTMLInputElement;
    await userEvent.clear(input);
    expect(input.value).toBe('');
  });
});