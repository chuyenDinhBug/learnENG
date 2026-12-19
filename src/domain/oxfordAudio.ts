export type OxfordAudioUrls = { uk?: string; us?: string };

export function extractOxfordAudioUrls(html: string): OxfordAudioUrls {
  const urls = [...html.matchAll(/data-src-mp3="(https:\/\/www\.oxfordlearnersdictionaries\.com\/media\/english\/(?:uk|us)_pron\/[^"]+\.mp3)"/g)].map((match) => match[1]);
  return {
    uk: urls.find((url) => url.includes('/uk_pron/')),
    us: urls.find((url) => url.includes('/us_pron/')),
  };
}
