'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import Link from 'next/link';
import LoadingSpinner from '@/components/LoadingSpinner';

/* ─── Real Pixel-Level Corner & AI Watermark Detector ─────────────────────── */
function detectWatermarkRegions(img) {
    const W = img.naturalWidth || img.width;
    const H = img.naturalHeight || img.height;

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, W, H);
    const { data } = ctx.getImageData(0, 0, W, H);

    const getLuma = (x, y) => {
        const cx = Math.max(0, Math.min(W - 1, Math.round(x)));
        const cy = Math.max(0, Math.min(H - 1, Math.round(y)));
        const i = (cy * W + cx) * 4;
        return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    };

    const getSat = (x, y) => {
        const cx = Math.max(0, Math.min(W - 1, Math.round(x)));
        const cy = Math.max(0, Math.min(H - 1, Math.round(y)));
        const i = (cy * W + cx) * 4;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const max = Math.max(r, g, b), min = Math.min(r, g, b);
        return max === 0 ? 0 : (max - min) / max;
    };

    // Analyze a candidate box vs its immediate clean outer ring
    const scoreRegion = (rx, ry, rw, rh) => {
        const x0 = Math.max(0, Math.round(rx));
        const y0 = Math.max(0, Math.round(ry));
        const x1 = Math.min(W - 1, Math.round(rx + rw));
        const y1 = Math.min(H - 1, Math.round(ry + rh));
        const step = Math.max(1, Math.floor(Math.min(rw, rh) / 28));

        let edgeEnergy = 0;
        let brightAnomaly = 0;
        let lowSatBright = 0;
        let samples = 0;

        // Compute outer ring average luminance
        let ringSum = 0;
        let ringCount = 0;
        const pad = Math.max(4, Math.round(Math.min(rw, rh) * 0.2));
        for (let x = Math.max(0, x0 - pad); x <= Math.min(W - 1, x1 + pad); x += step) {
            if (y0 - pad >= 0) { ringSum += getLuma(x, y0 - pad); ringCount++; }
            if (y1 + pad < H) { ringSum += getLuma(x, y1 + pad); ringCount++; }
        }
        for (let y = Math.max(0, y0 - pad); y <= Math.min(H - 1, y1 + pad); y += step) {
            if (x0 - pad >= 0) { ringSum += getLuma(x0 - pad, y); ringCount++; }
            if (x1 + pad < W) { ringSum += getLuma(x1 + pad, y); ringCount++; }
        }
        const bgLuma = ringCount > 0 ? ringSum / ringCount : 128;

        for (let y = y0 + 1; y < y1 - 1; y += step) {
            for (let x = x0 + 1; x < x1 - 1; x += step) {
                const l = getLuma(x, y);
                const dx = Math.abs(getLuma(x + 1, y) - getLuma(x - 1, y));
                const dy = Math.abs(getLuma(x, y + 1) - getLuma(x, y - 1));
                const grad = dx + dy;
                if (grad > 28) edgeEnergy++;
                if (Math.abs(l - bgLuma) > 26) {
                    brightAnomaly++;
                    if (getSat(x, y) < 0.22 && l > bgLuma + 18) lowSatBright++;
                }
                samples++;
            }
        }

        if (samples === 0) return { score: 0, edgeRatio: 0, anomalyRatio: 0 };
        const edgeRatio = edgeEnergy / samples;
        const anomalyRatio = brightAnomaly / samples;
        const sparkleRatio = lowSatBright / samples;
        // Localized overlay watermark typically occupies 3%–55% of the corner patch with crisp edges
        const localizedBonus = anomalyRatio >= 0.025 && anomalyRatio <= 0.6 ? 1.35 : 0.7;
        const score = (edgeRatio * 55 + anomalyRatio * 35 + sparkleRatio * 65) * localizedBonus;
        return { score, edgeRatio, anomalyRatio, sparkleRatio };
    };

    const minDim = Math.min(W, H);
    // Gemini / Imagen bottom-right sparkle zone scales proportionally with image size
    const gemSize = Math.max(44, Math.min(180, Math.round(minDim * 0.115)));
    const gemPad = Math.max(6, Math.round(minDim * 0.012));

    const candidates = [
        {
            id: 'gemini-br',
            label: 'Bottom-Right Corner (Gemini / AI Sparkle Zone)',
            kind: 'Gemini / AI Sparkle',
            x: Math.max(0, W - gemSize - gemPad),
            y: Math.max(0, H - gemSize - gemPad),
            w: Math.min(W, gemSize + gemPad),
            h: Math.min(H, gemSize + gemPad),
            bias: 1.25, // Gemini/Imagen overwhelmingly place stars in bottom-right
        },
        {
            id: 'corner-bl',
            label: 'Bottom-Left Corner (Meta AI / Badge Zone)',
            kind: 'Corner AI Badge',
            x: Math.max(0, gemPad),
            y: Math.max(0, H - Math.round(gemSize * 0.9) - gemPad),
            w: Math.min(W, Math.round(gemSize * 2.1)),
            h: Math.min(H, Math.round(gemSize * 0.95)),
            bias: 0.95,
        },
        {
            id: 'corner-tr',
            label: 'Top-Right Corner Watermark',
            kind: 'Corner Logo',
            x: Math.max(0, W - Math.round(gemSize * 1.6) - gemPad),
            y: Math.max(0, gemPad),
            w: Math.min(W, Math.round(gemSize * 1.6)),
            h: Math.min(H, Math.round(gemSize * 0.9)),
            bias: 0.85,
        },
        {
            id: 'corner-tl',
            label: 'Top-Left Corner Watermark',
            kind: 'Corner Logo',
            x: Math.max(0, gemPad),
            y: Math.max(0, gemPad),
            w: Math.min(W, Math.round(gemSize * 1.6)),
            h: Math.min(H, Math.round(gemSize * 0.9)),
            bias: 0.85,
        },
    ];

    const scored = candidates.map((c) => {
        const res = scoreRegion(c.x, c.y, c.w, c.h);
        const weighted = res.score * c.bias;
        const confidence = Math.min(97, Math.max(52, Math.round(50 + weighted * 1.7)));
        return { ...c, ...res, weighted, confidence };
    });

    scored.sort((a, b) => b.weighted - a.weighted);
    const best = scored[0];

    // If a strong overlay signal is found in any corner, return it; otherwise still propose the
    // standard Gemini bottom-right zone with a clear note so the user can confirm or move it.
    if (best && best.weighted > 7) {
        return {
            found: true,
            primary: {
                id: best.id,
                label: best.label,
                kind: best.kind,
                confidence: best.confidence,
                x: best.x,
                y: best.y,
                w: best.w,
                h: best.h,
            },
            message: `AI Watermark detected in the ${best.label} (${best.confidence}% match). Review the highlighted box below and click "Remove Detected Watermark", or drag a box anywhere to customize.`,
        };
    }

    const fallback = candidates[0];
    return {
        found: false,
        primary: {
            id: fallback.id,
            label: 'Bottom-Right Corner (Standard Gemini Zone)',
            kind: 'Suggested Zone',
            confidence: 60,
            x: fallback.x,
            y: fallback.y,
            w: fallback.w,
            h: fallback.h,
        },
        message:
            'No high-contrast watermark spike stood out automatically, so we pre-selected the standard Gemini bottom-right corner. You can click Remove right away or drag a box over any watermark on the image.',
    };
}

