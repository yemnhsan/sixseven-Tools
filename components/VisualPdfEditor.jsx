'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { PDFDocument, rgb, degrees } from 'pdf-lib';
import { saveLocalUrlWithProgress, formatBytesCompact } from '@/lib/client-download';

const FONT_OPTIONS = [
    { id: 'sans', label: 'Helvetica / Sans', family: 'Inter, Arial, Helvetica, sans-serif' },
    { id: 'serif', label: 'Times / Serif', family: 'Georgia, "Times New Roman", Times, serif' },
    { id: 'mono', label: 'Courier / Mono', family: '"Courier New", Courier, monospace' },
    { id: 'bangla-ador', label: 'বাংলা — Li Ador Noirrit', family: '"Li Ador Noirrit", "Noto Sans Bengali", sans-serif' },
    { id: 'bangla-noto', label: 'বাংলা — Noto Sans Bengali', family: '"Noto Sans Bengali", "Li Ador Noirrit", sans-serif' },
    { id: 'bangla-hind', label: 'বাংলা — Hind Siliguri', family: '"Hind Siliguri", "Noto Sans Bengali", sans-serif' },
];

const STAMP_PRESETS = [
    { label: 'APPROVED', color: '#059669' },
    { label: 'CONFIDENTIAL', color: '#dc2626' },
    { label: 'PAID', color: '#2563eb' },
    { label: 'DRAFT', color: '#d97706' },
    { label: 'VERIFIED', color: '#7c3aed' },
    { label: 'অনুমোদিত', color: '#059669', fontId: 'bangla-ador' },
];

function hexToRgbNorm(hex) {
    const clean = (hex || '#0f172a').replace('#', '');
    const r = parseInt(clean.slice(0, 2), 16) || 0;
    const g = parseInt(clean.slice(2, 4), 16) || 0;
    const b = parseInt(clean.slice(4, 6), 16) || 0;
    return rgb(r / 255, g / 255, b / 255);
}

function uid() {
    return `el_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Sample average background color from the rendered PDF canvas around a bounding box
 * so edited text seamlessly masks original text without harsh white boxes on tinted paper.
 */
function sampleCanvasBgHex(canvas, xPx, yPx, wPx, hPx) {
    try {
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        const cw = canvas.width;
        const ch = canvas.height;
        const pts = [
            [Math.max(0, xPx - 2), Math.max(0, yPx - 2)],
            [Math.min(cw - 1, xPx + wPx + 2), Math.max(0, yPx - 2)],
            [Math.max(0, xPx - 2), Math.min(ch - 1, yPx + hPx + 2)],
            [Math.min(cw - 1, xPx + wPx + 2), Math.min(ch - 1, yPx + hPx + 2)],
        ];
        let r = 0, g = 0, b = 0, count = 0;
        for (const [px, py] of pts) {
            const d = ctx.getImageData(Math.round(px), Math.round(py), 1, 1).data;
            // Only average light/background-ish pixels
            if (d[3] > 200) {
                r += d[0];
                g += d[1];
                b += d[2];
                count++;
            }
        }
        if (!count) return '#ffffff';
        const rr = Math.round(r / count);
        const gg = Math.round(g / count);
        const bb = Math.round(b / count);
        // If sampled color is very dark (e.g. hit an adjacent border), fallback to white
        if (0.299 * rr + 0.587 * gg + 0.114 * bb < 160) return '#ffffff';
        return `#${rr.toString(16).padStart(2, '0')}${gg.toString(16).padStart(2, '0')}${bb.toString(16).padStart(2, '0')}`;
    } catch {
        return '#ffffff';
    }
}

/**
 * Render any text or stamp element at 4x supersampled DPI onto an offscreen canvas.
 * Browser Canvas2D uses native HarfBuzz/DirectWrite shaping, so Bangla conjuncts (যুক্তবর্ণ),
 * English fonts, bold/italic, and stamps export 100% identically to screen with zero WinAnsi errors!
 */
