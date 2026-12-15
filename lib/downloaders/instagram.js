import axios from 'axios';

function decodeEscapedUrl(raw) {
    if (!raw || typeof raw !== 'string') return '';
    try {
        return JSON.parse(`"${raw.replace(/(?<!\\)"/g, '\\"')}"`);
    } catch {
        return raw
            .replace(/\\u0026/g, '&')
            .replace(/\\u0025/g, '%')
            .replace(/\\\//g, '/')
            .replace(/&amp;/g, '&');
    }
}

/**
 * Pure Node.js Instagram video/reel downloader (zero Python required).
 * Supports modern Polaris video_versions, embed endpoint, and optional IG_SESSIONID.
 */
export async function downloadInstagram(url, format = 'mp4') {
    try {
        const shortcodeMatch = url.match(/(?:\/p\/|\/reel\/|\/reels\/|\/tv\/)([A-Za-z0-9_-]+)/);
        if (!shortcodeMatch) {
            throw new Error('Invalid Instagram post or reel URL.');
        }

        const shortcode = shortcodeMatch[1];
        const headers = {
            'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9',
            'Sec-Fetch-Mode': 'navigate',
        };
        if (process.env.IG_SESSIONID?.trim()) {
            headers.Cookie = `sessionid=${process.env.IG_SESSIONID.trim()};`;
        }

        let videoUrl = null;

        // Method 1: Direct /p/{shortcode}/ Polaris JSON (video_versions)
        try {
            const pageRes = await axios.get(`https://www.instagram.com/p/${shortcode}/`, {
                headers,
                timeout: 12000,
                validateStatus: (s) => s < 500,
            });
            const html = typeof pageRes.data === 'string' ? pageRes.data : '';
            const match =
                html.match(/"video_versions":\[\{[^}]*?"url":"((?:[^"\\]|\\.)+)"/) ||
                html.match(/"video_url":"((?:[^"\\]|\\.)+)"/) ||
                html.match(/"playableUrl":"((?:[^"\\]|\\.)+)"/) ||
                html.match(/"contentUrl":"(https?:[^"]+\.mp4[^"]*)"/);
            if (match && match[1]) {
                videoUrl = decodeEscapedUrl(match[1]);
            }
        } catch (_) {}

        // Method 2: Instagram embed endpoint
        if (!videoUrl) {
            try {
                const embedRes = await axios.get(`https://www.instagram.com/p/${shortcode}/embed/captioned/`, {
                    headers,
                    timeout: 12000,
                    validateStatus: (s) => s < 500,
                });
                const embedHtml = typeof embedRes.data === 'string' ? embedRes.data : '';
                const embedMatch =
                    embedHtml.match(/"video_url":"((?:[^"\\]|\\.)+)"/) ||
                    embedHtml.match(/\\"video_url\\":\\"([^\\"]+)\\"/) ||
                    embedHtml.match(/<video[^>]+src="([^"]+)"/);

                if (embedMatch && embedMatch[1]) {
                    videoUrl = decodeEscapedUrl(embedMatch[1]);
                }
            } catch (_) {}
        }

        if (!videoUrl) {
            throw new Error(
                'Could not extract public video from Instagram. Ensure the reel/post is public (or set IG_SESSIONID on cloud hosting).'
            );
        }

        const videoResponse = await axios.get(videoUrl, {
            headers: {
                'User-Agent': headers['User-Agent'],
                Referer: 'https://www.instagram.com/',
            },
            responseType: 'stream',
            timeout: 30000,
        });

        const sizeHeader = videoResponse.headers['content-length'];

        return {
            stream: videoResponse.data,
            filename: `instagram_${shortcode}.mp4`,
            mimeType: 'video/mp4',
            size: sizeHeader ? parseInt(sizeHeader, 10) : undefined,
        };
    } catch (error) {
        console.error('Instagram extractor error:', error.message);
        throw new Error(error.message || 'Failed to download Instagram video.');
    }
}