/* ─── Targeted Multi-Pass Directional Diffusion + Texture Inpainting ──────── */
function inpaintRegionsOnCanvas(img, boxes, paddingPx = 6) {
    const W = img.naturalWidth || img.width;
    const H = img.naturalHeight || img.height;

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, W, H);

    const imgData = ctx.getImageData(0, 0, W, H);
    const data = imgData.data;

    for (const box of boxes) {
        const x0 = Math.max(0, Math.floor(box.x - paddingPx));
        const y0 = Math.max(0, Math.floor(box.y - paddingPx));
        const x1 = Math.min(W - 1, Math.ceil(box.x + box.w + paddingPx));
        const y1 = Math.min(H - 1, Math.ceil(box.y + box.h + paddingPx));
        const bw = x1 - x0 + 1;
        const bh = y1 - y0 + 1;
        if (bw <= 1 || bh <= 1) continue;

        // 1. Measure clean border pixels immediately outside the box (top, left, bottom, right)
        const sampleBand = Math.max(3, Math.min(10, Math.round(Math.min(bw, bh) * 0.14)));

        const getBorderColor = (x, y) => {
            const cx = Math.max(0, Math.min(W - 1, x));
            const cy = Math.max(0, Math.min(H - 1, y));
            const idx = (cy * W + cx) * 4;
            return [data[idx], data[idx + 1], data[idx + 2]];
        };

        // Estimate local photographic grain/noise from clean top/left border
        let grainAccum = 0;
        let grainCount = 0;
        if (y0 > 2) {
            for (let x = x0 + 1; x < x1; x++) {
                const a = getBorderColor(x, y0 - 2);
                const b = getBorderColor(x - 1, y0 - 2);
                grainAccum += Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
                grainCount += 3;
            }
        }
        const localGrain = Math.min(9, grainCount > 0 ? (grainAccum / grainCount) * 0.55 : 1.5);

        // 2. Initialize interior via inverse-distance weighted interpolation from available clean edges
        const bufR = new Float32Array(bw * bh);
        const bufG = new Float32Array(bw * bh);
        const bufB = new Float32Array(bw * bh);

        const hasTop = y0 > 0;
        const hasBottom = y1 < H - 1;
        const hasLeft = x0 > 0;
        const hasRight = x1 < W - 1;

        for (let ly = 0; ly < bh; ly++) {
            const gy = y0 + ly;
            for (let lx = 0; lx < bw; lx++) {
                const gx = x0 + lx;
                let rSum = 0, gSum = 0, bSum = 0, wSum = 0;

                if (hasTop) {
                    const dist = ly + 1;
                    const wt = 1 / (dist * dist);
                    const sy = Math.max(0, y0 - 1 - (ly % sampleBand));
                    const [r, g, b] = getBorderColor(gx, sy);
                    rSum += r * wt; gSum += g * wt; bSum += b * wt; wSum += wt;
                }
                if (hasBottom) {
                    const dist = bh - ly;
                    const wt = 1 / (dist * dist);
                    const sy = Math.min(H - 1, y1 + 1 + ((bh - 1 - ly) % sampleBand));
                    const [r, g, b] = getBorderColor(gx, sy);
                    rSum += r * wt; gSum += g * wt; bSum += b * wt; wSum += wt;
                }
                if (hasLeft) {
                    const dist = lx + 1;
                    const wt = 1 / (dist * dist);
                    const sx = Math.max(0, x0 - 1 - (lx % sampleBand));
                    const [r, g, b] = getBorderColor(sx, gy);
                    rSum += r * wt; gSum += g * wt; bSum += b * wt; wSum += wt;
                }
                if (hasRight) {
                    const dist = bw - lx;
                    const wt = 1 / (dist * dist);
                    const sx = Math.min(W - 1, x1 + 1 + ((bw - 1 - lx) % sampleBand));
                    const [r, g, b] = getBorderColor(sx, gy);
                    rSum += r * wt; gSum += g * wt; bSum += b * wt; wSum += wt;
                }

                const k = ly * bw + lx;
                if (wSum > 0) {
                    bufR[k] = rSum / wSum;
                    bufG[k] = gSum / wSum;
                    bufB[k] = bSum / wSum;
                } else {
                    const idx = (gy * W + gx) * 4;
                    bufR[k] = data[idx];
                    bufG[k] = data[idx + 1];
                    bufB[k] = data[idx + 2];
                }
            }
        }

        // 3. Harmonic Gauss-Seidel relaxation passes to make gradients & shading silky smooth
        const iterations = Math.min(36, Math.max(14, Math.round(Math.min(bw, bh) * 0.35)));
        for (let iter = 0; iter < iterations; iter++) {
            for (let ly = 0; ly < bh; ly++) {
                const gy = y0 + ly;
                for (let lx = 0; lx < bw; lx++) {
                    const gx = x0 + lx;
                    let r = 0, g = 0, b = 0, n = 0;

                    // Up
                    if (ly > 0) {
                        const nk = (ly - 1) * bw + lx;
                        r += bufR[nk]; g += bufG[nk]; b += bufB[nk]; n++;
                    } else if (hasTop) {
                        const c = getBorderColor(gx, y0 - 1);
                        r += c[0]; g += c[1]; b += c[2]; n++;
                    }
                    // Down
                    if (ly < bh - 1) {
                        const nk = (ly + 1) * bw + lx;
                        r += bufR[nk]; g += bufG[nk]; b += bufB[nk]; n++;
                    } else if (hasBottom) {
                        const c = getBorderColor(gx, y1 + 1);
                        r += c[0]; g += c[1]; b += c[2]; n++;
                    }
                    // Left
                    if (lx > 0) {
                        const nk = ly * bw + (lx - 1);
                        r += bufR[nk]; g += bufG[nk]; b += bufB[nk]; n++;
                    } else if (hasLeft) {
                        const c = getBorderColor(x0 - 1, gy);
                        r += c[0]; g += c[1]; b += c[2]; n++;
                    }
                    // Right
                    if (lx < bw - 1) {
                        const nk = ly * bw + (lx + 1);
                        r += bufR[nk]; g += bufG[nk]; b += bufB[nk]; n++;
                    } else if (hasRight) {
                        const c = getBorderColor(x1 + 1, gy);
                        r += c[0]; g += c[1]; b += c[2]; n++;
                    }

                    if (n > 0) {
                        const k = ly * bw + lx;
                        bufR[k] = r / n;
                        bufG[k] = g / n;
                        bufB[k] = b / n;
                    }
                }
            }
        }

        // 4. Write back with subtle feathered edge blending + natural local grain matching
        const feather = Math.min(4, Math.floor(Math.min(bw, bh) / 6));
        for (let ly = 0; ly < bh; ly++) {
            const gy = y0 + ly;
            for (let lx = 0; lx < bw; lx++) {
                const gx = x0 + lx;
                const k = ly * bw + lx;
                const idx = (gy * W + gx) * 4;

                // Feathered alpha near non-image-edge box boundaries
                let alpha = 1;
                if (feather > 0) {
                    const dTop = hasTop ? (ly + 1) / (feather + 1) : 1;
                    const dBot = hasBottom ? (bh - ly) / (feather + 1) : 1;
                    const dLeft = hasLeft ? (lx + 1) / (feather + 1) : 1;
                    const dRight = hasRight ? (bw - lx) / (feather + 1) : 1;
                    alpha = Math.min(1, dTop, dBot, dLeft, dRight);
                }

                // Deterministic subtle grain matching surrounding photo texture
                const hash = Math.sin(gx * 12.9898 + gy * 78.233) * 43758.5453;
                const noise = ((hash - Math.floor(hash)) - 0.5) * 2 * localGrain;

                const nr = Math.max(0, Math.min(255, bufR[k] + noise));
                const ng = Math.max(0, Math.min(255, bufG[k] + noise));
                const nb = Math.max(0, Math.min(255, bufB[k] + noise));

                data[idx] = Math.round(data[idx] * (1 - alpha) + nr * alpha);
                data[idx + 1] = Math.round(data[idx + 1] * (1 - alpha) + ng * alpha);
                data[idx + 2] = Math.round(data[idx + 2] * (1 - alpha) + nb * alpha);
            }
        }
    }

    ctx.putImageData(imgData, 0, 0);
    return canvas;
}

