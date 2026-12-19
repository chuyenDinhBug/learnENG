export function isSafeMediaUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && /\.(avif|gif|jpe?g|png|webp)(?:$|[?#])/i.test(url.pathname + url.search);
  } catch {
    return false;
  }
}
