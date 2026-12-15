import { NextResponse } from 'next/server';
import { resolveInstagramPostMedia, getInstagramActiveStories } from '@/lib/instagram-scraper';

export const dynamic = 'force-dynamic';

export async function POST(request) {
    try {
        const body = await request.json();
        const action = body?.action || 'post';

        if (action === 'stories') {
            const data = await getInstagramActiveStories(body?.username);
            return NextResponse.json({ success: true, data });
        }

        const shortcode = body?.code;
        const username = body?.username || 'instagram';
        if (!shortcode) {
            return NextResponse.json({ error: 'Post code is required.' }, { status: 400 });
        }

        const data = await resolveInstagramPostMedia(shortcode, username);
        return NextResponse.json({ success: true, data });
    } catch (err) {
        console.error('Instagram media resolve error:', err.message);
        return NextResponse.json(
            { error: err.message || 'Could not resolve media stream.' },
            { status: 500 }
        );
    }
}