function rasterizeElementToPngDataUrl(el) {
    const scale = 4;
    const fontMeta = FONT_OPTIONS.find((f) => f.id === el.fontId) || FONT_OPTIONS[0];
    const fontWeight = el.bold ? '700' : '400';
    const fontStyle = el.italic ? 'italic' : 'normal';
    const fontSize = Math.max(6, el.fontSize || 14);

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');

    if (el.type === 'stamp') {
        const padX = Math.round(fontSize * 0.65);
        const padY = Math.round(fontSize * 0.35);
        ctx.font = `800 ${fontSize}px ${fontMeta.family}`;
        const metrics = ctx.measureText(el.text || 'APPROVED');
        const logicalW = Math.max(el.w || 120, Math.ceil(metrics.width) + padX * 2 + 8);
        const logicalH = Math.max(el.h || 40, Math.ceil(fontSize * 1.45) + padY * 2 + 8);

        canvas.width = Math.ceil(logicalW * scale);
        canvas.height = Math.ceil(logicalH * scale);
        ctx.scale(scale, scale);

        ctx.globalAlpha = el.opacity ?? 0.9;
        ctx.strokeStyle = el.color || '#059669';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(2, 2, logicalW - 4, logicalH - 4, 6);
        ctx.stroke();

        ctx.fillStyle = el.color || '#059669';
        ctx.font = `800 ${fontSize}px ${fontMeta.family}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(el.text || 'APPROVED', logicalW / 2, logicalH / 2 + 1);

        return { dataUrl: canvas.toDataURL('image/png'), logicalW, logicalH };
    }

    // Standard / Edited Text
    const lines = String(el.text || '').split('\n');
    const lineHeight = fontSize * 1.25;
    ctx.font = `${fontStyle} ${fontWeight} ${fontSize}px ${fontMeta.family}`;
    let maxLineW = 20;
    for (const ln of lines) {
        const w = ctx.measureText(ln || ' ').width;
        if (w > maxLineW) maxLineW = w;
    }

    const padX = el.maskBg ? 3 : 2;
    const padY = el.maskBg ? 2 : 2;
    const logicalW = Math.max(el.w || 0, Math.ceil(maxLineW) + padX * 2 + 4);
    const logicalH = Math.max(el.h || 0, Math.ceil(lines.length * lineHeight) + padY * 2 + 2);

    canvas.width = Math.ceil(logicalW * scale);
    canvas.height = Math.ceil(logicalH * scale);
    ctx.scale(scale, scale);

    if (el.maskBg) {
        ctx.fillStyle = el.maskColor || '#ffffff';
        ctx.fillRect(0, 0, logicalW, logicalH);
    }

    ctx.globalAlpha = el.opacity ?? 1;
    ctx.fillStyle = el.color || '#0f172a';
    ctx.font = `${fontStyle} ${fontWeight} ${fontSize}px ${fontMeta.family}`;
    ctx.textBaseline = 'top';

    lines.forEach((ln, idx) => {
        ctx.fillText(ln, padX, padY + idx * lineHeight);
    });

    return { dataUrl: canvas.toDataURL('image/png'), logicalW, logicalH };
}

export default function VisualPdfEditor({
    pdfBytes,
    fileName,
    onClose,
    onUpdatePdfBytes,
    onFlashStatus,
    onError,
}) {
    const pdfDocRef = useRef(null);
    const renderTaskRef = useRef(null);
    const canvasRef = useRef(null);
    const pageContainerRef = useRef(null);
    const imgInputRef = useRef(null);
    const sigCanvasRef = useRef(null);

    const [docVersion, setDocVersion] = useState(0);
    const [pageCount, setPageCount] = useState(1);
    const [currentPage, setCurrentPage] = useState(1);
    const [zoom, setZoom] = useState(1.15);
    const [pageSize, setPageSize] = useState({ width: 595, height: 842 }); // PDF points
    const [rendering, setRendering] = useState(false);
    const [exporting, setExporting] = useState(false);

    // Extracted native text blocks from the current PDF page
    const [detectedTexts, setDetectedTexts] = useState([]);
    const [showTextBoxes, setShowTextBoxes] = useState(true);

    // Active tool: 'select' (also clicks existing PDF text!) | 'text' | 'whiteout' | 'highlight' | 'draw' | 'stamp'
    const [tool, setTool] = useState('select');

    // All user edits/elements across all pages
    // Element schema: { id, page, type: 'text'|'stamp'|'image'|'whiteout'|'highlight'|'draw', x, y, w, h, text, fontId, fontSize, color, bold, italic, maskBg, maskColor, opacity, rotation, dataUrl, points, strokeWidth }
    const [elements, setElements] = useState([]);
    const [undoStack, setUndoStack] = useState([]);
    const [selectedId, setSelectedId] = useState(null);
    const [editingTextId, setEditingTextId] = useState(null);

    // Quick-add tool defaults
    const [defaultFontId, setDefaultFontId] = useState('sans');
    const [defaultFontSize, setDefaultFontSize] = useState(14);
    const [defaultColor, setDefaultColor] = useState('#0f172a');
    const [drawStrokeColor, setDrawStrokeColor] = useState('#2563eb');
    const [drawStrokeWidth, setDrawStrokeWidth] = useState(3);

    // Signature modal
    const [showSigModal, setShowSigModal] = useState(false);
    const [sigColor, setSigColor] = useState('#0f172a');
    const [isDrawingSig, setIsDrawingSig] = useState(false);
    const [hasSigInk, setHasSigInk] = useState(false);

    // Custom stamp input
    const [customStampText, setCustomStampText] = useState('APPROVED');
    const [customStampColor, setCustomStampColor] = useState('#059669');

    // Interactive drag/resize/draw state
    const dragRef = useRef(null);
    const [liveRect, setLiveRect] = useState(null); // for whiteout/highlight drag-draw
    const [livePath, setLivePath] = useState(null); // for freehand draw

    // Dynamically inject Google Fonts for Bangla (Noto Sans Bengali + Hind Siliguri)
    useEffect(() => {
        if (typeof document === 'undefined') return;
        const id = 's7-bangla-google-fonts';
        if (!document.getElementById(id)) {
            const link = document.createElement('link');
            link.id = id;
            link.rel = 'stylesheet';
            link.href = 'https://fonts.googleapis.com/css2?family=Hind+Siliguri:wght@400;600;700&family=Noto+Sans+Bengali:wght@400;600;700&display=swap';
            document.head.appendChild(link);
        }
    }, []);

    // Load PDF via pdfjs-dist whenever pdfBytes changes
    useEffect(() => {
        if (!pdfBytes) return;
        let cancelled = false;

        async function loadPdf() {
            setRendering(true);
            try {
                const pdfjs = await import('pdfjs-dist');
                pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

                // Copy buffer so pdf.js worker transferring doesn't detach React state's Uint8Array
                const cloned = new Uint8Array(pdfBytes);
                const loadingTask = pdfjs.getDocument({ data: cloned });
                const doc = await loadingTask.promise;
                if (cancelled) return;

                pdfDocRef.current = doc;
                setPageCount(doc.numPages);
                setCurrentPage((p) => Math.max(1, Math.min(p, doc.numPages)));
                setDocVersion((v) => v + 1);
            } catch (err) {
                console.error('PDF.js load error:', err);
                onError?.(`Could not render PDF: ${err?.message || 'Make sure the file is not password-protected.'}`);
            } finally {
                if (!cancelled) setRendering(false);
            }
        }

        loadPdf();
        return () => {
            cancelled = true;
        };
    }, [pdfBytes, onError]);

    // Render current page to high-DPI canvas & extract all text blocks
    const renderCurrentPage = useCallback(async () => {
        const doc = pdfDocRef.current;
        const canvas = canvasRef.current;
        if (!doc || !canvas) return;

        // Cancel any in-flight PDF.js canvas render before starting a new one
        if (renderTaskRef.current) {
            try {
                renderTaskRef.current.cancel();
            } catch (_) {}
            renderTaskRef.current = null;
        }

        setRendering(true);
        try {
            const safePage = Math.max(1, Math.min(currentPage, doc.numPages));
            const page = await doc.getPage(safePage);
            const baseViewport = page.getViewport({ scale: 1 });
            setPageSize({ width: baseViewport.width, height: baseViewport.height });

            // Render at 2x retina pixel ratio for razor-sharp viewing
            const dpr = Math.min(2.5, window.devicePixelRatio || 2);
            const renderScale = zoom * dpr;
            const viewport = page.getViewport({ scale: renderScale });

            canvas.width = Math.floor(viewport.width);
            canvas.height = Math.floor(viewport.height);
            canvas.style.width = `${Math.round(baseViewport.width * zoom)}px`;
            canvas.style.height = `${Math.round(baseViewport.height * zoom)}px`;

            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            const task = page.render({ canvasContext: ctx, viewport });
            renderTaskRef.current = task;
            await task.promise;
            renderTaskRef.current = null;

            // Extract every text item and merge adjacent spans on the same baseline
            const textContent = await page.getTextContent();
            const rawItems = [];

            for (const item of textContent.items) {
                if (!item.str || !item.str.trim()) continue;
                const tx = item.transform;
                const fontSize = Math.max(6, Math.hypot(tx[2], tx[3]) || Math.abs(tx[0]) || 11);
                const x = tx[4];
                // Convert PDF bottom-left baseline Y to top-left CSS Y (in PDF points)
                const baselineTopY = baseViewport.height - tx[5];
                const y = baselineTopY - fontSize * 0.88;
                const w = Math.max(item.width || item.str.length * fontSize * 0.55, fontSize * 0.8);
                const h = fontSize * 1.25;

                // Detect Bangla unicode range (\u0980-\u09FF)
                const hasBangla = /[\u0980-\u09FF]/.test(item.str);
                const fontNameLower = (item.fontName || '').toLowerCase();
                const isBold = fontNameLower.includes('bold') || fontNameLower.includes('bd');

                rawItems.push({
                    str: item.str,
                    x,
                    y,
                    w,
                    h,
                    fontSize: Math.round(fontSize * 10) / 10,
                    hasBangla,
                    isBold,
                });
            }

            // Sort top-to-bottom, left-to-right and group adjacent spans on the same line
            rawItems.sort((a, b) => (Math.abs(a.y - b.y) < 3 ? a.x - b.x : a.y - b.y));
            const merged = [];
            for (const it of rawItems) {
                const prev = merged[merged.length - 1];
                const sameLine = prev && Math.abs(prev.y - it.y) <= Math.max(prev.fontSize, it.fontSize) * 0.45;
                const smallGap = prev && it.x - (prev.x + prev.w) <= Math.max(prev.fontSize, it.fontSize) * 1.15 && it.x >= prev.x - 4;

                if (sameLine && smallGap && Math.abs(prev.fontSize - it.fontSize) < 2.5) {
                    const gap = it.x - (prev.x + prev.w);
                    const needsSpace = gap > prev.fontSize * 0.18 && !prev.str.endsWith(' ') && !it.str.startsWith(' ');
                    prev.str = prev.str + (needsSpace ? ' ' : '') + it.str;
                    prev.w = Math.max(prev.w, it.x + it.w - prev.x);
                    prev.h = Math.max(prev.h, it.h);
                    prev.hasBangla = prev.hasBangla || it.hasBangla;
                } else {
                    merged.push({ ...it, id: `native_${currentPage}_${merged.length}` });
                }
            }

            setDetectedTexts(merged);
        } catch (err) {
            if (err?.name !== 'RenderingCancelledException') {
                console.error('Render page error:', err);
                onError?.(`Page render error: ${err?.message || 'Unknown error'}`);
            }
        } finally {
            setRendering(false);
        }
    }, [currentPage, zoom, onError]);

    useEffect(() => {
        if (docVersion > 0 && pdfDocRef.current) {
            renderCurrentPage();
        }
    }, [docVersion, renderCurrentPage]);

    // Push undo snapshot before mutating elements
    const commitElements = useCallback((updater) => {
        setElements((prev) => {
            setUndoStack((u) => [...u.slice(-24), prev]);
            return typeof updater === 'function' ? updater(prev) : updater;
        });
    }, []);

    const handleUndo = useCallback(() => {
        setUndoStack((u) => {
            if (u.length === 0) return u;
            const last = u[u.length - 1];
            setElements(last);
            setSelectedId(null);
            setEditingTextId(null);
            return u.slice(0, -1);
        });
    }, []);

    // Keyboard shortcuts (Ctrl+Z, Delete)
    useEffect(() => {
        const onKey = (e) => {
            if (editingTextId) return;
            const tag = document.activeElement?.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
                e.preventDefault();
                handleUndo();
            } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
                e.preventDefault();
                commitElements((prev) => prev.filter((el) => el.id !== selectedId));
                setSelectedId(null);
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [editingTextId, selectedId, handleUndo, commitElements]);

    const selectedEl = elements.find((el) => el.id === selectedId) || null;

    const updateSelected = (patch) => {
        if (!selectedId) return;
        setElements((prev) => prev.map((el) => (el.id === selectedId ? { ...el, ...patch } : el)));
    };

    const deleteSelected = () => {
        if (!selectedId) return;
        commitElements((prev) => prev.filter((el) => el.id !== selectedId));
        setSelectedId(null);
        setEditingTextId(null);
    };

    // Convert pointer client coords to PDF points (top-left origin)
    const getPdfCoords = (e) => {
        const rect = pageContainerRef.current?.getBoundingClientRect();
        if (!rect) return { x: 0, y: 0 };
        return {
            x: (e.clientX - rect.left) / zoom,
            y: (e.clientY - rect.top) / zoom,
        };
    };

    // Click an existing PDF text block to unlock & edit it in-place!
    const handleClickNativeText = (nt, e) => {
        e.stopPropagation();
        if (tool !== 'select' && tool !== 'text') return;

        // Check if we already created an overlay for this native text ID
        const existing = elements.find((el) => el.nativeId === nt.id && el.page === currentPage);
        if (existing) {
            setSelectedId(existing.id);
            setEditingTextId(existing.id);
            return;
        }

        // Auto-sample exact background color behind this text from the rendered canvas
        const canvas = canvasRef.current;
        let bgHex = '#ffffff';
        if (canvas) {
            const scaleX = canvas.width / pageSize.width;
            const scaleY = canvas.height / pageSize.height;
            bgHex = sampleCanvasBgHex(canvas, nt.x * scaleX, nt.y * scaleY, nt.w * scaleX, nt.h * scaleY);
        }

        const newId = uid();
        const newEl = {
            id: newId,
            nativeId: nt.id,
            page: currentPage,
            type: 'text',
            x: Math.max(0, nt.x - 2),
            y: Math.max(0, nt.y - 1),
            w: Math.max(nt.w + 8, 40),
            h: Math.max(nt.h + 3, nt.fontSize * 1.35),
            text: nt.str,
            fontId: nt.hasBangla ? 'bangla-ador' : 'sans',
            fontSize: Math.max(7, Math.round(nt.fontSize)),
            color: '#0f172a',
            bold: nt.isBold,
            italic: false,
            maskBg: true,
            maskColor: bgHex,
            opacity: 1,
            rotation: 0,
        };

        commitElements((prev) => [...prev, newEl]);
        setSelectedId(newId);
        setEditingTextId(newId);
    };

    // Add a stamp immediately onto the center of the current page (user can drag/resize anywhere)
    const addStampToPage = (label, color, fontId = 'sans') => {
        const newId = uid();
        const isBangla = /[\u0980-\u09FF]/.test(label);
        const newEl = {
            id: newId,
            page: currentPage,
            type: 'stamp',
            x: Math.round(pageSize.width * 0.32),
            y: Math.round(pageSize.height * 0.25),
            w: Math.max(130, label.length * 14 + 34),
            h: 44,
            text: label,
            fontId: isBangla ? 'bangla-ador' : fontId,
            fontSize: 18,
            color,
            opacity: 0.92,
            rotation: -10,
        };
        commitElements((prev) => [...prev, newEl]);
        setSelectedId(newId);
        setTool('select');
        onFlashStatus?.(`Placed "${label}" stamp — drag or resize anywhere on the page`);
    };

    // Add uploaded image/photo onto the page
    const handleImageUpload = (file) => {
        if (!file || !file.type.startsWith('image/')) return;
        const reader = new FileReader();
        reader.onload = () => {
            const dataUrl = reader.result;
            const img = new Image();
            img.onload = () => {
                const maxW = Math.min(200, pageSize.width * 0.4);
                const ratio = img.naturalHeight / Math.max(1, img.naturalWidth);
                const w = Math.round(maxW);
                const h = Math.round(maxW * ratio);
                const newId = uid();
                commitElements((prev) => [
                    ...prev,
                    {
                        id: newId,
                        page: currentPage,
                        type: 'image',
                        x: Math.round((pageSize.width - w) / 2),
                        y: Math.round(pageSize.height * 0.18),
                        w,
                        h,
                        dataUrl,
                        opacity: 1,
                        rotation: 0,
                    },
                ]);
                setSelectedId(newId);
                setTool('select');
                onFlashStatus?.('Added image — drag & resize it anywhere on the PDF');
            };
            img.src = dataUrl;
        };
        reader.readAsDataURL(file);
    };

    // Signature pad helpers
    const startSig = (e) => {
        const c = sigCanvasRef.current;
        if (!c) return;
        const r = c.getBoundingClientRect();
        const x = ((e.clientX - r.left) / r.width) * c.width;
        const y = ((e.clientY - r.top) / r.height) * c.height;
        const ctx = c.getContext('2d');
        ctx.strokeStyle = sigColor;
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(x, y);
        setIsDrawingSig(true);
        setHasSigInk(true);
    };

    const moveSig = (e) => {
        if (!isDrawingSig) return;
        const c = sigCanvasRef.current;
        if (!c) return;
        const r = c.getBoundingClientRect();
        const x = ((e.clientX - r.left) / r.width) * c.width;
        const y = ((e.clientY - r.top) / r.height) * c.height;
        const ctx = c.getContext('2d');
        ctx.lineTo(x, y);
        ctx.stroke();
    };

    const placeSignatureOnPage = () => {
        const c = sigCanvasRef.current;
        if (!c || !hasSigInk) return;
        const dataUrl = c.toDataURL('image/png');
        const newId = uid();
        commitElements((prev) => [
            ...prev,
            {
                id: newId,
                page: currentPage,
                type: 'image',
                x: Math.round(pageSize.width * 0.58),
                y: Math.round(pageSize.height * 0.72),
                w: 165,
                h: 60,
                dataUrl,
                opacity: 1,
                rotation: 0,
            },
        ]);
        setShowSigModal(false);
        setHasSigInk(false);
        setSelectedId(newId);
        setTool('select');
        onFlashStatus?.('Signature placed — drag or resize anywhere on the page');
    };

    // Pointer down on the PDF page canvas
    const handlePagePointerDown = (e) => {
        if (e.target.closest('[data-overlay-el]')) return;
        const pt = getPdfCoords(e);

        if (tool === 'text') {
            const newId = uid();
            const newEl = {
                id: newId,
                page: currentPage,
                type: 'text',
                x: Math.max(0, pt.x - 4),
                y: Math.max(0, pt.y - defaultFontSize * 0.6),
                w: 170,
                h: defaultFontSize * 1.6,
                text: defaultFontId.startsWith('bangla') ? 'এখানে লিখুন' : 'New Text',
                fontId: defaultFontId,
                fontSize: defaultFontSize,
                color: defaultColor,
                bold: false,
                italic: false,
                maskBg: false,
                maskColor: '#ffffff',
                opacity: 1,
                rotation: 0,
            };
            commitElements((prev) => [...prev, newEl]);
            setSelectedId(newId);
            setEditingTextId(newId);
            setTool('select');
            return;
        }

        if (tool === 'whiteout' || tool === 'highlight') {
            setSelectedId(null);
            setEditingTextId(null);
            setLiveRect({ startX: pt.x, startY: pt.y, x: pt.x, y: pt.y, w: 0, h: 0, type: tool });
            return;
        }

        if (tool === 'draw') {
            setSelectedId(null);
            setEditingTextId(null);
            setLivePath({ points: [[pt.x, pt.y]], color: drawStrokeColor, strokeWidth: drawStrokeWidth });
            return;
        }

        // Clicking blank page deselects
        setSelectedId(null);
        setEditingTextId(null);
    };

    const handlePagePointerMove = (e) => {
        const pt = getPdfCoords(e);

        if (liveRect) {
            const x = Math.min(liveRect.startX, pt.x);
            const y = Math.min(liveRect.startY, pt.y);
            const w = Math.abs(pt.x - liveRect.startX);
            const h = Math.abs(pt.y - liveRect.startY);
            setLiveRect((r) => ({ ...r, x, y, w, h }));
            return;
        }

        if (livePath) {
            setLivePath((p) => ({ ...p, points: [...p.points, [pt.x, pt.y]] }));
            return;
        }

        if (dragRef.current) {
            const d = dragRef.current;
            const dx = (e.clientX - d.startClientX) / zoom;
            const dy = (e.clientY - d.startClientY) / zoom;

            setElements((prev) =>
                prev.map((el) => {
                    if (el.id !== d.id) return el;
                    if (d.mode === 'move') {
                        return {
                            ...el,
                            x: Math.max(-20, Math.min(pageSize.width - 10, d.origX + dx)),
                            y: Math.max(-20, Math.min(pageSize.height - 10, d.origY + dy)),
                        };
                    }
                    if (d.mode === 'resize') {
                        const newW = Math.max(24, d.origW + dx);
                        const newH = Math.max(16, d.origH + dy);
                        return { ...el, w: newW, h: newH };
                    }
                    return el;
                })
            );
        }
    };

    const handlePagePointerUp = () => {
        if (liveRect) {
            if (liveRect.w > 6 && liveRect.h > 6) {
                const newId = uid();
                commitElements((prev) => [
                    ...prev,
                    {
                        id: newId,
                        page: currentPage,
                        type: liveRect.type,
                        x: liveRect.x,
                        y: liveRect.y,
                        w: liveRect.w,
                        h: liveRect.h,
                        color: liveRect.type === 'whiteout' ? '#ffffff' : '#fde047',
                        opacity: liveRect.type === 'whiteout' ? 1 : 0.38,
                    },
                ]);
                setSelectedId(newId);
            }
            setLiveRect(null);
            return;
        }

        if (livePath) {
            if (livePath.points.length > 1) {
                const xs = livePath.points.map((p) => p[0]);
                const ys = livePath.points.map((p) => p[1]);
                const minX = Math.min(...xs);
                const minY = Math.min(...ys);
                const maxX = Math.max(...xs);
                const maxY = Math.max(...ys);
                commitElements((prev) => [
                    ...prev,
                    {
                        id: uid(),
                        page: currentPage,
                        type: 'draw',
                        x: minX,
                        y: minY,
                        w: Math.max(4, maxX - minX),
                        h: Math.max(4, maxY - minY),
                        points: livePath.points,
                        color: livePath.color,
                        strokeWidth: livePath.strokeWidth,
                    },
                ]);
            }
            setLivePath(null);
            return;
        }

        if (dragRef.current) {
            dragRef.current = null;
        }
    };

    // Page operations (Rotate / Duplicate / Delete)
    const mutatePageStructure = async (action) => {
        if (!pdfBytes) return;
        try {
            const doc = await PDFDocument.load(pdfBytes);
            const idx = currentPage - 1;
            if (action === 'rotate') {
                const p = doc.getPage(idx);
                p.setRotation(degrees((p.getRotation().angle + 90) % 360));
            } else if (action === 'duplicate') {
                const [copied] = await doc.copyPages(doc, [idx]);
                doc.insertPage(idx + 1, copied);
            } else if (action === 'delete') {
                if (doc.getPageCount() <= 1) {
                    onError?.('Cannot delete the only remaining page.');
                    return;
                }
                doc.removePage(idx);
                setCurrentPage((p) => Math.max(1, p - 1));
            }
            const nextBytes = await doc.save();
            onUpdatePdfBytes?.(nextBytes);
            onFlashStatus?.(
                action === 'rotate'
                    ? `Rotated page ${currentPage} by 90°`
                    : action === 'duplicate'
                    ? `Duplicated page ${currentPage}`
                    : `Deleted page ${currentPage}`
            );
        } catch {
            onError?.('Could not modify page structure.');
        }
    };

    // Export ALL edits across ALL pages into a real PDF using pdf-lib
    const handleExportPdf = async () => {
        if (!pdfBytes) return;
        setExporting(true);
        try {
            const doc = await PDFDocument.load(pdfBytes);

            for (const el of elements) {
                const pageIdx = Math.max(0, Math.min(doc.getPageCount() - 1, (el.page || 1) - 1));
                const page = doc.getPage(pageIdx);
                const { height: pdfH } = page.getSize();

                if (el.type === 'whiteout' || el.type === 'highlight') {
                    page.drawRectangle({
                        x: el.x,
                        y: pdfH - el.y - el.h,
                        width: el.w,
                        height: el.h,
                        color: hexToRgbNorm(el.color || (el.type === 'whiteout' ? '#ffffff' : '#fde047')),
                        opacity: el.opacity ?? (el.type === 'whiteout' ? 1 : 0.38),
                    });
                } else if (el.type === 'image' && el.dataUrl) {
                    const res = await fetch(el.dataUrl);
                    const bytes = await res.arrayBuffer();
                    const embedded = el.dataUrl.includes('image/jpeg')
                        ? await doc.embedJpg(bytes)
                        : await doc.embedPng(bytes);
                    page.drawImage(embedded, {
                        x: el.x,
                        y: pdfH - el.y - el.h,
                        width: el.w,
                        height: el.h,
                        opacity: el.opacity ?? 1,
                        rotate: el.rotation ? degrees(-el.rotation) : undefined,
                    });
                } else if (el.type === 'text' || el.type === 'stamp') {
                    // Rasterize at 4x DPI so Bangla (যুক্তবর্ণ), English, bold, italic, and stamps are 100% WYSIWYG!
                    const { dataUrl, logicalW, logicalH } = rasterizeElementToPngDataUrl(el);
                    const res = await fetch(dataUrl);
                    const bytes = await res.arrayBuffer();
                    const embedded = await doc.embedPng(bytes);
                    const drawW = el.type === 'stamp' ? Math.max(el.w, logicalW) : Math.max(el.w, logicalW);
                    const drawH = el.type === 'stamp' ? Math.max(el.h, logicalH) : Math.max(el.h, logicalH);
                    page.drawImage(embedded, {
                        x: el.x,
                        y: pdfH - el.y - drawH,
                        width: drawW,
                        height: drawH,
                        rotate: el.rotation ? degrees(-el.rotation) : undefined,
                    });
                } else if (el.type === 'draw' && Array.isArray(el.points) && el.points.length > 1) {
                    const pad = (el.strokeWidth || 3) * 2;
                    const cw = Math.max(10, el.w + pad * 2);
                    const ch = Math.max(10, el.h + pad * 2);
                    const scale = 3;
                    const c = document.createElement('canvas');
                    c.width = Math.ceil(cw * scale);
                    c.height = Math.ceil(ch * scale);
                    const ctx = c.getContext('2d');
                    ctx.scale(scale, scale);
                    ctx.strokeStyle = el.color || '#2563eb';
                    ctx.lineWidth = el.strokeWidth || 3;
                    ctx.lineCap = 'round';
                    ctx.lineJoin = 'round';
                    ctx.beginPath();
                    el.points.forEach(([px, py], i) => {
                        const lx = px - el.x + pad;
                        const ly = py - el.y + pad;
                        if (i === 0) ctx.moveTo(lx, ly);
                        else ctx.lineTo(lx, ly);
                    });
                    ctx.stroke();

                    const res = await fetch(c.toDataURL('image/png'));
                    const embedded = await doc.embedPng(await res.arrayBuffer());
                    page.drawImage(embedded, {
                        x: el.x - pad,
                        y: pdfH - (el.y - pad) - ch,
                        width: cw,
                        height: ch,
                    });
                }
            }

            const finalBytes = await doc.save();
            const blob = new Blob([finalBytes], { type: 'application/pdf' });
            const url = URL.createObjectURL(blob);
            const outName = (fileName || 'document.pdf').replace(/\.pdf$/i, '') + '-edited.pdf';
            saveLocalUrlWithProgress({ url, filename: outName, size: finalBytes.length });
            setTimeout(() => URL.revokeObjectURL(url), 15000);
            onFlashStatus?.(`Exported "${outName}" (${formatBytesCompact(finalBytes.length)})`);
        } catch (err) {
            console.error('Export PDF error:', err);
            onError?.('Failed to export PDF. Please try again.');
        } finally {
            setExporting(false);
        }
    };

    const pageElements = elements.filter((el) => el.page === currentPage);

    return (
        <div className="space-y-4">
            {/* Hidden Image Upload Input */}
            <input
                ref={imgInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleImageUpload(f);
                    e.target.value = '';
                }}
            />

            {/* ─── TOP EDITOR TOOLBAR ─────────────────────────────────────────── */}
            <div className="bg-white border border-zinc-200 rounded-2xl p-3 shadow-sm flex flex-wrap items-center justify-between gap-3">
                {/* File + Page Nav */}
                <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold text-zinc-900 max-w-[170px] truncate" title={fileName}>
                        {fileName}
                    </span>
                    <div className="flex items-center gap-1 bg-zinc-100 rounded-lg p-0.5">
                        <button
                            type="button"
                            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                            disabled={currentPage <= 1}
                            className="w-7 h-7 rounded-md bg-white text-xs font-bold text-zinc-700 disabled:opacity-40 cursor-pointer"
                        >
                            ‹
                        </button>
                        <span className="px-2 text-xs font-mono-code font-bold text-zinc-700">
                            {currentPage} / {pageCount}
                        </span>
                        <button
                            type="button"
                            onClick={() => setCurrentPage((p) => Math.min(pageCount, p + 1))}
                            disabled={currentPage >= pageCount}
                            className="w-7 h-7 rounded-md bg-white text-xs font-bold text-zinc-700 disabled:opacity-40 cursor-pointer"
                        >
                            ›
                        </button>
                    </div>
                    <div className="flex items-center gap-1 bg-zinc-100 rounded-lg p-0.5">
                        <button
                            type="button"
                            onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))}
                            className="w-7 h-7 rounded-md bg-white text-xs font-bold text-zinc-700 cursor-pointer"
                        >
                            −
                        </button>
                        <span className="px-1.5 text-[11px] font-mono-code font-bold text-zinc-700">
                            {Math.round(zoom * 100)}%
                        </span>
                        <button
                            type="button"
                            onClick={() => setZoom((z) => Math.min(2.0, +(z + 0.15).toFixed(2)))}
                            className="w-7 h-7 rounded-md bg-white text-xs font-bold text-zinc-700 cursor-pointer"
                        >
                            +
                        </button>
                    </div>
                </div>

                {/* Primary Interactive Tools */}
                <div className="flex items-center gap-1 flex-wrap">
                    {[
                        { id: 'select', label: 'Edit Text / Move' },
                        { id: 'text', label: '+ Add Text' },
                        { id: 'whiteout', label: 'Whiteout' },
                        { id: 'highlight', label: 'Highlight' },
                        { id: 'draw', label: 'Draw' },
                    ].map((t) => (
                        <button
                            key={t.id}
                            type="button"
                            onClick={() => {
                                setTool(t.id);
                                setEditingTextId(null);
                            }}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                                tool === t.id
                                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                                    : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100'
                            }`}
                        >
                            {t.label}
                        </button>
                    ))}
                    <button
                        type="button"
                        onClick={() => setShowSigModal(true)}
                        className="px-3 py-1.5 rounded-xl text-xs font-bold border border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 cursor-pointer"
                    >
                        + Sign
                    </button>
                    <button
                        type="button"
                        onClick={() => imgInputRef.current?.click()}
                        className="px-3 py-1.5 rounded-xl text-xs font-bold border border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 cursor-pointer"
                    >
                        + Photo
                    </button>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={handleUndo}
                        disabled={undoStack.length === 0}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-bold border border-zinc-200 bg-zinc-50 text-zinc-700 disabled:opacity-40 cursor-pointer"
                        title="Undo (Ctrl+Z)"
                    >
                        ↶ Undo
                    </button>
                    <button
                        type="button"
                        onClick={handleExportPdf}
                        disabled={exporting}
                        className="btn-primary py-1.5 px-4 text-xs"
                    >
                        {exporting ? 'Saving PDF…' : 'Download PDF'}
                    </button>
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-bold border border-rose-200 bg-rose-50 text-rose-600 cursor-pointer"
                    >
                        Close
                    </button>
                </div>
            </div>

            {/* ─── MAIN WORKSPACE: LEFT PROPERTIES + CENTER INTERACTIVE CANVAS ─── */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                {/* LEFT PANEL: Element Inspector, Stamps & Page Controls */}
                <div className="lg:col-span-3 space-y-4">
                    {/* Selected Element Controls OR Tool Hint */}
                    <div className="bg-white border border-zinc-200 rounded-2xl p-4 shadow-sm space-y-3">
                        <div className="flex items-center justify-between">
                            <h3 className="text-xs font-extrabold uppercase tracking-wider text-zinc-900">
                                {selectedEl ? `Edit ${selectedEl.type}` : 'Inspector'}
                            </h3>
                            <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-zinc-600 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={showTextBoxes}
                                    onChange={(e) => setShowTextBoxes(e.target.checked)}
                                    className="accent-blue-600"
                                />
                                Highlight PDF text
                            </label>
                        </div>

                        {selectedEl ? (
                            <div className="space-y-3">
                                {(selectedEl.type === 'text' || selectedEl.type === 'stamp') && (
                                    <>
                                        <div>
                                            <label className="block text-[11px] font-bold text-zinc-600 mb-1">
                                                Text (English / বাংলা)
                                            </label>
                                            <textarea
                                                rows={selectedEl.type === 'stamp' ? 1 : 2}
                                                value={selectedEl.text}
                                                onChange={(e) => updateSelected({ text: e.target.value })}
                                                className="input-field py-1.5 text-xs"
                                                style={{
                                                    fontFamily:
                                                        (FONT_OPTIONS.find((f) => f.id === selectedEl.fontId) || FONT_OPTIONS[0])
                                                            .family,
                                                }}
                                            />
                                        </div>

                                        <div>
                                            <label className="block text-[11px] font-bold text-zinc-600 mb-1">
                                                Font (English &amp; Bangla)
                                            </label>
                                            <select
                                                value={selectedEl.fontId || 'sans'}
                                                onChange={(e) => updateSelected({ fontId: e.target.value })}
                                                className="input-field py-1.5 text-xs"
                                            >
                                                {FONT_OPTIONS.map((f) => (
                                                    <option key={f.id} value={f.id}>
                                                        {f.label}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>

                                        <div className="grid grid-cols-2 gap-2">
                                            <div>
                                                <label className="block text-[11px] font-bold text-zinc-600 mb-1">
                                                    Size (pt)
                                                </label>
                                                <input
                                                    type="number"
                                                    min={6}
                                                    max={96}
                                                    value={selectedEl.fontSize || 14}
                                                    onChange={(e) =>
                                                        updateSelected({ fontSize: Math.max(6, Number(e.target.value) || 12) })
                                                    }
                                                    className="input-field py-1.5 text-xs"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-[11px] font-bold text-zinc-600 mb-1">
                                                    Text Color
                                                </label>
                                                <input
                                                    type="color"
                                                    value={selectedEl.color || '#0f172a'}
                                                    onChange={(e) => updateSelected({ color: e.target.value })}
                                                    className="w-full h-[34px] rounded-lg border border-zinc-300 cursor-pointer"
                                                />
                                            </div>
                                        </div>

                                        {selectedEl.type === 'text' && (
                                            <div className="flex items-center gap-1.5">
                                                <button
                                                    type="button"
                                                    onClick={() => updateSelected({ bold: !selectedEl.bold })}
                                                    className={`px-2.5 py-1 rounded-lg text-xs font-extrabold border cursor-pointer ${
                                                        selectedEl.bold
                                                            ? 'bg-zinc-900 text-white border-zinc-900'
                                                            : 'bg-zinc-50 text-zinc-700 border-zinc-200'
                                                    }`}
                                                >
                                                    B
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => updateSelected({ italic: !selectedEl.italic })}
                                                    className={`px-2.5 py-1 rounded-lg text-xs italic font-bold border cursor-pointer ${
                                                        selectedEl.italic
                                                            ? 'bg-zinc-900 text-white border-zinc-900'
                                                            : 'bg-zinc-50 text-zinc-700 border-zinc-200'
                                                    }`}
                                                >
                                                    I
                                                </button>
                                                <label className="ml-auto inline-flex items-center gap-1.5 text-[11px] font-semibold text-zinc-600 cursor-pointer">
                                                    <input
                                                        type="checkbox"
                                                        checked={Boolean(selectedEl.maskBg)}
                                                        onChange={(e) => updateSelected({ maskBg: e.target.checked })}
                                                        className="accent-blue-600"
                                                    />
                                                    Cover bg
                                                </label>
                                                {selectedEl.maskBg && (
                                                    <input
                                                        type="color"
                                                        value={selectedEl.maskColor || '#ffffff'}
                                                        onChange={(e) => updateSelected({ maskColor: e.target.value })}
                                                        className="w-6 h-6 rounded border border-zinc-300 cursor-pointer"
                                                        title="Background mask color"
                                                    />
                                                )}
                                            </div>
                                        )}
                                    </>
                                )}

                                {(selectedEl.type === 'stamp' || selectedEl.type === 'image' || selectedEl.type === 'text') && (
                                    <div className="grid grid-cols-2 gap-2">
                                        <label className="text-[11px] font-semibold text-zinc-600">
                                            Rotate: {selectedEl.rotation || 0}°
                                            <input
                                                type="range"
                                                min={-45}
                                                max={45}
                                                value={selectedEl.rotation || 0}
                                                onChange={(e) => updateSelected({ rotation: Number(e.target.value) })}
                                                className="w-full accent-blue-600"
                                            />
                                        </label>
                                        <label className="text-[11px] font-semibold text-zinc-600">
                                            Opacity: {Math.round((selectedEl.opacity ?? 1) * 100)}%
                                            <input
                                                type="range"
                                                min={15}
                                                max={100}
                                                value={Math.round((selectedEl.opacity ?? 1) * 100)}
                                                onChange={(e) =>
                                                    updateSelected({ opacity: Number(e.target.value) / 100 })
                                                }
                                                className="w-full accent-blue-600"
                                            />
                                        </label>
                                    </div>
                                )}

                                {selectedEl.type === 'whiteout' && (
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-semibold text-zinc-600">Cover Color</span>
                                        <input
                                            type="color"
                                            value={selectedEl.color || '#ffffff'}
                                            onChange={(e) => updateSelected({ color: e.target.value })}
                                            className="w-8 h-8 rounded border border-zinc-300 cursor-pointer"
                                        />
                                    </div>
                                )}

                                <button
                                    type="button"
                                    onClick={deleteSelected}
                                    className="w-full py-2 rounded-xl text-xs font-bold bg-rose-50 text-rose-600 border border-rose-200 hover:bg-rose-100 cursor-pointer"
                                >
                                    Delete Selected
                                </button>
                            </div>
                        ) : (
                            <div className="space-y-2.5 text-xs text-zinc-600">
                                <p className="leading-relaxed">
                                    <strong>Click any text directly on the PDF</strong> to edit it in-place (English or{' '}
                                    <strong>বাংলা</strong>). Drag any item to move it, or drag its bottom-right corner to resize.
                                </p>
                                {tool === 'text' && (
                                    <div className="pt-2 border-t border-zinc-100 space-y-2">
                                        <p className="font-bold text-blue-700">Click anywhere on the page to place text</p>
                                        <select
                                            value={defaultFontId}
                                            onChange={(e) => setDefaultFontId(e.target.value)}
                                            className="input-field py-1.5 text-xs"
                                        >
                                            {FONT_OPTIONS.map((f) => (
                                                <option key={f.id} value={f.id}>
                                                    {f.label}
                                                </option>
                                            ))}
                                        </select>
                                        <div className="flex items-center gap-2">
                                            <input
                                                type="number"
                                                min={8}
                                                max={72}
                                                value={defaultFontSize}
                                                onChange={(e) => setDefaultFontSize(Number(e.target.value) || 14)}
                                                className="input-field py-1 text-xs w-20"
                                            />
                                            <input
                                                type="color"
                                                value={defaultColor}
                                                onChange={(e) => setDefaultColor(e.target.value)}
                                                className="w-8 h-8 rounded border border-zinc-300 cursor-pointer"
                                            />
                                        </div>
                                    </div>
                                )}
                                {tool === 'draw' && (
                                    <div className="pt-2 border-t border-zinc-100 flex items-center justify-between gap-2">
                                        <input
                                            type="color"
                                            value={drawStrokeColor}
                                            onChange={(e) => setDrawStrokeColor(e.target.value)}
                                            className="w-8 h-8 rounded border border-zinc-300 cursor-pointer"
                                        />
                                        <label className="text-[11px] font-semibold flex-1">
                                            Thickness: {drawStrokeWidth}px
                                            <input
                                                type="range"
                                                min={1}
                                                max={12}
                                                value={drawStrokeWidth}
                                                onChange={(e) => setDrawStrokeWidth(Number(e.target.value))}
                                                className="w-full accent-blue-600"
                                            />
                                        </label>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Quick Stamps (Place Anywhere) */}
                    <div className="bg-white border border-zinc-200 rounded-2xl p-4 shadow-sm space-y-2.5">
                        <h3 className="text-xs font-extrabold uppercase tracking-wider text-zinc-900">
                            Stamps (Drag Anywhere)
                        </h3>
                        <div className="flex flex-wrap gap-1.5">
                            {STAMP_PRESETS.map((s) => (
                                <button
                                    key={s.label}
                                    type="button"
                                    onClick={() => addStampToPage(s.label, s.color, s.fontId || 'sans')}
                                    className="px-2.5 py-1 rounded-lg text-[11px] font-extrabold border cursor-pointer hover:opacity-80 transition"
                                    style={{
                                        color: s.color,
                                        borderColor: `${s.color}55`,
                                        background: `${s.color}10`,
                                    }}
                                >
                                    {s.label}
                                </button>
                            ))}
                        </div>
                        <div className="flex items-center gap-1.5 pt-1">
                            <input
                                type="text"
                                value={customStampText}
                                onChange={(e) => setCustomStampText(e.target.value)}
                                placeholder="Custom stamp / বাংলা"
                                className="input-field py-1.5 text-xs flex-1"
                            />
                            <input
                                type="color"
                                value={customStampColor}
                                onChange={(e) => setCustomStampColor(e.target.value)}
                                className="w-8 h-8 rounded border border-zinc-300 cursor-pointer flex-shrink-0"
                            />
                            <button
                                type="button"
                                onClick={() => customStampText.trim() && addStampToPage(customStampText.trim(), customStampColor)}
                                className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-zinc-900 text-white cursor-pointer"
                            >
                                Add
                            </button>
                        </div>
                    </div>

                    {/* Page Structure Controls */}
                    <div className="bg-white border border-zinc-200 rounded-2xl p-4 shadow-sm space-y-2">
                        <h3 className="text-xs font-extrabold uppercase tracking-wider text-zinc-900">
                            Page {currentPage} Actions
                        </h3>
                        <div className="grid grid-cols-3 gap-1.5">
                            <button
                                type="button"
                                onClick={() => mutatePageStructure('rotate')}
                                className="py-1.5 rounded-lg text-[11px] font-bold border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 text-zinc-700 cursor-pointer"
                            >
                                ↻ Rotate
                            </button>
                            <button
                                type="button"
                                onClick={() => mutatePageStructure('duplicate')}
                                className="py-1.5 rounded-lg text-[11px] font-bold border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 text-zinc-700 cursor-pointer"
                            >
                                + Copy
                            </button>
                            <button
                                type="button"
                                onClick={() => mutatePageStructure('delete')}
                                className="py-1.5 rounded-lg text-[11px] font-bold border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer"
                            >
                                Delete
                            </button>
                        </div>
                        <p className="text-[11px] text-zinc-400">
                            {detectedTexts.length} editable text block{detectedTexts.length === 1 ? '' : 's'} detected on this page
                        </p>
                    </div>
                </div>

                {/* RIGHT / CENTER: INTERACTIVE DOCUMENT CANVAS */}
                <div className="lg:col-span-9 bg-zinc-200/70 border border-zinc-300 rounded-2xl p-4 sm:p-6 overflow-auto min-h-[680px] flex justify-center items-start">
                    <div
                        ref={pageContainerRef}
                        onPointerDown={handlePagePointerDown}
                        onPointerMove={handlePagePointerMove}
                        onPointerUp={handlePagePointerUp}
                        className="relative bg-white shadow-2xl select-none"
                        style={{
                            width: `${Math.round(pageSize.width * zoom)}px`,
                            height: `${Math.round(pageSize.height * zoom)}px`,
                            cursor:
                                tool === 'text'
                                    ? 'text'
                                    : tool === 'whiteout' || tool === 'highlight' || tool === 'draw'
                                    ? 'crosshair'
                                    : 'default',
                        }}
                    >
                        {/* High-DPI PDF Page Canvas */}
                        <canvas ref={canvasRef} className="block pointer-events-none" />

                        {rendering && (
                            <div className="absolute inset-0 bg-white/60 flex items-center justify-center z-40">
                                <span className="px-3 py-1.5 rounded-full bg-zinc-900 text-white text-xs font-bold">
                                    Rendering page…
                                </span>
                            </div>
                        )}

                        {/* Layer 1: Click-to-Edit Native PDF Text Hotspots */}
                        {(tool === 'select' || tool === 'text') &&
                            detectedTexts.map((nt) => {
                                const alreadyEdited = pageElements.some((el) => el.nativeId === nt.id);
                                if (alreadyEdited) return null;
                                return (
                                    <div
                                        key={nt.id}
                                        onClick={(e) => handleClickNativeText(nt, e)}
                                        title={`Click to edit: "${nt.str}"`}
                                        className="absolute transition-colors cursor-text"
                                        style={{
                                            left: `${nt.x * zoom}px`,
                                            top: `${nt.y * zoom}px`,
                                            width: `${Math.max(nt.w * zoom, 12)}px`,
                                            height: `${Math.max(nt.h * zoom, 10)}px`,
                                            border: showTextBoxes
                                                ? '1px dashed rgba(37, 99, 235, 0.28)'
                                                : '1px solid transparent',
                                            background: 'transparent',
                                        }}
                                        onMouseEnter={(e) => {
                                            e.currentTarget.style.background = 'rgba(37, 99, 235, 0.12)';
                                            e.currentTarget.style.borderColor = '#2563eb';
                                        }}
                                        onMouseLeave={(e) => {
                                            e.currentTarget.style.background = 'transparent';
                                            e.currentTarget.style.borderColor = showTextBoxes
                                                ? 'rgba(37, 99, 235, 0.28)'
                                                : 'transparent';
                                        }}
                                    />
                                );
                            })}

                        {/* Layer 2: User-Added & Edited Interactive Overlays */}
                        {pageElements.map((el) => {
                            const isSelected = el.id === selectedId;
                            const isEditing = el.id === editingTextId;
                            const fontMeta = FONT_OPTIONS.find((f) => f.id === el.fontId) || FONT_OPTIONS[0];

                            const startMove = (e) => {
                                if (isEditing) return;
                                e.stopPropagation();
                                setSelectedId(el.id);
                                dragRef.current = {
                                    id: el.id,
                                    mode: 'move',
                                    startClientX: e.clientX,
                                    startClientY: e.clientY,
                                    origX: el.x,
                                    origY: el.y,
                                };
                            };

                            const startResize = (e) => {
                                e.stopPropagation();
                                setSelectedId(el.id);
                                dragRef.current = {
                                    id: el.id,
                                    mode: 'resize',
                                    startClientX: e.clientX,
                                    startClientY: e.clientY,
                                    origW: el.w,
                                    origH: el.h,
                                };
                            };

                            if (el.type === 'draw') {
                                return (
                                    <svg
                                        key={el.id}
                                        data-overlay-el="1"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setSelectedId(el.id);
                                        }}
                                        className="absolute inset-0 w-full h-full pointer-events-none"
                                    >
                                        <polyline
                                            fill="none"
                                            stroke={el.color || '#2563eb'}
                                            strokeWidth={(el.strokeWidth || 3) * zoom}
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                            points={el.points.map(([px, py]) => `${px * zoom},${py * zoom}`).join(' ')}
                                            className="pointer-events-auto cursor-pointer"
                                        />
                                    </svg>
                                );
                            }

                            return (
                                <div
                                    key={el.id}
                                    data-overlay-el="1"
                                    onPointerDown={startMove}
                                    onDoubleClick={(e) => {
                                        if (el.type === 'text' || el.type === 'stamp') {
                                            e.stopPropagation();
                                            setSelectedId(el.id);
                                            setEditingTextId(el.id);
                                        }
                                    }}
                                    className="absolute"
                                    style={{
                                        left: `${el.x * zoom}px`,
                                        top: `${el.y * zoom}px`,
                                        minWidth: `${el.w * zoom}px`,
                                        minHeight: `${el.h * zoom}px`,
                                        width: el.type === 'text' ? 'auto' : `${el.w * zoom}px`,
                                        height: el.type === 'text' ? 'auto' : `${el.h * zoom}px`,
                                        transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
                                        outline: isSelected ? '2px solid #2563eb' : '1px solid transparent',
                                        outlineOffset: '1px',
                                        cursor: isEditing ? 'text' : 'move',
                                        zIndex: isSelected ? 30 : 20,
                                    }}
                                >
                                    {/* Whiteout or Highlight */}
                                    {(el.type === 'whiteout' || el.type === 'highlight') && (
                                        <div
                                            className="w-full h-full"
                                            style={{
                                                backgroundColor: el.color,
                                                opacity: el.opacity ?? 1,
                                            }}
                                        />
                                    )}

                                    {/* Image / Signature */}
                                    {el.type === 'image' && (
                                        /* eslint-disable-next-line @next/next/no-img-element */
                                        <img
                                            src={el.dataUrl}
                                            alt=""
                                            draggable={false}
                                            className="w-full h-full object-contain pointer-events-none"
                                            style={{ opacity: el.opacity ?? 1 }}
                                        />
                                    )}

                                    {/* Stamp */}
                                    {el.type === 'stamp' && (
                                        <div
                                            className="w-full h-full flex items-center justify-center rounded-md px-2 font-extrabold"
                                            style={{
                                                border: `2.5px solid ${el.color}`,
                                                color: el.color,
                                                opacity: el.opacity ?? 0.9,
                                                fontSize: `${(el.fontSize || 18) * zoom}px`,
                                                fontFamily: fontMeta.family,
                                            }}
                                        >
                                            {isEditing ? (
                                                <input
                                                    autoFocus
                                                    value={el.text}
                                                    onChange={(e) =>
                                                        setElements((prev) =>
                                                            prev.map((item) =>
                                                                item.id === el.id ? { ...item, text: e.target.value } : item
                                                            )
                                                        )
                                                    }
                                                    onBlur={() => setEditingTextId(null)}
                                                    onKeyDown={(e) => e.key === 'Enter' && setEditingTextId(null)}
                                                    className="bg-transparent text-center outline-none w-full font-extrabold"
                                                    style={{ color: el.color, fontFamily: fontMeta.family }}
                                                />
                                            ) : (
                                                el.text
                                            )}
                                        </div>
                                    )}

                                    {/* Text (Edited Original OR Newly Added — supports English & Bangla!) */}
                                    {el.type === 'text' && (
                                        <div
                                            className="w-full h-full whitespace-pre-wrap"
                                            style={{
                                                backgroundColor: el.maskBg ? el.maskColor || '#ffffff' : 'transparent',
                                                color: el.color || '#0f172a',
                                                fontFamily: fontMeta.family,
                                                fontSize: `${(el.fontSize || 14) * zoom}px`,
                                                fontWeight: el.bold ? 700 : 400,
                                                fontStyle: el.italic ? 'italic' : 'normal',
                                                lineHeight: 1.25,
                                                padding: `${2 * zoom}px ${3 * zoom}px`,
                                                opacity: el.opacity ?? 1,
                                            }}
                                        >
                                            {isEditing ? (
                                                <textarea
                                                    autoFocus
                                                    rows={Math.max(1, String(el.text || '').split('\n').length)}
                                                    value={el.text}
                                                    onChange={(e) =>
                                                        setElements((prev) =>
                                                            prev.map((item) =>
                                                                item.id === el.id ? { ...item, text: e.target.value } : item
                                                            )
                                                        )
                                                    }
                                                    onBlur={() => setEditingTextId(null)}
                                                    className="bg-transparent outline-none resize-none w-full min-w-[60px]"
                                                    style={{
                                                        color: el.color || '#0f172a',
                                                        fontFamily: fontMeta.family,
                                                        fontSize: `${(el.fontSize || 14) * zoom}px`,
                                                        fontWeight: el.bold ? 700 : 400,
                                                        fontStyle: el.italic ? 'italic' : 'normal',
                                                        lineHeight: 1.25,
                                                    }}
                                                />
                                            ) : (
                                                el.text || ' '
                                            )}
                                        </div>
                                    )}

                                    {/* Resize Handle */}
                                    {isSelected && !isEditing && (
                                        <div
                                            onPointerDown={startResize}
                                            className="absolute -right-1.5 -bottom-1.5 w-3.5 h-3.5 rounded-full bg-blue-600 border-2 border-white shadow cursor-nwse-resize"
                                            title="Drag to resize"
                                        />
                                    )}
                                </div>
                            );
                        })}

                        {/* Live Drawing Rect (Whiteout / Highlight) */}
                        {liveRect && (
                            <div
                                className="absolute pointer-events-none border border-blue-600"
                                style={{
                                    left: `${liveRect.x * zoom}px`,
                                    top: `${liveRect.y * zoom}px`,
                                    width: `${liveRect.w * zoom}px`,
                                    height: `${liveRect.h * zoom}px`,
                                    backgroundColor: liveRect.type === 'whiteout' ? '#ffffff' : 'rgba(253, 224, 71, 0.45)',
                                }}
                            />
                        )}

                        {/* Live Freehand Stroke */}
                        {livePath && (
                            <svg className="absolute inset-0 w-full h-full pointer-events-none z-40">
                                <polyline
                                    fill="none"
                                    stroke={livePath.color}
                                    strokeWidth={livePath.strokeWidth * zoom}
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    points={livePath.points.map(([px, py]) => `${px * zoom},${py * zoom}`).join(' ')}
                                />
                            </svg>
                        )}
                    </div>
                </div>
            </div>

            {/* ─── SIGNATURE DRAW MODAL ───────────────────────────────────────── */}
            {showSigModal && (
                <div
                    onClick={() => setShowSigModal(false)}
                    className="fixed inset-0 z-[9992] bg-zinc-950/55 backdrop-blur-sm flex items-center justify-center p-4"
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        className="bg-white border border-zinc-200 rounded-2xl p-5 max-w-md w-full shadow-2xl space-y-4"
                    >
                        <div className="flex items-center justify-between">
                            <h3 className="font-display text-lg font-bold text-zinc-950">Draw Signature</h3>
                            <button
                                type="button"
                                onClick={() => setShowSigModal(false)}
                                className="text-zinc-400 hover:text-zinc-800 font-bold cursor-pointer"
                            >
                                ✕
                            </button>
                        </div>

                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                {['#0f172a', '#1d4ed8', '#dc2626'].map((c) => (
                                    <button
                                        key={c}
                                        type="button"
                                        onClick={() => setSigColor(c)}
                                        className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                                            sigColor === c ? 'border-zinc-900 scale-110' : 'border-zinc-200'
                                        }`}
                                        style={{ background: c }}
                                    />
                                ))}
                            </div>
                            <button
                                type="button"
                                onClick={() => {
                                    const c = sigCanvasRef.current;
                                    if (c) c.getContext('2d').clearRect(0, 0, c.width, c.height);
                                    setHasSigInk(false);
                                }}
                                className="text-xs font-bold text-rose-600 cursor-pointer"
                            >
                                Clear Pad
                            </button>
                        </div>

                        <canvas
                            ref={sigCanvasRef}
                            width={480}
                            height={180}
                            onPointerDown={startSig}
                            onPointerMove={moveSig}
                            onPointerUp={() => setIsDrawingSig(false)}
                            onPointerLeave={() => setIsDrawingSig(false)}
                            className="w-full h-40 rounded-xl border border-zinc-300 bg-zinc-50 touch-none cursor-crosshair"
                        />

                        <button
                            type="button"
                            disabled={!hasSigInk}
                            onClick={placeSignatureOnPage}
                            className="btn-primary w-full justify-center py-2.5 text-sm disabled:opacity-40"
                        >
                            Place Signature on Page {currentPage}
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
