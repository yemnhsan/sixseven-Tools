import { NextResponse } from 'next/server';
import { getInstagramProfile, extractInstagramUsername } from '@/lib/instagram-scraper';

export const dynamic = 'force-dynamic';

export async function POST(request) {
    try {
        const body = await request.json();
        const rawInput = body?.username;

        if (!rawInput || typeof rawInput !== 'string') {
            return NextResponse.json(
                { error: 'Username or Instagram profile link is required.' },
                { status: 400 }
            );
        }

        const username = extractInstagramUsername(rawInput);

        if (!username || !/^[a-z0-9._]{1,30}$/.test(username)) {
            return NextResponse.json(
                { error: 'Invalid Instagram username or profile link.' },
                { status: 400 }
            );
        }

        const profileData = await getInstagramProfile(username);

        return NextResponse.json({
            success: true,
            data: profileData,
        });
    } catch (error) {
        console.error('Instagram stalk error:', error);
        return NextResponse.json(
            { error: error.message || 'Failed to fetch Instagram profile.' },
            { status: 500 }
        );
    }
}
