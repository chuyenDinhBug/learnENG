import { exampleHeading } from './wordPresentation';

export type CarouselExample = { context: string; sentence: string; vi: string };

export type CarouselWord = {
  pos: string;
  senses?: Array<{ vi: string; cefr: string; examples?: Array<{ en: string; vi: string }> }>;
  examples?: Array<{ en: string; vi: string }>;
  example?: string;
  exampleVi?: string;
};

export function buildCarouselExamples(word: CarouselWord): CarouselExample[] {
  if (word.senses?.length) {
    const items = word.senses.flatMap((sense, index) =>
      (sense.examples ?? []).map(example => ({
        context: `Nghĩa ${index + 1} · ${sense.vi} · ${sense.cefr}`,
        sentence: example.en,
        vi: example.vi,
      })),
    );
    if (items.length) return items;
  }
  if (word.examples?.length) {
    return word.examples.map(example => ({ context: exampleHeading(word), sentence: example.en, vi: example.vi }));
  }
  if (word.example && word.example !== 'Nội dung học đang được bổ sung.') {
    return [{ context: exampleHeading(word), sentence: word.example, vi: word.exampleVi || 'Chưa có bản dịch Việt đã duyệt.' }];
  }
  return [];
}

export function nextExampleIndex(index: number, total: number) {
  return total > 0 ? (index + 1) % total : 0;
}

export function previousExampleIndex(index: number, total: number) {
  return total > 0 ? (index + total - 1) % total : 0;
}
