import { NextResponse } from 'next/server';
import { isValidUrl, normalizeUrl } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export async function POST(request) {
    try {
        const body = await request.json();
        const url = normalizeUrl(body?.url || '');

        if (!url || !isValidUrl(url)) {
            return NextResponse.json({ error: 'Please enter a valid URL to shorten.' }, { status: 400 });
        }

        // Primary: TinyURL simple API (free, no key, reliable)
        try {
            const r = await fetch(`https://tinyurl.com/api-create.php?url=${encodeURIComponent(url)}`, {
                headers: { 'User-Agent': 'SixSevenTools/1.0' },
                signal: AbortSignal.timeout(8000),
            });
            const text = (await r.text()).trim();
            if (r.ok && text.startsWith('http')) {
                return NextResponse.json({ success: true, shortUrl: text, originalUrl: url, provider: 'tinyurl' });
            }
        } catch (_) {}

        // Fallback: is.gd simple API
        const r2 = await fetch(`https://is.gd/create.php?format=simple&url=${encodeURIComponent(url)}`, {
            headers: { 'User-Agent': 'SixSevenTools/1.0' },
            signal: AbortSignal.timeout(8000),
        });
        const text2 = (await r2.text()).trim();
        if (r2.ok && text2.startsWith('http')) {
            return NextResponse.json({ success: true, shortUrl: text2, originalUrl: url, provider: 'is.gd' });
        }

        throw new Error('Shortener services are temporarily busy. Please try again.');
    } catch (err) {
        return NextResponse.json({ error: err.message || 'Could not shorten URL.' }, { status: 500 });
    }
}
