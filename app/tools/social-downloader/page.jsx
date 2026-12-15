'use client';

import { useState, useRef } from 'react';
import Link from 'next/link';
import { useLanguage } from '@/contexts/LanguageContext';
import { detectPlatform, isValidUrl, normalizeUrl, formatFileSize } from '@/lib/utils';
import { formatBytesCompact, formatEta } from '@/lib/client-download';
import ErrorMessage from '@/components/ErrorMessage';

/* ─── Official Platform Brand SVG Icons ─────────────────────────────────── */
function PlatformIcon({ id, size = 18 }) {
    switch (id) {
        case 'youtube':
            return (
                <svg width={size} height={size} viewBox="0 0 24 24" fill="#FF0000" aria-hidden="true">
                    <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
                </svg>
            );
        case 'tiktok':
            return (
                <svg width={size} height={size} viewBox="0 0 24 24" fill="#09090b" aria-hidden="true">
                    <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z" />
                </svg>
            );
        case 'instagram':
            return (
                <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
                    <defs>
                        <linearGradient id="ig-brand-grad" x1="0%" y1="100%" x2="100%" y2="0%">
                            <stop offset="0%" stopColor="#FD5949" />
                            <stop offset="50%" stopColor="#D6249F" />
                            <stop offset="100%" stopColor="#285AEB" />
                        </linearGradient>
                    </defs>
                    <path fill="url(#ig-brand-grad)" d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
                </svg>
            );
        case 'facebook':
            return (
                <svg width={size} height={size} viewBox="0 0 24 24" fill="#1877F2" aria-hidden="true">
                    <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
                </svg>
            );
        case 'pinterest':
            return (
                <svg width={size} height={size} viewBox="0 0 24 24" fill="#E60023" aria-hidden="true">
                    <path d="M12.017 0C5.396 0 .029 5.367.029 11.987c0 5.079 3.158 9.417 7.618 11.162-.105-.949-.199-2.403.041-3.439.219-.937 1.406-5.957 1.406-5.957s-.359-.72-.359-1.781c0-1.663.967-2.911 2.168-2.911 1.024 0 1.518.769 1.518 1.688 0 1.029-.653 2.567-.992 3.992-.285 1.193.6 2.165 1.775 2.165 2.128 0 3.768-2.245 3.768-5.487 0-2.861-2.063-4.869-5.008-4.869-3.41 0-5.409 2.562-5.409 5.199 0 1.033.394 2.143.889 2.741.099.12.112.225.085.345-.09.375-.293 1.199-.334 1.363-.053.225-.172.271-.401.165-1.495-.69-2.433-2.878-2.433-4.646 0-3.776 2.748-7.252 7.92-7.252 4.158 0 7.392 2.967 7.392 6.923 0 4.135-2.607 7.462-6.233 7.462-1.214 0-2.354-.629-2.758-1.379l-.749 2.848c-.269 1.045-1.004 2.352-1.498 3.146 1.123.345 2.306.535 3.55.535 6.607 0 11.985-5.365 11.985-11.987C23.97 5.39 18.592.026 11.985.026L12.017 0z" />
                </svg>
            );
        case 'twitter':
            return (
                <svg width={size} height={size} viewBox="0 0 24 24" fill="#09090b" aria-hidden="true">
                    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
            );
        case 'reddit':
            return (
                <svg width={size} height={size} viewBox="0 0 24 24" fill="#FF4500" aria-hidden="true">
                    <path d="M12 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0zm5.01 4.744c.688 0 1.25.561 1.25 1.249a1.25 1.25 0 0 1-2.498.056l-2.597-.547-.8 3.747c1.824.07 3.48.632 4.674 1.488.308-.309.73-.491 1.207-.491.968 0 1.754.786 1.754 1.754 0 .716-.435 1.333-1.01 1.614a3.111 3.111 0 0 1 .042.52c0 2.694-3.13 4.87-7.004 4.87-3.874 0-7.004-2.176-7.004-4.87 0-.183.015-.366.043-.534A1.748 1.748 0 0 1 4.028 12c0-.968.786-1.754 1.754-1.754.463 0 .898.196 1.207.49 1.207-.883 2.878-1.43 4.744-1.487l.885-4.182a.342.342 0 0 1 .14-.197.35.35 0 0 1 .238-.042l2.906.617a1.214 1.214 0 0 1 1.108-.701zM9.25 12C8.561 12 8 12.562 8 13.25c0 .687.561 1.248 1.25 1.248.687 0 1.248-.561 1.248-1.249 0-.688-.561-1.249-1.249-1.249zm5.5 0c-.687 0-1.248.561-1.248 1.25 0 .687.561 1.248 1.249 1.248.688 0 1.249-.561 1.249-1.249 0-.687-.562-1.249-1.25-1.249zm-5.466 3.99a.327.327 0 0 0-.231.094.33.33 0 0 0 0 .463c.842.842 2.484.913 2.961.913.477 0 2.105-.056 2.961-.913a.361.361 0 0 0 .029-.463.33.33 0 0 0-.464 0c-.547.533-1.684.73-2.512.73-.828 0-1.979-.196-2.512-.73a.326.326 0 0 0-.232-.095z" />
                </svg>
            );
        case 'vimeo':
            return (
                <svg width={size} height={size} viewBox="0 0 24 24" fill="#1AB7EA" aria-hidden="true">
                    <path d="M23.977 6.416c-.105 2.338-1.739 5.543-4.894 9.609-3.268 4.247-6.026 6.37-8.29 6.37-1.409 0-2.578-1.294-3.553-3.881L5.322 11.4C4.603 8.816 3.834 7.522 3.01 7.522c-.179 0-.806.378-1.881 1.132L0 7.197c1.185-1.044 2.351-2.084 3.501-3.128C5.08 2.701 6.266 1.984 7.055 1.91c1.867-.18 3.016 1.1 3.447 3.838.465 2.953.789 4.789.971 5.507.539 2.45 1.131 3.674 1.776 3.674.502 0 1.256-.796 2.265-2.385 1.004-1.589 1.54-2.797 1.612-3.628.144-1.371-.395-2.061-1.614-2.061-.574 0-1.167.121-1.777.391 1.186-3.868 3.434-5.757 6.762-5.637 2.473.06 3.628 1.664 3.493 4.797l-.013.01z" />
                </svg>
            );
        case 'soundcloud':
            return (
                <svg width={size} height={size} viewBox="0 0 24 24" fill="#FF5500" aria-hidden="true">
                    <path d="M1.175 12.225c-.051 0-.094.046-.101.1l-.233 2.154.233 2.105c.007.058.05.098.101.098.05 0 .09-.04.099-.098l.255-2.105-.27-2.154c-.009-.06-.052-.1-.084-.1zm-.899.828c-.06 0-.091.037-.104.094L0 14.479l.165 1.308c.014.057.045.094.09.094s.089-.037.099-.094l.19-1.308-.19-1.334c-.01-.057-.045-.094-.078-.094zm1.83-1.229c-.061 0-.12.045-.12.104l-.21 2.563.225 2.458c0 .06.045.104.106.104.061 0 .12-.044.12-.104l.24-2.458-.24-2.563c0-.06-.059-.104-.121-.104zm.945-.089c-.075 0-.135.06-.15.135l-.193 2.64.21 2.544c.016.077.075.138.149.138.075 0 .135-.061.15-.15l.24-2.532-.24-2.623c0-.075-.06-.152-.166-.152zm1.155.36c-.005-.09-.075-.149-.159-.149-.09 0-.158.06-.164.149l-.217 2.43.2 2.563c0 .09.075.157.159.157.074 0 .148-.068.148-.158l.227-2.563-.194-2.429zm.803-1.709c-.09 0-.165.075-.179.165l-.18 3.972.18 2.547c.014.09.089.165.179.165.091 0 .165-.075.179-.165l.211-2.547-.211-3.972c-.014-.09-.088-.165-.179-.165zm.993-.493c-.105 0-.194.089-.194.194l-.165 4.465.165 2.547c0 .104.089.193.194.193.105 0 .193-.089.193-.193l.195-2.547-.195-4.465c0-.105-.088-.194-.193-.194zm1.036-.463c-.119 0-.21.09-.224.209l-.149 4.928.149 2.533c.014.119.105.209.224.209.119 0 .209-.09.224-.209l.164-2.533-.164-4.928c-.015-.119-.105-.209-.224-.209zm1.121-.314c-.135 0-.24.105-.24.239l-.135 5.242.135 2.519c0 .134.105.239.24.239s.239-.105.239-.239l.15-2.519-.15-5.242c0-.134-.104-.239-.239-.239zm1.139-.044c-.149 0-.254.119-.269.254l-.12 5.286.12 2.518c.015.135.12.254.269.254.135 0 .254-.119.254-.254l.135-2.518-.135-5.286c0-.135-.119-.254-.254-.254zm1.136.329c-.149 0-.269.119-.284.269l-.105 4.957.105 2.504c.015.149.135.268.284.268s.269-.119.284-.268l.12-2.504-.12-4.957c-.015-.15-.135-.269-.284-.269zm10.223 1.469c-.389 0-.762.08-1.106.224-.224-2.563-2.369-4.572-4.991-4.572-.644 0-1.273.134-1.828.359-.21.09-.269.179-.269.359v9.156c0 .194.15.344.344.359h7.85c1.588 0 2.877-1.288 2.877-2.877 0-1.588-1.289-3.008-2.877-3.008z" />
                </svg>
            );
        default:
            return null;
    }
}

