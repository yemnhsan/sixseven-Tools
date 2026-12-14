import { downloadWithYtDlp } from './ytdlp';
import { downloadYouTube } from './youtube';
import { downloadTikTok } from './tiktok';
import { downloadInstagram } from './instagram';
import { downloadFacebook } from './facebook';
import { downloadPinterest } from './pinterest';
import { detectPlatform, normalizeUrl } from '../utils';

/**
 * Main downloader that routes to single-pass yt-dlp with platform-specific fallbacks
 */
export async function downloadMedia(rawUrl, format = 'mp4', quality = '1080') {
    const url = normalizeUrl(rawUrl);
    const platform = detectPlatform(url);

    if (!platform) {
        throw new Error('Unsupported platform or invalid URL');
    }

    // Try robust yt-dlp downloader first
    try {
        return await downloadWithYtDlp(url, format, quality, platform);
    } catch (primaryErr) {
        console.warn(`yt-dlp primary failed for ${platform}:`, primaryErr.message);

        // Fallback to platform-specific extractors
        try {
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
                default:
                    throw primaryErr;
            }
        } catch (fallbackErr) {
            const msg = primaryErr.message || fallbackErr.message || 'Download failed';
            if (/login|sign in|cookies|private|not available/i.test(msg)) {
                throw new Error(
                    `This ${platform} post appears to be private or requires login. Make sure the link is public and try again.`
                );
            }
            throw new Error(msg);
        }
    }
}
