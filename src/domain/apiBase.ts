const rawBase = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, '');

export function apiUrl(path: string): string {
  if (!rawBase) return path;
  return `${rawBase}${path.startsWith('/') ? path : `/${path}`}`;
}
