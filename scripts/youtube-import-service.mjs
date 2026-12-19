import { execFile as execFileCallback } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import {
  segmentManualCueVtt,
  segmentPunctuatedWordVtt,
  segmentWordTimedVtt,
} from './build-dictation-library.mjs';

const execFile = promisify(execFileCallback);
const importTimeoutMs = 45_000;

export class YoutubeImportError extends Error {
  constructor(code, publicMessage) {
    super(publicMessage);
    this.code = code;
  }
}

export function parseYoutubeUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new YoutubeImportError('INVALID_URL', 'Hãy dán một URL video YouTube hợp lệ.');
  }
  const host = url.hostname.replace(/^www\./, '');
  const videoId = host === 'youtu.be'
    ? url.pathname.slice(1).split('/')[0]
    : url.searchParams.get('v') ?? url.pathname.match(/^\/(?:embed|shorts)\/([\w-]{11})/)?.[1];
  if (!['youtube.com', 'youtube-nocookie.com', 'youtu.be'].includes(host) || !/^[\w-]{11}$/.test(videoId ?? ''))
    throw new YoutubeImportError('INVALID_URL', 'Hãy dán một URL video YouTube hợp lệ.');
  return { videoId, canonicalUrl: `https://www.youtube.com/watch?v=${videoId}` };
}

function selectEnglishTrack(captions, kind) {
    for (const language of Object.keys(captions ?? {}).filter((key) => key === 'en')) {
      const caption = captions[language]?.find((item) => item.ext === 'vtt');
      if (caption) return { ...caption, kind, language };
    }
    for (const language of Object.keys(captions ?? {}).filter((key) => /^en-/i.test(key)).sort()) {
      const caption = captions[language]?.find((item) => item.ext === 'vtt');
      if (caption) return { ...caption, kind, language };
    }
  return undefined;
}

export function selectEnglishCaption(metadata) {
  return selectEnglishTrack(metadata?.subtitles, 'manual')
    ?? selectEnglishTrack(metadata?.automatic_captions, 'automatic');
}

const importError = (code, publicMessage) => new YoutubeImportError(code, publicMessage);

const isHttpUrl = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
};

async function runYtDlp(canonicalUrl, executeFile = execFile) {
  const { stdout } = await executeFile(
    process.env.YT_DLP_PATH || 'yt-dlp',
    ['--dump-single-json', '--skip-download', '--no-playlist', '--no-warnings', '--', canonicalUrl],
    { timeout: importTimeoutMs, maxBuffer: 2 * 1024 * 1024 },
  );
  return stdout;
}

const createTempDirectory = () => mkdtemp(join(tmpdir(), 'vocab-youtube-import-'));
const removeTempDirectory = (directory) => rm(directory, { recursive: true, force: true });

async function fetchText(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), importTimeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`Caption request failed with ${response.status}.`);
    return await response.text();
  } finally {
    clearTimeout(timeout);
  }
}

const isSpeech = (text) =>
  text
    .replace(/[\[(][^\])]+[\])]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '')
    .length > 0;

// [Music], [Applause] and music notes are annotations, never speech; drop them from segments that also contain real words.
const stripCues = (text) => text.replace(/\[[^\]]*\]/g, ' ').replace(/[♪♫]+/g, ' ').replace(/\s+/g, ' ').trim();

// YouTube reports the duration in whole seconds and caption tracks often run past the real end of the video, so the last
// segments can sit outside it. Keep what can actually be played: cut a segment that overruns and drop one that starts
// at (or too close to) the end, instead of rejecting the whole import.
const MIN_SEGMENT_SECONDS = 0.3;
export function clampSegmentsToDuration(segments, durationSeconds) {
  const kept = [];
  for (const segment of segments) {
    if (segment.endSeconds <= durationSeconds) {
      kept.push(segment);
      continue;
    }
    if (durationSeconds - segment.startSeconds < MIN_SEGMENT_SECONDS) continue;
    kept.push({ ...segment, endSeconds: durationSeconds });
  }
  return kept;
}

function normalizeSegments(rawSegments) {
  const segments = rawSegments
    .filter((segment) => typeof segment?.text === 'string' && isSpeech(segment.text))
    .map((segment, index) => ({
      id: `segment-${index + 1}`,
      startSeconds: Number(Number(segment.startSeconds).toFixed(6)),
      endSeconds: Number(Number(segment.endSeconds).toFixed(6)),
      text: stripCues(segment.text) || segment.text.trim(),
    }));

  if (!segments.length) throw importError('INVALID_CAPTIONS', 'Phụ đề tiếng Anh không có câu nói hợp lệ.');
  let previousEnd = -1;
  for (const segment of segments) {
    if (
      !Number.isFinite(segment.startSeconds) ||
      !Number.isFinite(segment.endSeconds) ||
      segment.startSeconds < 0 ||
      segment.endSeconds <= segment.startSeconds ||
      segment.startSeconds < previousEnd
    )
      throw importError('INVALID_CAPTIONS', 'Phụ đề tiếng Anh có mốc thời gian không hợp lệ.');
    previousEnd = segment.endSeconds;
  }
  return segments;
}

