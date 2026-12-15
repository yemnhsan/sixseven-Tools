'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';

function rgbToHex(r, g, b) {
    return (
        '#' +
        [r, g, b]
            .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
            .join('')
            .toUpperCase()
    );
}

function hexToRgb(hex) {
    const clean = (hex || '#000000').replace('#', '');
    return {
        r: parseInt(clean.slice(0, 2), 16) || 0,
        g: parseInt(clean.slice(2, 4), 16) || 0,
        b: parseInt(clean.slice(4, 6), 16) || 0,
    };
}

function relativeLuminance(hex) {
    const { r, g, b } = hexToRgb(hex);
    const toLinear = (c) => {
        const s = c / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function getContrastRatio(fgHex, bgHex) {
    const l1 = relativeLuminance(fgHex);
    const l2 = relativeLuminance(bgHex);
    const hi = Math.max(l1, l2);
    const lo = Math.min(l1, l2);
    return (hi + 0.05) / (lo + 0.05);
}

function extractDominantColors(img, count = 8) {
    const c = document.createElement('canvas');
    const size = 120;
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, size, size);
    const { data } = ctx.getImageData(0, 0, size, size);

    const buckets = new Map();
    for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 120) continue;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const key = `${r >> 5},${g >> 5},${b >> 5}`;
        const cur = buckets.get(key);
        if (cur) {
            cur.r += r; cur.g += g; cur.b += b; cur.n++;
        } else {
            buckets.set(key, { r, g, b, n: 1 });
        }
    }

    const sorted = [...buckets.values()].sort((a, b) => b.n - a.n);
    const picked = [];
    for (const item of sorted) {
        const r = Math.round(item.r / item.n);
        const g = Math.round(item.g / item.n);
        const b = Math.round(item.b / item.n);
        const tooClose = picked.some(
            (p) => Math.hypot(p.r - r, p.g - g, p.b - b) < 42
        );
        if (!tooClose) {
            picked.push({ r, g, b, hex: rgbToHex(r, g, b) });
            if (picked.length >= count) break;
        }
    }
    return picked;
}

