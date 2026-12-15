import fs from 'fs';
import os from 'os';
import path from 'path';
import { prepareWithYtDlpProgress, isYtDlpAvailable } from '@/lib/downloaders/ytdlp';
import { downloadMedia } from '@/lib/downloaders';
import { isValidUrl, detectPlatform, normalizeUrl } from '@/lib/utils';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export async function POST(request) {
    let body;
    try {
        body = await request.json();
    } catch {
        return new Response(JSON.stringify({ type: 'error', error: 'Invalid request payload.' }) + '\n', {
            status: 400,
            headers: { 'Content-Type': 'application/x-ndjson' },
        });
    }

    const rawUrl = body?.url;
    const format = body?.format === 'mp3' ? 'mp3' : 'mp4';
    const quality = ['1080', '720', '480'].includes(String(body?.quality)) ? String(body.quality) : '1080';
    const url = normalizeUrl(rawUrl || '');

    if (!url || !isValidUrl(url)) {
        return new Response(JSON.stringify({ type: 'error', error: 'Please paste a valid video or audio URL.' }) + '\n', {
            status: 400,
            headers: { 'Content-Type': 'application/x-ndjson' },
        });
    }

    const platform = detectPlatform(url);
    if (!platform) {
        return new Response(
            JSON.stringify({
                type: 'error',
                error: 'Unsupported platform. Supported: YouTube, TikTok, Instagram, Facebook, Pinterest, X/Twitter, Reddit, Vimeo, SoundCloud.',
            }) + '\n',
            { status: 400, headers: { 'Content-Type': 'application/x-ndjson' } }
        );
    }

    const encoder = new TextEncoder();

    const stream = new ReadableStream({
        async start(controller) {
            const send = (obj) => {
                try {
                    controller.enqueue(encoder.encode(JSON.stringify(obj) + '\n'));
                } catch (_) {}
            };

            try {
                // On serverless hosts without Python/yt-dlp (e.g. Vercel), tell the client to stream directly
                // from POST /api/download so there is zero /tmp cross-container mismatch and zero Python error!
                if (!isYtDlpAvailable()) {
                    send({ type: 'direct', platform });
                    return;
                }

                let meta;
                try {
                    meta = await prepareWithYtDlpProgress(url, format, quality, platform, (evt) => {
                        send(evt);
                    });
                } catch (primaryErr) {
                    // Fallback to platform-specific extractor while still streaming live byte progress!
                    send({
                        type: 'progress',
                        percent: 12,
                        phase: `Switching to ${platform} direct extractor…`,
                    });

                    const fallback = await downloadMedia(url, format, quality);
                    const jobId = `dl_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
                    const tempDir = path.join(os.tmpdir(), 'sixseven_dl');
                    if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });

                    const ext = path.extname(fallback.filename || '') || (format === 'mp3' ? '.mp3' : '.mp4');
                    const actualFile = path.join(tempDir, `${jobId}${ext}`);
                    const out = fs.createWriteStream(actualFile);
                    let loaded = 0;
                    const total = fallback.size || 0;
                    let lastSent = 0;

                    await new Promise((resolve, reject) => {
                        fallback.stream.on('data', (chunk) => {
                            loaded += chunk.length;
                            const now = Date.now();
                            if (now - lastSent > 120) {
                                lastSent = now;
                                const pct = total > 0 ? Math.min(86, Math.round(12 + (loaded / total) * 74)) : 55;
                                send({
                                    type: 'progress',
                                    percent: pct,
                                    loadedBytes: loaded,
                                    totalBytes: total,
                                    phase: 'Fetching media stream…',
                                });
                            }
                        });
                        fallback.stream.pipe(out);
                        out.on('finish', resolve);
                        out.on('error', reject);
                        fallback.stream.on('error', reject);
                    });

                    const stat = fs.statSync(actualFile);
                    meta = {
                        jobId,
                        actualFile,
                        filename: fallback.filename || `${platform}_${Date.now()}${ext}`,
                        mimeType: fallback.mimeType || (format === 'mp3' ? 'audio/mpeg' : 'video/mp4'),
                        size: stat.size,
                        createdAt: Date.now(),
                    };
                    fs.writeFileSync(path.join(tempDir, `${jobId}.meta.json`), JSON.stringify(meta), 'utf8');
                }

                send({
                    type: 'ready',
                    percent: 88,
                    jobId: meta.jobId,
                    filename: meta.filename,
                    mimeType: meta.mimeType,
                    size: meta.size,
                });
            } catch (err) {
                const msg = err?.message || 'Failed to download media.';
                send({ type: 'error', error: msg });
            } finally {
                try {
                    controller.close();
                } catch (_) {}
            }
        },
    });

    return new Response(stream, {
        status: 200,
        headers: {
            'Content-Type': 'application/x-ndjson; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            'X-Accel-Buffering': 'no',
        },
    });
}
