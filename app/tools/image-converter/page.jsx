'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { PDFDocument } from 'pdf-lib';
import LoadingSpinner from '@/components/LoadingSpinner';
import { saveLocalUrlWithProgress, formatBytesCompact } from '@/lib/client-download';

const TARGET_FORMATS = [
    { id: 'image/webp', ext: 'webp', label: 'WEBP', desc: 'Smallest web size' },
    { id: 'image/png', ext: 'png', label: 'PNG', desc: 'Lossless + alpha' },
    { id: 'image/jpeg', ext: 'jpg', label: 'JPEG', desc: 'Universal photo' },
    { id: 'image/avif', ext: 'avif', label: 'AVIF', desc: 'Next-gen compact' },
    { id: 'image/bmp', ext: 'bmp', label: 'BMP', desc: 'Uncompressed bitmap' },
    { id: 'image/x-icon', ext: 'ico', label: 'ICO', desc: 'Favicon (64×64)' },
    { id: 'application/pdf', ext: 'pdf', label: 'PDF', desc: 'Print-ready document' },
    { id: 'image/svg+xml', ext: 'svg', label: 'SVG', desc: 'Scalable wrapper' },
];

/**
 * Real 24-bit uncompressed Windows BMP binary encoder
 */
function canvasToBmpBlob(canvas) {
    const w = canvas.width;
    const h = canvas.height;
    const ctx = canvas.getContext('2d');
    const data = ctx.getImageData(0, 0, w, h).data;
    const rowStride = Math.floor((24 * w + 31) / 32) * 4;
    const pixelArraySize = rowStride * h;
    const fileSize = 54 + pixelArraySize;

    const buf = new ArrayBuffer(fileSize);
    const view = new DataView(buf);
    const bytes = new Uint8Array(buf);

    // BITMAPFILEHEADER
    view.setUint8(0, 0x42); // B
    view.setUint8(1, 0x4d); // M
    view.setUint32(2, fileSize, true);
    view.setUint32(10, 54, true);

    // BITMAPINFOHEADER
    view.setUint32(14, 40, true);
    view.setInt32(18, w, true);
    view.setInt32(22, h, true); // bottom-up
    view.setUint16(26, 1, true);
    view.setUint16(28, 24, true);
    view.setUint32(34, pixelArraySize, true);

    for (let y = 0; y < h; y++) {
        const srcRow = (h - 1 - y) * w * 4;
        const dstRow = 54 + y * rowStride;
        for (let x = 0; x < w; x++) {
            const si = srcRow + x * 4;
            const di = dstRow + x * 3;
            bytes[di] = data[si + 2];     // B
            bytes[di + 1] = data[si + 1]; // G
            bytes[di + 2] = data[si];     // R
        }
    }

    return new Blob([buf], { type: 'image/bmp' });
}

/**
 * Real 64x64 Favicon ICO binary encoder
 */
async function imgToIcoBlob(srcImg) {
    const size = 64;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const scale = Math.min(size / srcImg.naturalWidth, size / srcImg.naturalHeight);
    const dw = srcImg.naturalWidth * scale;
    const dh = srcImg.naturalHeight * scale;
    ctx.drawImage(srcImg, (size - dw) / 2, (size - dh) / 2, dw, dh);

    const pngBlob = await new Promise((res) => c.toBlob(res, 'image/png'));
    const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());

    const ico = new Uint8Array(22 + pngBytes.length);
    const view = new DataView(ico.buffer);
    view.setUint16(2, 1, true);
    view.setUint16(4, 1, true);
    ico[6] = size;
    ico[7] = size;
    view.setUint16(10, 1, true);
    view.setUint16(12, 32, true);
    view.setUint32(14, pngBytes.length, true);
    view.setUint32(18, 22, true);
    ico.set(pngBytes, 22);

    return new Blob([ico], { type: 'image/x-icon' });
}

/**
 * Convert an HTMLImageElement into any target format cleanly
 */
