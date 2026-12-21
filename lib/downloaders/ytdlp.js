import { spawn, spawnSync } from 'child_process';
import path from 'path';
import fs from 'fs';
import os from 'os';

const CANDIDATE_PYTHONS = [
    process.env.YTDLP_PYTHON_BIN,
    'C:\\Python314\\python.exe',
    'C:\\Python313\\python.exe',
    'C:\\Python312\\python.exe',
    'C:\\Python311\\python.exe',
    'python3',
    'python',
].filter(Boolean);

const CANDIDATE_FFMPEGS = [
    process.env.FFMPEG_BIN,
    '/usr/bin/ffmpeg',
    '/usr/local/bin/ffmpeg',
    'C:\\Users\\yemnn\\AppData\\Roaming\\Python\\Python314\\site-packages\\imageio_ffmpeg\\binaries\\ffmpeg-win-x86_64-v7.1.exe',
].filter(Boolean);

let _cachedPythonBin = undefined;
let _cachedYtDlpAvailable = undefined;

function resolvePythonBin() {
    if (_cachedPythonBin !== undefined) return _cachedPythonBin;
    for (const candidate of CANDIDATE_PYTHONS) {
        if (candidate !== 'python' && candidate !== 'python3' && !fs.existsSync(candidate)) {
            continue;
        }
        try {
            const check = spawnSync(candidate, ['-m', 'yt_dlp', '--version'], {
                timeout: 3500,
                windowsHide: true,
                stdio: 'pipe',
            });
            if (!check.error && check.status === 0) {
                _cachedPythonBin = candidate;
                _cachedYtDlpAvailable = true;
                return candidate;
            }
        } catch (_) {}
    }
    _cachedPythonBin = null;
    _cachedYtDlpAvailable = false;
    return null;
}

export function isYtDlpAvailable() {
    if (_cachedYtDlpAvailable === undefined) {
        resolvePythonBin();
    }
    return Boolean(_cachedYtDlpAvailable);
}

function resolveFfmpegBin() {
    for (const candidate of CANDIDATE_FFMPEGS) {
        if (fs.existsSync(candidate)) return candidate;
    }
    // Try discovering imageio_ffmpeg inside user Roaming Python site-packages
    try {
        const pyRoot = path.join(os.homedir(), 'AppData', 'Roaming', 'Python');
        if (fs.existsSync(pyRoot)) {
            for (const pyVer of fs.readdirSync(pyRoot)) {
                const binDir = path.join(pyRoot, pyVer, 'site-packages', 'imageio_ffmpeg', 'binaries');
                if (fs.existsSync(binDir)) {
                    const exe = fs.readdirSync(binDir).find((f) => f.toLowerCase().startsWith('ffmpeg') && f.toLowerCase().endsWith('.exe'));
                    if (exe) return path.join(binDir, exe);
                }
            }
        }
    } catch (_) {}
    return null;
}

const MIME_BY_EXT = {
    '.mp4': 'video/mp4',
    '.mkv': 'video/x-matroska',
    '.webm': 'video/webm',
    '.mov': 'video/quicktime',
    '.mp3': 'audio/mpeg',
    '.m4a': 'audio/mp4',
    '.opus': 'audio/opus',
    '.ogg': 'audio/ogg',
    '.wav': 'audio/wav',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
};

