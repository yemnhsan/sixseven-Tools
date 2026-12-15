import { NextResponse } from 'next/server';
import { getInstagramHighlightItems } from '@/lib/instagram-scraper';

export const dynamic = 'force-dynamic';

export async function POST(request) {
    try {
        const body = await request.json();
        const highlightId = body?.highlightId;
        const username = body?.username || 'instagram';

        if (!highlightId) {
            return NextResponse.json({ error: 'Highlight ID is required.' }, { status: 400 });
        }

        const data = await getInstagramHighlightItems(highlightId, username);
        return NextResponse.json({ success: true, data });
    } catch (err) {
        console.error('Instagram highlight error:', err.message);
        return NextResponse.json(
            { error: err.message || 'Failed to load highlight items.' },
            { status: 500 }
        );
    }
}
