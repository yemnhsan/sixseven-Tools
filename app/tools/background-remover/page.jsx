'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { saveLocalUrlWithProgress } from '@/lib/client-download';

const BACKDROPS = [
    { id: 'transparent', label: 'Transparent', color: null, preview: 'checker' },
    { id: 'white', label: 'Passport White', color: '#ffffff' },
    { id: 'sky', label: 'Passport Sky', color: '#60a5fa' },
    { id: 'blue', label: 'Studio Blue', color: '#1d4ed8' },
    { id: 'red', label: 'ID Red', color: '#dc2626' },
    { id: 'gray', label: 'Soft Gray', color: '#e4e4e7' },
];

/**
 * Border-seeded perceptual color flood-fill + extra user seed points + soft edge matting.
 * Preserves interior subject colors cleanly while removing studio/wall/paper backgrounds.
 */
function processBackgroundRemoval(img, { tolerance, feather, extraSeeds, backdropColor, removeAllMatching }) {
    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    const W = Math.max(1, Math.round(img.naturalWidth * scale));
    const H = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, W, H);

    const imgData = ctx.getImageData(0, 0, W, H);
    const d = imgData.data;

    // 1. Sample border pixels to build background color cluster
    const borderSamples = [];
    const stepX = Math.max(1, Math.floor(W / 32));
    const stepY = Math.max(1, Math.floor(H / 32));
    const pushPx = (x, y) => {
        const i = (y * W + x) * 4;
        if (d[i + 3] > 20) borderSamples.push([d[i], d[i + 1], d[i + 2]]);
    };
    for (let x = 0; x < W; x += stepX) {
        pushPx(x, 0);
        pushPx(x, H - 1);
    }
    for (let y = 0; y < H; y += stepY) {
        pushPx(0, y);
        pushPx(W - 1, y);
    }

    // Perceptual redmean RGB distance (0..765)
    const colorDist = (r1, g1, b1, r2, g2, b2) => {
        const rmean = (r1 + r2) * 0.5;
        const dr = r1 - r2;
        const dg = g1 - g2;
        const db = b1 - b2;
        return Math.sqrt((((512 + rmean) * dr * dr) >> 8) + 4 * dg * dg + (((767 - rmean) * db * db) >> 8));
    };

    // Quantize border samples into top 5 representative background centroids
    const buckets = new Map();
    for (const [r, g, b] of borderSamples) {
        const key = `${r >> 4},${g >> 4},${b >> 4}`;
        const cur = buckets.get(key);
        if (cur) {
            cur.r += r;
            cur.g += g;
            cur.b += b;
            cur.n++;
        } else {
            buckets.set(key, { r, g, b, n: 1 });
        }
    }
    const bgSeeds = [...buckets.values()]
        .sort((a, b) => b.n - a.n)
        .slice(0, 6)
        .map((c) => [c.r / c.n, c.g / c.n, c.b / c.n]);

    const thresh = tolerance * 3.2;
    const softBand = Math.max(8, feather * 12);

    const minDistToBg = (r, g, b) => {
        let best = 9999;
        for (let i = 0; i < bgSeeds.length; i++) {
            const dist = colorDist(r, g, b, bgSeeds[i][0], bgSeeds[i][1], bgSeeds[i][2]);
            if (dist < best) best = dist;
        }
        return best;
    };

    const alphaMask = new Uint8Array(W * H);
    alphaMask.fill(255);

    if (removeAllMatching) {
        // Global color removal mode (great for logos & signatures with enclosed loops like O, A, B)
        for (let p = 0; p < W * H; p++) {
            const i = p * 4;
            const dist = minDistToBg(d[i], d[i + 1], d[i + 2]);
            if (dist <= thresh) {
                alphaMask[p] = 0;
            } else if (dist < thresh + softBand) {
                alphaMask[p] = Math.round(((dist - thresh) / softBand) * 255);
            }
        }
    } else {
        // Contiguous border-seeded BFS flood fill (protects interior subject colors!)
        const visited = new Uint8Array(W * H);
        const queue = new Int32Array(W * H);
        let head = 0;
        let tail = 0;

        const enqueueIfBg = (x, y, refR, refG, refB) => {
            if (x < 0 || x >= W || y < 0 || y >= H) return;
            const p = y * W + x;
            if (visited[p]) return;
            const i = p * 4;
            const distBg = minDistToBg(d[i], d[i + 1], d[i + 2]);
            const distRef = refR !== null ? colorDist(d[i], d[i + 1], d[i + 2], refR, refG, refB) : 9999;
            const dist = Math.min(distBg, distRef);
            if (dist <= thresh + softBand) {
                visited[p] = 1;
                if (dist <= thresh) {
                    alphaMask[p] = 0;
                    queue[tail++] = p;
                } else {
                    alphaMask[p] = Math.round(((dist - thresh) / softBand) * 255);
                }
            }
        };

        // Seed from all 4 edges
        for (let x = 0; x < W; x++) {
            enqueueIfBg(x, 0, null, null, null);
            enqueueIfBg(x, H - 1, null, null, null);
        }
        for (let y = 0; y < H; y++) {
            enqueueIfBg(0, y, null, null, null);
            enqueueIfBg(W - 1, y, null, null, null);
        }

        // Seed from any extra user clicks (e.g. trapped pockets between arms/hair)
        for (const seed of extraSeeds) {
            const sx = Math.max(0, Math.min(W - 1, Math.round(seed.rx * W)));
            const sy = Math.max(0, Math.min(H - 1, Math.round(seed.ry * H)));
            const si = (sy * W + sx) * 4;
            bgSeeds.push([d[si], d[si + 1], d[si + 2]]);
            enqueueIfBg(sx, sy, d[si], d[si + 1], d[si + 2]);
        }

        while (head < tail) {
            const p = queue[head++];
            const x = p % W;
            const y = (p / W) | 0;
            const pi = p * 4;
            const pr = d[pi], pg = d[pi + 1], pb = d[pi + 2];
            enqueueIfBg(x + 1, y, pr, pg, pb);
            enqueueIfBg(x - 1, y, pr, pg, pb);
            enqueueIfBg(x, y + 1, pr, pg, pb);
            enqueueIfBg(x, y - 1, pr, pg, pb);
        }
    }

    // Apply alpha mask
    for (let p = 0; p < W * H; p++) {
        d[p * 4 + 3] = Math.min(d[p * 4 + 3], alphaMask[p]);
    }
    ctx.putImageData(imgData, 0, 0);

    // Composite onto solid passport/studio backdrop if selected
    if (backdropColor) {
        const out = document.createElement('canvas');
        out.width = W;
        out.height = H;
        const octx = out.getContext('2d');
        octx.fillStyle = backdropColor;
        octx.fillRect(0, 0, W, H);
        octx.drawImage(canvas, 0, 0);
        return out;
    }

    return canvas;
}

