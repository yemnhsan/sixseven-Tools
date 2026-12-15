import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Streaming CDN proxy for Instagram images & MP4 videos (posts, reels, highlights, stories, avatars).
 * Forwards Range headers for instant <video> playback & passes Content-Length for live % download progress.
 */
export async function GET(request) {
    try {
        const { searchParams } = new URL(request.url);
        const mediaUrl = searchParams.get('url');
        const filename = searchParams.get('filename') || 'instagram_media.jpg';
        const isDownload = searchParams.get('download') === 'true';

        if (!mediaUrl) {
            return new NextResponse('Media URL is required', { status: 400 });
        }

        const parsed = new URL(mediaUrl);
        const host = parsed.hostname.toLowerCase();
        if (
            !host.includes('cdninstagram.com') &&
            !host.includes('instagram.com') &&
            !host.includes('fbcdn.net') &&
            !host.includes('facebook.com')
        ) {
            return new NextResponse('Invalid host', { status: 400 });
        }

        const upstreamHeaders = {
            'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            Accept: '*/*',
            Referer: 'https://www.instagram.com/',
        };

        const rangeHeader = request.headers.get('range');
        if (rangeHeader && !isDownload) {
            upstreamHeaders.Range = rangeHeader;
        }

        const res = await fetch(mediaUrl, {
            headers: upstreamHeaders,
        });

        if (!res.ok && res.status !== 206) {
            return new NextResponse('Failed to fetch media from CDN', { status: res.status });
        }

        const contentType = res.headers.get('content-type') || 'image/jpeg';
        const contentLength = res.headers.get('content-length');
        const contentRange = res.headers.get('content-range');
        const acceptRanges = res.headers.get('accept-ranges');

        const headers = new Headers();
        headers.set('Content-Type', contentType);
        headers.set('Cache-Control', 'public, max-age=3600');

        if (contentLength) headers.set('Content-Length', contentLength);
        if (contentRange) headers.set('Content-Range', contentRange);
        if (acceptRanges) headers.set('Accept-Ranges', acceptRanges);

        if (isDownload) {
            const safeAscii = filename.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_');
            headers.set(
                'Content-Disposition',
                `attachment; filename="${safeAscii}"; filename*=UTF-8''${encodeURIComponent(filename)}`
            );
        }

        return new NextResponse(res.body, {
            status: res.status,
            headers,
        });
    } catch (err) {
        console.error('Proxy media error:', err);
        return new NextResponse('Internal Server Error', { status: 500 });
    }
}
