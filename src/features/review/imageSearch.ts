import { apiUrl } from '../../domain/apiBase';

export type ImageResult = { url: string; sourceUrl: string; title: string; width?: number; height?: number };

export function imageSearchResults(payload: unknown): ImageResult[] {
  const images = (payload as { results?: Array<Record<string, unknown>> })?.results ?? [];
  return images.flatMap((image) => {
    const urls = image.urls as { regular?: unknown } | undefined;
    const links = image.links as { html?: unknown } | undefined;
    const url = typeof urls?.regular === 'string' ? urls.regular : '';
    if (!url.startsWith('https://')) return [];
    return [{
      url,
      sourceUrl: typeof links?.html === 'string' ? links.html : '',
      title: typeof image.alt_description === 'string' ? image.alt_description : 'Ảnh minh hoạ',
      width: typeof image.width === 'number' ? image.width : undefined,
      height: typeof image.height === 'number' ? image.height : undefined,
    }];
  });
}

export async function searchWebImages(query: string): Promise<ImageResult[]> {
  const response = await fetch(apiUrl(`/api/image-search?q=${encodeURIComponent(query)}`));
  if (!response.ok) throw new Error('Không thể tìm ảnh lúc này.');
  return imageSearchResults(await response.json());
}
