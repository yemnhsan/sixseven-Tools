'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { saveLocalUrlWithProgress, formatBytesCompact } from '@/lib/client-download';

const BACKDROPS = [
    { id: 'transparent', label: 'Transparent', color: null, preview: 'checker' },
    { id: 'white', label: 'Passport White', color: '#ffffff' },
    { id: 'sky', label: 'Passport Sky', color: '#60a5fa' },
    { id: 'blue', label: 'Studio Blue', color: '#1d4ed8' },
    { id: 'red', label: 'ID Red', color: '#dc2626' },
    { id: 'gray', label: 'Soft Gray', color: '#e4e4e7' },
];

/**
 * Fallback subject-isolation mask if offline/WASM fails
 */
function buildFallbackMask(origCanvas) {
    const W = origCanvas.width;
    const H = origCanvas.height;
    const ctx = origCanvas.getContext('2d', { willReadFrequently: true });
    const d = ctx.getImageData(0, 0, W, H).data;

    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = W;
    maskCanvas.height = H;
    const mctx = maskCanvas.getContext('2d');
    const out = mctx.createImageData(W, H);
    const od = out.data;

    // Sample corner/border average color
    const samples = [];
    const stepX = Math.max(1, Math.floor(W / 24));
    const stepY = Math.max(1, Math.floor(H / 24));
    const push = (x, y) => {
        const i = (y * W + x) * 4;
        samples.push([d[i], d[i + 1], d[i + 2]]);
    };
    for (let x = 0; x < W; x += stepX) { push(x, 0); push(x, H - 1); }
    for (let y = 0; y < H; y += stepY) { push(0, y); push(W - 1, y); }

    const avg = samples.reduce((acc, s) => [acc[0] + s[0], acc[1] + s[1], acc[2] + s[2]], [0, 0, 0]);
    const br = avg[0] / samples.length;
    const bg = avg[1] / samples.length;
    const bb = avg[2] / samples.length;

    const visited = new Uint8Array(W * H);
    const isBg = new Uint8Array(W * H);
    const queue = new Int32Array(W * H);
    let head = 0, tail = 0;

    const trySeed = (x, y) => {
        if (x < 0 || x >= W || y < 0 || y >= H) return;
        const p = y * W + x;
        if (visited[p]) return;
        const i = p * 4;
        const dist = Math.hypot(d[i] - br, d[i + 1] - bg, d[i + 2] - bb);
        if (dist < 62) {
            visited[p] = 1;
            isBg[p] = 1;
            queue[tail++] = p;
        }
    };

    for (let x = 0; x < W; x++) { trySeed(x, 0); trySeed(x, H - 1); }
    for (let y = 0; y < H; y++) { trySeed(0, y); trySeed(W - 1, y); }

    while (head < tail) {
        const p = queue[head++];
        const x = p % W;
        const y = (p / W) | 0;
        trySeed(x + 1, y);
        trySeed(x - 1, y);
        trySeed(x, y + 1);
        trySeed(x, y - 1);
    }

    for (let p = 0; p < W * H; p++) {
        const i = p * 4;
        od[i] = 255;
        od[i + 1] = 255;
        od[i + 2] = 255;
        od[i + 3] = isBg[p] ? 0 : 255;
    }
    mctx.putImageData(out, 0, 0);
    return maskCanvas;
}

