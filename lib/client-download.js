'use client';

/**
 * Universal client-side download tracker with real-time percentage,
 * bytes done / total bytes, speed (MB/s), elapsed time, and ETA.
 * Dispatches custom window events so <DownloadProgressToast /> can display
 * live progress for ANY download triggered anywhere on the website.
 */

export function formatBytesCompact(bytes) {
    if (!bytes || bytes <= 0) return '0 KB';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatEta(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return 'calculating…';
    if (seconds < 1) return '< 1s left';
    if (seconds < 60) return `~${Math.ceil(seconds)}s left`;
    const mins = Math.floor(seconds / 60);
    const secs = Math.ceil(seconds % 60);
    return `~${mins}m ${secs}s left`;
}

function emitDownloadEvent(detail) {
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('s7-download-progress', { detail }));
    }
}

/**
 * Show smooth 0% -> 100% progress toast & save an already-in-memory Blob / ObjectURL
 */
export function saveLocalUrlWithProgress({ url, filename = 'download', size = 0 }) {
    if (!url || typeof window === 'undefined') return;
    const id = `local_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const t0 = performance.now();

    emitDownloadEvent({
        id,
        filename,
        status: 'downloading',
        percent: 38,
        loaded: Math.round(size * 0.38),
        total: size,
        etaSeconds: 0.2,
        phase: 'Preparing local download…',
    });

    setTimeout(() => {
        emitDownloadEvent({
            id,
            filename,
            status: 'downloading',
            percent: 82,
            loaded: Math.round(size * 0.82),
            total: size,
            etaSeconds: 0.1,
            phase: 'Saving to device…',
        });
    }, 90);

    setTimeout(() => {
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);

        const elapsedSec = ((performance.now() - t0) / 1000).toFixed(1);
        emitDownloadEvent({
            id,
            filename,
            status: 'done',
            percent: 100,
            loaded: size,
            total: size,
            elapsedSec,
            phase: `Completed in ${elapsedSec}s`,
        });
    }, 180);
}

/**
 * Stream any URL (GET or POST) with live byte-level progress and save to disk.
 */
export async function downloadFileWithProgress({
    url,
    filename = 'download',
    method = 'GET',
    headers = {},
    body = undefined,
    onProgress,
    showGlobalToast = true,
}) {
    const id = `dl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const startTime = performance.now();

    const notify = (patch) => {
        const payload = { id, filename, ...patch };
        if (onProgress) onProgress(payload);
        if (showGlobalToast) emitDownloadEvent(payload);
    };

    notify({
        status: 'starting',
        percent: 2,
        loaded: 0,
        total: 0,
        speedBps: 0,
        etaSeconds: null,
        phase: 'Starting download…',
    });

    try {
        const res = await fetch(url, {
            method,
            headers,
            body,
        });

        if (!res.ok) {
            let msg = `Download failed (HTTP ${res.status})`;
            try {
                const ct = res.headers.get('content-type') || '';
                if (ct.includes('application/json')) {
                    const j = await res.json();
                    if (j?.error) msg = j.error;
                }
            } catch (_) {}
            throw new Error(msg);
        }

        // Resolve filename from Content-Disposition if available
        let resolvedName = filename;
        const disposition = res.headers.get('Content-Disposition') || '';
        const utf8Match = disposition.match(/filename\*=UTF-8''([^;]+)/i);
        const asciiMatch = disposition.match(/filename="([^"]+)"/i);
        if (utf8Match?.[1]) {
            try {
                resolvedName = decodeURIComponent(utf8Match[1]);
            } catch {
                resolvedName = utf8Match[1];
            }
        } else if (asciiMatch?.[1]) {
            resolvedName = asciiMatch[1];
        }

        const contentLength = parseInt(res.headers.get('Content-Length') || '0', 10) || 0;
        const contentType = res.headers.get('Content-Type') || 'application/octet-stream';

        let blob;
        if (res.body && typeof res.body.getReader === 'function') {
            const reader = res.body.getReader();
            const chunks = [];
            let loaded = 0;
            let lastEmit = 0;

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                if (value) {
                    chunks.push(value);
                    loaded += value.byteLength;

                    const now = performance.now();
                    if (now - lastEmit > 80 || (contentLength > 0 && loaded >= contentLength)) {
                        lastEmit = now;
                        const elapsedSec = Math.max(0.05, (now - startTime) / 1000);
                        const speedBps = loaded / elapsedSec;
                        const percent =
                            contentLength > 0
                                ? Math.min(99, Math.max(1, Math.round((loaded / contentLength) * 100)))
                                : Math.min(92, Math.round(15 + Math.log10(loaded + 1) * 12));
                        const etaSeconds =
                            contentLength > 0 && speedBps > 0
                                ? Math.max(0, (contentLength - loaded) / speedBps)
                                : null;

                        notify({
                            filename: resolvedName,
                            status: 'downloading',
                            percent,
                            loaded,
                            total: contentLength,
                            speedBps,
                            etaSeconds,
                            phase: 'Downloading file…',
                        });
                    }
                }
            }

            blob = new Blob(chunks, { type: contentType });
        } else {
            blob = await res.blob();
        }

        if (!blob || blob.size === 0) {
            throw new Error('Downloaded file was empty.');
        }

        const totalTimeSec = ((performance.now() - startTime) / 1000).toFixed(1);

        // Trigger browser save dialog
        const blobUrl = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = resolvedName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => window.URL.revokeObjectURL(blobUrl), 8000);

        const donePayload = {
            filename: resolvedName,
            status: 'done',
            percent: 100,
            loaded: blob.size,
            total: blob.size,
            speedBps: 0,
            etaSeconds: 0,
            elapsedSec: totalTimeSec,
            phase: `Completed in ${totalTimeSec}s`,
        };
        notify(donePayload);

        return { filename: resolvedName, size: blob.size, elapsedSec: totalTimeSec };
    } catch (err) {
        notify({
            status: 'error',
            percent: 0,
            phase: err.message || 'Download failed',
            error: err.message || 'Download failed',
        });
        throw err;
    }
}
