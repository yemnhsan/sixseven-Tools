import axios from 'axios';
import ytdl from '@distube/ytdl-core';

const ANDROID_UA = 'com.google.android.youtube/20.10.38 (Linux; U; Android 15) gzip';
const IOS_UA = 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)';

function extractYouTubeId(url) {
    if (!url || typeof url !== 'string') return null;
    const patterns = [
        /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/|youtube\.com\/embed\/|youtube\.com\/live\/)([A-Za-z0-9_-]{11})/,
        /[?&]v=([A-Za-z0-9_-]{11})/,
    ];
    for (const p of patterns) {
        const m = url.match(p);
        if (m && m[1]) return m[1];
    }
    return null;
}

function sanitizeFilename(title, fallback) {
    const clean = (title || '')
        .replace(/[/\\?%*:|"<>#\r\n]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 80);
    return clean || fallback;
}

async function fetchInnerTubePlayer(videoId, mode = 'ANDROID') {
    const isIos = mode === 'IOS';
    const client = isIos
        ? {
              clientName: 'IOS',
              clientVersion: '20.10.4',
              deviceMake: 'Apple',
              deviceModel: 'iPhone16,2',
              osName: 'iPhone',
              osVersion: '18.3.2.22D82',
              hl: 'en',
              gl: 'US',
          }
        : {
              clientName: 'ANDROID',
              clientVersion: '20.10.38',
              androidSdkVersion: 35,
              osName: 'Android',
              osVersion: '15',
              hl: 'en',
              gl: 'US',
          };

    const ua = isIos ? IOS_UA : ANDROID_UA;
    const res = await axios.post(
        'https://www.youtube.com/youtubei/v1/player?prettyPrint=false',
        {
            videoId,
            context: { client },
            racyCheckOk: true,
            contentCheckOk: true,
        },
        {
            headers: {
                'Content-Type': 'application/json',
                'User-Agent': ua,
                'X-YouTube-Client-Name': isIos ? '5' : '3',
                'X-YouTube-Client-Version': client.clientVersion,
            },
            timeout: 12000,
        }
    );

    if (res.data?.playabilityStatus?.status !== 'OK' || !res.data?.streamingData) {
        return null;
    }

    return {
        title: res.data?.videoDetails?.title || `youtube_${videoId}`,
        streamingData: res.data.streamingData,
        ua,
    };
}

/**
 * Pure Node.js YouTube downloader (works on serverless cloud hosts with zero Python).
 * Uses YouTube InnerTube ANDROID (muxed MP4 with audio) + IOS (high-bitrate M4A audio & HD video),
 * with @distube/ytdl-core as final fallback.
 */
export async function downloadYouTube(url, format = 'mp4', quality = '1080') {
    const videoId = extractYouTubeId(url);
    if (!videoId) {
        throw new Error('Invalid YouTube URL. Please paste a full YouTube video or Shorts link.');
    }

    const isAudio = format === 'mp3';
    const maxH = quality === '480' ? 480 : quality === '720' ? 720 : 1080;

    // Strategy 1: YouTube InnerTube API (IOS for audio, ANDROID for muxed video+audio)
    const order = isAudio ? ['IOS', 'ANDROID'] : ['ANDROID', 'IOS'];
    for (const clientMode of order) {
        try {
            const player = await fetchInnerTubePlayer(videoId, clientMode);
            if (!player) continue;

            const sd = player.streamingData;
            const title = sanitizeFilename(player.title, `youtube_${videoId}`);
            let chosen = null;

            if (isAudio) {
                const audioFormats = (sd.adaptiveFormats || [])
                    .filter((f) => f.url && f.mimeType?.startsWith('audio/'))
                    .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
                chosen = audioFormats.find((f) => f.mimeType.includes('audio/mp4')) || audioFormats[0];
            } else {
                // Prefer muxed (audio+video) MP4 formats first so playback always has sound
                const muxed = (sd.formats || [])
                    .filter((f) => f.url && f.mimeType?.includes('video/mp4'))
                    .sort((a, b) => (b.height || 0) - (a.height || 0));
                chosen = muxed.find((f) => (f.height || 0) <= maxH) || muxed[0];

                // Fallback to adaptive MP4 if muxed unavailable
                if (!chosen) {
                    const adaptive = (sd.adaptiveFormats || [])
                        .filter((f) => f.url && f.mimeType?.includes('video/mp4'))
                        .sort((a, b) => (b.height || 0) - (a.height || 0));
                    chosen = adaptive.find((f) => (f.height || 0) <= maxH) || adaptive[0];
                }
            }

            if (!chosen?.url) continue;

            const mediaRes = await axios.get(chosen.url, {
                headers: { 'User-Agent': player.ua },
                responseType: 'stream',
                timeout: 30000,
            });

            const sizeHeader = mediaRes.headers['content-length'] || chosen.contentLength;
            const ext = isAudio ? (chosen.mimeType?.includes('webm') ? 'webm' : 'm4a') : 'mp4';
            const mimeType = isAudio
                ? chosen.mimeType?.split(';')[0] || 'audio/mp4'
                : 'video/mp4';

            return {
                stream: mediaRes.data,
                filename: `${title}.${ext}`,
                mimeType,
                size: sizeHeader ? parseInt(sizeHeader, 10) : undefined,
            };
        } catch (err) {
            console.warn(`YouTube InnerTube (${clientMode}) failed:`, err.message);
        }
    }

    // Strategy 2: @distube/ytdl-core fallback
    try {
        if (!ytdl.validateURL(url)) {
            throw new Error('Invalid YouTube URL');
        }

        const info = await ytdl.getInfo(url);
        const title = sanitizeFilename(info.videoDetails.title, `youtube_${videoId}`);

        if (isAudio) {
            const stream = ytdl(url, { quality: 'highestaudio', filter: 'audioonly' });
            return { stream, filename: `${title}.m4a`, mimeType: 'audio/mp4' };
        }

        const stream = ytdl(url, { quality: 'highest', filter: 'audioandvideo' });
        return { stream, filename: `${title}.mp4`, mimeType: 'video/mp4' };
    } catch (error) {
        console.error('YouTube fallback download error:', error.message);
        throw new Error('Failed to download from YouTube. Make sure the video is public and not age-restricted.');
    }
}