const PLATFORMS = [
    { id: 'youtube', label: 'YouTube', color: '#FF0000' },
    { id: 'tiktok', label: 'TikTok', color: '#09090b' },
    { id: 'instagram', label: 'Instagram', color: '#E1306C' },
    { id: 'facebook', label: 'Facebook', color: '#1877F2' },
    { id: 'pinterest', label: 'Pinterest', color: '#E60023' },
    { id: 'twitter', label: 'X / Twitter', color: '#09090b' },
    { id: 'reddit', label: 'Reddit', color: '#FF4500' },
    { id: 'vimeo', label: 'Vimeo', color: '#1AB7EA' },
    { id: 'soundcloud', label: 'SoundCloud', color: '#FF5500' },
];

const QUALITIES = [
    { id: '1080', label: '1080p Full HD', desc: 'Best sharpness' },
    { id: '720', label: '720p HD', desc: 'Balanced size' },
    { id: '480', label: '480p Fast', desc: 'Lightweight' },
];

export default function SocialDownloaderPage() {
    const { t } = useLanguage();
    const [url, setUrl] = useState('');
    const [format, setFormat] = useState('mp4');
    const [quality, setQuality] = useState('1080');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [successInfo, setSuccessInfo] = useState(null);
    const [detectedPlatform, setDetectedPlatform] = useState(null);

    // Live download progress state (% done, MB done / total MB, speed, ETA, elapsed)
    const [progressState, setProgressState] = useState(null);
    const elapsedTimerRef = useRef(null);

    const updateUrl = (raw) => {
        setUrl(raw);
        setError('');
        setSuccessInfo(null);

        const trimmed = raw.trim();
        if (trimmed && isValidUrl(trimmed)) {
            setDetectedPlatform(detectPlatform(trimmed));
        } else {
            setDetectedPlatform(null);
        }
    };

    const handlePasteClick = async () => {
        try {
            const text = await navigator.clipboard.readText();
            if (text && text.trim()) {
                updateUrl(text.trim());
            } else {
                setError('Clipboard is empty. Copy a video link first.');
            }
        } catch {
            setError('Could not read clipboard automatically — click the box and press Ctrl+V.');
        }
    };

    const handleDownload = async (e) => {
        if (e) e.preventDefault();

        const cleaned = normalizeUrl(url);
        if (!cleaned) {
            setError('Please enter a video or audio URL.');
            return;
        }

        if (!isValidUrl(cleaned)) {
            setError(t('errors.invalidUrl') || 'Invalid URL format.');
            return;
        }

        const platform = detectPlatform(cleaned);
        if (!platform) {
            setError('Unsupported platform. Try YouTube, TikTok, Instagram, Facebook, Pinterest, X/Twitter, Reddit, Vimeo, or SoundCloud.');
            return;
        }

        setLoading(true);
        setError('');
        setSuccessInfo(null);
        const startedAt = performance.now();

        setProgressState({
            percent: 2,
            title: '',
            phase: 'Starting download engine…',
            loadedBytes: 0,
            totalBytes: 0,
            speedText: '',
            etaText: '',
            elapsedSec: '0.0',
        });

        clearInterval(elapsedTimerRef.current);
        elapsedTimerRef.current = setInterval(() => {
            const sec = ((performance.now() - startedAt) / 1000).toFixed(1);
            setProgressState((prev) => (prev ? { ...prev, elapsedSec: sec } : prev));
        }, 200);

        try {
            // Stage 1: Real-time NDJSON progress stream while preparing & merging media
            const streamRes = await fetch('/api/download/stream', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ url: cleaned, format, quality }),
            });

            if (!streamRes.body) {
                throw new Error('Streaming is unavailable in this browser.');
            }

            const reader = streamRes.body.getReader();
            const decoder = new TextDecoder();
            let buf = '';
            let readyJob = null;
            let useDirectStream = false;

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                buf += decoder.decode(value, { stream: true });
                const lines = buf.split('\n');
                buf = lines.pop() || '';

                for (const line of lines) {
                    if (!line.trim()) continue;
                    let evt;
                    try {
                        evt = JSON.parse(line);
                    } catch {
                        continue;
                    }

                    if (evt.type === 'error') {
                        throw new Error(evt.error || 'Failed to prepare media.');
                    } else if (evt.type === 'direct') {
                        useDirectStream = true;
                        setProgressState((prev) => ({
                            ...(prev || {}),
                            percent: 12,
                            phase: `Connecting directly to ${platform}…`,
                        }));
                    } else if (evt.type === 'meta') {
                        setProgressState((prev) => (prev ? { ...prev, title: evt.title || prev.title } : prev));
                    } else if (evt.type === 'progress') {
                        setProgressState((prev) => ({
                            ...(prev || {}),
                            percent: Math.max(prev?.percent || 0, evt.percent || 0),
                            phase: evt.phase || prev?.phase || 'Downloading…',
                            loadedBytes: evt.loadedBytes ?? prev?.loadedBytes ?? 0,
                            totalBytes: evt.totalBytes ?? prev?.totalBytes ?? 0,
                            speedText: evt.speedText ?? prev?.speedText ?? '',
                            etaText: evt.etaText ? `~${evt.etaText} left` : prev?.etaText ?? '',
                        }));
                    } else if (evt.type === 'ready') {
                        readyJob = evt;
                        setProgressState((prev) => ({
                            ...(prev || {}),
                            percent: 88,
                            phase: 'Saving file to your device…',
                            loadedBytes: 0,
                            totalBytes: evt.size || 0,
                            etaText: 'almost done…',
                        }));
                    }
                }
            }

            if (!useDirectStream && !readyJob?.jobId) {
                throw new Error('Download did not finish cleanly. Please try again.');
            }

            // Stage 2: Fetch media stream — either direct from POST /api/download (serverless cloud)
            // or from prepared /api/download/file?id=... (yt-dlp host) with live byte progress!
            const fileRes = useDirectStream
                ? await fetch('/api/download', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ url: cleaned, format, quality }),
                  })
                : await fetch(`/api/download/file?id=${encodeURIComponent(readyJob.jobId)}`);

            if (!fileRes.ok) {
                const errJson = await fileRes.json().catch(() => ({}));
                throw new Error(errJson.error || 'Could not download media file.');
            }

            const totalSize = parseInt(fileRes.headers.get('Content-Length') || String(readyJob?.size || 0), 10) || 0;
            const contentType = fileRes.headers.get('Content-Type') || readyJob?.mimeType || 'video/mp4';
            const disp = fileRes.headers.get('Content-Disposition') || '';
            const utf8Match = disp.match(/filename\*=UTF-8''([^;\r\n]+)/i);
            const asciiMatch = disp.match(/filename="([^"]+)"/i);
            const headerFilename = utf8Match
                ? decodeURIComponent(utf8Match[1])
                : asciiMatch
                ? asciiMatch[1]
                : '';
            const filename = readyJob?.filename || headerFilename || `${platform}_${Date.now()}.${format}`;

            const pctBase = useDirectStream ? 15 : 88;
            const pctSpan = useDirectStream ? 84 : 12;

            let blob;
            if (fileRes.body && typeof fileRes.body.getReader === 'function') {
                const fileReader = fileRes.body.getReader();
                const chunks = [];
                let savedBytes = 0;
                const transferStart = performance.now();
                let lastUi = 0;

                while (true) {
                    const { done, value } = await fileReader.read();
                    if (done) break;
                    if (value) {
                        chunks.push(value);
                        savedBytes += value.byteLength;
                        const now = performance.now();
                        if (now - lastUi > 60 || (totalSize > 0 && savedBytes >= totalSize)) {
                            lastUi = now;
                            const dt = Math.max(0.05, (now - transferStart) / 1000);
                            const bps = savedBytes / dt;
                            const saveFrac = totalSize > 0 ? Math.min(1, savedBytes / totalSize) : 0.55;
                            const overallPct = Math.min(99, Math.round(pctBase + saveFrac * pctSpan));
                            const eta = totalSize > 0 && bps > 0 ? formatEta((totalSize - savedBytes) / bps) : '';

                            setProgressState((prev) => ({
                                ...(prev || {}),
                                percent: overallPct,
                                phase: useDirectStream ? 'Downloading media…' : 'Saving file to your device…',
                                loadedBytes: savedBytes,
                                totalBytes: totalSize,
                                speedText: bps > 0 ? `${formatBytesCompact(bps)}/s` : '',
                                etaText: eta,
                            }));
                        }
                    }
                }
                blob = new Blob(chunks, { type: contentType });
            } else {
                blob = await fileRes.blob();
            }

            if (!blob || blob.size === 0) {
                throw new Error('Received an empty file. Please verify the link is public.');
            }

            const downloadUrl = window.URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = downloadUrl;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            setTimeout(() => window.URL.revokeObjectURL(downloadUrl), 8000);

            const totalSeconds = ((performance.now() - startedAt) / 1000).toFixed(1);

            setSuccessInfo({
                filename,
                size: formatFileSize(blob.size),
                elapsedSec: totalSeconds,
                platform,
            });
            setProgressState(null);
        } catch (err) {
            setError(err.message || 'Failed to download media.');
            setProgressState(null);
        } finally {
            clearInterval(elapsedTimerRef.current);
            setLoading(false);
        }
    };

    const activePlatformMeta = PLATFORMS.find((p) => p.id === detectedPlatform);

    return (
        <div className="min-h-screen py-10 px-4 sm:px-6" style={{ background: 'var(--bg-base)' }}>
            <div className="max-w-3xl mx-auto">
                {/* Back Link */}
                <div className="mb-6">
                    <Link
                        href="/#tools-section"
                        className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-500 hover:text-blue-600 transition-colors"
                        style={{ textDecoration: 'none' }}
                    >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M19 12H5M12 19l-7-7 7-7" />
                        </svg>
                        All Tools
                    </Link>
                </div>

                {/* Header */}
                <div className="text-center mb-10">
                    <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight mb-3 text-zinc-950">
                        Video &amp; Audio <span className="gradient-text">Downloader</span>
                    </h1>
                    <p className="text-zinc-600 text-sm sm:text-base max-w-xl mx-auto">
                        Download HD MP4 videos and MP3 audio from YouTube, TikTok, Instagram, Facebook, Pinterest, X/Twitter, Reddit, Vimeo &amp; SoundCloud.
                    </p>
                </div>

                {/* Main Card */}
                <form onSubmit={handleDownload} className="tool-card space-y-6">
                    <ErrorMessage message={error} />

                    {/* Completion Banner */}
                    {successInfo && !loading && (
                        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex items-start justify-between gap-3">
                            <div className="flex items-start gap-3 min-w-0">
                                <svg className="w-5 h-5 text-emerald-600 flex-shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                                    <polyline points="20 6 9 17 4 12" />
                                </svg>
                                <div className="min-w-0">
                                    <p className="font-bold">100% Downloaded in {successInfo.elapsedSec}s!</p>
                                    <p className="text-xs text-emerald-800 truncate mt-0.5">
                                        {successInfo.filename} ({successInfo.size})
                                    </p>
                                </div>
                            </div>
                            <span className="font-mono-code text-xs font-extrabold px-2.5 py-1 rounded-full bg-emerald-200/70 text-emerald-900 flex-shrink-0">
                                100%
                            </span>
                        </div>
                    )}

                    {/* LIVE REAL-TIME DOWNLOAD PROGRESS PANEL */}
                    {loading && progressState && (
                        <div className="p-4 sm:p-5 rounded-2xl bg-zinc-950 text-white border border-zinc-800 space-y-3 shadow-lg">
                            <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                    <div className="flex items-center gap-2">
                                        <span className="w-2 h-2 rounded-full bg-blue-400 animate-ping" />
                                        <span className="text-xs font-bold text-blue-300 uppercase tracking-wider">
                                            {progressState.phase}
                                        </span>
                                    </div>
                                    {progressState.title && (
                                        <p className="text-sm font-semibold text-zinc-100 truncate mt-1">
                                            {progressState.title}
                                        </p>
                                    )}
                                </div>
                                <span className="font-mono-code text-2xl sm:text-3xl font-extrabold text-white tracking-tight flex-shrink-0">
                                    {progressState.percent}%
                                </span>
                            </div>

                            {/* Animated Percentage Bar */}
                            <div className="w-full h-3 rounded-full bg-white/10 overflow-hidden">
                                <div
                                    className="h-full rounded-full transition-all duration-200 ease-out"
                                    style={{
                                        width: `${Math.max(3, progressState.percent)}%`,
                                        background: 'linear-gradient(90deg, #3b82f6 0%, #6366f1 50%, #10b981 100%)',
                                    }}
                                />
                            </div>

                            {/* Live MB Done / Total MB, Speed & Remaining Time */}
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono-code text-zinc-300 pt-0.5">
                                <span>
                                    {progressState.totalBytes > 0
                                        ? `${formatBytesCompact(progressState.loadedBytes)} / ${formatBytesCompact(progressState.totalBytes)}`
                                        : progressState.loadedBytes > 0
                                        ? `${formatBytesCompact(progressState.loadedBytes)} downloaded`
                                        : 'Preparing stream…'}
                                </span>

                                <div className="flex items-center gap-3 text-zinc-400">
                                    {progressState.speedText && (
                                        <span className="text-emerald-400 font-semibold">{progressState.speedText}</span>
                                    )}
                                    {progressState.etaText && (
                                        <span className="text-blue-300 font-semibold">{progressState.etaText}</span>
                                    )}
                                    <span>Elapsed: {progressState.elapsedSec}s</span>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* URL Input + Paste Button */}
                    <div>
                        <div className="flex items-center justify-between mb-2">
                            <label htmlFor="url" className="text-sm font-bold text-zinc-900">
                                Media URL
                            </label>
                            {activePlatformMeta && (
                                <span
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border"
                                    style={{
                                        background: `${activePlatformMeta.color}0D`,
                                        borderColor: `${activePlatformMeta.color}30`,
                                        color: activePlatformMeta.color,
                                    }}
                                >
                                    <PlatformIcon id={activePlatformMeta.id} size={14} />
                                    {activePlatformMeta.label} detected
                                </span>
                            )}
                        </div>

                        <div className="flex gap-2">
                            <input
                                type="text"
                                id="url"
                                value={url}
                                disabled={loading}
                                onChange={(e) => updateUrl(e.target.value)}
                                placeholder="Paste YouTube, TikTok, Instagram, Facebook, Pinterest, or X link…"
                                className="input-field flex-1"
                                autoComplete="off"
                            />
                            <button
                                type="button"
                                disabled={loading}
                                onClick={handlePasteClick}
                                className="px-4 rounded-xl border border-zinc-300 bg-white hover:border-zinc-900 text-xs font-bold text-zinc-700 hover:text-zinc-950 transition cursor-pointer whitespace-nowrap disabled:opacity-50"
                            >
                                Paste
                            </button>
                            {url && !loading && (
                                <button
                                    type="button"
                                    onClick={() => updateUrl('')}
                                    className="px-3 rounded-xl border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 text-xs font-bold text-zinc-500 cursor-pointer"
                                    aria-label="Clear URL"
                                >
                                    ✕
                                </button>
                            )}
                        </div>
                    </div>

                    {/* Format Toggle Cards */}
                    <div>
                        <label className="block text-sm font-bold text-zinc-900 mb-2.5">
                            Output Format
                        </label>
                        <div className="grid grid-cols-2 gap-3">
                            <button
                                type="button"
                                disabled={loading}
                                onClick={() => setFormat('mp4')}
                                className={`p-3.5 rounded-xl border text-left transition cursor-pointer disabled:opacity-60 ${
                                    format === 'mp4'
                                        ? 'border-blue-600 bg-blue-50/70 shadow-xs'
                                        : 'border-zinc-200 bg-white hover:border-zinc-300'
                                }`}
                            >
                                <div className="text-sm font-bold text-zinc-950">Video (MP4)</div>
                                <div className="text-xs text-zinc-500 mt-0.5">
                                    H.264 HD video with audio
                                </div>
                            </button>

                            <button
                                type="button"
                                disabled={loading}
                                onClick={() => setFormat('mp3')}
                                className={`p-3.5 rounded-xl border text-left transition cursor-pointer disabled:opacity-60 ${
                                    format === 'mp3'
                                        ? 'border-blue-600 bg-blue-50/70 shadow-xs'
                                        : 'border-zinc-200 bg-white hover:border-zinc-300'
                                }`}
                            >
                                <div className="text-sm font-bold text-zinc-950">Audio Only (MP3)</div>
                                <div className="text-xs text-zinc-500 mt-0.5">
                                    High-bitrate MP3 soundtrack
                                </div>
                            </button>
                        </div>
                    </div>

                    {/* Video Quality Selector */}
                    {format === 'mp4' && (
                        <div>
                            <label className="block text-sm font-bold text-zinc-900 mb-2">
                                Max Resolution
                            </label>
                            <div className="grid grid-cols-3 gap-2.5">
                                {QUALITIES.map((q) => (
                                    <button
                                        key={q.id}
                                        type="button"
                                        disabled={loading}
                                        onClick={() => setQuality(q.id)}
                                        className={`p-2.5 rounded-xl border text-center transition cursor-pointer disabled:opacity-60 ${
                                            quality === q.id
                                                ? 'border-zinc-950 bg-zinc-950 text-white'
                                                : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-300'
                                        }`}
                                    >
                                        <div className="text-xs font-bold">{q.label}</div>
                                        <div
                                            className={`text-[10px] mt-0.5 ${
                                                quality === q.id ? 'text-zinc-300' : 'text-zinc-400'
                                            }`}
                                        >
                                            {q.desc}
                                        </div>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Download Button */}
                    <button
                        type="submit"
                        disabled={loading || !url.trim() || !detectedPlatform}
                        className="btn-primary w-full justify-center py-3.5 text-sm disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        {loading ? (
                            <span className="flex items-center justify-center gap-2">
                                <span className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                                <span>
                                    Downloading… {progressState ? `${progressState.percent}%` : ''}
                                </span>
                            </span>
                        ) : (
                            <>
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                                    <polyline points="7 10 12 15 17 10" />
                                    <line x1="12" y1="15" x2="12" y2="3" />
                                </svg>
                                Download {format === 'mp3' ? 'MP3 Audio' : `${quality}p MP4 Video`}
                            </>
                        )}
                    </button>
                </form>

                {/* Supported Platforms Strip with Real Brand Icons */}
                <div className="mt-8 p-6 bg-white border border-zinc-200 rounded-2xl shadow-xs">
                    <h3 className="text-xs font-mono-code font-bold uppercase tracking-wider text-zinc-400 mb-4">
                        Supported Platforms ({PLATFORMS.length})
                    </h3>
                    <div className="flex flex-wrap gap-2.5">
                        {PLATFORMS.map((p) => {
                            const active = detectedPlatform === p.id;
                            return (
                                <span
                                    key={p.id}
                                    className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition ${
                                        active
                                            ? 'border-blue-500 bg-blue-50 text-blue-700 shadow-xs'
                                            : 'border-zinc-200 bg-zinc-50/70 text-zinc-800 hover:bg-white hover:border-zinc-300'
                                    }`}
                                >
                                    <PlatformIcon id={p.id} size={16} />
                                    {p.label}
                                </span>
                            );
                        })}
                    </div>
                </div>
            </div>
        </div>
    );
}
