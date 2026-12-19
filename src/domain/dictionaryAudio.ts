export function dictionaryAudioUrl(lemma: string, locale: 'en-GB' | 'en-US') {
  const normalized = lemma.trim().toLowerCase();
  if (!/^[a-z]+$/.test(normalized)) return undefined;
  const accent = locale === 'en-GB' ? 'gb' : 'us';
  return `https://ssl.gstatic.com/dictionary/static/sounds/oxford/${normalized}--_${accent}_1.mp3`;
}