export default function BackgroundRemoverPage() {
    const fileInputRef = useRef(null);
    const imgRef = useRef(null);
    const stageRef = useRef(null);

    const [fileName, setFileName] = useState('');
    const [origUrl, setOrigUrl] = useState(null);
    const [outUrl, setOutUrl] = useState(null);
    const [outSize, setOutSize] = useState(0);
    const [processing, setProcessing] = useState(false);

    // Controls
    const [tolerance, setTolerance] = useState(26);
    const [feather, setFeather] = useState(3);
    const [removeAllMatching, setRemoveAllMatching] = useState(false);
    const [backdropId, setBackdropId] = useState('transparent');
    const [customColor, setCustomColor] = useState('#2563eb');
    const [extraSeeds, setExtraSeeds] = useState([]);
    const [showOriginal, setShowOriginal] = useState(false);

    const loadImage = useCallback((file) => {
        if (!file || !file.type.startsWith('image/')) return;
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            imgRef.current = img;
            setFileName(file.name || 'image.png');
            setOrigUrl(url);
            setExtraSeeds([]);
            setShowOriginal(false);
        };
        img.src = url;
    }, []);

    // Ctrl+V paste support
    useEffect(() => {
        const onPaste = (e) => {
            const items = e.clipboardData?.items;
            if (!items) return;
            for (const item of items) {
                if (item.type.startsWith('image/')) {
                    e.preventDefault();
                    const blob = item.getAsFile();
                    if (blob) loadImage(new File([blob], 'pasted-photo.png', { type: blob.type }));
                    return;
                }
            }
        };
        window.addEventListener('paste', onPaste);
        return () => window.removeEventListener('paste', onPaste);
    }, [loadImage]);

    // Live debounced background removal render
    useEffect(() => {
        const img = imgRef.current;
        if (!img || !origUrl) return;

        setProcessing(true);
        const timer = setTimeout(() => {
            const preset = BACKDROPS.find((b) => b.id === backdropId);
            const backdropColor =
                backdropId === 'custom' ? customColor : preset?.color || null;

            const canvas = processBackgroundRemoval(img, {
                tolerance,
                feather,
                extraSeeds,
                backdropColor,
                removeAllMatching,
            });

            const mime = backdropColor ? 'image/jpeg' : 'image/png';
            canvas.toBlob(
                (blob) => {
                    if (!blob) {
                        setProcessing(false);
                        return;
                    }
                    setOutUrl((prev) => {
                        if (prev) URL.revokeObjectURL(prev);
                        return URL.createObjectURL(blob);
                    });
                    setOutSize(blob.size);
                    setProcessing(false);
                },
                mime,
                0.95
            );
        }, 90);

        return () => clearTimeout(timer);
    }, [origUrl, tolerance, feather, extraSeeds, backdropId, customColor, removeAllMatching]);

    const handleClickToErasePocket = (e) => {
        if (showOriginal || !stageRef.current) return;
        const rect = stageRef.current.getBoundingClientRect();
        const rx = (e.clientX - rect.left) / rect.width;
        const ry = (e.clientY - rect.top) / rect.height;
        if (rx >= 0 && rx <= 1 && ry >= 0 && ry <= 1) {
            setExtraSeeds((prev) => [...prev, { rx, ry }]);
        }
    };

    const handleDownload = () => {
        if (!outUrl) return;
        const isTransparent = backdropId === 'transparent';
        const ext = isTransparent ? 'png' : 'jpg';
        const base = (fileName || 'cutout').replace(/\.[^.]+$/, '');
        saveLocalUrlWithProgress({
            url: outUrl,
            filename: `${base}-${isTransparent ? 'nobg' : backdropId}.${ext}`,
            size: outSize,
        });
    };

    return (
        <div
            className="min-h-screen py-8 sm:py-12 px-4 sm:px-6"
            style={{ background: 'var(--bg-base)' }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer?.files?.[0];
                if (f) loadImage(f);
            }}
        >
            <div className="max-w-6xl mx-auto">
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
                        Background <span className="gradient-text">Remover</span>
                    </h1>
                    <p className="text-sm sm:text-base text-zinc-600">
                        One-click transparent cutout or solid passport &amp; studio backdrop replacement. Drag &amp; drop or press Ctrl+V.
                    </p>
                </div>

                <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => loadImage(e.target.files?.[0])}
                />

                {!origUrl ? (
                    <div
                        onClick={() => fileInputRef.current?.click()}
                        className="max-w-2xl mx-auto bg-white rounded-3xl border-2 border-dashed border-zinc-300 hover:border-blue-500 p-12 text-center cursor-pointer transition shadow-xs"
                    >
                        <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto mb-4">
                            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <rect x="3" y="3" width="18" height="18" rx="3" />
                                <circle cx="9" cy="9" r="2" />
                                <path d="M21 15l-5-5L5 21" />
                            </svg>
                        </div>
                        <h2 className="font-display text-xl font-bold text-zinc-950 mb-1.5">
                            Drop a Photo, Portrait, Logo, or Signature
                        </h2>
                        <p className="text-xs sm:text-sm text-zinc-500 mb-6">
                            Or press Ctrl+V to paste directly from your clipboard
                        </p>
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                fileInputRef.current?.click();
                            }}
                            className="btn-primary px-6 py-2.5"
                        >
                            Choose Image
                        </button>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                        {/* Left Controls */}
                        <div className="lg:col-span-4 bg-white rounded-2xl border border-zinc-200 p-5 shadow-xs space-y-5">
                            <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
                                <span className="text-xs font-extrabold uppercase tracking-wider text-zinc-500">
                                    Cutout Settings
                                </span>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setOrigUrl(null);
                                        setOutUrl(null);
                                        setExtraSeeds([]);
                                    }}
                                    className="text-xs font-bold text-rose-600 cursor-pointer"
                                >
                                    New Image
                                </button>
                            </div>

                            {/* Tolerance */}
                            <div>
                                <div className="flex justify-between text-xs font-bold text-zinc-700 mb-1">
                                    <span>Sensitivity / Tolerance</span>
                                    <span>{tolerance}</span>
                                </div>
                                <input
                                    type="range"
                                    min="6"
                                    max="75"
                                    value={tolerance}
                                    onChange={(e) => setTolerance(Number(e.target.value))}
                                    className="w-full accent-blue-600"
                                />
                            </div>

                            {/* Edge Feather */}
                            <div>
                                <div className="flex justify-between text-xs font-bold text-zinc-700 mb-1">
                                    <span>Edge Smoothness</span>
                                    <span>{feather}</span>
                                </div>
                                <input
                                    type="range"
                                    min="1"
                                    max="10"
                                    value={feather}
                                    onChange={(e) => setFeather(Number(e.target.value))}
                                    className="w-full accent-blue-600"
                                />
                            </div>

                            {/* Mode Switch */}
                            <label className="flex items-start gap-2.5 text-xs font-semibold text-zinc-700 cursor-pointer p-3 rounded-xl bg-zinc-50 border border-zinc-200">
                                <input
                                    type="checkbox"
                                    checked={removeAllMatching}
                                    onChange={(e) => setRemoveAllMatching(e.target.checked)}
                                    className="mt-0.5 accent-blue-600"
                                />
                                <span>
                                    <strong className="text-zinc-900 block">Remove Enclosed Pockets (Logos / Text)</strong>
                                    Clears inner loops like O, A, B automatically
                                </span>
                            </label>

                            {/* Backdrop Replacement */}
                            <div className="space-y-2.5 pt-2 border-t border-zinc-100">
                                <span className="block text-xs font-bold text-zinc-700">
                                    Backdrop Replacement
                                </span>
                                <div className="grid grid-cols-2 gap-2">
                                    {BACKDROPS.map((b) => (
                                        <button
                                            key={b.id}
                                            type="button"
                                            onClick={() => setBackdropId(b.id)}
                                            className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold transition cursor-pointer ${
                                                backdropId === b.id
                                                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                                                    : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300'
                                            }`}
                                        >
                                            <span
                                                className="w-4 h-4 rounded-md border border-zinc-300 flex-shrink-0"
                                                style={
                                                    b.preview === 'checker'
                                                        ? {
                                                              backgroundImage:
                                                                  'linear-gradient(45deg,#ccc 25%,transparent 25%),linear-gradient(-45deg,#ccc 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#ccc 75%),linear-gradient(-45deg,transparent 75%,#ccc 75%)',
                                                              backgroundSize: '8px 8px',
                                                          }
                                                        : { background: b.color }
                                                }
                                            />
                                            <span className="truncate">{b.label}</span>
                                        </button>
                                    ))}
                                </div>

                                <div className="flex items-center justify-between pt-1">
                                    <span className="text-xs font-semibold text-zinc-600">Custom Backdrop Color</span>
                                    <input
                                        type="color"
                                        value={customColor}
                                        onChange={(e) => {
                                            setCustomColor(e.target.value);
                                            setBackdropId('custom');
                                        }}
                                        className="w-9 h-8 rounded-lg border border-zinc-300 cursor-pointer"
                                    />
                                </div>
                            </div>

                            {extraSeeds.length > 0 && (
                                <button
                                    type="button"
                                    onClick={() => setExtraSeeds([])}
                                    className="w-full py-2 rounded-xl border border-zinc-200 bg-zinc-50 text-xs font-bold text-zinc-600 hover:text-zinc-950 cursor-pointer"
                                >
                                    Reset Clicked Pockets ({extraSeeds.length})
                                </button>
                            )}

                            <button
                                type="button"
                                disabled={!outUrl || processing}
                                onClick={handleDownload}
                                className="btn-primary w-full justify-center py-3 text-sm disabled:opacity-50"
                            >
                                Download {backdropId === 'transparent' ? 'Transparent PNG' : 'Backdrop JPG'}
                            </button>
                        </div>

                        {/* Right Live Cutout Preview */}
                        <div className="lg:col-span-8 bg-white rounded-2xl border border-zinc-200 overflow-hidden shadow-xs">
                            <div className="px-4 py-3 border-b border-zinc-100 bg-zinc-50 flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-zinc-600">
                                    {processing
                                        ? 'Refining cutout…'
                                        : 'Tip: Click any leftover background pocket on the image to erase it'}
                                </span>
                                <button
                                    type="button"
                                    onMouseDown={() => setShowOriginal(true)}
                                    onMouseUp={() => setShowOriginal(false)}
                                    onMouseLeave={() => setShowOriginal(false)}
                                    onClick={() => setShowOriginal((v) => !v)}
                                    className="px-3 py-1 rounded-lg text-xs font-bold border border-zinc-300 bg-white text-zinc-700 cursor-pointer"
                                >
                                    {showOriginal ? 'Showing Original' : 'Compare Original'}
                                </button>
                            </div>

                            <div
                                className="p-6 min-h-[420px] flex items-center justify-center"
                                style={{
                                    backgroundImage:
                                        'linear-gradient(45deg, #f1f5f9 25%, transparent 25%), linear-gradient(-45deg, #f1f5f9 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #f1f5f9 75%), linear-gradient(-45deg, transparent 75%, #f1f5f9 75%)',
                                    backgroundSize: '20px 20px',
                                    backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
                                }}
                            >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                    ref={stageRef}
                                    src={showOriginal ? origUrl : outUrl || origUrl}
                                    alt="Background removed preview"
                                    onClick={handleClickToErasePocket}
                                    className="max-h-[480px] max-w-full rounded-lg shadow-md cursor-crosshair object-contain"
                                />
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
