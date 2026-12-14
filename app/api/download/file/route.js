import { NextResponse } from 'next/server';
import { Readable } from 'stream';
import fs from 'fs';
import os from 'os';
import path from 'path';

export const dynamic = 'force-dynamic';

export async function GET(request) {
    try {
        const { searchParams } = new URL(request.url);
        const jobId = searchParams.get('id') || '';

        if (!/^dl_\d+_[a-z0-9]+$/i.test(jobId)) {
            return NextResponse.json({ error: 'Invalid download job ID.' }, { status: 400 });
        }

        const tempDir = path.join(os.tmpdir(), 'sixseven_dl');
        const metaPath = path.join(tempDir, `${jobId}.meta.json`);

        if (!fs.existsSync(metaPath)) {
            return NextResponse.json({ error: 'Download session expired or not found.' }, { status: 404 });
        }

        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
        if (!meta?.actualFile || !fs.existsSync(meta.actualFile)) {
            fs.unlink(metaPath, () => {});
            return NextResponse.json({ error: 'Prepared media file is no longer available.' }, { status: 404 });
        }

        const stat = fs.statSync(meta.actualFile);
        const fileStream = fs.createReadStream(meta.actualFile);

        const cleanup = () => {
            fs.unlink(meta.actualFile, () => {});
            fs.unlink(metaPath, () => {});
        };
        fileStream.on('close', cleanup);
        fileStream.on('error', cleanup);

        const filename = meta.filename || 'download.mp4';
        const asciiFilename = filename.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_') || 'download.mp4';

        const headers = new Headers();
        headers.set(
            'Content-Disposition',
            `attachment; filename="${asciiFilename}"; filename*=UTF-8''${encodeURIComponent(filename)}`
        );
        headers.set('Content-Type', meta.mimeType || 'video/mp4');
        headers.set('Content-Length', String(stat.size));
        headers.set('Cache-Control', 'no-store');

        return new NextResponse(Readable.toWeb(fileStream), {
            status: 200,
            headers,
        });
    } catch (err) {
        console.error('Download file stream error:', err);
        return NextResponse.json({ error: 'Failed to stream prepared file.' }, { status: 500 });
    }
}
