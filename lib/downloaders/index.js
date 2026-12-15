import axios from 'axios';
import { downloadWithYtDlp, isYtDlpAvailable } from './ytdlp';
import { downloadYouTube } from './youtube';
import { downloadTikTok } from './tiktok';
import { downloadInstagram } from './instagram';
import { downloadFacebook } from './facebook';
import { downloadPinterest } from './pinterest';
import { detectPlatform, normalizeUrl } from '../utils';

/**
 * Pure Node.js X / Twitter video downloader via FxTwitter public API (zero Python required)
 */
async function downloadTwitter(url) {
    const match = url.match(/(?:twitter\.com|x\.com)\/([^/]+)\/status\/(\d+)/i);
    if (!match) throw new Error('Invalid X/Twitter status URL.');
    const [, user, id] = match;
    const res = await axios.get(`https://api.fxtwitter.com/${user}/status/${id}`, {
        headers: { 'User-Agent': 'SixSevenTools/1.0' },
        timeout: 12000,
    });
    const videos = res.data?.tweet?.media?.videos || [];
    const videoUrl = videos[0]?.url;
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
 * Pure Node.js Reddit video downloader via Reddit JSON API (zero Python required)
 */
async function downloadReddit(url) {
    const clean = url.split('?')[0].replace(/\/$/, '');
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

async function runDirectPlatformExtractor(platform, url, format) {
    switch (platform) {
        case 'youtube':
            return await downloadYouTube(url, format);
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
        default:
            throw new Error(
                `Direct cloud extraction for ${platform} requires yt-dlp on the server. Try YouTube, TikTok, Instagram, Facebook, Pinterest, X/Twitter, or Reddit.`
            );
    }
}

/**
 * Main downloader: uses yt-dlp when installed (localhost/VPS) and seamlessly switches
 * to pure Node.js platform extractors on serverless cloud hosts (like Vercel) with zero Python required.
 */
export async function downloadMedia(rawUrl, format = 'mp4', quality = '1080') {
    const url = normalizeUrl(rawUrl);
    const platform = detectPlatform(url);

    if (!platform) {
        throw new Error('Unsupported platform or invalid URL');
    }

    // If yt-dlp is installed on the host, try it first for full multi-platform + FFmpeg merging support
    if (isYtDlpAvailable()) {
        try {
            return await downloadWithYtDlp(url, format, quality, platform);
        } catch (primaryErr) {
            console.warn(`yt-dlp primary failed for ${platform}:`, primaryErr.message);
            try {
                return await runDirectPlatformExtractor(platform, url, format);
            } catch (fallbackErr) {
                const msg = fallbackErr.message || primaryErr.message || 'Download failed';
                if (/login|sign in|cookies|private|not available/i.test(msg)) {
                    throw new Error(
                        `This ${platform} post appears to be private or requires login. Make sure the link is public and try again.`
                    );
                }
                throw new Error(msg);
            }
        }
    }

    // Serverless / cloud environment without Python: go straight to pure Node.js extractors!
    return await runDirectPlatformExtractor(platform, url, format);
}