function sanitizeTitle(title, fallback = 'download') {
    if (!title || typeof title !== 'string') return fallback;
    const cleaned = title
        .replace(/[\r\n\t]+/g, ' ')
        .replace(/[/\\?%*:|"<>]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 80);
    return cleaned || fallback;
}

function buildVideoFormatSelector(quality = '1080', platform = '') {
    const maxH = quality === '480' ? 480 : quality === '720' ? 720 : 1080;

    // YouTube has separate DASH H.264/AV1/VP9 video + M4A/Opus audio streams:
    // Prefer H.264 (avc1) + m4a for universal playback across Windows/Mac/iOS/Android.
    if (platform === 'youtube') {
        return (
            `bestvideo[height<=${maxH}][vcodec^=avc1]+bestaudio[ext=m4a]/` +
            `bestvideo[height<=${maxH}][ext=mp4]+bestaudio[ext=m4a]/` +
            `bestvideo[height<=${maxH}]+bestaudio/` +
            `best[height<=${maxH}][ext=mp4]/best[height<=${maxH}]/best`
        );
    }

    // For TikTok, Instagram, Facebook, Pinterest, Twitter, Reddit, Vimeo:
    // Many streams are single-file MP4 or HLS, so keep flexible fallbacks.
    return (
        `bestvideo[height<=${maxH}][ext=mp4]+bestaudio[ext=m4a]/` +
        `bestvideo[height<=${maxH}]+bestaudio/` +
        `best[height<=${maxH}][ext=mp4]/` +
        `best[ext=mp4]/best`
    );
}

function getCookiesArgs(platform) {
    const args = [];
    try {
        if (platform === 'youtube' && process.env.YOUTUBE_COOKIES?.trim()) {
            const p = path.join(os.tmpdir(), 'yt_cookies.txt');
            const raw = process.env.YOUTUBE_COOKIES.trim().replace(/\\n/g, '\n');
            fs.writeFileSync(p, raw, 'utf8');
            args.push('--cookies', p);
        } else if (platform === 'instagram' && process.env.IG_COOKIES?.trim()) {
            const p = path.join(os.tmpdir(), 'ig_cookies.txt');
            const raw = process.env.IG_COOKIES.trim().replace(/\\n/g, '\n');
            fs.writeFileSync(p, raw, 'utf8');
            args.push('--cookies', p);
        } else if (platform === 'instagram' && process.env.IG_SESSIONID?.trim()) {
            args.push('--add-header', `Cookie:sessionid=${process.env.IG_SESSIONID.trim()};`);
        }
    } catch (_) {}

    if (platform === 'youtube') {
        args.push('--extractor-args', 'youtube:player_client=ios,android,web');
    }
    return args;
}

/**
 * Downloads media from any supported platform using yt-dlp and ffmpeg in ONE fast pass.
 * @param {string} url - Target URL
 * @param {'mp4' | 'mp3'} format - Desired format
 * @param {'1080' | '720' | '480'} quality - Max video height for mp4
 * @param {string} platform - Detected platform key
 */
export async function downloadWithYtDlp(url, format = 'mp4', quality = '1080', platform = '') {
    const isAudio = format === 'mp3';
    const pythonBin = resolvePythonBin();
    const ffmpegBin = resolveFfmpegBin();
    const tempId = `dl_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    const tempDir = path.join(os.tmpdir(), 'sixseven_dl');

    if (!fs.existsSync(tempDir)) {
        fs.mkdirSync(tempDir, { recursive: true });
    }

    const outputTemplate = path.join(tempDir, `${tempId}.%(ext)s`);

    const dlArgs = [
        '-m', 'yt_dlp',
        '--no-update',
        '--no-playlist',
        '--no-warnings',
        '--no-check-certificates',
        '--retries', '3',
        '--fragment-retries', '3',
        '--socket-timeout', '20',
        '--user-agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        '--print', 'before_dl:__TITLE__:%(title)s',
        '--print', 'after_move:__FILE__:%(filepath)s',
        '-o', outputTemplate,
    ];

    // Give yt-dlp the running Node.js binary as a JS runtime (fixes YouTube EJS extraction!)
    if (process.execPath && fs.existsSync(process.execPath)) {
        dlArgs.push('--js-runtimes', `node:${process.execPath}`);
    }

    if (ffmpegBin) {
        dlArgs.push('--ffmpeg-location', ffmpegBin);
    }

    dlArgs.push(...getCookiesArgs(platform));

    if (isAudio) {
        dlArgs.push(
            '-f', 'bestaudio/best',
            '-x',
            '--audio-format', 'mp3',
            '--audio-quality', '0'
        );
    } else {
        dlArgs.push(
            '-f', buildVideoFormatSelector(quality, platform),
            '--merge-output-format', 'mp4'
        );
    }

    dlArgs.push(url);

    let extractedTitle = '';
    let reportedFile = '';

    await new Promise((resolve, reject) => {
        const dlProc = spawn(pythonBin, dlArgs, { windowsHide: true });
        let stdout = '';
        let stderr = '';

        const timeout = setTimeout(() => {
            try { dlProc.kill(); } catch (_) {}
            reject(new Error('Download timed out after 110 seconds.'));
        }, 110000);

        dlProc.stdout.on('data', (chunk) => {
            stdout += chunk.toString();
        });

        dlProc.stderr.on('data', (chunk) => {
            stderr += chunk.toString();
        });

        dlProc.on('close', (code) => {
            clearTimeout(timeout);
            for (const line of stdout.split(/\r?\n/)) {
                if (line.startsWith('__TITLE__:')) {
                    extractedTitle = line.slice('__TITLE__:'.length).trim();
                } else if (line.startsWith('__FILE__:')) {
                    reportedFile = line.slice('__FILE__:'.length).trim();
                }
            }

            if (code === 0) {
                resolve();
            } else {
                const errLines = stderr
                    .split(/\r?\n/)
                    .map((l) => l.trim())
                    .filter((l) => l && !l.startsWith('WARNING:'));
                const message = errLines.pop() || `yt-dlp exited with code ${code}`;
                reject(new Error(message.replace(/^ERROR:\s*/i, '')));
            }
        });

        dlProc.on('error', (err) => {
            clearTimeout(timeout);
            reject(err);
        });
    });

    // Locate the downloaded file reliably
    let actualFile = reportedFile && fs.existsSync(reportedFile) ? reportedFile : '';
    const targetExt = isAudio ? '.mp3' : '.mp4';

    if (!actualFile) {
        const expected = path.join(tempDir, `${tempId}${targetExt}`);
        if (fs.existsSync(expected)) {
            actualFile = expected;
        } else {
            const match = fs.readdirSync(tempDir).find((f) => f.startsWith(tempId) && !f.endsWith('.part'));
            if (match) {
                actualFile = path.join(tempDir, match);
            }
        }
    }

    if (!actualFile || !fs.existsSync(actualFile)) {
        throw new Error('Downloaded media file could not be located.');
    }

    const actualExt = path.extname(actualFile).toLowerCase() || targetExt;
    const mimeType = MIME_BY_EXT[actualExt] || (isAudio ? 'audio/mpeg' : 'video/mp4');
    const safeTitle = sanitizeTitle(extractedTitle, `${platform || 'sixseven'}_${Date.now()}`);
    const finalFilename = `${safeTitle}${actualExt}`;
    const stat = fs.statSync(actualFile);

    if (stat.size === 0) {
        fs.unlink(actualFile, () => {});
        throw new Error('Downloaded file was empty.');
    }

    const fileStream = fs.createReadStream(actualFile);

    const cleanup = () => {
        fs.unlink(actualFile, () => {});
    };
    fileStream.on('close', cleanup);
    fileStream.on('error', cleanup);

    return {
        stream: fileStream,
        filename: finalFilename,
        mimeType,
        size: stat.size,
    };
}

/**
 * Clean up old temp files (>15 min) in sixseven_dl directory
 */
export function cleanupOldTempDownloads() {
    try {
        const tempDir = path.join(os.tmpdir(), 'sixseven_dl');
        if (!fs.existsSync(tempDir)) return;
        const cutoff = Date.now() - 15 * 60 * 1000;
        for (const f of fs.readdirSync(tempDir)) {
            const fp = path.join(tempDir, f);
            try {
                const st = fs.statSync(fp);
                if (st.mtimeMs < cutoff) fs.unlinkSync(fp);
            } catch (_) {}
        }
    } catch (_) {}
}

/**
 * Prepare download with real-time progress callbacks (% done, size, speed, ETA)
 * Returns job metadata saved in tempDir for immediate streaming via /api/download/file
 */
export async function prepareWithYtDlpProgress(url, format = 'mp4', quality = '1080', platform = '', onEvent = () => {}) {
    cleanupOldTempDownloads();

    const isAudio = format === 'mp3';
    const pythonBin = resolvePythonBin();
    const ffmpegBin = resolveFfmpegBin();
    const jobId = `dl_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    const tempDir = path.join(os.tmpdir(), 'sixseven_dl');

    if (!fs.existsSync(tempDir)) {
        fs.mkdirSync(tempDir, { recursive: true });
    }

    const outputTemplate = path.join(tempDir, `${jobId}.%(ext)s`);

    const dlArgs = [
        '-m', 'yt_dlp',
        '--progress',
        '--newline',
        '--no-update',
        '--no-playlist',
        '--no-warnings',
        '--no-check-certificates',
        '--retries', '3',
        '--fragment-retries', '3',
        '--socket-timeout', '20',
        '--user-agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        '--print', 'before_dl:__TITLE__:%(title)s',
        '--print', 'after_move:__FILE__:%(filepath)s',
        '-o', outputTemplate,
    ];

    if (process.execPath && fs.existsSync(process.execPath)) {
        dlArgs.push('--js-runtimes', `node:${process.execPath}`);
    }

    if (ffmpegBin) {
        dlArgs.push('--ffmpeg-location', ffmpegBin);
    }

    dlArgs.push(...getCookiesArgs(platform));

    if (isAudio) {
        dlArgs.push('-f', 'bestaudio/best', '-x', '--audio-format', 'mp3', '--audio-quality', '0');
    } else {
        dlArgs.push('-f', buildVideoFormatSelector(quality, platform), '--merge-output-format', 'mp4');
    }

    dlArgs.push(url);

    let extractedTitle = '';
    let reportedFile = '';
    let streamCount = 0;
    let highestPct = 3;

    onEvent({
        type: 'progress',
        percent: 3,
        phase: 'Connecting & resolving streams…',
    });

    const parseUnitToBytes = (numStr, unitStr) => {
        const n = parseFloat(numStr);
        if (!Number.isFinite(n)) return 0;
        const u = (unitStr || '').toUpperCase();
        if (u.startsWith('G')) return Math.round(n * 1024 * 1024 * 1024);
        if (u.startsWith('M')) return Math.round(n * 1024 * 1024);
        if (u.startsWith('K')) return Math.round(n * 1024);
        return Math.round(n);
    };

    await new Promise((resolve, reject) => {
        const dlProc = spawn(pythonBin, dlArgs, { windowsHide: true });
        let stderr = '';
        let lineBuf = '';

        const timeout = setTimeout(() => {
            try { dlProc.kill(); } catch (_) {}
            reject(new Error('Download timed out after 115 seconds.'));
        }, 115000);

        const processLine = (rawLine) => {
            const line = rawLine.trim();
            if (!line) return;

            if (line.startsWith('__TITLE__:')) {
                extractedTitle = line.slice('__TITLE__:'.length).trim();
                onEvent({ type: 'meta', title: extractedTitle });
                return;
            }
            if (line.startsWith('__FILE__:')) {
                reportedFile = line.slice('__FILE__:'.length).trim();
                return;
            }
            if (line.startsWith('[download] Destination:')) {
                streamCount++;
                return;
            }
            if (line.startsWith('[Merger]') || line.startsWith('[ExtractAudio]')) {
                highestPct = Math.max(highestPct, 86);
                onEvent({
                    type: 'progress',
                    percent: highestPct,
                    phase: isAudio ? 'Converting audio to MP3…' : 'Merging HD video & audio…',
                });
                return;
            }

            // Parse: [download]  43.8% of  109.13MiB at  16.42MiB/s ETA 00:03
            // Or:    [download]  43.8% of ~109.13MiB at  16.42MiB/s ETA 00:03
            const m = line.match(
                /\[download\]\s+(\d+(?:\.\d+)?)%\s+of\s+~?\s*(\d+(?:\.\d+)?)([KMGTP]?i?B)(?:\s+at\s+(\S+))?(?:\s+ETA\s+(\S+))?/i
            );
            if (m) {
                const rawPct = parseFloat(m[1]);
                const totalBytes = parseUnitToBytes(m[2], m[3]);
                const loadedBytes = Math.round((rawPct / 100) * totalBytes);
                const speedRaw = m[4] && m[4] !== 'Unknown' ? m[4].replace('iB', 'B') : '';
                const etaRaw = m[5] && m[5] !== 'Unknown' ? m[5] : '';

                // Smooth monotonic percentage mapping across 1 or 2 streams (video + audio -> 5..85%)
                let mapped;
                if (!isAudio && platform === 'youtube') {
                    mapped = streamCount <= 1 ? 5 + rawPct * 0.65 : 70 + rawPct * 0.15;
                } else {
                    mapped = 5 + rawPct * 0.8;
                }
                highestPct = Math.max(highestPct, Math.min(86, Math.round(mapped)));

                onEvent({
                    type: 'progress',
                    percent: highestPct,
                    loadedBytes,
                    totalBytes,
                    speedText: speedRaw,
                    etaText: etaRaw,
                    phase:
                        streamCount > 1
                            ? 'Downloading HD audio track…'
                            : isAudio
                            ? 'Downloading audio stream…'
                            : 'Downloading HD video stream…',
                });
            }
        };

        dlProc.stdout.on('data', (chunk) => {
            lineBuf += chunk.toString();
            const parts = lineBuf.split(/\r?\n|\r/);
            lineBuf = parts.pop() || '';
            for (const p of parts) processLine(p);
        });

        dlProc.stderr.on('data', (chunk) => {
            stderr += chunk.toString();
        });

        dlProc.on('close', (code) => {
            clearTimeout(timeout);
            if (lineBuf) processLine(lineBuf);

            if (code === 0) {
                resolve();
            } else {
                const errLines = stderr
                    .split(/\r?\n/)
                    .map((l) => l.trim())
                    .filter((l) => l && !l.startsWith('WARNING:'));
                const message = errLines.pop() || `yt-dlp exited with code ${code}`;
                reject(new Error(message.replace(/^ERROR:\s*/i, '')));
            }
        });

        dlProc.on('error', (err) => {
            clearTimeout(timeout);
            reject(err);
        });
    });

    let actualFile = reportedFile && fs.existsSync(reportedFile) ? reportedFile : '';
    const targetExt = isAudio ? '.mp3' : '.mp4';

    if (!actualFile) {
        const expected = path.join(tempDir, `${jobId}${targetExt}`);
        if (fs.existsSync(expected)) {
            actualFile = expected;
        } else {
            const match = fs.readdirSync(tempDir).find((f) => f.startsWith(jobId) && !f.endsWith('.part') && !f.endsWith('.meta.json'));
            if (match) actualFile = path.join(tempDir, match);
        }
    }

    if (!actualFile || !fs.existsSync(actualFile)) {
        throw new Error('Downloaded media file could not be located.');
    }

    const actualExt = path.extname(actualFile).toLowerCase() || targetExt;
    const mimeType = MIME_BY_EXT[actualExt] || (isAudio ? 'audio/mpeg' : 'video/mp4');
    const safeTitle = sanitizeTitle(extractedTitle, `${platform || 'sixseven'}_${Date.now()}`);
    const finalFilename = `${safeTitle}${actualExt}`;
    const stat = fs.statSync(actualFile);

    if (stat.size === 0) {
        fs.unlink(actualFile, () => {});
        throw new Error('Downloaded file was empty.');
    }

    const meta = {
        jobId,
        actualFile,
        filename: finalFilename,
        mimeType,
        size: stat.size,
        createdAt: Date.now(),
    };

    fs.writeFileSync(path.join(tempDir, `${jobId}.meta.json`), JSON.stringify(meta), 'utf8');
    return meta;
}
