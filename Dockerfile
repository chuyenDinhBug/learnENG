FROM node:22-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    ffmpeg \
    python3 \
    unzip \
  && rm -rf /var/lib/apt/lists/*

# Install yt-dlp latest binary
RUN curl -fsSL https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux \
      -o /usr/local/bin/yt-dlp \
  && chmod a+rx /usr/local/bin/yt-dlp

# Install Deno (required by newer yt-dlp builds for YouTube extraction)
RUN curl -fsSL https://deno.land/install.sh | DENO_INSTALL=/usr/local sh \
  && rm -rf /root/.cache

WORKDIR /app

COPY server.mjs ./server.mjs
COPY scripts/youtube-import-service.mjs ./scripts/youtube-import-service.mjs
COPY scripts/build-dictation-library.mjs ./scripts/build-dictation-library.mjs

ENV PORT=3001
ENV NODE_ENV=production

EXPOSE 3001

CMD ["node", "server.mjs"]