function parseMetadata(value) {
  try {
    const metadata = JSON.parse(value);
    if (!metadata || typeof metadata !== 'object') throw new Error('Metadata is not an object.');
    return metadata;
  } catch {
    throw importError('INVALID_METADATA', 'Không thể đọc thông tin video YouTube.');
  }
}

function mapProcessError(error) {
  if (error instanceof YoutubeImportError) return error;
  if (error?.code === 'ENOENT')
    return importError('YT_DLP_MISSING', 'Không tìm thấy yt-dlp. Hãy cài đặt yt-dlp để nhập video.');
  if (error?.code === 'ETIMEDOUT' || error?.killed || error?.name === 'AbortError')
    return importError('IMPORT_TIMEOUT', 'Nhập video mất quá lâu. Vui lòng thử lại.');
  return importError('IMPORT_FAILED', 'Không thể nhập video YouTube này.');
}

export async function importYoutubeUrl(value, dependencies = {}) {
  const { videoId, canonicalUrl } = parseYoutubeUrl(value);
  const execute = dependencies.runYtDlp ?? ((url) => runYtDlp(url, dependencies.execFile));
  const retrieveText = dependencies.fetchText ?? fetchText;
  let metadata;
  try {
    metadata = parseMetadata(await execute(canonicalUrl));
  } catch (error) {
    throw mapProcessError(error);
  }

  const durationSeconds = Number(metadata.duration);
  if (!Number.isFinite(durationSeconds) || durationSeconds < 0)
    throw importError('INVALID_METADATA', 'Video YouTube không có thời lượng hợp lệ.');
  if (durationSeconds > 3600)
    throw importError('VIDEO_TOO_LONG', 'Video dài quá 60 phút; hãy chọn video ngắn hơn.');

  const caption = selectEnglishCaption(metadata);
  if (!caption || !isHttpUrl(caption.url))
    throw importError('NO_ENGLISH_CAPTIONS', 'Video này không có phụ đề tiếng Anh dạng WebVTT.');

  const createDirectory = dependencies.createTempDirectory ?? createTempDirectory;
  const removeDirectory = dependencies.removeTempDirectory ?? removeTempDirectory;
  let requestDirectory;
  try {
    requestDirectory = await createDirectory();
  } catch {
    throw importError('IMPORT_FAILED', 'Không thể nhập video YouTube này.');
  }
  let operationError;
  try {
    let captionText;
    try {
      captionText = await retrieveText(caption.url);
    } catch (error) {
      throw mapProcessError(error);
    }
    if (typeof captionText !== 'string')
      throw importError('INVALID_CAPTIONS', 'Không thể đọc phụ đề tiếng Anh của video.');

    const captionFile = join(requestDirectory, 'caption.vtt');
    await writeFile(captionFile, captionText, 'utf8');
    const vtt = await readFile(captionFile, 'utf8');
    let rawSegments;
    if (caption.kind === 'manual') {
      rawSegments = segmentManualCueVtt(vtt);
      const automaticCaption = selectEnglishTrack(metadata.automatic_captions, 'automatic');
      if (
        automaticCaption &&
        automaticCaption.url !== caption.url &&
        isHttpUrl(automaticCaption.url)
      ) {
        try {
          const automaticVtt = await retrieveText(automaticCaption.url);
          if (!/<\d{2}:\d{2}:\d{2}[.,]\d{3}>/.test(automaticVtt))
            throw new Error('Automatic captions do not contain word timings.');
          const manualText = rawSegments.map((segment) => segment.text).join(' ');
          rawSegments = segmentPunctuatedWordVtt(automaticVtt, manualText);
        } catch {
          // The manual cue timestamps are the safe fallback when tracks differ.
        }
      }
    } else {
      rawSegments = segmentWordTimedVtt(vtt);
    }
    const segments = clampSegmentsToDuration(normalizeSegments(rawSegments), durationSeconds);
    if (!segments.length) throw importError('INVALID_CAPTIONS', 'Phụ đề tiếng Anh nằm ngoài thời lượng video.');
    const title = typeof metadata.title === 'string' && metadata.title.trim()
      ? metadata.title.trim()
      : 'Bài nghe YouTube';
    const speaker = typeof metadata.channel === 'string' && metadata.channel.trim()
      ? metadata.channel.trim()
      : typeof metadata.uploader === 'string' && metadata.uploader.trim()
        ? metadata.uploader.trim()
        : undefined;
    const thumbnail = isHttpUrl(metadata.thumbnail)
      ? metadata.thumbnail
      : `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

    return {
      lesson: {
        id: `youtube-${videoId}`,
        source: 'youtube-import',
        title,
        ...(speaker ? { speaker } : {}),
        level: 'Tự chọn',
        youtubeId: videoId,
        sourceUrl: canonicalUrl,
        segments,
      },
      durationSeconds,
      thumbnail,
      caption: { kind: caption.kind, language: caption.language },
    };
  } catch (error) {
    operationError = error;
    if (error instanceof YoutubeImportError) throw error;
    throw mapProcessError(error);
  } finally {
    try {
      await removeDirectory(requestDirectory);
    } catch {
      if (!operationError)
        throw importError('IMPORT_FAILED', 'Không thể nhập video YouTube này.');
    }
  }
}
