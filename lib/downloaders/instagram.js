import axios from 'axios';

/**
 * Fallback Instagram video/reel downloader using embed & JSON extraction
 */
export async function downloadInstagram(url, format = 'mp4') {
    try {
        const shortcodeMatch = url.match(/(?:\/p\/|\/reel\/|\/reels\/|\/tv\/)([A-Za-z0-9_-]+)/);
        if (!shortcodeMatch) {
            throw new Error('Invalid Instagram post or reel URL.');
        }

        const shortcode = shortcodeMatch[1];
        const headers = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9',
        };

        let videoUrl = null;

        // Method 1: Instagram embed endpoint (frequently exposes direct CDN video_url without login)
        try {
            const embedRes = await axios.get(`https://www.instagram.com/p/${shortcode}/embed/captioned/`, {
                headers,
                timeout: 12000,
            });
            const embedHtml = typeof embedRes.data === 'string' ? embedRes.data : '';
            const embedMatch =
                embedHtml.match(/"video_url":"([^"]+)"/) ||
                embedHtml.match(/\\"video_url\\":\\"([^\\"]+)\\"/) ||
                embedHtml.match(/<video[^>]+src="([^"]+)"/);

            if (embedMatch && embedMatch[1]) {
                videoUrl = embedMatch[1]
                    .replace(/\\u0026/g, '&')
                    .replace(/\\\//g, '/')
                    .replace(/&amp;/g, '&');
            }
        } catch (_) {}

        // Method 2: Direct page HTML extraction
        if (!videoUrl) {
            const pageRes = await axios.get(url, { headers, timeout: 12000 });
            const html = typeof pageRes.data === 'string' ? pageRes.data : '';
            const directMatch =
                html.match(/"video_url":"([^"]+)"/) ||
                html.match(/"playableUrl":"([^"]+)"/) ||
                html.match(/"contentUrl":"(https?:[^"]+\.mp4[^"]*)"/);

            if (directMatch && directMatch[1]) {
                videoUrl = directMatch[1]
                    .replace(/\\u0026/g, '&')
                    .replace(/\\\//g, '/')
                    .replace(/&amp;/g, '&');
            }
        }

        if (!videoUrl) {
            throw new Error('Could not extract public video from Instagram. Ensure the account/reel is public.');
        }

        const videoResponse = await axios.get(videoUrl, {
            headers: {
                ...headers,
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
        console.error('Instagram fallback error:', error.message);
        throw new Error(error.message || 'Failed to download Instagram video.');
    }
}
