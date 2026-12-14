import axios from 'axios';

/**
 * Fallback Facebook video/reel downloader supporting modern playable_url & browser_native JSON fields
 */
export async function downloadFacebook(url, format = 'mp4') {
    try {
        const headers = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9',
            'Sec-Fetch-Mode': 'navigate',
        };

        const pageResponse = await axios.get(url, {
            headers,
            maxRedirects: 5,
            timeout: 15000,
        });

        const html = typeof pageResponse.data === 'string' ? pageResponse.data : '';

        const patterns = [
            /"browser_native_hd_url":"([^"]+)"/,
            /"playable_url_quality_hd":"([^"]+)"/,
            /"hd_src":"([^"]+)"/,
            /"browser_native_sd_url":"([^"]+)"/,
            /"playable_url":"([^"]+)"/,
            /"sd_src":"([^"]+)"/,
        ];

        let videoUrl = null;
        for (const pattern of patterns) {
            const m = html.match(pattern);
            if (m && m[1]) {
                videoUrl = m[1]
                    .replace(/\\u0026/g, '&')
                    .replace(/\\\//g, '/')
                    .replace(/&amp;/g, '&');
                break;
            }
        }

        if (!videoUrl) {
            throw new Error('Could not extract public video from Facebook. Make sure the video is set to Public.');
        }

        const videoResponse = await axios.get(videoUrl, {
            headers: {
                ...headers,
                Referer: 'https://www.facebook.com/',
            },
            responseType: 'stream',
            timeout: 30000,
        });

        const sizeHeader = videoResponse.headers['content-length'];

        return {
            stream: videoResponse.data,
            filename: `facebook_${Date.now()}.mp4`,
            mimeType: 'video/mp4',
            size: sizeHeader ? parseInt(sizeHeader, 10) : undefined,
        };
    } catch (error) {
        console.error('Facebook fallback error:', error.message);
        throw new Error(error.message || 'Failed to download Facebook video.');
    }
}
