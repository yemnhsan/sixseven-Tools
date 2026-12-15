'use client';

import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { PDFDocument, rgb, StandardFonts, degrees } from 'pdf-lib';
import LoadingSpinner from '@/components/LoadingSpinner';
import { saveLocalUrlWithProgress, formatBytesCompact } from '@/lib/client-download';

const VisualPdfEditor = dynamic(() => import('@/components/VisualPdfEditor'), {
    ssr: false,
    loading: () => (
        <div className="bg-white border border-zinc-200 rounded-2xl p-12 text-center text-sm font-semibold text-zinc-500">
            Loading interactive PDF editor…
        </div>
    ),
});

function hexToRgbNorm(hex) {
    const clean = (hex || '#0f172a').replace('#', '');
    const r = parseInt(clean.slice(0, 2), 16) || 0;
    const g = parseInt(clean.slice(2, 4), 16) || 0;
    const b = parseInt(clean.slice(4, 6), 16) || 0;
    return rgb(r / 255, g / 255, b / 255);
}

function parsePageRange(rangeStr, maxPages) {
    const set = new Set();
    for (const part of rangeStr.split(',')) {
        const p = part.trim();
        if (!p) continue;
        if (p.includes('-')) {
            const [aStr, bStr] = p.split('-');
            const a = Math.max(1, parseInt(aStr, 10) || 1);
            const b = Math.min(maxPages, parseInt(bStr, 10) || maxPages);
            for (let i = Math.min(a, b); i <= Math.max(a, b); i++) set.add(i);
        } else {
            const n = parseInt(p, 10);
            if (n >= 1 && n <= maxPages) set.add(n);
        }
    }
    return [...set].sort((a, b) => a - b);
}

