import ytdl from '@distube/ytdl-core';

/**
 * Fallback YouTube downloader using @distube/ytdl-core
 */
export async function downloadYouTube(url, format = 'mp4') {
    try {
        if (!ytdl.validateURL(url)) {
            throw new Error('Invalid YouTube URL');
        }

        const info = await ytdl.getInfo(url);
        const title = info.videoDetails.title
            .replace(/[/\\?%*:|"<>]/g, '')
            .trim()
            .slice(0, 80) || `youtube_${Date.now()}`;

        if (format === 'mp3') {
            const stream = ytdl(url, {
                quality: 'highestaudio',
                filter: 'audioonly',
            });

            return {
                stream,
                filename: `${title}.m4a`,
                mimeType: 'audio/mp4',
            };
        }

        const stream = ytdl(url, {
            quality: 'highest',
            filter: 'audioandvideo',
        });

        return {
            stream,
            filename: `${title}.mp4`,
            mimeType: 'video/mp4',
        };
    } catch (error) {
        console.error('YouTube fallback download error:', error.message);
        throw new Error('Failed to download from YouTube. Make sure the video is public and not age-restricted.');
    }
}
