import axios from 'axios';

/**
 * Fallback Pinterest downloader — resolves pin.it shortlinks & downloads HD videos or original images
 */
export async function downloadPinterest(url, format = 'mp4') {
    try {
        const headers = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9',
        };

        const pageResponse = await axios.get(url, {
            headers,
            maxRedirects: 5,
            timeout: 15000,
        });

        const html = typeof pageResponse.data === 'string' ? pageResponse.data : JSON.stringify(pageResponse.data);

        let mediaUrl = null;
        let isVideo = false;

        // 1. Direct MP4 video URLs from Pinterest CDN (v1.pinimg.com / v.pinimg.com)
        const mp4Matches = html.match(/https?:\/\/v[0-9a-z]*\.pinimg\.com\/videos\/[^"'\s\\]+\.mp4/gi);
        if (mp4Matches && mp4Matches.length > 0) {
            // Prefer 720p / highest quality mp4
            mediaUrl = mp4Matches.find((u) => u.includes('720p')) || mp4Matches[0];
            isVideo = true;
        }

        // 2. JSON-embedded videoUrl
        if (!mediaUrl) {
            const videoMatch =
                html.match(/"url":"(https?:\\\/\\\/[^"]+\.mp4[^"]*)"/) ||
                html.match(/"contentUrl":"(https?:\\\/\\\/[^"]+\.mp4[^"]*)"/) ||
                html.match(/"videoUrl":"(https?:\\\/\\\/[^"]+)"/);
            if (videoMatch) {
                mediaUrl = videoMatch[1].replace(/\\\//g, '/');
                isVideo = true;
            }
        }

        // 3. Fallback to highest-resolution Pinterest image (originals -> 736x)
        if (!mediaUrl) {
            const origImg = html.match(/https?:\/\/i\.pinimg\.com\/originals\/[^"'\s\\]+\.(?:jpg|jpeg|png|webp)/i);
            const hdImg = html.match(/https?:\/\/i\.pinimg\.com\/736x\/[^"'\s\\]+\.(?:jpg|jpeg|png|webp)/i);
            if (origImg) {
                mediaUrl = origImg[0];
            } else if (hdImg) {
                mediaUrl = hdImg[0];
            }
        }

        if (!mediaUrl) {
            throw new Error('Unable to extract video or image from this Pinterest link.');
        }

        const mediaResponse = await axios.get(mediaUrl, {
            headers: {
                ...headers,
                Referer: 'https://www.pinterest.com/',
            },
            responseType: 'stream',
            timeout: 30000,
        });

        const contentType = mediaResponse.headers['content-type'] || '';
        const sizeHeader = mediaResponse.headers['content-length'];

        let ext = 'jpg';
        let mimeType = 'image/jpeg';
        if (isVideo || contentType.includes('video')) {
            ext = 'mp4';
            mimeType = 'video/mp4';
        } else if (contentType.includes('png') || mediaUrl.toLowerCase().endsWith('.png')) {
            ext = 'png';
            mimeType = 'image/png';
        } else if (contentType.includes('webp') || mediaUrl.toLowerCase().endsWith('.webp')) {
            ext = 'webp';
            mimeType = 'image/webp';
        }

        return {
            stream: mediaResponse.data,
            filename: `pinterest_${Date.now()}.${ext}`,
            mimeType,
            size: sizeHeader ? parseInt(sizeHeader, 10) : undefined,
        };
    } catch (error) {
        console.error('Pinterest fallback error:', error.message);
        throw new Error(`Failed to download Pinterest media: ${error.message}`);
    }
}