export default function PdfStudioPage() {
    const [tab, setTab] = useState('editor'); // 'editor' | 'merge' | 'split' | 'compress'
    const [busy, setBusy] = useState(false);
    const [statusMsg, setStatusMsg] = useState('');
    const [errorMsg, setErrorMsg] = useState('');

    // ─── EDITOR STATE ──────────────────────────────────────────────────────
    const [editorName, setEditorName] = useState('document.pdf');
    const [editorBytes, setEditorBytes] = useState(null);
    const [editorHistory, setEditorHistory] = useState([]);
    const [editorPageCount, setEditorPageCount] = useState(0);
    const [editorPreviewUrl, setEditorPreviewUrl] = useState(null);
    const [targetPage, setTargetPage] = useState(1);

    // Editor tool controls
    const [editTool, setEditTool] = useState('text'); // 'text' | 'signature' | 'image' | 'watermark' | 'pages'
    const [textContent, setTextContent] = useState('Approved by SixSevenTools');
    const [textSize, setTextSize] = useState(18);
    const [textColor, setTextColor] = useState('#1d4ed8');
    const [posX, setPosX] = useState(12); // % from left
    const [posY, setPosY] = useState(84); // % from bottom (PDF coords)
    const [watermarkText, setWatermarkText] = useState('CONFIDENTIAL');
    const [watermarkOpacity, setWatermarkOpacity] = useState(0.18);

    // Signature drawing pad
    const sigCanvasRef = useRef(null);
    const [sigColor, setSigColor] = useState('#0f172a');
    const [isDrawingSig, setIsDrawingSig] = useState(false);
    const [hasSigInk, setHasSigInk] = useState(false);

    // ─── MERGE STATE ───────────────────────────────────────────────────────
    const [mergeFiles, setMergeFiles] = useState([]); // { id, name, size, bytes, pageCount, isImage, mime }
    const [mergedPreview, setMergedPreview] = useState(null);

    // ─── SPLIT STATE ───────────────────────────────────────────────────────
    const [splitFile, setSplitFile] = useState(null);
    const [splitRange, setSplitRange] = useState('1');
    const [splitResult, setSplitResult] = useState(null);

    // ─── COMPRESS STATE ────────────────────────────────────────────────────
    const [compressFile, setCompressFile] = useState(null);
    const [stripMetadata, setStripMetadata] = useState(true);
    const [compressResult, setCompressResult] = useState(null);

    const flashStatus = (msg) => {
        setErrorMsg('');
        setStatusMsg(msg);
        setTimeout(() => setStatusMsg((prev) => (prev === msg ? '' : prev)), 3500);
    };

    // Keep live preview blob URL synced for Editor
    useEffect(() => {
        if (!editorBytes) {
            setEditorPreviewUrl(null);
            return;
        }
        const blob = new Blob([editorBytes], { type: 'application/pdf' });
        const url = URL.createObjectURL(blob);
        setEditorPreviewUrl(url);
        return () => URL.revokeObjectURL(url);
    }, [editorBytes]);

    // ─── EDITOR ACTIONS ────────────────────────────────────────────────────
    const loadEditorPdf = async (file) => {
        if (!file) return;
        setBusy(true);
        setErrorMsg('');
        try {
            const arr = new Uint8Array(await file.arrayBuffer());
            const doc = await PDFDocument.load(arr);
            setEditorName(file.name || 'edited.pdf');
            setEditorBytes(arr);
            setEditorHistory([]);
            setEditorPageCount(doc.getPageCount());
            setTargetPage(1);
            flashStatus(`Loaded "${file.name}" (${doc.getPageCount()} pages)`);
        } catch {
            setErrorMsg('Could not open this PDF. Make sure it is a valid, unencrypted PDF file.');
        } finally {
            setBusy(false);
        }
    };

    const createBlankPdf = async () => {
        setBusy(true);
        try {
            const doc = await PDFDocument.create();
            doc.addPage([595.28, 841.89]); // A4
            const bytes = await doc.save();
            setEditorName('new-document.pdf');
            setEditorBytes(bytes);
            setEditorHistory([]);
            setEditorPageCount(1);
            setTargetPage(1);
            flashStatus('Created a blank A4 PDF ready to edit!');
        } finally {
            setBusy(false);
        }
    };

    const commitEditorChange = async (mutator, successText) => {
        if (!editorBytes) return;
        setBusy(true);
        setErrorMsg('');
        try {
            const doc = await PDFDocument.load(editorBytes);
            await mutator(doc);
            const nextBytes = await doc.save({ useObjectStreams: true });
            setEditorHistory((prev) => [...prev.slice(-8), editorBytes]);
            setEditorBytes(nextBytes);
            setEditorPageCount(doc.getPageCount());
            if (targetPage > doc.getPageCount()) setTargetPage(Math.max(1, doc.getPageCount()));
            flashStatus(successText);
        } catch (err) {
            setErrorMsg(err.message || 'Could not apply PDF edit.');
        } finally {
            setBusy(false);
        }
    };

    const handleUndo = async () => {
        if (editorHistory.length === 0) return;
        const prev = editorHistory[editorHistory.length - 1];
        const doc = await PDFDocument.load(prev);
        setEditorHistory((h) => h.slice(0, -1));
        setEditorBytes(prev);
        setEditorPageCount(doc.getPageCount());
        flashStatus('Undid last edit');
    };

    const handleAddText = () => {
        if (!textContent.trim()) return;
        commitEditorChange(async (doc) => {
            const font = await doc.embedFont(StandardFonts.HelveticaBold);
            const page = doc.getPage(Math.min(doc.getPageCount() - 1, Math.max(0, targetPage - 1)));
            const { width, height } = page.getSize();
            page.drawText(textContent, {
                x: (posX / 100) * width,
                y: (posY / 100) * height,
                size: textSize,
                font,
                color: hexToRgbNorm(textColor),
            });
        }, `Added text to page ${targetPage}`);
    };

    const handleAddStamp = (label, hexColor) => {
        commitEditorChange(async (doc) => {
            const font = await doc.embedFont(StandardFonts.HelveticaBold);
            const page = doc.getPage(Math.min(doc.getPageCount() - 1, Math.max(0, targetPage - 1)));
            const { width, height } = page.getSize();
            const color = hexToRgbNorm(hexColor);
            const x = (posX / 100) * width;
            const y = (posY / 100) * height;
            const textW = font.widthOfTextAtSize(label, 18);
            page.drawRectangle({
                x: x - 10,
                y: y - 8,
                width: textW + 20,
                height: 32,
                borderColor: color,
                borderWidth: 2,
                opacity: 0.9,
            });
            page.drawText(label, { x, y, size: 18, font, color });
        }, `Stamped "${label}" on page ${targetPage}`);
    };

    // Signature Canvas Drawing
    const getCanvasPos = (e) => {
        const rect = sigCanvasRef.current.getBoundingClientRect();
        const clientX = e.touches ? e.touches[0].clientX : e.clientX;
        const clientY = e.touches ? e.touches[0].clientY : e.clientY;
        return {
            x: ((clientX - rect.left) / rect.width) * sigCanvasRef.current.width,
            y: ((clientY - rect.top) / rect.height) * sigCanvasRef.current.height,
        };
    };

    const startSigDraw = (e) => {
        const ctx = sigCanvasRef.current?.getContext('2d');
        if (!ctx) return;
        const { x, y } = getCanvasPos(e);
        ctx.strokeStyle = sigColor;
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(x, y);
        setIsDrawingSig(true);
        setHasSigInk(true);
    };

    const moveSigDraw = (e) => {
        if (!isDrawingSig) return;
        const ctx = sigCanvasRef.current?.getContext('2d');
        if (!ctx) return;
        const { x, y } = getCanvasPos(e);
        ctx.lineTo(x, y);
        ctx.stroke();
    };

    const clearSigPad = () => {
        const c = sigCanvasRef.current;
        if (!c) return;
        c.getContext('2d').clearRect(0, 0, c.width, c.height);
        setHasSigInk(false);
    };

    const handleStampSignature = () => {
        if (!sigCanvasRef.current || !hasSigInk) return;
        const dataUrl = sigCanvasRef.current.toDataURL('image/png');
        commitEditorChange(async (doc) => {
            const pngBytes = await fetch(dataUrl).then((r) => r.arrayBuffer());
            const img = await doc.embedPng(pngBytes);
            const page = doc.getPage(Math.min(doc.getPageCount() - 1, Math.max(0, targetPage - 1)));
            const { width, height } = page.getSize();
            const drawW = width * 0.28;
            const drawH = (img.height / img.width) * drawW;
            page.drawImage(img, {
                x: (posX / 100) * width,
                y: (posY / 100) * height,
                width: drawW,
                height: drawH,
            });
        }, `Stamped signature onto page ${targetPage}`);
    };

    const handleEmbedImage = async (file) => {
        if (!file || !editorBytes) return;
        const bytes = await file.arrayBuffer();
        const isPng = file.type === 'image/png';
        commitEditorChange(async (doc) => {
            const img = isPng ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
            const page = doc.getPage(Math.min(doc.getPageCount() - 1, Math.max(0, targetPage - 1)));
            const { width, height } = page.getSize();
            const drawW = Math.min(width * 0.38, img.width);
            const drawH = (img.height / img.width) * drawW;
            page.drawImage(img, {
                x: (posX / 100) * width,
                y: (posY / 100) * height,
                width: drawW,
                height: drawH,
            });
        }, `Inserted "${file.name}" onto page ${targetPage}`);
    };

    const handleApplyWatermark = () => {
        if (!watermarkText.trim()) return;
        commitEditorChange(async (doc) => {
            const font = await doc.embedFont(StandardFonts.HelveticaBold);
            for (const page of doc.getPages()) {
                const { width, height } = page.getSize();
                page.drawText(watermarkText, {
                    x: width * 0.16,
                    y: height * 0.42,
                    size: Math.max(36, Math.min(68, width * 0.085)),
                    font,
                    color: rgb(0.45, 0.45, 0.5),
                    rotate: degrees(35),
                    opacity: watermarkOpacity,
                });
            }
        }, 'Applied diagonal watermark to all pages');
    };

    const handleAddPageNumbers = () => {
        commitEditorChange(async (doc) => {
            const font = await doc.embedFont(StandardFonts.Helvetica);
            const pages = doc.getPages();
            pages.forEach((page, i) => {
                const { width } = page.getSize();
                const label = `Page ${i + 1} of ${pages.length}`;
                const w = font.widthOfTextAtSize(label, 10);
                page.drawText(label, {
                    x: (width - w) / 2,
                    y: 22,
                    size: 10,
                    font,
                    color: rgb(0.35, 0.35, 0.4),
                });
            });
        }, 'Added page numbers to all pages');
    };

    const handleRotatePage = (delta) => {
        commitEditorChange(async (doc) => {
            const page = doc.getPage(targetPage - 1);
            const cur = page.getRotation().angle;
            page.setRotation(degrees((cur + delta + 360) % 360));
        }, `Rotated page ${targetPage} by ${delta}°`);
    };

    const handleAddBlankPage = () => {
        commitEditorChange(async (doc) => {
            doc.addPage([595.28, 841.89]);
        }, 'Appended a new blank A4 page');
    };

    const handleDeletePage = () => {
        if (editorPageCount <= 1) {
            setErrorMsg('Cannot delete the only remaining page.');
            return;
        }
        commitEditorChange(async (doc) => {
            doc.removePage(targetPage - 1);
        }, `Deleted page ${targetPage}`);
    };

    // ─── MERGE ACTIONS ─────────────────────────────────────────────────────
    const handleAddMergeFiles = async (fileList) => {
        setBusy(true);
        setErrorMsg('');
        const added = [];
        try {
            for (const f of Array.from(fileList)) {
                const bytes = new Uint8Array(await f.arrayBuffer());
                if (f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')) {
                    const doc = await PDFDocument.load(bytes);
                    added.push({
                        id: `${Date.now()}_${Math.random()}`,
                        name: f.name,
                        size: f.size,
                        bytes,
                        pageCount: doc.getPageCount(),
                        isImage: false,
                        mime: 'application/pdf',
                    });
                } else if (f.type === 'image/jpeg' || f.type === 'image/png') {
                    added.push({
                        id: `${Date.now()}_${Math.random()}`,
                        name: f.name,
                        size: f.size,
                        bytes,
                        pageCount: 1,
                        isImage: true,
                        mime: f.type,
                    });
                }
            }
            setMergeFiles((prev) => [...prev, ...added]);
            setMergedPreview(null);
        } catch {
            setErrorMsg('One of the files could not be read as a PDF or JPG/PNG image.');
        } finally {
            setBusy(false);
        }
    };

    const moveMergeFile = (idx, dir) => {
        setMergeFiles((prev) => {
            const next = [...prev];
            const target = idx + dir;
            if (target < 0 || target >= next.length) return prev;
            [next[idx], next[target]] = [next[target], next[idx]];
            return next;
        });
    };

    const handleRunMerge = async () => {
        if (mergeFiles.length < 2) return;
        setBusy(true);
        setErrorMsg('');
        try {
            const outDoc = await PDFDocument.create();
            for (const item of mergeFiles) {
                if (item.isImage) {
                    const img =
                        item.mime === 'image/png'
                            ? await outDoc.embedPng(item.bytes)
                            : await outDoc.embedJpg(item.bytes);
                    const page = outDoc.addPage([img.width, img.height]);
                    page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
                } else {
                    const src = await PDFDocument.load(item.bytes);
                    const copied = await outDoc.copyPages(src, src.getPageIndices());
                    copied.forEach((p) => outDoc.addPage(p));
                }
            }
            const outBytes = await outDoc.save({ useObjectStreams: true });
            const blob = new Blob([outBytes], { type: 'application/pdf' });
            const url = URL.createObjectURL(blob);
            setMergedPreview({ url, size: blob.size, pages: outDoc.getPageCount() });
            flashStatus(`Merged into ${outDoc.getPageCount()}-page PDF (${formatBytesCompact(blob.size)})`);
        } catch (err) {
            setErrorMsg(err.message || 'Merge failed.');
        } finally {
            setBusy(false);
        }
    };

    // ─── SPLIT ACTIONS ─────────────────────────────────────────────────────
    const handleLoadSplit = async (file) => {
        if (!file) return;
        setBusy(true);
        setErrorMsg('');
        try {
            const bytes = new Uint8Array(await file.arrayBuffer());
            const doc = await PDFDocument.load(bytes);
            setSplitFile({ name: file.name, size: file.size, bytes, pageCount: doc.getPageCount() });
            setSplitRange(doc.getPageCount() > 1 ? `1-${Math.min(2, doc.getPageCount())}` : '1');
            setSplitResult(null);
        } catch {
            setErrorMsg('Invalid PDF file.');
        } finally {
            setBusy(false);
        }
    };

    const handleRunSplit = async () => {
        if (!splitFile) return;
        const selected = parsePageRange(splitRange, splitFile.pageCount);
        if (selected.length === 0) {
            setErrorMsg(`Enter valid page numbers between 1 and ${splitFile.pageCount} (e.g. 1-3, 5).`);
            return;
        }
        setBusy(true);
        try {
            const src = await PDFDocument.load(splitFile.bytes);
            const out = await PDFDocument.create();
            const copied = await out.copyPages(
                src,
                selected.map((p) => p - 1)
            );
            copied.forEach((p) => out.addPage(p));
            const outBytes = await out.save({ useObjectStreams: true });
            const blob = new Blob([outBytes], { type: 'application/pdf' });
            setSplitResult({
                url: URL.createObjectURL(blob),
                size: blob.size,
                pages: selected.length,
                filename: `${splitFile.name.replace(/\.pdf$/i, '')}-pages.pdf`,
            });
            flashStatus(`Extracted ${selected.length} page(s) cleanly!`);
        } catch (err) {
            setErrorMsg(err.message || 'Split failed.');
        } finally {
            setBusy(false);
        }
    };

    // ─── COMPRESS ACTIONS ──────────────────────────────────────────────────
    const handleLoadCompress = async (file) => {
        if (!file) return;
        setBusy(true);
        setErrorMsg('');
        try {
            const bytes = new Uint8Array(await file.arrayBuffer());
            const doc = await PDFDocument.load(bytes);
            setCompressFile({ name: file.name, size: file.size, bytes, pageCount: doc.getPageCount() });
            setCompressResult(null);
        } catch {
            setErrorMsg('Could not open this PDF.');
        } finally {
            setBusy(false);
        }
    };

    const handleRunCompress = async () => {
        if (!compressFile) return;
        setBusy(true);
        setErrorMsg('');
        try {
            const src = await PDFDocument.load(compressFile.bytes, { ignoreEncryption: true });
            const out = await PDFDocument.create();
            const copied = await out.copyPages(src, src.getPageIndices());
            copied.forEach((p) => out.addPage(p));

            if (stripMetadata) {
                out.setTitle('');
                out.setAuthor('');
                out.setSubject('');
                out.setKeywords([]);
                out.setProducer('');
                out.setCreator('');
            }

            const outBytes = await out.save({
                useObjectStreams: true,
                addDefaultPage: false,
                objectsPerTick: 50,
            });
            const blob = new Blob([outBytes], { type: 'application/pdf' });
            const savedPct = Math.max(
                0,
                Math.round(((compressFile.size - blob.size) / compressFile.size) * 100)
            );
            setCompressResult({
                url: URL.createObjectURL(blob),
                size: blob.size,
                savedPct,
                filename: `${compressFile.name.replace(/\.pdf$/i, '')}-optimized.pdf`,
            });
            flashStatus(`Optimized PDF ready (${formatBytesCompact(blob.size)})`);
        } catch (err) {
            setErrorMsg(err.message || 'Optimization failed.');
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="min-h-screen py-8 sm:py-12 px-4 sm:px-6" style={{ background: 'var(--bg-base)' }}>
            <div className="max-w-7xl mx-auto">
                {/* Back */}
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

                {/* Heading */}
                <div className="text-center max-w-2xl mx-auto mb-8">
                    <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-zinc-950 mb-2">
                        PDF <span className="gradient-text">Studio</span>
                    </h1>
                    <p className="text-sm sm:text-base text-zinc-600">
                        Click any text on a PDF to edit it in-place (English &amp; বাংলা), drag &amp; resize stamps, signatures, photos, whiteout, or merge, split, and compress PDFs.
                    </p>
                </div>

                {/* Mode Tabs */}
                <div className="flex justify-center mb-7">
                    <div className="inline-flex flex-wrap justify-center p-1.5 rounded-2xl bg-white border border-zinc-200 shadow-xs gap-1">
                        {[
                            { id: 'editor', label: 'PDF Editor & Sign' },
                            { id: 'merge', label: 'Merge PDFs' },
                            { id: 'split', label: 'Split / Extract' },
                            { id: 'compress', label: 'Compress PDF' },
                        ].map((t) => (
                            <button
                                key={t.id}
                                type="button"
                                onClick={() => {
                                    setTab(t.id);
                                    setErrorMsg('');
                                }}
                                className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
                                    tab === t.id
                                        ? 'bg-zinc-950 text-white shadow-xs'
                                        : 'text-zinc-600 hover:text-zinc-950'
                                }`}
                            >
                                {t.label}
                            </button>
                        ))}
                    </div>
                </div>

                {errorMsg && (
                    <div className="max-w-3xl mx-auto mb-5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
                        {errorMsg}
                    </div>
                )}
                {statusMsg && (
                    <div className="max-w-3xl mx-auto mb-5 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
                        ✓ {statusMsg}
                    </div>
                )}

                {/* ─── TAB 1: FULL PDF EDITOR ──────────────────────────────────────── */}
                {tab === 'editor' && (
                    !editorBytes ? (
                        <div className="max-w-2xl mx-auto bg-white rounded-3xl border-2 border-dashed border-zinc-300 p-10 sm:p-14 text-center shadow-xs">
                            <div className="w-14 h-14 rounded-2xl bg-blue-50 border border-blue-200 text-blue-600 flex items-center justify-center mx-auto mb-4">
                                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                                    <polyline points="14 2 14 8 20 8" />
                                    <line x1="16" y1="13" x2="8" y2="13" />
                                    <line x1="16" y1="17" x2="8" y2="17" />
                                </svg>
                            </div>
                            <h2 className="font-display text-xl font-bold text-zinc-950 mb-1.5">
                                Open a PDF to Edit Directly on the Page
                            </h2>
                            <p className="text-xs sm:text-sm text-zinc-500 mb-6">
                                Click any existing text to edit (English &amp; বাংলা), drag stamps/signatures/photos anywhere, whiteout, highlight, or start from a blank A4 sheet.
                            </p>
                            <div className="flex flex-wrap justify-center gap-3">
                                <label className="btn-primary px-6 py-2.5 cursor-pointer">
                                    Choose PDF File
                                    <input
                                        type="file"
                                        accept=".pdf,application/pdf"
                                        className="hidden"
                                        onChange={(e) => loadEditorPdf(e.target.files?.[0])}
                                    />
                                </label>
                                <button
                                    type="button"
                                    onClick={createBlankPdf}
                                    className="px-5 py-2.5 rounded-xl border border-zinc-300 bg-white hover:border-zinc-900 text-sm font-semibold text-zinc-800 cursor-pointer"
                                >
                                    Create Blank A4 PDF
                                </button>
                            </div>
                        </div>
                    ) : (
                        <VisualPdfEditor
                            pdfBytes={editorBytes}
                            fileName={editorName}
                            onClose={() => {
                                setEditorBytes(null);
                                setEditorHistory([]);
                            }}
                            onUpdatePdfBytes={(nextBytes) => setEditorBytes(nextBytes)}
                            onFlashStatus={flashStatus}
                            onError={(msg) => setErrorMsg(msg)}
                        />
                    )
                )}

                {/* ─── TAB 2: MERGE PDFs ───────────────────────────────────────────── */}
                {tab === 'merge' && (
                    <div className="max-w-3xl mx-auto tool-card space-y-5">
                        <label className="block p-8 rounded-2xl border-2 border-dashed border-zinc-300 hover:border-blue-500 text-center cursor-pointer transition bg-zinc-50/50">
                            <p className="font-display font-bold text-base text-zinc-900 mb-1">
                                Drop or select multiple PDFs (and JPG/PNG images)
                            </p>
                            <p className="text-xs text-zinc-500">
                                Reorder them below and combine into one crisp PDF document.
                            </p>
                            <input
                                type="file"
                                accept=".pdf,application/pdf,image/jpeg,image/png"
                                multiple
                                className="hidden"
                                onChange={(e) => handleAddMergeFiles(e.target.files)}
                            />
                        </label>

                        {mergeFiles.length > 0 && (
                            <div className="space-y-2">
                                {mergeFiles.map((f, idx) => (
                                    <div
                                        key={f.id}
                                        className="flex items-center justify-between gap-3 p-3 rounded-xl border border-zinc-200 bg-white"
                                    >
                                        <div className="min-w-0">
                                            <p className="text-sm font-bold text-zinc-900 truncate">
                                                {idx + 1}. {f.name}
                                            </p>
                                            <p className="text-[11px] font-mono-code text-zinc-500">
                                                {f.pageCount} page(s) · {formatBytesCompact(f.size)}
                                            </p>
                                        </div>
                                        <div className="flex items-center gap-1">
                                            <button
                                                type="button"
                                                disabled={idx === 0}
                                                onClick={() => moveMergeFile(idx, -1)}
                                                className="px-2 py-1 rounded-lg bg-zinc-100 text-xs font-bold disabled:opacity-30 cursor-pointer"
                                            >
                                                ↑
                                            </button>
                                            <button
                                                type="button"
                                                disabled={idx === mergeFiles.length - 1}
                                                onClick={() => moveMergeFile(idx, 1)}
                                                className="px-2 py-1 rounded-lg bg-zinc-100 text-xs font-bold disabled:opacity-30 cursor-pointer"
                                            >
                                                ↓
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setMergeFiles((prev) => prev.filter((x) => x.id !== f.id))
                                                }
                                                className="px-2 py-1 rounded-lg bg-rose-50 text-rose-600 text-xs font-bold cursor-pointer"
                                            >
                                                ✕
                                            </button>
                                        </div>
                                    </div>
                                ))}

                                <button
                                    type="button"
                                    disabled={mergeFiles.length < 2 || busy}
                                    onClick={handleRunMerge}
                                    className="btn-primary w-full justify-center py-3 text-sm mt-3 disabled:opacity-50"
                                >
                                    {busy ? <LoadingSpinner size="sm" /> : `Merge ${mergeFiles.length} Files into 1 PDF`}
                                </button>
                            </div>
                        )}

                        {mergedPreview && (
                            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-3">
                                <div>
                                    <p className="text-sm font-bold text-emerald-950">
                                        Merged PDF Ready ({mergedPreview.pages} pages · {formatBytesCompact(mergedPreview.size)})
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() =>
                                        saveLocalUrlWithProgress({
                                            url: mergedPreview.url,
                                            filename: `merged-${Date.now()}.pdf`,
                                            size: mergedPreview.size,
                                        })
                                    }
                                    className="btn-dark text-xs py-2.5 px-5"
                                >
                                    Download Merged PDF
                                </button>
                            </div>
                        )}
                    </div>
                )}

                {/* ─── TAB 3: SPLIT / EXTRACT PAGES ────────────────────────────────── */}
                {tab === 'split' && (
                    <div className="max-w-2xl mx-auto tool-card space-y-5">
                        {!splitFile ? (
                            <label className="block p-10 rounded-2xl border-2 border-dashed border-zinc-300 hover:border-blue-500 text-center cursor-pointer transition bg-zinc-50/50">
                                <p className="font-display font-bold text-base text-zinc-900 mb-1">
                                    Select a PDF to Split or Extract Pages
                                </p>
                                <p className="text-xs text-zinc-500">Extract ranges like 1-3, 5, 8-10 into a fresh PDF.</p>
                                <input
                                    type="file"
                                    accept=".pdf,application/pdf"
                                    className="hidden"
                                    onChange={(e) => handleLoadSplit(e.target.files?.[0])}
                                />
                            </label>
                        ) : (
                            <>
                                <div className="flex items-center justify-between p-3.5 rounded-xl bg-zinc-50 border border-zinc-200">
                                    <div>
                                        <p className="text-sm font-bold text-zinc-900">{splitFile.name}</p>
                                        <p className="text-xs text-zinc-500">
                                            {splitFile.pageCount} pages · {formatBytesCompact(splitFile.size)}
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSplitFile(null);
                                            setSplitResult(null);
                                        }}
                                        className="text-xs font-bold text-rose-600 cursor-pointer"
                                    >
                                        Change PDF
                                    </button>
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-zinc-700 mb-1.5">
                                        Pages to Extract (e.g. 1-3, 5, {splitFile.pageCount})
                                    </label>
                                    <input
                                        type="text"
                                        value={splitRange}
                                        onChange={(e) => setSplitRange(e.target.value)}
                                        className="input-field"
                                    />
                                </div>

                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={handleRunSplit}
                                    className="btn-primary w-full justify-center py-3 text-sm"
                                >
                                    {busy ? <LoadingSpinner size="sm" /> : 'Extract Pages'}
                                </button>

                                {splitResult && (
                                    <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-3">
                                        <p className="text-sm font-bold text-emerald-950">
                                            Extracted {splitResult.pages} page(s) ({formatBytesCompact(splitResult.size)})
                                        </p>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                saveLocalUrlWithProgress({
                                                    url: splitResult.url,
                                                    filename: splitResult.filename,
                                                    size: splitResult.size,
                                                })
                                            }
                                            className="btn-dark text-xs py-2 px-4"
                                        >
                                            Download PDF
                                        </button>
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                )}

                {/* ─── TAB 4: COMPRESS / OPTIMIZE PDF ──────────────────────────────── */}
                {tab === 'compress' && (
                    <div className="max-w-2xl mx-auto tool-card space-y-5">
                        {!compressFile ? (
                            <label className="block p-10 rounded-2xl border-2 border-dashed border-zinc-300 hover:border-blue-500 text-center cursor-pointer transition bg-zinc-50/50">
                                <p className="font-display font-bold text-base text-zinc-900 mb-1">
                                    Select a PDF to Compress &amp; Optimize
                                </p>
                                <p className="text-xs text-zinc-500">
                                    Rebuilds object streams and strips redundant metadata locally.
                                </p>
                                <input
                                    type="file"
                                    accept=".pdf,application/pdf"
                                    className="hidden"
                                    onChange={(e) => handleLoadCompress(e.target.files?.[0])}
                                />
                            </label>
                        ) : (
                            <>
                                <div className="flex items-center justify-between p-3.5 rounded-xl bg-zinc-50 border border-zinc-200">
                                    <div>
                                        <p className="text-sm font-bold text-zinc-900">{compressFile.name}</p>
                                        <p className="text-xs text-zinc-500">
                                            Original: {formatBytesCompact(compressFile.size)} · {compressFile.pageCount} pages
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setCompressFile(null);
                                            setCompressResult(null);
                                        }}
                                        className="text-xs font-bold text-rose-600 cursor-pointer"
                                    >
                                        Change PDF
                                    </button>
                                </div>

                                <label className="flex items-center gap-2.5 text-sm font-semibold text-zinc-700 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={stripMetadata}
                                        onChange={(e) => setStripMetadata(e.target.checked)}
                                        className="w-4 h-4 accent-blue-600"
                                    />
                                    Strip unused PDF metadata &amp; re-pack object streams
                                </label>

                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={handleRunCompress}
                                    className="btn-primary w-full justify-center py-3 text-sm"
                                >
                                    {busy ? <LoadingSpinner size="sm" /> : 'Compress PDF Now'}
                                </button>

                                {compressResult && (
                                    <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-3">
                                        <div>
                                            <p className="text-sm font-bold text-emerald-950">
                                                Optimized: {formatBytesCompact(compressResult.size)}{' '}
                                                {compressResult.savedPct > 0 && `(-${compressResult.savedPct}% smaller)`}
                                            </p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                saveLocalUrlWithProgress({
                                                    url: compressResult.url,
                                                    filename: compressResult.filename,
                                                    size: compressResult.size,
                                                })
                                            }
                                            className="btn-dark text-xs py-2.5 px-5"
                                        >
                                            Download Optimized PDF
                                        </button>
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}
