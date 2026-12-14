import { NextResponse } from 'next/server';
import { Readable } from 'stream';
import { downloadMedia } from '@/lib/downloaders';
import { isValidUrl, detectPlatform, normalizeUrl } from '@/lib/utils';

export const dynamic = 'force-dynamic';
export const maxDuration = 120; // Support up to 2 min downloads

export async function POST(request) {
    try {
        const body = await request.json();
        const rawUrl = body?.url;
        const format = body?.format === 'mp3' ? 'mp3' : 'mp4';
        const quality = ['1080', '720', '480'].includes(String(body?.quality))
            ? String(body.quality)
            : '1080';

        if (!rawUrl || typeof rawUrl !== 'string') {
            return NextResponse.json(
                { error: 'Please paste a valid video or audio URL.' },
                { status: 400 }
            );
        }

        const url = normalizeUrl(rawUrl);

        if (!isValidUrl(url)) {
            return NextResponse.json(
                { error: 'Invalid URL format. Please paste a full link (e.g. https://youtube.com/...).' },
                { status: 400 }
            );
        }

        const platform = detectPlatform(url);
        if (!platform) {
            return NextResponse.json(
                {
                    error: 'Unsupported platform. Supported: YouTube, TikTok, Instagram, Facebook, Pinterest, X/Twitter, Reddit, Vimeo, and SoundCloud.',
                },
                { status: 400 }
            );
        }

        const { stream, filename, mimeType, size } = await downloadMedia(url, format, quality);

        // Safe ASCII fallback + RFC 5987 UTF-8 filename header
        const asciiFilename =
            filename.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_') || `download.${format}`;

        const headers = new Headers();
        headers.set(
            'Content-Disposition',
            `attachment; filename="${asciiFilename}"; filename*=UTF-8''${encodeURIComponent(filename)}`
        );
        headers.set('Content-Type', mimeType);
        headers.set('Cache-Control', 'no-store');
        if (size && Number.isFinite(size)) {
            headers.set('Content-Length', String(size));
        }

        const webStream = Readable.toWeb(stream);

        return new NextResponse(webStream, {
            status: 200,
            headers,
        });
    } catch (error) {
        console.error('Download API error:', error);
        return NextResponse.json(
            { error: error.message || 'Failed to download media. Please check the link and try again.' },
            { status: 500 }
        );
    }
}
