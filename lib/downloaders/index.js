import axios from 'axios';
import { downloadWithYtDlp, isYtDlpAvailable } from './ytdlp';
import { downloadYouTube } from './youtube';
import { downloadTikTok } from './tiktok';
import { downloadInstagram } from './instagram';
import { downloadFacebook } from './facebook';
import { downloadPinterest } from './pinterest';
import { detectPlatform, normalizeUrl } from '../utils';

/**
 * Pure Node.js X / Twitter video downloader via FxTwitter + VxTwitter APIs (zero Python)
 */
async function downloadTwitter(url) {
    const match = url.match(/(?:twitter\.com|x\.com)\/([^/]+)\/status\/(\d+)/i);
    if (!match) throw new Error('Invalid X/Twitter status URL.');
    const [, user, id] = match;

    let videoUrl = null;

    // 1. FxTwitter API
    try {
        const res = await axios.get(`https://api.fxtwitter.com/${user}/status/${id}`, {
            headers: { 'User-Agent': 'SixSevenTools/1.0' },
            timeout: 12000,
        });
        const videos = res.data?.tweet?.media?.videos || [];
        videoUrl = videos[0]?.url || null;
    } catch (_) {}

    // 2. VxTwitter API fallback
    if (!videoUrl) {
        try {
            const res = await axios.get(`https://api.vxtwitter.com/${user}/status/${id}`, {
                headers: { 'User-Agent': 'SixSevenTools/1.0' },
                timeout: 12000,
            });
            const media = (res.data?.media_extended || []).find((m) => m.type === 'video' || m.type === 'gif');
            videoUrl = media?.url || null;
        } catch (_) {}
    }

    if (!videoUrl) throw new Error('No public video found in this X/Twitter post.');

    const mediaRes = await axios.get(videoUrl, { responseType: 'stream', timeout: 30000 });
    const sizeHeader = mediaRes.headers['content-length'];
    return {
        stream: mediaRes.data,
        filename: `twitter_${id}.mp4`,
        mimeType: 'video/mp4',
        size: sizeHeader ? parseInt(sizeHeader, 10) : undefined,
    };
}

/**
 * Pure Node.js Reddit video downloader via Reddit JSON API (supports redd.it shortlinks too)
 */