export default function WatermarkRemoverPage() {
    const fileInputRef = useRef(null);
    const imgRef = useRef(null);
    const stageRef = useRef(null);

    const [fileInfo, setFileInfo] = useState(null);
    const [originalUrl, setOriginalUrl] = useState(null);
    const [processedUrl, setProcessedUrl] = useState(null);
    const [scanning, setScanning] = useState(false);
    const [removing, setRemoving] = useState(false);
    const [isDraggingFile, setIsDraggingFile] = useState(false);

    // Detection state & editable watermark boxes (in natural image pixel coords)
    const [detection, setDetection] = useState(null);
    const [boxes, setBoxes] = useState([]);
    const [paddingPx, setPaddingPx] = useState(6);
    const [comparePos, setComparePos] = useState(50);

    // Drawing custom watermark box directly on the image
    const [drawStart, setDrawStart] = useState(null);
    const [drawCurrent, setDrawCurrent] = useState(null);

    const loadFile = useCallback((file) => {
        if (!file || !file.type.startsWith('image/')) return;
        if (originalUrl) URL.revokeObjectURL(originalUrl);
        if (processedUrl) URL.revokeObjectURL(processedUrl);

        const url = URL.createObjectURL(file);
        setOriginalUrl(url);
        setProcessedUrl(null);
        setDetection(null);
        setBoxes([]);
        setScanning(true);

        const img = new Image();
        img.onload = () => {
            imgRef.current = img;
            setFileInfo({
                name: file.name || 'image.png',
                width: img.naturalWidth,
                height: img.naturalHeight,
                type: file.type,
            });

            // Brief visual scan delay so the user sees the detection step clearly
            setTimeout(() => {
                const report = detectWatermarkRegions(img);
                setDetection(report);
                setBoxes(report.primary ? [report.primary] : []);
                setScanning(false);
            }, 350);
        };
        img.src = url;
    }, [originalUrl, processedUrl]);

    // Global Ctrl+V paste support
    useEffect(() => {
        const onPaste = (e) => {
            const items = e.clipboardData?.items;
            if (!items) return;
            for (const item of items) {
                if (item.type.startsWith('image/')) {
                    e.preventDefault();
                    const blob = item.getAsFile();
                    if (blob) loadFile(new File([blob], 'pasted-image.png', { type: blob.type }));
                    return;
                }
            }
        };
        window.addEventListener('paste', onPaste);
        return () => window.removeEventListener('paste', onPaste);
    }, [loadFile]);

    // Convert pointer event on stage to natural image coordinates
    const pointerToImageCoords = (e) => {
        const rect = stageRef.current?.getBoundingClientRect();
        if (!rect || !fileInfo) return null;
        const rx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        const ry = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
        return {
            x: rx * fileInfo.width,
            y: ry * fileInfo.height,
        };
    };

    const handlePointerDown = (e) => {
        if (processedUrl || !fileInfo) return;
        const pt = pointerToImageCoords(e);
        if (!pt) return;
        setDrawStart(pt);
        setDrawCurrent(pt);
    };

    const handlePointerMove = (e) => {
        if (!drawStart) return;
        const pt = pointerToImageCoords(e);
        if (pt) setDrawCurrent(pt);
    };

    const handlePointerUp = () => {
        if (!drawStart || !drawCurrent) return;
        const x = Math.min(drawStart.x, drawCurrent.x);
        const y = Math.min(drawStart.y, drawCurrent.y);
        const w = Math.abs(drawCurrent.x - drawStart.x);
        const h = Math.abs(drawCurrent.y - drawStart.y);

        if (w > 10 && h > 10) {
            setBoxes((prev) => [
                ...prev,
                {
                    id: `custom_${Date.now()}`,
                    label: 'Custom Selected Watermark',
                    kind: 'Custom Selection',
                    x,
                    y,
                    w,
                    h,
                },
            ]);
        }
        setDrawStart(null);
        setDrawCurrent(null);
    };

    const addCornerPreset = (corner) => {
        if (!fileInfo) return;
        const W = fileInfo.width;
        const H = fileInfo.height;
        const size = Math.max(44, Math.min(180, Math.round(Math.min(W, H) * 0.115)));
        const pad = Math.max(6, Math.round(Math.min(W, H) * 0.012));

        const map = {
            br: { label: 'Bottom-Right (Gemini)', x: W - size - pad, y: H - size - pad, w: size + pad, h: size + pad },
            bl: { label: 'Bottom-Left (Meta AI)', x: pad, y: H - size - pad, w: Math.round(size * 1.9), h: size },
            tr: { label: 'Top-Right Corner', x: W - Math.round(size * 1.6) - pad, y: pad, w: Math.round(size * 1.6), h: Math.round(size * 0.9) },
            tl: { label: 'Top-Left Corner', x: pad, y: pad, w: Math.round(size * 1.6), h: Math.round(size * 0.9) },
        };
        const preset = map[corner];
        if (!preset) return;
        setProcessedUrl(null);
        setBoxes([{ id: `preset_${corner}_${Date.now()}`, kind: preset.label, ...preset }]);
    };

    const handleRemoveWatermark = () => {
        if (!imgRef.current || boxes.length === 0) return;
        setRemoving(true);

        setTimeout(() => {
            try {
                const resultCanvas = inpaintRegionsOnCanvas(imgRef.current, boxes, paddingPx);
                resultCanvas.toBlob(
                    (blob) => {
                        if (!blob) {
                            setRemoving(false);
                            return;
                        }
                        if (processedUrl) URL.revokeObjectURL(processedUrl);
                        setProcessedUrl(URL.createObjectURL(blob));
                        setComparePos(50);
                        setRemoving(false);
                    },
                    'image/png'
                );
            } catch {
                setRemoving(false);
            }
        }, 220);
    };

    const handleDownload = () => {
        if (!processedUrl || !fileInfo) return;
        const base = fileInfo.name.replace(/\.[^.]+$/, '');
        const link = document.createElement('a');
        link.href = processedUrl;
        link.download = `${base}-clean.png`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    const handleReset = () => {
        if (originalUrl) URL.revokeObjectURL(originalUrl);
        if (processedUrl) URL.revokeObjectURL(processedUrl);
        setOriginalUrl(null);
        setProcessedUrl(null);
        setFileInfo(null);
        setDetection(null);
        setBoxes([]);
        imgRef.current = null;
        if (fileInputRef.current) fileInputRef.current.value = '';
    };

    const draftBox =
        drawStart && drawCurrent
            ? {
                  x: Math.min(drawStart.x, drawCurrent.x),
                  y: Math.min(drawStart.y, drawCurrent.y),
                  w: Math.abs(drawCurrent.x - drawStart.x),
                  h: Math.abs(drawCurrent.y - drawStart.y),
              }
            : null;

    return (
        <div
            className="min-h-screen py-8 sm:py-12 px-4 sm:px-6"
            style={{ background: 'var(--bg-base)' }}
            onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingFile(true);
            }}
            onDragLeave={() => setIsDraggingFile(false)}
            onDrop={(e) => {
                e.preventDefault();
                setIsDraggingFile(false);
                const f = e.dataTransfer?.files?.[0];
                if (f) loadFile(f);
            }}
        >
            <div className="max-w-5xl mx-auto">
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

                {/* Title */}
                <div className="text-center max-w-2xl mx-auto mb-8">
                    <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-zinc-950 mb-2.5">
                        AI Watermark <span className="gradient-text">Detector &amp; Remover</span>
                    </h1>
                    <p className="text-sm sm:text-base text-zinc-600">
                        Automatically scans and highlights Gemini or corner AI watermarks before removal—or drag a box over any watermark on any image to erase it cleanly.
                    </p>
                </div>

                <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) loadFile(f);
                    }}
                />

                {/* Upload Dropzone */}
                {!originalUrl ? (
                    <div
                        onClick={() => fileInputRef.current?.click()}
                        className="max-w-2xl mx-auto rounded-3xl p-10 sm:p-14 text-center cursor-pointer transition bg-white"
                        style={{
                            border: isDraggingFile ? '2px dashed #2563eb' : '2px dashed #cbd5e1',
                            background: isDraggingFile ? '#eff6ff' : '#ffffff',
                            boxShadow: 'var(--shadow-sm)',
                        }}
                    >
                        <div className="w-14 h-14 rounded-2xl bg-blue-50 border border-blue-200 text-blue-600 flex items-center justify-center mx-auto mb-4">
                            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <path d="M12 2L2 7l10 5 10-5-10-5z" />
                                <path d="M2 17l10 5 10-5" />
                                <path d="M2 12l10 5 10-5" />
                            </svg>
                        </div>
                        <h2 className="font-display text-xl font-bold text-zinc-950 mb-1.5">
                            Drop an image or press Ctrl+V to scan for watermarks
                        </h2>
                        <p className="text-xs sm:text-sm text-zinc-500 mb-6">
                            Works on Gemini, Imagen, Meta AI, and any custom logo/watermark (JPG, PNG, WEBP)
                        </p>
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                fileInputRef.current?.click();
                            }}
                            className="btn-primary px-6 py-2.5"
                        >
                            Select Image to Scan
                        </button>
                    </div>
                ) : (
                    <div className="space-y-5">
                        {/* Step 1: Detection Banner — Tells User Where the Watermark Is BEFORE Removal */}
                        {scanning ? (
                            <div className="bg-white border border-blue-200 rounded-2xl p-5 flex items-center gap-4 shadow-xs">
                                <LoadingSpinner size="sm" />
                                <div>
                                    <p className="text-sm font-bold text-zinc-950">
                                        Scanning corners &amp; edges for AI watermarks…
                                    </p>
                                    <p className="text-xs text-zinc-500">
                                        Checking Gemini sparkle zone, corner badges, and contrast overlays.
                                    </p>
                                </div>
                            </div>
                        ) : (
                            detection && !processedUrl && (
                                <div
                                    className={`rounded-2xl p-4 sm:p-5 border flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs ${
                                        detection.found
                                            ? 'bg-amber-50/90 border-amber-300'
                                            : 'bg-blue-50/80 border-blue-200'
                                    }`}
                                >
                                    <div className="space-y-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span
                                                className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold uppercase tracking-wide ${
                                                    detection.found
                                                        ? 'bg-amber-200 text-amber-950'
                                                        : 'bg-blue-200 text-blue-950'
                                                }`}
                                            >
                                                {detection.found ? 'AI Watermark Detected' : 'Ready to Target'}
                                            </span>
                                            <span className="text-xs font-bold text-zinc-800">
                                                {boxes.length} {boxes.length === 1 ? 'zone' : 'zones'} marked for removal
                                            </span>
                                        </div>
                                        <p className="text-xs sm:text-sm text-zinc-700 leading-relaxed">
                                            {detection.message}
                                        </p>
                                    </div>

                                    <button
                                        type="button"
                                        onClick={handleRemoveWatermark}
                                        disabled={removing || boxes.length === 0}
                                        className="btn-primary px-5 py-2.5 whitespace-nowrap justify-center disabled:opacity-50"
                                    >
                                        {removing ? (
                                            <>
                                                <LoadingSpinner size="sm" />
                                                <span>Removing…</span>
                                            </>
                                        ) : (
                                            'Remove Detected Watermark'
                                        )}
                                    </button>
                                </div>
                            )
                        )}

                        {/* Main Editor / Comparison Card */}
                        <div className="bg-white border border-zinc-200 rounded-2xl overflow-hidden shadow-xs">
                            {/* Toolbar */}
                            <div className="px-4 py-3 border-b border-zinc-100 bg-zinc-50/80 flex flex-wrap items-center justify-between gap-3">
                                {!processedUrl ? (
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="text-[11px] font-mono-code font-bold uppercase text-zinc-400 mr-1">
                                            Quick Target:
                                        </span>
                                        {[
                                            { id: 'br', label: 'Gemini (Bottom-Right)' },
                                            { id: 'bl', label: 'Bottom-Left' },
                                            { id: 'tr', label: 'Top-Right' },
                                            { id: 'tl', label: 'Top-Left' },
                                        ].map((btn) => (
                                            <button
                                                key={btn.id}
                                                type="button"
                                                onClick={() => addCornerPreset(btn.id)}
                                                className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-white border border-zinc-200 hover:border-blue-500 text-zinc-700 transition cursor-pointer"
                                            >
                                                {btn.label}
                                            </button>
                                        ))}
                                        {boxes.length > 0 && (
                                            <button
                                                type="button"
                                                onClick={() => setBoxes([])}
                                                className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-rose-50 border border-rose-200 text-rose-600 hover:bg-rose-100 transition cursor-pointer"
                                            >
                                                Clear Boxes
                                            </button>
                                        )}
                                    </div>
                                ) : (
                                    <div className="flex items-center gap-2 text-xs font-bold text-emerald-700">
                                        <span className="w-2 h-2 rounded-full bg-emerald-500" />
                                        Watermark removed cleanly! Drag the slider to compare Before / After.
                                    </div>
                                )}

                                <div className="flex items-center gap-2">
                                    {!processedUrl && (
                                        <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-600">
                                            <span>Blend Margin:</span>
                                            <input
                                                type="range"
                                                min="2"
                                                max="20"
                                                value={paddingPx}
                                                onChange={(e) => setPaddingPx(Number(e.target.value))}
                                                className="w-20 accent-blue-600"
                                            />
                                        </label>
                                    )}
                                    <button
                                        type="button"
                                        onClick={handleReset}
                                        className="px-3 py-1.5 rounded-lg text-xs font-bold border border-zinc-200 bg-white hover:bg-zinc-100 text-zinc-600 cursor-pointer"
                                    >
                                        New Image
                                    </button>
                                </div>
                            </div>

                            {/* Interactive Image Stage */}
                            <div className="p-4 sm:p-6 bg-zinc-950/95 flex items-center justify-center">
                                {!processedUrl ? (
                                    <div
                                        ref={stageRef}
                                        onPointerDown={handlePointerDown}
                                        onPointerMove={handlePointerMove}
                                        onPointerUp={handlePointerUp}
                                        onPointerLeave={handlePointerUp}
                                        className="relative inline-block max-w-full select-none cursor-crosshair"
                                        title="Click and drag anywhere to highlight another watermark"
                                    >
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img
                                            src={originalUrl}
                                            alt="Uploaded preview"
                                            draggable={false}
                                            className="max-h-[540px] max-w-full block rounded-lg"
                                        />

                                        {/* Detected / Custom Highlight Boxes */}
                                        {fileInfo &&
                                            boxes.map((b) => (
                                                <div
                                                    key={b.id}
                                                    style={{
                                                        left: `${(b.x / fileInfo.width) * 100}%`,
                                                        top: `${(b.y / fileInfo.height) * 100}%`,
                                                        width: `${(b.w / fileInfo.width) * 100}%`,
                                                        height: `${(b.h / fileInfo.height) * 100}%`,
                                                    }}
                                                    className="absolute border-2 border-rose-500 bg-rose-500/20 rounded-sm shadow-[0_0_0_2px_rgba(255,255,255,0.65)] pointer-events-none"
                                                >
                                                    <span className="absolute -top-6 right-0 px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold whitespace-nowrap shadow">
                                                        {b.kind || 'Watermark'}
                                                    </span>
                                                </div>
                                            ))}

                                        {/* Live Draft Box While Dragging */}
                                        {fileInfo && draftBox && (
                                            <div
                                                style={{
                                                    left: `${(draftBox.x / fileInfo.width) * 100}%`,
                                                    top: `${(draftBox.y / fileInfo.height) * 100}%`,
                                                    width: `${(draftBox.w / fileInfo.width) * 100}%`,
                                                    height: `${(draftBox.h / fileInfo.height) * 100}%`,
                                                }}
                                                className="absolute border-2 border-dashed border-sky-400 bg-sky-400/20 pointer-events-none"
                                            />
                                        )}

                                        {/* Removing Spinner Overlay */}
                                        {removing && (
                                            <div className="absolute inset-0 bg-black/55 backdrop-blur-xs rounded-lg flex flex-col items-center justify-center text-white gap-2">
                                                <LoadingSpinner size="lg" />
                                                <span className="text-sm font-bold">Inpainting watermark region…</span>
                                            </div>
                                        )}
                                    </div>
                                ) : (
                                    /* Before / After Interactive Comparison Slider */
                                    <div className="relative inline-block max-w-full overflow-hidden rounded-lg select-none">
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img
                                            src={processedUrl}
                                            alt="Clean image"
                                            draggable={false}
                                            className="max-h-[540px] max-w-full block"
                                        />
                                        <div
                                            className="absolute inset-0 overflow-hidden"
                                            style={{ clipPath: `inset(0 ${100 - comparePos}% 0 0)` }}
                                        >
                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                            <img
                                                src={originalUrl}
                                                alt="Original image"
                                                draggable={false}
                                                className="max-h-[540px] max-w-full block"
                                            />
                                        </div>

                                        {/* Divider Line */}
                                        <div
                                            className="absolute inset-y-0 w-0.5 bg-white shadow-[0_0_8px_rgba(0,0,0,0.8)] pointer-events-none"
                                            style={{ left: `${comparePos}%` }}
                                        >
                                            <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white text-zinc-900 font-bold text-xs shadow-lg flex items-center justify-center">
                                                ⇄
                                            </div>
                                        </div>

                                        {/* Labels */}
                                        <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/70 text-white text-[11px] font-bold pointer-events-none">
                                            Original
                                        </span>
                                        <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-emerald-600/90 text-white text-[11px] font-bold pointer-events-none">
                                            Clean Result
                                        </span>

                                        {/* Invisible full-width range slider for effortless dragging */}
                                        <input
                                            type="range"
                                            min="0"
                                            max="100"
                                            value={comparePos}
                                            onChange={(e) => setComparePos(Number(e.target.value))}
                                            aria-label="Compare before and after"
                                            className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize"
                                        />
                                    </div>
                                )}
                            </div>

                            {/* Bottom Action Bar */}
                            <div className="p-4 border-t border-zinc-100 bg-white flex flex-wrap items-center justify-between gap-3">
                                <div className="text-xs text-zinc-500">
                                    {fileInfo && (
                                        <span>
                                            <strong className="text-zinc-800">{fileInfo.name}</strong> · {fileInfo.width}×{fileInfo.height} px
                                            {!processedUrl && ' · Tip: Drag anywhere on the image to add another watermark box'}
                                        </span>
                                    )}
                                </div>

                                <div className="flex items-center gap-2.5">
                                    {processedUrl ? (
                                        <>
                                            <button
                                                type="button"
                                                onClick={() => setProcessedUrl(null)}
                                                className="px-4 py-2.5 rounded-xl text-xs font-bold border border-zinc-300 bg-white hover:border-zinc-900 text-zinc-700 cursor-pointer"
                                            >
                                                Adjust Box &amp; Retry
                                            </button>
                                            <button
                                                type="button"
                                                onClick={handleDownload}
                                                className="btn-primary px-6 py-2.5 text-sm"
                                            >
                                                Download Clean Image
                                            </button>
                                        </>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={handleRemoveWatermark}
                                            disabled={removing || scanning || boxes.length === 0}
                                            className="btn-primary px-6 py-2.5 text-sm disabled:opacity-50"
                                        >
                                            {removing ? (
                                                <>
                                                    <LoadingSpinner size="sm" />
                                                    <span>Removing Watermark…</span>
                                                </>
                                            ) : (
                                                `Remove Watermark (${boxes.length} ${boxes.length === 1 ? 'zone' : 'zones'})`
                                            )}
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
