import axios from 'axios';

/**
 * Fallback TikTok downloader (watermark-free HD MP4 & MP3 audio via TikWM API)
 */
export async function downloadTikTok(url, format = 'mp4') {
    try {
        const apiRes = await axios.post(
            'https://www.tikwm.com/api/',
            new URLSearchParams({ url, hd: '1' }).toString(),
            {
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
                    Accept: 'application/json',
                },
                timeout: 15000,
            }
        );

        const data = apiRes.data?.data;
        if (!data) {
            throw new Error(apiRes.data?.msg || 'Could not resolve TikTok media URL.');
        }

        const isAudio = format === 'mp3';
        const mediaUrl = isAudio
            ? data.music || data.music_info?.play
            : data.hdplay || data.play || data.wmplay;

        if (!mediaUrl) {
            throw new Error(isAudio ? 'No audio track found for this TikTok.' : 'No video stream found for this TikTok.');
        }

        const mediaResponse = await axios.get(mediaUrl, {
            responseType: 'stream',
            timeout: 30000,
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            },
        });

        const safeTitle = (data.title || `tiktok_${data.id || Date.now()}`)
            .replace(/[/\\?%*:|"<>#\r\n]/g, '')
            .trim()
            .slice(0, 60) || `tiktok_${Date.now()}`;

        const sizeHeader = mediaResponse.headers['content-length'];

        return {
            stream: mediaResponse.data,
            filename: `${safeTitle}.${isAudio ? 'mp3' : 'mp4'}`,
            mimeType: isAudio ? 'audio/mpeg' : 'video/mp4',
            size: sizeHeader ? parseInt(sizeHeader, 10) : undefined,
        };
    } catch (error) {
        console.error('TikTok fallback error:', error.message);
        throw new Error(`Failed to download TikTok media: ${error.message}`);
    }
}