export default function BackgroundRemoverPage() {
    const fileInputRef = useRef(null);
    const displayCanvasRef = useRef(null);

    // Offscreen working canvases (full resolution up to 1800px)
    const origCanvasRef = useRef(null);
    const maskCanvasRef = useRef(null);
    const initialAiMaskRef = useRef(null);
    const maskHistoryRef = useRef([]);

    const [fileName, setFileName] = useState('');
    const [hasImage, setHasImage] = useState(false);
    const [imgDims, setImgDims] = useState({ w: 0, h: 0 });
    const [aiStatus, setAiStatus] = useState(''); // '' | 'loading' | 'done' | 'fallback'
    const [aiProgress, setAiProgress] = useState(0);
    const [aiMessage, setAiMessage] = useState('');
    const [errorMsg, setErrorMsg] = useState('');

    // Interactive tools: 'select-box' | 'keep' | 'erase' | 'wand'
    const [tool, setTool] = useState('keep');
    const [brushSize, setBrushSize] = useState(32);
    const [wandTolerance, setWandTolerance] = useState(32);
    const [backdropId, setBackdropId] = useState('transparent');
    const [customColor, setCustomColor] = useState('#2563eb');
    const [showOriginal, setShowOriginal] = useState(false);
    const [canUndo, setCanUndo] = useState(false);

    // Drag / paint refs
    const isPointerDownRef = useRef(false);
    const lastPtRef = useRef(null);
    const boxStartRef = useRef(null);
    const [liveBox, setLiveBox] = useState(null); // { x, y, w, h } in canvas pixels

    const getBackdropColor = useCallback(() => {
        if (backdropId === 'custom') return customColor;
        const preset = BACKDROPS.find((b) => b.id === backdropId);
        return preset?.color || null;
    }, [backdropId, customColor]);

    // Composite origCanvas + maskCanvas + backdrop onto visible displayCanvas
    const renderDisplay = useCallback(() => {
        const display = displayCanvasRef.current;
        const orig = origCanvasRef.current;
        const mask = maskCanvasRef.current;
        if (!display || !orig || !mask) return;

        const W = orig.width;
        const H = orig.height;
        if (display.width !== W || display.height !== H) {
            display.width = W;
            display.height = H;
        }

        const ctx = display.getContext('2d');
        ctx.clearRect(0, 0, W, H);

        if (showOriginal) {
            ctx.drawImage(orig, 0, 0);
            return;
        }

        // Compose cutout onto an offscreen canvas first so backdrop doesn't get masked out
        const cut = document.createElement('canvas');
        cut.width = W;
        cut.height = H;
        const cctx = cut.getContext('2d');
        cctx.drawImage(orig, 0, 0);
        cctx.globalCompositeOperation = 'destination-in';
        cctx.drawImage(mask, 0, 0);

        const bg = getBackdropColor();
        if (bg) {
            ctx.fillStyle = bg;
            ctx.fillRect(0, 0, W, H);
        }
        ctx.drawImage(cut, 0, 0);
    }, [showOriginal, getBackdropColor]);

    useEffect(() => {
        if (hasImage) renderDisplay();
    }, [hasImage, renderDisplay]);

    const pushUndoSnapshot = () => {
        const mask = maskCanvasRef.current;
        if (!mask) return;
        const snap = document.createElement('canvas');
        snap.width = mask.width;
        snap.height = mask.height;
        snap.getContext('2d').drawImage(mask, 0, 0);
        maskHistoryRef.current = [...maskHistoryRef.current.slice(-19), snap];
        setCanUndo(true);
    };

    const handleUndo = useCallback(() => {
        const hist = maskHistoryRef.current;
        const mask = maskCanvasRef.current;
        if (!hist.length || !mask) return;
        const prev = hist.pop();
        const mctx = mask.getContext('2d');
        mctx.clearRect(0, 0, mask.width, mask.height);
        mctx.drawImage(prev, 0, 0);
        setCanUndo(hist.length > 0);
        renderDisplay();
    }, [renderDisplay]);

    const handleResetToAuto = () => {
        const init = initialAiMaskRef.current;
        const mask = maskCanvasRef.current;
        if (!init || !mask) return;
        pushUndoSnapshot();
        const mctx = mask.getContext('2d');
        mctx.clearRect(0, 0, mask.width, mask.height);
        mctx.drawImage(init, 0, 0);
        renderDisplay();
    };

    // Keyboard Ctrl+Z undo
    useEffect(() => {
        const onKey = (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
                e.preventDefault();
                handleUndo();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [handleUndo]);

    // Load file & run AI Auto-Subject Detection immediately!
    const loadImage = useCallback(
        async (file) => {
            if (!file || !file.type.startsWith('image/')) return;
            setErrorMsg('');
            setFileName(file.name || 'photo.png');
            setShowOriginal(false);
            setAiStatus('loading');
            setAiProgress(8);
            setAiMessage('Preparing image…');
            maskHistoryRef.current = [];
            setCanUndo(false);

            try {
                const imgUrl = URL.createObjectURL(file);
                const img = await new Promise((resolve, reject) => {
                    const el = new Image();
                    el.onload = () => resolve(el);
                    el.onerror = reject;
                    el.src = imgUrl;
                });
                URL.revokeObjectURL(imgUrl);

                // Normalize working resolution up to 1800px max side
                const maxDim = 1800;
                const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
                const W = Math.max(1, Math.round(img.naturalWidth * scale));
                const H = Math.max(1, Math.round(img.naturalHeight * scale));

                const origCanvas = document.createElement('canvas');
                origCanvas.width = W;
                origCanvas.height = H;
                origCanvas.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0, W, H);
                origCanvasRef.current = origCanvas;
                setImgDims({ w: W, h: H });

                // Start with full opaque mask so user sees image right away while AI runs
                const tempMask = document.createElement('canvas');
                tempMask.width = W;
                tempMask.height = H;
                const tmCtx = tempMask.getContext('2d');
                tmCtx.fillStyle = '#ffffff';
                tmCtx.fillRect(0, 0, W, H);
                maskCanvasRef.current = tempMask;
                setHasImage(true);
                requestAnimationFrame(() => renderDisplay());

                // Run real AI Subject Auto-Detection (@imgly/background-removal)
                setAiMessage('Auto-detecting subject with AI…');
                setAiProgress(18);

                try {
                    const { removeBackground } = await import('@imgly/background-removal');
                    const inputBlob = await new Promise((resolve) => origCanvas.toBlob(resolve, 'image/png'));

                    const resultBlob = await removeBackground(inputBlob, {
                        model: 'isnet_fp16',
                        output: { format: 'image/png' },
                        progress: (key, current, total) => {
                            if (total > 0) {
                                const frac = Math.min(1, current / total);
                                if (key.includes('fetch') || key.includes('download')) {
                                    setAiMessage('Loading AI segmentation model (cached after 1st run)…');
                                    setAiProgress(Math.round(18 + frac * 52));
                                } else {
                                    setAiMessage('Auto-detecting subject edges…');
                                    setAiProgress(Math.round(70 + frac * 26));
                                }
                            }
                        },
                    });

                    // Extract exact alpha channel from AI cutout into maskCanvas
                    const resUrl = URL.createObjectURL(resultBlob);
                    const cutImg = await new Promise((resolve, reject) => {
                        const el = new Image();
                        el.onload = () => resolve(el);
                        el.onerror = reject;
                        el.src = resUrl;
                    });
                    URL.revokeObjectURL(resUrl);

                    const aiMask = document.createElement('canvas');
                    aiMask.width = W;
                    aiMask.height = H;
                    const amCtx = aiMask.getContext('2d');
                    amCtx.drawImage(cutImg, 0, 0, W, H);
                    // Convert non-transparent RGB into pure white alpha mask so brush edits work seamlessly
                    amCtx.globalCompositeOperation = 'source-in';
                    amCtx.fillStyle = '#ffffff';
                    amCtx.fillRect(0, 0, W, H);
                    amCtx.globalCompositeOperation = 'source-over';

                    maskCanvasRef.current = aiMask;

                    const savedInit = document.createElement('canvas');
                    savedInit.width = W;
                    savedInit.height = H;
                    savedInit.getContext('2d').drawImage(aiMask, 0, 0);
                    initialAiMaskRef.current = savedInit;

                    setAiProgress(100);
                    setAiStatus('done');
                    setAiMessage('Subject auto-detected! Refine with Keep / Erase brushes or Select Subject Box.');
                    renderDisplay();
                } catch (aiErr) {
                    console.warn('AI segmentation fallback:', aiErr);
                    const fbMask = buildFallbackMask(origCanvas);
                    maskCanvasRef.current = fbMask;
                    const savedInit = document.createElement('canvas');
                    savedInit.width = W;
                    savedInit.height = H;
                    savedInit.getContext('2d').drawImage(fbMask, 0, 0);
                    initialAiMaskRef.current = savedInit;
                    setAiStatus('fallback');
                    setAiMessage('Fast local cutout applied — use Select Subject Box or Keep / Erase brushes to refine.');
                    renderDisplay();
                }
            } catch (err) {
                console.error(err);
                setErrorMsg('Could not open this image. Try PNG, JPG, or WEBP.');
                setAiStatus('');
            }
        },
        [renderDisplay]
    );

    // Ctrl+V clipboard paste support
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

    // Convert pointer client coords to displayCanvas pixel coords
    const getCanvasPoint = (e) => {
        const c = displayCanvasRef.current;
        if (!c) return { x: 0, y: 0 };
        const rect = c.getBoundingClientRect();
        return {
            x: ((e.clientX - rect.left) / rect.width) * c.width,
            y: ((e.clientY - rect.top) / rect.height) * c.height,
        };
    };

    // Paint Keep (+) or Erase (-) soft stroke onto maskCanvas
    const paintMaskSegment = (p1, p2) => {
        const mask = maskCanvasRef.current;
        if (!mask) return;
        const ctx = mask.getContext('2d');
        const radius = Math.max(4, brushSize * (mask.width / 800));

        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = radius * 2;
        if (tool === 'erase') {
            ctx.globalCompositeOperation = 'destination-out';
            ctx.strokeStyle = 'rgba(0,0,0,1)';
        } else {
            ctx.globalCompositeOperation = 'source-over';
            ctx.strokeStyle = 'rgba(255,255,255,1)';
        }
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
        ctx.restore();
        renderDisplay();
    };

    // Magic Wand flood-erase at clicked pixel
    const floodEraseAt = (pt) => {
        const orig = origCanvasRef.current;
        const mask = maskCanvasRef.current;
        if (!orig || !mask) return;
        const W = orig.width;
        const H = orig.height;
        const sx = Math.max(0, Math.min(W - 1, Math.round(pt.x)));
        const sy = Math.max(0, Math.min(H - 1, Math.round(pt.y)));

        const origData = orig.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
        const mctx = mask.getContext('2d', { willReadFrequently: true });
        const maskImg = mctx.getImageData(0, 0, W, H);
        const md = maskImg.data;

        const si = (sy * W + sx) * 4;
        const sr = origData[si], sg = origData[si + 1], sb = origData[si + 2];
        const thresh = wandTolerance * 2.2;

        const visited = new Uint8Array(W * H);
        const queue = new Int32Array(W * H);
        let head = 0, tail = 0;

        const enqueue = (x, y) => {
            if (x < 0 || x >= W || y < 0 || y >= H) return;
            const p = y * W + x;
            if (visited[p]) return;
            const i = p * 4;
            const dist = Math.hypot(origData[i] - sr, origData[i + 1] - sg, origData[i + 2] - sb);
            if (dist <= thresh) {
                visited[p] = 1;
                md[i + 3] = 0;
                queue[tail++] = p;
            }
        };

        enqueue(sx, sy);
        while (head < tail) {
            const p = queue[head++];
            const x = p % W;
            const y = (p / W) | 0;
            enqueue(x + 1, y);
            enqueue(x - 1, y);
            enqueue(x, y + 1);
            enqueue(x, y - 1);
        }

        mctx.putImageData(maskImg, 0, 0);
        renderDisplay();
    };

    const handlePointerDown = (e) => {
        if (!hasImage || aiStatus === 'loading' || showOriginal) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        const pt = getCanvasPoint(e);

        if (tool === 'wand') {
            pushUndoSnapshot();
            floodEraseAt(pt);
            return;
        }

        if (tool === 'select-box') {
            boxStartRef.current = pt;
            setLiveBox({ x: pt.x, y: pt.y, w: 0, h: 0 });
            return;
        }

        pushUndoSnapshot();
        isPointerDownRef.current = true;
        lastPtRef.current = pt;
        paintMaskSegment(pt, { x: pt.x + 0.1, y: pt.y + 0.1 });
    };

    const handlePointerMove = (e) => {
        if (tool === 'select-box' && boxStartRef.current) {
            const pt = getCanvasPoint(e);
            const s = boxStartRef.current;
            setLiveBox({
                x: Math.min(s.x, pt.x),
                y: Math.min(s.y, pt.y),
                w: Math.abs(pt.x - s.x),
                h: Math.abs(pt.y - s.y),
            });
            return;
        }

        if (!isPointerDownRef.current || !lastPtRef.current) return;
        const pt = getCanvasPoint(e);
        paintMaskSegment(lastPtRef.current, pt);
        lastPtRef.current = pt;
    };

    const handlePointerUp = () => {
        if (tool === 'select-box' && boxStartRef.current && liveBox) {
            if (liveBox.w > 12 && liveBox.h > 12) {
                const mask = maskCanvasRef.current;
                if (mask) {
                    pushUndoSnapshot();
                    const mctx = mask.getContext('2d');
                    // Erase everything outside the user's selected subject box!
                    mctx.save();
                    mctx.globalCompositeOperation = 'destination-in';
                    mctx.fillStyle = '#ffffff';
                    mctx.fillRect(liveBox.x, liveBox.y, liveBox.w, liveBox.h);
                    mctx.restore();
                    renderDisplay();
                }
            }
            boxStartRef.current = null;
            setLiveBox(null);
            return;
        }

        isPointerDownRef.current = false;
        lastPtRef.current = null;
    };

    const handleDownload = () => {
        const orig = origCanvasRef.current;
        const mask = maskCanvasRef.current;
        if (!orig || !mask) return;

        const W = orig.width;
        const H = orig.height;
        const out = document.createElement('canvas');
        out.width = W;
        out.height = H;
        const ctx = out.getContext('2d');

        const cut = document.createElement('canvas');
        cut.width = W;
        cut.height = H;
        const cctx = cut.getContext('2d');
        cctx.drawImage(orig, 0, 0);
        cctx.globalCompositeOperation = 'destination-in';
        cctx.drawImage(mask, 0, 0);

        const bg = getBackdropColor();
        if (bg) {
            ctx.fillStyle = bg;
            ctx.fillRect(0, 0, W, H);
        }
        ctx.drawImage(cut, 0, 0);

        const mime = bg ? 'image/jpeg' : 'image/png';
        const ext = bg ? 'jpg' : 'png';
        out.toBlob(
            (blob) => {
                if (!blob) return;
                const url = URL.createObjectURL(blob);
                saveLocalUrlWithProgress({
                    url,
                    filename: `${fileName.replace(/\.[^.]+$/, '')}-cutout.${ext}`,
                    size: blob.size,
                });
                setTimeout(() => URL.revokeObjectURL(url), 15000);
            },
            mime,
            0.95
        );
    };

    return (
        <div className="min-h-screen py-8 sm:py-12 px-4 sm:px-6" style={{ background: 'var(--bg-base)' }}>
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
                        AI auto-detects the subject first — then isolate a specific subject with the selection box or refine edges with Keep &amp; Erase brushes.
                    </p>
                </div>

                <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) loadImage(f);
                        e.target.value = '';
                    }}
                />

                {errorMsg && (
                    <div className="max-w-2xl mx-auto mb-5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                        {errorMsg}
                    </div>
                )}

                {!hasImage ? (
                    <div
                        onClick={() => fileInputRef.current?.click()}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                            e.preventDefault();
                            const f = e.dataTransfer?.files?.[0];
                            if (f) loadImage(f);
                        }}
                        className="max-w-2xl mx-auto bg-white rounded-3xl border-2 border-dashed border-zinc-300 hover:border-blue-500 p-10 sm:p-14 text-center cursor-pointer transition shadow-xs"
                    >
                        <div className="w-14 h-14 rounded-2xl bg-indigo-50 border border-indigo-200 text-indigo-600 flex items-center justify-center mx-auto mb-4">
                            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <rect x="3" y="3" width="18" height="18" rx="2" />
                                <circle cx="8.5" cy="8.5" r="1.5" />
                                <path d="M21 15l-5-5L5 21" />
                            </svg>
                        </div>
                        <h2 className="font-display text-xl font-bold text-zinc-950 mb-1.5">
                            Drop any photo, portrait, or product — or press Ctrl+V
                        </h2>
                        <p className="text-xs sm:text-sm text-zinc-500 mb-6">
                            Automatically detects the main subject using on-device AI segmentation, then lets you select or refine the subject.
                        </p>
                        <span className="btn-primary px-6 py-2.5">Choose Image</span>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                        {/* LEFT CONTROLS */}
                        <div className="lg:col-span-4 bg-white rounded-2xl border border-zinc-200 p-5 shadow-xs space-y-5">
                            <div className="flex items-center justify-between gap-2 pb-3 border-b border-zinc-100">
                                <div className="min-w-0">
                                    <p className="text-sm font-bold text-zinc-950 truncate">{fileName}</p>
                                    <p className="text-[11px] font-mono-code text-zinc-500">
                                        {imgDims.w} × {imgDims.h} px
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => fileInputRef.current?.click()}
                                    className="px-2.5 py-1.5 rounded-lg text-xs font-bold border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 text-zinc-700 cursor-pointer"
                                >
                                    Change
                                </button>
                            </div>

                            {/* Subject Selection & Brush Tools */}
                            <div className="space-y-2.5">
                                <span className="block text-xs font-extrabold uppercase tracking-wider text-zinc-700">
                                    Subject Selection &amp; Refine
                                </span>
                                <div className="grid grid-cols-2 gap-2">
                                    {[
                                        { id: 'select-box', label: '⬚ Select Subject Box' },
                                        { id: 'keep', label: '+ Keep Subject' },
                                        { id: 'erase', label: '− Erase Background' },
                                        { id: 'wand', label: '✦ Erase Spot' },
                                    ].map((t) => (
                                        <button
                                            key={t.id}
                                            type="button"
                                            onClick={() => setTool(t.id)}
                                            className={`py-2 px-2.5 rounded-xl text-xs font-bold border text-left transition cursor-pointer ${
                                                tool === t.id
                                                    ? 'border-blue-600 bg-blue-50 text-blue-700 shadow-xs'
                                                    : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                                            }`}
                                        >
                                            {t.label}
                                        </button>
                                    ))}
                                </div>

                                {(tool === 'keep' || tool === 'erase') && (
                                    <div className="pt-1">
                                        <div className="flex justify-between text-xs font-semibold text-zinc-600 mb-1">
                                            <span>Brush Size</span>
                                            <span className="font-mono-code text-blue-600">{brushSize}px</span>
                                        </div>
                                        <input
                                            type="range"
                                            min={6}
                                            max={100}
                                            value={brushSize}
                                            onChange={(e) => setBrushSize(Number(e.target.value))}
                                            className="w-full accent-blue-600"
                                        />
                                    </div>
                                )}

                                {tool === 'wand' && (
                                    <div className="pt-1">
                                        <div className="flex justify-between text-xs font-semibold text-zinc-600 mb-1">
                                            <span>Spot Tolerance</span>
                                            <span className="font-mono-code text-blue-600">{wandTolerance}</span>
                                        </div>
                                        <input
                                            type="range"
                                            min={8}
                                            max={80}
                                            value={wandTolerance}
                                            onChange={(e) => setWandTolerance(Number(e.target.value))}
                                            className="w-full accent-blue-600"
                                        />
                                    </div>
                                )}

                                {tool === 'select-box' && (
                                    <p className="text-[11px] text-blue-700 bg-blue-50 border border-blue-200 rounded-lg px-2.5 py-2">
                                        Drag a box around the exact subject you want to keep — everything outside the box is removed.
                                    </p>
                                )}

                                <div className="flex gap-2 pt-1">
                                    <button
                                        type="button"
                                        onClick={handleUndo}
                                        disabled={!canUndo}
                                        className="flex-1 py-1.5 rounded-lg text-xs font-bold border border-zinc-200 bg-zinc-50 text-zinc-700 disabled:opacity-40 cursor-pointer"
                                    >
                                        ↶ Undo
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleResetToAuto}
                                        disabled={aiStatus === 'loading'}
                                        className="flex-1 py-1.5 rounded-lg text-xs font-bold border border-zinc-200 bg-zinc-50 text-zinc-700 disabled:opacity-40 cursor-pointer"
                                    >
                                        Reset AI Mask
                                    </button>
                                </div>
                            </div>

                            {/* Backdrop Replacement */}
                            <div className="space-y-2 pt-2 border-t border-zinc-100">
                                <span className="block text-xs font-extrabold uppercase tracking-wider text-zinc-700">
                                    Backdrop Replacement
                                </span>
                                <div className="grid grid-cols-3 gap-2">
                                    {BACKDROPS.map((b) => (
                                        <button
                                            key={b.id}
                                            type="button"
                                            onClick={() => setBackdropId(b.id)}
                                            className={`p-2 rounded-xl border text-center transition cursor-pointer ${
                                                backdropId === b.id
                                                    ? 'border-blue-600 bg-blue-50/70'
                                                    : 'border-zinc-200 hover:border-zinc-400'
                                            }`}
                                        >
                                            <span
                                                className="block w-full h-5 rounded-md border border-zinc-200 mb-1"
                                                style={
                                                    b.preview === 'checker'
                                                        ? {
                                                              backgroundImage:
                                                                  'linear-gradient(45deg, #e4e4e7 25%, transparent 25%), linear-gradient(-45deg, #e4e4e7 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e4e4e7 75%), linear-gradient(-45deg, transparent 75%, #e4e4e7 75%)',
                                                              backgroundSize: '10px 10px',
                                                              backgroundPosition: '0 0, 0 5px, 5px -5px, -5px 0',
                                                          }
                                                        : { background: b.color }
                                                }
                                            />
                                            <span className="text-[10px] font-bold text-zinc-700">{b.label}</span>
                                        </button>
                                    ))}
                                </div>

                                <div className="flex items-center justify-between pt-1">
                                    <span className="text-xs font-semibold text-zinc-600">Custom Color</span>
                                    <input
                                        type="color"
                                        value={customColor}
                                        onChange={(e) => {
                                            setCustomColor(e.target.value);
                                            setBackdropId('custom');
                                        }}
                                        className="w-8 h-8 rounded-lg border border-zinc-300 cursor-pointer"
                                    />
                                </div>
                            </div>

                            <button
                                type="button"
                                disabled={aiStatus === 'loading'}
                                onClick={handleDownload}
                                className="btn-primary w-full justify-center py-3 text-sm disabled:opacity-50"
                            >
                                Download {backdropId === 'transparent' ? 'Transparent PNG' : 'JPG Photo'}
                            </button>
                        </div>

                        {/* RIGHT INTERACTIVE CANVAS */}
                        <div className="lg:col-span-8 bg-white rounded-2xl border border-zinc-200 overflow-hidden shadow-xs">
                            <div className="px-4 py-2.5 bg-zinc-50 border-b border-zinc-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="font-semibold text-zinc-600">
                                    {aiStatus === 'loading'
                                        ? `${aiMessage} (${aiProgress}%)`
                                        : aiMessage || 'Paint on the image to refine the cutout'}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => setShowOriginal((v) => !v)}
                                    className="px-2.5 py-1 rounded-lg border border-zinc-200 bg-white font-bold text-zinc-700 hover:bg-zinc-100 cursor-pointer"
                                >
                                    {showOriginal ? 'Show Cutout' : 'Compare Original'}
                                </button>
                            </div>

                            {/* AI Progress Bar */}
                            {aiStatus === 'loading' && (
                                <div className="w-full h-1.5 bg-zinc-100 overflow-hidden">
                                    <div
                                        className="h-full bg-blue-600 transition-all duration-200"
                                        style={{ width: `${aiProgress}%` }}
                                    />
                                </div>
                            )}

                            <div
                                className="relative p-5 min-h-[440px] flex items-center justify-center overflow-auto"
                                style={{
                                    backgroundImage:
                                        'linear-gradient(45deg, #f1f5f9 25%, transparent 25%), linear-gradient(-45deg, #f1f5f9 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #f1f5f9 75%), linear-gradient(-45deg, transparent 75%, #f1f5f9 75%)',
                                    backgroundSize: '20px 20px',
                                    backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
                                    backgroundColor: '#ffffff',
                                }}
                            >
                                <div className="relative inline-block">
                                    <canvas
                                        ref={displayCanvasRef}
                                        onPointerDown={handlePointerDown}
                                        onPointerMove={handlePointerMove}
                                        onPointerUp={handlePointerUp}
                                        onPointerLeave={handlePointerUp}
                                        className="max-h-[540px] max-w-full w-auto h-auto rounded-xl shadow-md border border-zinc-200 touch-none"
                                        style={{
                                            cursor:
                                                aiStatus === 'loading'
                                                    ? 'wait'
                                                    : tool === 'select-box' || tool === 'wand'
                                                    ? 'crosshair'
                                                    : 'cell',
                                        }}
                                    />

                                    {/* Live Subject Selection Box Overlay */}
                                    {liveBox && displayCanvasRef.current && (
                                        <div
                                            className="absolute pointer-events-none border-2 border-blue-600 bg-blue-500/15"
                                            style={{
                                                left: `${(liveBox.x / displayCanvasRef.current.width) * 100}%`,
                                                top: `${(liveBox.y / displayCanvasRef.current.height) * 100}%`,
                                                width: `${(liveBox.w / displayCanvasRef.current.width) * 100}%`,
                                                height: `${(liveBox.h / displayCanvasRef.current.height) * 100}%`,
                                            }}
                                        />
                                    )}

                                    {/* AI Detecting Overlay */}
                                    {aiStatus === 'loading' && (
                                        <div className="absolute inset-0 rounded-xl bg-zinc-950/35 backdrop-blur-[1px] flex items-center justify-center">
                                            <div className="bg-white rounded-2xl px-5 py-3.5 shadow-xl text-center space-y-1">
                                                <p className="text-xs font-extrabold text-zinc-900">{aiMessage}</p>
                                                <p className="text-[11px] font-mono-code font-bold text-blue-600">
                                                    {aiProgress}%
                                                </p>
                                            </div>
                                        </div>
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