export default function ColorPalettePage() {
    const inputRef = useRef(null);
    const [previewUrl, setPreviewUrl] = useState(null);
    const [palette, setPalette] = useState([
        { r: 9, g: 9, b: 11, hex: '#09090B' },
        { r: 37, g: 99, b: 235, hex: '#2563EB' },
        { r: 16, g: 185, b: 129, hex: '#10B981' },
        { r: 79, g: 70, b: 229, hex: '#4F46E5' },
        { r: 244, g: 63, b: 94, hex: '#F43F5E' },
        { r: 250, g: 250, b: 251, hex: '#FAFAFB' },
    ]);
    const [copied, setCopied] = useState('');

    // WCAG Contrast Checker
    const [fgColor, setFgColor] = useState('#09090B');
    const [bgColor, setBgColor] = useState('#FAFAFB');

    const loadImage = useCallback((file) => {
        if (!file || !file.type.startsWith('image/')) return;
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            const colors = extractDominantColors(img, 8);
            setPreviewUrl(url);
            if (colors.length > 0) {
                setPalette(colors);
                setFgColor(colors[0].hex);
                if (colors.length > 1) setBgColor(colors[colors.length - 1].hex);
            }
        };
        img.src = url;
    }, []);

    useEffect(() => {
        const onPaste = (e) => {
            for (const it of e.clipboardData?.items || []) {
                if (it.type.startsWith('image/')) {
                    e.preventDefault();
                    const f = it.getAsFile();
                    if (f) loadImage(f);
                    return;
                }
            }
        };
        window.addEventListener('paste', onPaste);
        return () => window.removeEventListener('paste', onPaste);
    }, [loadImage]);

    const copyVal = (val) => {
        navigator.clipboard.writeText(val);
        setCopied(val);
        setTimeout(() => setCopied(''), 1800);
    };

    const ratio = getContrastRatio(fgColor, bgColor);
    const cssExport = `:root {\n${palette.map((c, i) => `  --brand-${i + 1}: ${c.hex};`).join('\n')}\n}`;

    return (
        <div
            className="min-h-screen py-8 sm:py-12 px-4 sm:px-6"
            style={{ background: 'var(--bg-base)' }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
                e.preventDefault();
                loadImage(e.dataTransfer?.files?.[0]);
            }}
        >
            <div className="max-w-5xl mx-auto space-y-8">
                <div>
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

                <div className="text-center max-w-2xl mx-auto">
                    <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-zinc-950 mb-2">
                        Color Palette &amp; <span className="gradient-text">Contrast Studio</span>
                    </h1>
                    <p className="text-sm sm:text-base text-zinc-600">
                        Drop or press Ctrl+V on any screenshot to extract dominant brand colors, export CSS tokens, and verify WCAG 2.1 AA/AAA contrast ratios.
                    </p>
                </div>

                <input
                    ref={inputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => loadImage(e.target.files?.[0])}
                />

                {/* Image Palette Extractor */}
                <div className="tool-card space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <h2 className="font-display text-lg font-bold text-zinc-950">
                            1. Extract Palette from Image / Screenshot
                        </h2>
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={() => inputRef.current?.click()}
                                className="btn-primary text-xs py-2 px-4"
                            >
                                Upload Image (or Ctrl+V)
                            </button>
                            <button
                                type="button"
                                onClick={() => copyVal(cssExport)}
                                className="px-3.5 py-2 rounded-xl border border-zinc-300 bg-white text-xs font-bold text-zinc-700 hover:border-zinc-900 cursor-pointer"
                            >
                                {copied === cssExport ? '✓ Copied CSS' : 'Copy CSS Variables'}
                            </button>
                        </div>
                    </div>

                    {previewUrl && (
                        <div className="rounded-xl overflow-hidden bg-zinc-950 p-3 flex justify-center max-h-60">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={previewUrl} alt="Source" className="max-h-52 rounded-lg object-contain" />
                        </div>
                    )}

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        {palette.map((c) => (
                            <div
                                key={c.hex}
                                className="rounded-2xl border border-zinc-200 overflow-hidden bg-white shadow-xs"
                            >
                                <div className="h-20 w-full" style={{ background: c.hex }} />
                                <div className="p-3 space-y-2">
                                    <div className="flex items-center justify-between">
                                        <span className="font-mono-code text-xs font-bold text-zinc-950">{c.hex}</span>
                                        <button
                                            type="button"
                                            onClick={() => copyVal(c.hex)}
                                            className="text-[11px] font-bold text-blue-600 hover:underline cursor-pointer"
                                        >
                                            {copied === c.hex ? 'Copied' : 'Copy'}
                                        </button>
                                    </div>
                                    <div className="flex gap-1">
                                        <button
                                            type="button"
                                            onClick={() => setFgColor(c.hex)}
                                            className="flex-1 py-1 rounded bg-zinc-100 hover:bg-zinc-200 text-[10px] font-bold text-zinc-700 cursor-pointer"
                                        >
                                            Set Text
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setBgColor(c.hex)}
                                            className="flex-1 py-1 rounded bg-zinc-100 hover:bg-zinc-200 text-[10px] font-bold text-zinc-700 cursor-pointer"
                                        >
                                            Set BG
                                        </button>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                {/* WCAG 2.1 Contrast Checker */}
                <div className="tool-card space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <h2 className="font-display text-lg font-bold text-zinc-950">
                            2. WCAG 2.1 Contrast Checker
                        </h2>
                        <button
                            type="button"
                            onClick={() => {
                                setFgColor(bgColor);
                                setBgColor(fgColor);
                            }}
                            className="px-3.5 py-1.5 rounded-xl border border-zinc-300 bg-white text-xs font-bold text-zinc-700 cursor-pointer"
                        >
                            ⇄ Swap Colors
                        </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
                        <div className="md:col-span-5 space-y-3">
                            <div className="flex items-center gap-3">
                                <input
                                    type="color"
                                    value={fgColor}
                                    onChange={(e) => setFgColor(e.target.value.toUpperCase())}
                                    className="w-11 h-11 rounded-xl border border-zinc-300 cursor-pointer"
                                />
                                <div className="flex-1">
                                    <label className="block text-[11px] font-bold text-zinc-500">Text / Foreground</label>
                                    <input
                                        type="text"
                                        value={fgColor}
                                        onChange={(e) => setFgColor(e.target.value.toUpperCase())}
                                        className="input-field py-1.5 text-sm font-mono-code font-bold"
                                    />
                                </div>
                            </div>

                            <div className="flex items-center gap-3">
                                <input
                                    type="color"
                                    value={bgColor}
                                    onChange={(e) => setBgColor(e.target.value.toUpperCase())}
                                    className="w-11 h-11 rounded-xl border border-zinc-300 cursor-pointer"
                                />
                                <div className="flex-1">
                                    <label className="block text-[11px] font-bold text-zinc-500">Background</label>
                                    <input
                                        type="text"
                                        value={bgColor}
                                        onChange={(e) => setBgColor(e.target.value.toUpperCase())}
                                        className="input-field py-1.5 text-sm font-mono-code font-bold"
                                    />
                                </div>
                            </div>
                        </div>

                        <div className="md:col-span-7 space-y-3">
                            <div
                                className="rounded-2xl p-6 border border-zinc-200 transition-colors"
                                style={{ background: bgColor, color: fgColor }}
                            >
                                <div className="flex items-baseline justify-between gap-3 mb-2">
                                    <span className="font-display text-2xl font-bold">Sample Headline</span>
                                    <span className="font-mono-code text-xl font-black">
                                        {ratio.toFixed(2)}:1
                                    </span>
                                </div>
                                <p className="text-sm opacity-90">
                                    The quick brown fox jumps over the lazy dog. Accessible contrast keeps text crisp and readable on every screen.
                                </p>
                            </div>

                            <div className="grid grid-cols-3 gap-2 text-center">
                                {[
                                    { label: 'AA Normal (4.5:1)', pass: ratio >= 4.5 },
                                    { label: 'AAA Normal (7:1)', pass: ratio >= 7 },
                                    { label: 'AA Large (3:1)', pass: ratio >= 3 },
                                ].map((chk) => (
                                    <div
                                        key={chk.label}
                                        className={`p-2.5 rounded-xl border text-xs font-bold ${
                                            chk.pass
                                                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                                : 'bg-rose-50 border-rose-200 text-rose-700'
                                        }`}
                                    >
                                        <div>{chk.pass ? '✓ PASS' : '✕ FAIL'}</div>
                                        <div className="text-[10px] opacity-80 mt-0.5">{chk.label}</div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
