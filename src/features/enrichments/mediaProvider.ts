export type VisualMedia = { url: string; alt: string; provider: 'manual' | 'unsplash' | 'tenor' };
export function validateVisualMedia(media: VisualMedia) { try { const url = new URL(media.url); return ['https:', 'http:'].includes(url.protocol) && media.alt.trim().length > 0; } catch { return false; } }
export function providerSearchUrl(provider: 'unsplash' | 'tenor', term: string) { return provider === 'unsplash' ? `https://unsplash.com/s/photos/${encodeURIComponent(term)}` : `https://tenor.com/search/${encodeURIComponent(term)}-gifs`; }