async function downloadReddit(url) {
    let resolvedUrl = url;
    if (/redd\.it|\/s\//i.test(url)) {
        try {
            const head = await axios.get(url, {
                headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SixSevenTools/1.0)' },
                maxRedirects: 5,
                timeout: 10000,
            });
            resolvedUrl = head.request?.res?.responseUrl || url;
        } catch (_) {}
    }

    const clean = resolvedUrl.split('?')[0].replace(/\/$/, '');
    const res = await axios.get(`${clean}.json`, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SixSevenTools/1.0)' },
        timeout: 12000,
    });
    const post = res.data?.[0]?.data?.children?.[0]?.data;
    const videoUrl =
        post?.secure_media?.reddit_video?.fallback_url ||
        post?.media?.reddit_video?.fallback_url ||
        post?.crosspost_parent_list?.[0]?.secure_media?.reddit_video?.fallback_url;

    if (!videoUrl) throw new Error('No Reddit video stream found in this post.');

    const mediaRes = await axios.get(videoUrl.replace(/&amp;/g, '&'), {
        responseType: 'stream',
        timeout: 30000,
    });
    const sizeHeader = mediaRes.headers['content-length'];
    const safeTitle = (post?.title || `reddit_${Date.now()}`)
        .replace(/[/\\?%*:|"<>#\r\n]/g, '')
        .trim()
        .slice(0, 60);
    return {
        stream: mediaRes.data,
        filename: `${safeTitle || 'reddit_video'}.mp4`,
        mimeType: 'video/mp4',
        size: sizeHeader ? parseInt(sizeHeader, 10) : undefined,
    };
}

/**
 * Pure Node.js Vimeo video downloader via player config API
 */
async function downloadVimeo(url, quality = '1080') {
    const idMatch = url.match(/vimeo\.com\/(?:video\/|channels\/[^/]+\/|groups\/[^/]+\/videos\/)?(\d+)/i);
    if (!idMatch) throw new Error('Invalid Vimeo video URL.');
    const videoId = idMatch[1];

    const res = await axios.get(`https://player.vimeo.com/video/${videoId}/config`, {
        headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            Referer: 'https://vimeo.com/',
        },
        timeout: 12000,
    });

    const progressive = (res.data?.request?.files?.progressive || []).sort((a, b) => (b.height || 0) - (a.height || 0));
    const maxH = quality === '480' ? 480 : quality === '720' ? 720 : 1080;
    const picked = progressive.find((f) => (f.height || 0) <= maxH) || progressive[0];
    if (!picked?.url) {
        throw new Error('This Vimeo video uses protected HLS-only streaming and cannot be downloaded directly.');
    }

    const mediaRes = await axios.get(picked.url, { responseType: 'stream', timeout: 30000 });
    const sizeHeader = mediaRes.headers['content-length'];
    const title = (res.data?.video?.title || `vimeo_${videoId}`)
        .replace(/[/\\?%*:|"<>#\r\n]/g, '')
        .trim()
        .slice(0, 60);

    return {
        stream: mediaRes.data,
        filename: `${title || `vimeo_${videoId}`}.mp4`,
        mimeType: 'video/mp4',
        size: sizeHeader ? parseInt(sizeHeader, 10) : undefined,
    };
}

/**
 * Pure Node.js SoundCloud audio downloader
 */
async function downloadSoundCloud(url) {
    const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
    const pageRes = await axios.get(url, { headers: { 'User-Agent': ua }, timeout: 12000 });
    const html = typeof pageRes.data === 'string' ? pageRes.data : '';

    // Find SoundCloud client_id from bundled app script
    const scriptMatches = [...html.matchAll(/https:\/\/a-v2\.sndcdn\.com\/assets\/[^"']+\.js/g)].map((m) => m[0]);
    let clientId = null;
    for (const sUrl of scriptMatches.slice(-4).reverse()) {
        try {
            const js = await axios.get(sUrl, { headers: { 'User-Agent': ua }, timeout: 8000 });
            const cid = String(js.data).match(/client_id\s*[:=]\s*["']([A-Za-z0-9]{20,40})["']/);
            if (cid) {
                clientId = cid[1];
                break;
            }
        } catch (_) {}
    }
    if (!clientId) throw new Error('Could not initialize SoundCloud stream resolver.');

    const resolveRes = await axios.get(
        `https://api-v2.soundcloud.com/resolve?url=${encodeURIComponent(url)}&client_id=${clientId}`,
        { headers: { 'User-Agent': ua }, timeout: 10000 }
    );
    const track = resolveRes.data;
    const transcodings = track?.media?.transcodings || [];
    const prog = transcodings.find((t) => t.format?.protocol === 'progressive');
    if (!prog?.url) throw new Error('This SoundCloud track is HLS-only or requires Go+.');

    const streamInfo = await axios.get(`${prog.url}?client_id=${clientId}`, {
        headers: { 'User-Agent': ua },
        timeout: 10000,
    });
    const mp3Url = streamInfo.data?.url;
    if (!mp3Url) throw new Error('Could not obtain SoundCloud audio URL.');

    const mediaRes = await axios.get(mp3Url, { responseType: 'stream', timeout: 30000 });
    const sizeHeader = mediaRes.headers['content-length'];
    const title = (track.title || `soundcloud_${Date.now()}`)
        .replace(/[/\\?%*:|"<>#\r\n]/g, '')
        .trim()
        .slice(0, 60);

    return {
        stream: mediaRes.data,
        filename: `${title || 'soundcloud_track'}.mp3`,
        mimeType: 'audio/mpeg',
        size: sizeHeader ? parseInt(sizeHeader, 10) : undefined,
    };
}

async function runDirectPlatformExtractor(platform, url, format, quality) {
    switch (platform) {
        case 'youtube':
            return await downloadYouTube(url, format, quality);
        case 'tiktok':
            return await downloadTikTok(url, format);
        case 'instagram':
            return await downloadInstagram(url, format);
        case 'facebook':
            return await downloadFacebook(url, format);
        case 'pinterest':
            return await downloadPinterest(url, format);
        case 'twitter':
            return await downloadTwitter(url);
        case 'reddit':
            return await downloadReddit(url);
        case 'vimeo':
            return await downloadVimeo(url, quality);
        case 'soundcloud':
            return await downloadSoundCloud(url);
        default:
            throw new Error(`Unsupported platform: ${platform}`);
    }
}

async function tryMediaRelay(url, format = 'mp4', quality = '1080') {
    const relayUrl = process.env.MEDIA_RELAY_URL?.trim();
    if (!relayUrl) return null;

    const headers = {
        Accept: 'application/json',
        'Content-Type': 'application/json',
    };
    const apiKey = process.env.MEDIA_RELAY_API_KEY?.trim();
    if (apiKey) {
        headers.Authorization = `Api-Key ${apiKey}`;
    }

    const res = await axios.post(
        relayUrl,
        {
            url,
            videoQuality: quality,
            downloadMode: format === 'mp3' ? 'audio' : 'auto',
            audioFormat: 'mp3',
        },
        { headers, timeout: 20000 }
    );

    const mediaUrl = res.data?.url;
    if (!mediaUrl) {
        throw new Error(res.data?.error?.code || 'Media relay did not return a download URL.');
    }

    const mediaRes = await axios.get(mediaUrl, {
        responseType: 'stream',
        timeout: 45000,
    });

    const sizeHeader = mediaRes.headers['content-length'];
    const ext = format === 'mp3' ? 'mp3' : 'mp4';
    const filename = res.data?.filename || `sixseven_${Date.now()}.${ext}`;

    return {
        stream: mediaRes.data,
        filename,
        mimeType: format === 'mp3' ? 'audio/mpeg' : 'video/mp4',
        size: sizeHeader ? parseInt(sizeHeader, 10) : undefined,
    };
}

/**
 * Main downloader: uses yt-dlp when installed (localhost/VPS) and seamlessly switches
 * to pure Node.js platform extractors + optional MEDIA_RELAY_URL (Cobalt/yt-dlp) on cloud hosts.
 */
export async function downloadMedia(rawUrl, format = 'mp4', quality = '1080') {
    const url = normalizeUrl(rawUrl);
    const platform = detectPlatform(url);

    if (!platform) {
        throw new Error('Unsupported platform or invalid URL');
    }

    if (isYtDlpAvailable()) {
        try {
            return await downloadWithYtDlp(url, format, quality, platform);
        } catch (primaryErr) {
            console.warn(`yt-dlp primary failed for ${platform}:`, primaryErr.message);
            try {
                return await runDirectPlatformExtractor(platform, url, format, quality);
            } catch (fallbackErr) {
                const relayed = await tryMediaRelay(url, format, quality).catch(() => null);
                if (relayed) return relayed;
                const msg = primaryErr.message || fallbackErr.message || 'Download failed';
                if (/login|sign in|cookies|private|not available|bot/i.test(msg)) {
                    throw new Error(
                        `This ${platform} post/video requires authentication on cloud IPs (${msg}). Add ${platform === 'youtube' ? 'YOUTUBE_COOKIES' : 'IG_SESSIONID'} in your host environment variables or ensure the link is public.`
                    );
                }
                throw new Error(msg);
            }
        }
    }

    try {
        return await runDirectPlatformExtractor(platform, url, format, quality);
    } catch (directErr) {
        const relayed = await tryMediaRelay(url, format, quality).catch(() => null);
        if (relayed) return relayed;
        throw directErr;
    }
}
