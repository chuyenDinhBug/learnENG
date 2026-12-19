export function youtubeSegmentUrl(videoId: string, startSeconds: number, _endSeconds: number, refreshKey: number): string {
  const params = new URLSearchParams({
    autoplay: '0', start: String(Math.floor(startSeconds)), enablejsapi: '1',
    rel: '0', modestbranding: '1', playsinline: '1', cc_load_policy: '0',
    cache: String(refreshKey),
  });
  if (typeof window !== 'undefined' && /^https?:/.test(window.location.origin))
    params.set('origin', window.location.origin);
  return `https://www.youtube-nocookie.com/embed/${videoId}?${params}`;
}
