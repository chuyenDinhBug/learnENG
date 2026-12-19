import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { youtubeImportPlugin } from './scripts/youtube-import-vite-plugin.mjs';
import { cambridgeCrawlPlugin } from './scripts/cambridge-crawl-vite-plugin.mjs';
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const imageSearchProxy = {
    name: 'unsplash-image-search',
    configureServer(server: { middlewares: { use: (path: string, handler: (request: { method?: string; url?: string }, response: { statusCode: number; setHeader: (name: string, value: string) => void; end: (body?: string) => void }) => Promise<void>) => void } }) {
      server.middlewares.use('/api/image-search', async (request, response) => {
        if (request.method !== 'GET') { response.statusCode = 405; response.end(); return; }
        const query = new URL(request.url ?? '', 'http://localhost').searchParams.get('q')?.trim();
        if (!query || !env.UNSPLASH_ACCESS_KEY) { response.statusCode = 400; response.end(JSON.stringify({ error: 'Thiếu từ khoá hoặc Unsplash Access Key.' })); return; }
        try {
          const upstream = await fetch(`https://api.unsplash.com/search/photos?query=${encodeURIComponent(query)}&page=1&per_page=24&content_filter=high`, { headers: { Authorization: `Client-ID ${env.UNSPLASH_ACCESS_KEY}`, 'Accept-Version': 'v1' } });
          const body = await upstream.text();
          response.statusCode = upstream.status;
          response.setHeader('Content-Type', 'application/json');
          response.end(body);
        } catch { response.statusCode = 502; response.end(JSON.stringify({ error: 'Image search unavailable.' })); }
      });
    },
  };
  return {
    plugins: [react(), imageSearchProxy, youtubeImportPlugin(), cambridgeCrawlPlugin(), VitePWA({ registerType: 'prompt', manifest: { name: 'Vocab Study Zone', short_name: 'Vocab', theme_color: '#d87b22', background_color: '#f7f5ef', display: 'standalone' }, workbox: { navigateFallback: '/index.html', globPatterns: ['**/*.{js,css,html,json,svg,png}'], runtimeCaching: [{ urlPattern: ({ url }) => url.pathname.startsWith('/data/') && url.pathname.endsWith('.json'), handler: 'StaleWhileRevalidate', options: { cacheName: 'study-data' } }] } })],
    test: { environment: 'jsdom', setupFiles: ['./src/test/setup.ts'] },
  };
});