async function convertSingleImage(img, targetFormat, quality) {
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;

    if (targetFormat === 'image/x-icon') {
        const blob = await imgToIcoBlob(img);
        return { blob, actualExt: 'ico' };
    }

    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');

    if (targetFormat === 'image/jpeg' || targetFormat === 'image/bmp') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(img, 0, 0, w, h);

    if (targetFormat === 'image/bmp') {
        return { blob: canvasToBmpBlob(c), actualExt: 'bmp' };
    }

    if (targetFormat === 'application/pdf') {
        const pngBlob = await new Promise((res) => c.toBlob(res, 'image/png'));
        const pngBytes = await pngBlob.arrayBuffer();
        const pdfDoc = await PDFDocument.create();
        const embedded = await pdfDoc.embedPng(pngBytes);
        const page = pdfDoc.addPage([w, h]);
        page.drawImage(embedded, { x: 0, y: 0, width: w, height: h });
        const pdfBytes = await pdfDoc.save({ useObjectStreams: true });
        return { blob: new Blob([pdfBytes], { type: 'application/pdf' }), actualExt: 'pdf' };
    }

    if (targetFormat === 'image/svg+xml') {
        const dataUrl = c.toDataURL('image/png');
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><image href="${dataUrl}" width="${w}" height="${h}"/></svg>`;
        return { blob: new Blob([svg], { type: 'image/svg+xml' }), actualExt: 'svg' };
    }

    // WEBP, PNG, JPEG, AVIF
    const q = targetFormat === 'image/png' ? undefined : quality / 100;
    const blob = await new Promise((res) => c.toBlob(res, targetFormat, q));

    // If browser doesn't support AVIF encoding, Chrome falls back to PNG — fallback to WEBP cleanly
    if (targetFormat === 'image/avif' && blob && blob.type !== 'image/avif') {
        const webpBlob = await new Promise((res) => c.toBlob(res, 'image/webp', q));
        return { blob: webpBlob || blob, actualExt: webpBlob ? 'webp' : 'png', avifFallback: true };
    }

    const fmtMeta = TARGET_FORMATS.find((f) => f.id === targetFormat) || TARGET_FORMATS[0];
    return { blob, actualExt: fmtMeta.ext };
}

export default function ImageConverterPage() {
    const inputRef = useRef(null);
    const [items, setItems] = useState([]);
    const [targetFormat, setTargetFormat] = useState('image/webp');
    const [quality, setQuality] = useState(90);
    const [converting, setConverting] = useState(false);
    const [notice, setNotice] = useState('');

    const addFiles = useCallback((fileList) => {
        const valid = Array.from(fileList || []).filter((f) => f.type.startsWith('image/'));
        if (valid.length === 0) return;

        valid.forEach((file) => {
            const url = URL.createObjectURL(file);
            const img = new Image();
            img.onload = () => {
                setItems((prev) => [
                    ...prev,
                    {
                        id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                        file,
                        img,
                        name: file.name || 'image.png',
                        origSize: file.size,
                        previewUrl: url,
                        width: img.naturalWidth,
                        height: img.naturalHeight,
                        convertedUrl: null,
                        convertedSize: 0,
                        convertedName: '',
                        convertedFormat: '',
                    },
                ]);
            };
            img.src = url;
        });
    }, []);

    useEffect(() => {
        const onPaste = (e) => {
            const files = [];
            for (const it of e.clipboardData?.items || []) {
                if (it.type.startsWith('image/')) {
                    const f = it.getAsFile();
                    if (f) files.push(new File([f], `pasted-${Date.now()}.png`, { type: f.type }));
                }
            }
            if (files.length > 0) {
                e.preventDefault();
                addFiles(files);
            }
        };
        window.addEventListener('paste', onPaste);
        return () => window.removeEventListener('paste', onPaste);
    }, [addFiles]);

    const convertAll = async () => {
        if (items.length === 0) return;
        setConverting(true);
        setNotice('');

        let usedAvifFallback = false;
        const updated = [];

        for (const item of items) {
            const { blob, actualExt, avifFallback } = await convertSingleImage(item.img, targetFormat, quality);
            if (avifFallback) usedAvifFallback = true;
            if (item.convertedUrl) URL.revokeObjectURL(item.convertedUrl);
            const outUrl = blob ? URL.createObjectURL(blob) : null;
            const base = item.name.replace(/\.[^.]+$/, '');
            updated.push({
                ...item,
                convertedUrl: outUrl,
                convertedSize: blob?.size || 0,
                convertedName: `${base}.${actualExt}`,
                convertedFormat: targetFormat,
            });
        }

        setItems(updated);
        setConverting(false);
        if (usedAvifFallback) {
            setNotice('Your browser does not natively encode AVIF — converted to high-efficiency WEBP instead.');
        } else {
            const fmtLabel = TARGET_FORMATS.find((f) => f.id === targetFormat)?.label || 'target format';
            setNotice(`✓ Converted ${updated.length} image(s) to ${fmtLabel}! Click Download below.`);
        }
    };

    const convertAndDownloadSingle = async (item) => {
        if (item.convertedUrl && item.convertedFormat === targetFormat) {
            saveLocalUrlWithProgress({
                url: item.convertedUrl,
                filename: item.convertedName,
                size: item.convertedSize,
            });
            return;
        }
        const { blob, actualExt } = await convertSingleImage(item.img, targetFormat, quality);
        if (!blob) return;
        const outUrl = URL.createObjectURL(blob);
        const base = item.name.replace(/\.[^.]+$/, '');
        const outName = `${base}.${actualExt}`;
        setItems((prev) =>
            prev.map((x) =>
                x.id === item.id
                    ? { ...x, convertedUrl: outUrl, convertedSize: blob.size, convertedName: outName, convertedFormat: targetFormat }
                    : x
            )
        );
        saveLocalUrlWithProgress({ url: outUrl, filename: outName, size: blob.size });
    };

    const downloadAll = () => {
        items
            .filter((it) => it.convertedUrl)
            .forEach((it, idx) => {
                setTimeout(() => {
                    saveLocalUrlWithProgress({
                        url: it.convertedUrl,
                        filename: it.convertedName,
                        size: it.convertedSize,
                    });
                }, idx * 240);
            });
    };

    const convertedCount = items.filter((i) => i.convertedUrl && i.convertedFormat === targetFormat).length;

    return (
        <div
            className="min-h-screen py-8 sm:py-12 px-4 sm:px-6"
            style={{ background: 'var(--bg-base)' }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
                e.preventDefault();
                addFiles(e.dataTransfer?.files);
            }}
        >
            <div className="max-w-4xl mx-auto">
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

                <div className="text-center max-w-2xl mx-auto mb-8">
                    <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-zinc-950 mb-2">
                        Universal Image <span className="gradient-text">Converter</span>
                    </h1>
                    <p className="text-sm sm:text-base text-zinc-600">
                        Convert any image (PNG, JPG, WEBP, AVIF, BMP, GIF, SVG) into WEBP, PNG, JPEG, AVIF, BMP, ICO, PDF, or SVG at full resolution.
                    </p>
                </div>

                <input
                    ref={inputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => addFiles(e.target.files)}
                />

                <div className="tool-card space-y-6">
                    {/* Dropzone */}
                    <div
                        onClick={() => inputRef.current?.click()}
                        className="p-8 rounded-2xl border-2 border-dashed border-zinc-300 hover:border-blue-500 text-center cursor-pointer transition bg-zinc-50/50"
                    >
                        <p className="font-display font-bold text-base text-zinc-900 mb-1">
                            Drop images here, click to browse, or press Ctrl+V
                        </p>
                        <p className="text-xs text-zinc-500">
                            Batch convert 1 or 20+ images at once into 8 different formats
                        </p>
                    </div>

                    {/* All 8 Target Formats */}
                    <div className="space-y-4">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                            {TARGET_FORMATS.map((f) => (
                                <button
                                    key={f.id}
                                    type="button"
                                    onClick={() => {
                                        setTargetFormat(f.id);
                                        setNotice('');
                                    }}
                                    className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                                        targetFormat === f.id
                                            ? 'border-blue-600 bg-blue-50/70 shadow-xs'
                                            : 'border-zinc-200 bg-white hover:border-zinc-300'
                                    }`}
                                >
                                    <div className="text-sm font-extrabold text-zinc-950">{f.label}</div>
                                    <div className="text-[11px] text-zinc-500">{f.desc}</div>
                                </button>
                            ))}
                        </div>

                        {(targetFormat === 'image/jpeg' || targetFormat === 'image/webp' || targetFormat === 'image/avif') && (
                            <div className="flex items-center gap-4">
                                <span className="text-xs font-bold text-zinc-700 whitespace-nowrap">
                                    Quality: {quality}%
                                </span>
                                <input
                                    type="range"
                                    min="20"
                                    max="100"
                                    value={quality}
                                    onChange={(e) => setQuality(Number(e.target.value))}
                                    className="w-full accent-blue-600"
                                />
                            </div>
                        )}
                    </div>

                    {notice && (
                        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold">
                            {notice}
                        </div>
                    )}

                    {/* Queue */}
                    {items.length > 0 && (
                        <div className="space-y-3">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-mono-code font-bold uppercase text-zinc-400">
                                    Queue ({items.length} {items.length === 1 ? 'image' : 'images'})
                                </span>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setItems([]);
                                        setNotice('');
                                    }}
                                    className="text-xs font-bold text-rose-600 cursor-pointer"
                                >
                                    Clear All
                                </button>
                            </div>

                            <div className="space-y-2 max-h-[380px] overflow-y-auto">
                                {items.map((it) => {
                                    const isReadyForCurrent = it.convertedUrl && it.convertedFormat === targetFormat;
                                    return (
                                        <div
                                            key={it.id}
                                            className="flex items-center justify-between gap-3 p-3 rounded-xl border border-zinc-200 bg-white"
                                        >
                                            <div className="flex items-center gap-3 min-w-0">
                                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                                <img
                                                    src={it.previewUrl}
                                                    alt={it.name}
                                                    className="w-11 h-11 rounded-lg object-cover border border-zinc-200 flex-shrink-0"
                                                />
                                                <div className="min-w-0">
                                                    <p className="text-sm font-bold text-zinc-900 truncate">
                                                        {isReadyForCurrent ? it.convertedName : it.name}
                                                    </p>
                                                    <p className="text-[11px] font-mono-code text-zinc-500">
                                                        {it.width}×{it.height} · {formatBytesCompact(it.origSize)}
                                                        {isReadyForCurrent && it.convertedSize > 0 && (
                                                            <span className="text-emerald-700 font-bold">
                                                                {' '}→ {formatBytesCompact(it.convertedSize)}
                                                            </span>
                                                        )}
                                                    </p>
                                                </div>
                                            </div>

                                            <div className="flex items-center gap-2 flex-shrink-0">
                                                <button
                                                    type="button"
                                                    onClick={() => convertAndDownloadSingle(it)}
                                                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold text-white cursor-pointer transition ${
                                                        isReadyForCurrent
                                                            ? 'bg-emerald-600 hover:bg-emerald-700'
                                                            : 'bg-blue-600 hover:bg-blue-700'
                                                    }`}
                                                >
                                                    {isReadyForCurrent ? 'Download' : 'Convert & Save'}
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setItems((prev) => prev.filter((x) => x.id !== it.id))}
                                                    className="px-2 py-1.5 rounded-lg bg-zinc-100 text-zinc-500 hover:text-rose-600 text-xs font-bold cursor-pointer"
                                                >
                                                    ✕
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>

                            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                                <button
                                    type="button"
                                    disabled={converting}
                                    onClick={convertAll}
                                    className="btn-primary flex-1 justify-center py-3 text-sm"
                                >
                                    {converting ? (
                                        <LoadingSpinner size="sm" />
                                    ) : (
                                        `Convert All (${items.length}) to ${
                                            TARGET_FORMATS.find((f) => f.id === targetFormat)?.label
                                        }`
                                    )}
                                </button>
                                {convertedCount > 0 && (
                                    <button
                                        type="button"
                                        onClick={downloadAll}
                                        className="btn-dark justify-center py-3 px-6 text-sm"
                                    >
                                        Download All ({convertedCount})
                                    </button>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
