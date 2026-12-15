'use client';

import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { saveLocalUrlWithProgress } from '@/lib/client-download';

/* ─── Helpers ──────────────────────────────────────────────────────────────── */
function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getReadableRatio(w, h) {
  if (!w || !h) return '—';
  const gcd = (a, b) => (b === 0 ? a : gcd(b, a % b));
  const d = gcd(w, h);
  const rw = w / d;
  const rh = h / d;
  if (rw <= 20 && rh <= 20) return `${rw}:${rh}`;
  const ratio = w / h;
  if (ratio >= 1) return `${ratio.toFixed(2)}:1`;
  return `1:${(1 / ratio).toFixed(2)}`;
}

function formatMimeLabel(mime) {
  if (!mime) return 'IMAGE';
  const map = {
    'image/jpeg': 'JPEG',
    'image/jpg': 'JPEG',
    'image/png': 'PNG',
    'image/webp': 'WEBP',
    'image/gif': 'GIF',
    'image/bmp': 'BMP',
    'image/avif': 'AVIF',
    'image/svg+xml': 'SVG',
  };
  return map[mime.toLowerCase()] || mime.replace('image/', '').toUpperCase();
}

function unitToPx(value, unit, dpi) {
  const v = parseFloat(value);
  if (!Number.isFinite(v) || v <= 0) return 1;
  switch (unit) {
    case 'mm':
      return Math.max(1, Math.round((v / 25.4) * dpi));
    case 'cm':
      return Math.max(1, Math.round((v / 2.54) * dpi));
    case 'in':
      return Math.max(1, Math.round(v * dpi));
    case 'px':
    default:
      return Math.max(1, Math.round(v));
  }
}

function pxToUnit(px, unit, dpi) {
  if (!Number.isFinite(px) || px <= 0) return '';
  switch (unit) {
    case 'mm':
      return Number(((px / dpi) * 25.4).toFixed(1));
    case 'cm':
      return Number(((px / dpi) * 2.54).toFixed(2));
    case 'in':
      return Number((px / dpi).toFixed(2));
    case 'px':
    default:
      return Math.round(px);
  }
}

/* ─── Presets ──────────────────────────────────────────────────────────────── */
const PRESETS = {
  signature: [
    { id: 'sig-govt', label: 'Govt Job Signature', w: 300, h: 80, targetKb: 60, format: 'image/jpeg', fit: 'cover', enhance: true },
    { id: 'sig-form', label: 'Exam Form (140×60)', w: 140, h: 60, targetKb: 20, format: 'image/jpeg', fit: 'cover', enhance: true },
    { id: 'sig-bank', label: 'Portal / Bank', w: 200, h: 100, targetKb: 50, format: 'image/jpeg', fit: 'cover', enhance: true },
    { id: 'sig-hd', label: 'Clean HD Signature', w: 600, h: 200, targetKb: 100, format: 'image/png', fit: 'cover', enhance: true },
  ],
  passport: [
    { id: 'pass-bd', label: 'Govt / Job Photo', w: 300, h: 300, targetKb: 100, format: 'image/jpeg', fit: 'cover' },
    { id: 'pass-us', label: 'US Passport (2×2 in)', w: 600, h: 600, targetKb: 240, format: 'image/jpeg', fit: 'cover' },
    { id: 'pass-eu', label: 'Visa / EU (35×45 mm)', w: 413, h: 531, targetKb: 200, format: 'image/jpeg', fit: 'cover' },
    { id: 'pass-exam', label: 'Compact ID (200×230)', w: 200, h: 230, targetKb: 50, format: 'image/jpeg', fit: 'cover' },
  ],
  photo: [
    { id: 'photo-hd', label: 'Full HD (1920×1080)', w: 1920, h: 1080, targetKb: 500, format: 'image/jpeg', fit: 'cover' },
    { id: 'photo-sq', label: 'Profile / Square', w: 800, h: 800, targetKb: 200, format: 'image/jpeg', fit: 'cover' },
    { id: 'photo-web', label: 'Web Optimized', w: 1280, h: 720, targetKb: 150, format: 'image/webp', fit: 'cover' },
    { id: 'photo-1mb', label: 'Under 1 MB', w: null, h: null, targetKb: 1024, format: 'image/jpeg', fit: 'cover' },
  ],
  screenshot: [
    { id: 'ss-web', label: 'Crisp WebP (<300 KB)', w: null, h: null, targetKb: 300, format: 'image/webp', fit: 'cover' },
    { id: 'ss-hd', label: '1280px Wide', w: 1280, h: null, targetKb: 250, format: 'image/webp', fit: 'cover' },
    { id: 'ss-jpg', label: 'Lightweight JPG', w: null, h: null, targetKb: 200, format: 'image/jpeg', fit: 'cover' },
    { id: 'ss-1mb', label: 'Under 1 MB PNG/JPG', w: null, h: null, targetKb: 1024, format: 'image/jpeg', fit: 'cover' },
  ],
  document: [
    { id: 'doc-a4', label: 'A4 Scan (1240×1754)', w: 1240, h: 1754, targetKb: 300, format: 'image/jpeg', fit: 'cover' },
    { id: 'doc-200', label: 'Portal Doc (<200 KB)', w: null, h: null, targetKb: 200, format: 'image/jpeg', fit: 'cover' },
    { id: 'doc-500', label: 'Clear Doc (<500 KB)', w: null, h: null, targetKb: 500, format: 'image/jpeg', fit: 'cover' },
    { id: 'doc-1mb', label: 'High-Res (<1 MB)', w: null, h: null, targetKb: 1024, format: 'image/jpeg', fit: 'cover' },
  ],
};

const QUICK_SIZES = [
  { label: '20 KB', val: 20, unit: 'KB' },
  { label: '50 KB', val: 50, unit: 'KB' },
  { label: '100 KB', val: 100, unit: 'KB' },
  { label: '200 KB', val: 200, unit: 'KB' },
  { label: '500 KB', val: 500, unit: 'KB' },
  { label: '1 MB', val: 1, unit: 'MB' },
  { label: '2 MB', val: 2, unit: 'MB' },
];

const CATEGORY_META = {
  signature: {
    label: 'Signature Detected',
    color: '#7c3aed',
    bg: 'rgba(124, 58, 237, 0.08)',
    border: 'rgba(124, 58, 237, 0.25)',
    tip: 'Detected wide ink strokes on a light/transparent background. Try Signature Ink Enhancer or a 300×80 / 140×60 preset.',
  },
  passport: {
    label: 'Passport / ID Photo Detected',
    color: '#2563eb',
    bg: 'rgba(37, 99, 235, 0.08)',
    border: 'rgba(37, 99, 235, 0.25)',
    tip: 'Detected portrait/square photo framing. Choose a Govt Exam, Passport, or Visa preset below.',
  },
  screenshot: {
    label: 'Screenshot Detected',
    color: '#0284c7',
    bg: 'rgba(2, 132, 199, 0.08)',
    border: 'rgba(2, 132, 199, 0.25)',
    tip: 'Detected screen capture format & dimensions. WebP or optimized JPEG keeps text crisp at a fraction of the size.',
  },
  document: {
    label: 'Document / Scan Detected',
    color: '#d97706',
    bg: 'rgba(217, 119, 6, 0.08)',
    border: 'rgba(217, 119, 6, 0.25)',
    tip: 'Detected high-contrast light document page. Use Target File Size (e.g. 200 KB or 500 KB) for portal uploads.',
  },
  photo: {
    label: 'Photograph Detected',
    color: '#059669',
    bg: 'rgba(5, 150, 105, 0.08)',
    border: 'rgba(5, 150, 105, 0.25)',
    tip: 'Detected full-color photograph. Resize by pixels, cm/mm/inches, or compress to an exact KB/MB limit.',
  },
};

/* ─── Client-Side Image Auto-Detection Engine ─────────────────────────────── */
function analyzeImage(img, file, sourceMethod) {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const aspectRatio = w / Math.max(1, h);
  const nameLower = (file?.name || '').toLowerCase();

  // Sample onto small offscreen canvas for fast pixel statistics
  const sampleSize = 140;
  const scale = Math.min(1, sampleSize / Math.max(w, h));
  const sw = Math.max(1, Math.round(w * scale));
  const sh = Math.max(1, Math.round(h * scale));

  const canvas = document.createElement('canvas');
  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, sw, sh);
  const { data } = ctx.getImageData(0, 0, sw, sh);

  const total = sw * sh;
  let transparentCount = 0;
  let whiteCount = 0;
  let darkInkCount = 0;
  let satSum = 0;
  let opaqueCount = 0;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const a = data[i + 3];

    if (a < 240) {
      transparentCount++;
      continue;
    }
    opaqueCount++;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    const sat = max === 0 ? 0 : (max - min) / max;
    satSum += sat;

    if (luma > 215 && sat < 0.14) whiteCount++;
    if (luma < 115) darkInkCount++;
  }

  const hasTransparency = transparentCount / total > 0.02;
  const whiteRatio = opaqueCount > 0 ? whiteCount / opaqueCount : 0;
  const darkInkRatio = opaqueCount > 0 ? darkInkCount / opaqueCount : 0;
  const avgSat = opaqueCount > 0 ? satSum / opaqueCount : 0;

  let category = 'photo';
  let reason = 'Full-color photographic image';

  const looksLikeSignatureByName = /(sign|signature|autograph|sig[_-]?)/i.test(nameLower);
  const looksLikePassportByName = /(passport|id[_-]?photo|headshot|nid|visa|dp|avatar)/i.test(nameLower);
  const looksLikeScreenshotByName = /(screenshot|screen[_ -]?shot|snip|capture|clipboard)/i.test(nameLower);

  const isWideSigShape = aspectRatio >= 1.65 && aspectRatio <= 8.5;
  const isLightOrTransparent = whiteRatio >= 0.52 || hasTransparency;
  const hasInkStrokes = darkInkRatio >= 0.008 && darkInkRatio <= 0.48;

  if (
    (looksLikeSignatureByName && isLightOrTransparent) ||
    (isWideSigShape && isLightOrTransparent && hasInkStrokes && avgSat < 0.32)
  ) {
    category = 'signature';
    reason = hasTransparency
      ? 'Wide aspect ratio with transparent background & ink strokes'
      : `Wide aspect ratio (${getReadableRatio(w, h)}) with ${Math.round(whiteRatio * 100)}% light background`;
  } else if (
    sourceMethod === 'paste' ||
    looksLikeScreenshotByName ||
    (file?.type === 'image/png' &&
      !hasTransparency &&
      w >= 640 &&
      (Math.abs(aspectRatio - 16 / 9) < 0.07 ||
        Math.abs(aspectRatio - 16 / 10) < 0.07 ||
        aspectRatio <= 0.58))
  ) {
    category = 'screenshot';
    reason = sourceMethod === 'paste'
      ? 'Pasted directly from clipboard (Ctrl+V)'
      : `Screen-matched ${getReadableRatio(w, h)} PNG capture`;
  } else if (
    whiteRatio >= 0.62 &&
    avgSat < 0.2 &&
    aspectRatio >= 0.55 &&
    aspectRatio <= 1.55
  ) {
    category = 'document';
    reason = `High light-page ratio (${Math.round(whiteRatio * 100)}%) & low color saturation`;
  } else if (
    looksLikePassportByName ||
    (aspectRatio >= 0.68 && aspectRatio <= 1.08 && w <= 1600 && h <= 1800 && avgSat >= 0.1)
  ) {
    category = 'passport';
    reason = `Portrait / square ID proportions (${getReadableRatio(w, h)})`;
  } else {
    category = 'photo';
    reason = `${w > h ? 'Landscape' : w < h ? 'Portrait' : 'Square'} photographic image (${((w * h) / 1e6).toFixed(2)} MP)`;
  }

  return {
    width: w,
    height: h,
    size: file?.size || 0,
    mime: file?.type || 'image/png',
    formatLabel: formatMimeLabel(file?.type || 'image/png'),
    name: file?.name || 'pasted-image.png',
    aspectRatio,
    readableRatio: getReadableRatio(w, h),
    megapixels: ((w * h) / 1e6).toFixed(2),
    orientation: w > h ? 'Landscape' : w < h ? 'Portrait' : 'Square',
    hasTransparency,
    category,
    reason,
  };
}

/* ─── Canvas Render + Adaptive Binary Search File-Size Engine ─────────────── */
function canvasToBlob(canvas, mime, quality) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mime, quality);
  });
}

function renderToCanvas(img, options) {
  const {
    targetW,
    targetH,
    fitMode,
    cropX = 50,
    cropY = 50,
    bgColor,
    transparentBg,
    rotation,
    flipH,
    flipV,
    enhanceSignature,
    outputMime,
  } = options;

  const isRotated90 = Math.abs(rotation % 180) === 90;
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;

  // Step 1: Draw rotated/flipped source onto an intermediate canvas if transformed
  let source = img;
  let effW = srcW;
  let effH = srcH;

  if (rotation !== 0 || flipH || flipV) {
    const temp = document.createElement('canvas');
    temp.width = isRotated90 ? srcH : srcW;
    temp.height = isRotated90 ? srcW : srcH;
    const tctx = temp.getContext('2d');
    tctx.translate(temp.width / 2, temp.height / 2);
    tctx.rotate((rotation * Math.PI) / 180);
    tctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
    tctx.drawImage(img, -srcW / 2, -srcH / 2);
    source = temp;
    effW = temp.width;
    effH = temp.height;
  }

  // Step 2: Final output canvas
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(targetW));
  out.height = Math.max(1, Math.round(targetH));
  const ctx = out.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const supportsAlpha = outputMime === 'image/png' || outputMime === 'image/webp';
  if (!transparentBg || !supportsAlpha) {
    ctx.fillStyle = bgColor || '#ffffff';
    ctx.fillRect(0, 0, out.width, out.height);
  }

  if (fitMode === 'stretch') {
    ctx.drawImage(source, 0, 0, out.width, out.height);
  } else if (fitMode === 'contain') {
    const scale = Math.min(out.width / effW, out.height / effH);
    const drawW = effW * scale;
    const drawH = effH * scale;
    const dx = (out.width - drawW) / 2;
    const dy = (out.height - drawH) / 2;
    ctx.drawImage(source, dx, dy, drawW, drawH);
  } else {
    // Default: 'cover' — edge-to-edge exact pixel fill with ZERO white borders
    const scale = Math.max(out.width / effW, out.height / effH);
    const drawW = effW * scale;
    const drawH = effH * scale;
    const fx = Math.max(0, Math.min(100, cropX)) / 100;
    const fy = Math.max(0, Math.min(100, cropY)) / 100;
    const dx = (out.width - drawW) * fx;
    const dy = (out.height - drawH) * fy;
    ctx.drawImage(source, dx, dy, drawW, drawH);
  }

  // Optional Signature Ink Enhancer: clean paper background to pure white & sharpen dark ink
  if (enhanceSignature) {
    const imgData = ctx.getImageData(0, 0, out.width, out.height);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 20) continue;
      const luma = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      if (luma > 188) {
        // Push light gray/yellowish paper background cleanly to white
        d[i] = 255;
        d[i + 1] = 255;
        d[i + 2] = 255;
      } else {
        // Deepen ink strokes for crisp legibility
        const factor = Math.max(0, (luma - 30) / 158);
        const deepened = Math.round(Math.pow(factor, 1.35) * 180);
        const ratio = luma > 0 ? deepened / luma : 0;
        d[i] = Math.min(255, Math.round(d[i] * ratio));
        d[i + 1] = Math.min(255, Math.round(d[i + 1] * ratio));
        d[i + 2] = Math.min(255, Math.round(d[i + 2] * ratio));
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }

  return out;
}

async function generateResizedBlob(img, options) {
  const { useTargetSize, targetBytes, manualQuality, outputMime } = options;

  // If Target File Size is enabled and format is PNG (lossless), JPEG/WEBP is needed for exact size control
  const effectiveMime =
    useTargetSize && targetBytes > 0 && outputMime === 'image/png'
      ? 'image/jpeg'
      : outputMime;

  const canvas = renderToCanvas(img, { ...options, outputMime: effectiveMime });

  if (!useTargetSize || !targetBytes || targetBytes <= 0) {
    const q = effectiveMime === 'image/png' ? undefined : manualQuality / 100;
    const blob = await canvasToBlob(canvas, effectiveMime, q);
    return {
      blob,
      qualityUsed: effectiveMime === 'image/png' ? 100 : manualQuality,
      mimeUsed: effectiveMime,
      switchedFromPng: false,
      targetMet: true,
    };
  }

  const switchedFromPng = outputMime === 'image/png';

  // First check max quality (0.98) — if already under target, return immediately!
  const highBlob = await canvasToBlob(canvas, effectiveMime, 0.98);
  if (highBlob && highBlob.size <= targetBytes) {
    return {
      blob: highBlob,
      qualityUsed: 98,
      mimeUsed: effectiveMime,
      switchedFromPng,
      targetMet: true,
    };
  }

  // Binary search quality between 0.05 and 0.97 to maximize sharpness under targetBytes
  let lo = 0.05;
  let hi = 0.97;
  let bestBlob = null;
  let bestQ = 0.05;

  for (let i = 0; i < 11; i++) {
    const mid = (lo + hi) / 2;
    const b = await canvasToBlob(canvas, effectiveMime, mid);
    if (!b) break;
    if (b.size <= targetBytes) {
      bestBlob = b;
      bestQ = mid;
      lo = mid;
    } else {
      hi = mid;
    }
  }

  if (bestBlob) {
    return {
      blob: bestBlob,
      qualityUsed: Math.round(bestQ * 100),
      mimeUsed: effectiveMime,
      switchedFromPng,
      targetMet: true,
    };
  }

  // Even at quality 0.05 it exceeded targetBytes — return smallest possible at 0.05
  const minBlob = await canvasToBlob(canvas, effectiveMime, 0.05);
  return {
    blob: minBlob,
    qualityUsed: 5,
    mimeUsed: effectiveMime,
    switchedFromPng,
    targetMet: minBlob ? minBlob.size <= targetBytes : false,
  };
}

/* ─── Main Page Component ─────────────────────────────────────────────────── */
export default function PhotoSignatureResizerPage() {
  const fileInputRef = useRef(null);
  const imgElementRef = useRef(null);
  const originalUrlRef = useRef(null);
  const outputUrlRef = useRef(null);

  // Source image state
  const [sourceInfo, setSourceInfo] = useState(null);
  const [originalPreview, setOriginalPreview] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [toast, setToast] = useState('');

  // Resize & format settings
  const [unit, setUnit] = useState('px');
  const [dpi, setDpi] = useState(300);
  const [widthPx, setWidthPx] = useState(300);
  const [heightPx, setHeightPx] = useState(300);
  const [lockAspect, setLockAspect] = useState(true);
  const [fitMode, setFitMode] = useState('cover');
  const [cropX, setCropX] = useState(50);
  const [cropY, setCropY] = useState(50);
  const [outputMime, setOutputMime] = useState('image/jpeg');
  const [manualQuality, setManualQuality] = useState(90);

  // Target file size (KB / MB)
  const [useTargetSize, setUseTargetSize] = useState(false);
  const [targetSizeVal, setTargetSizeVal] = useState('100');
  const [targetSizeUnit, setTargetSizeUnit] = useState('KB');

  // Transforms & Signature Cleanup
  const [rotation, setRotation] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [bgColor, setBgColor] = useState('#ffffff');
  const [transparentBg, setTransparentBg] = useState(false);
  const [enhanceSignature, setEnhanceSignature] = useState(false);

  // Output state
  const [outputPreview, setOutputPreview] = useState(null);
  const [outputMeta, setOutputMeta] = useState(null);
  const [processing, setProcessing] = useState(false);
  const [previewTab, setPreviewTab] = useState('output'); // 'output' | 'original' | 'compare'
  const [activePresetId, setActivePresetId] = useState(null);

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? '' : prev)), 2800);
  }, []);

  // Cleanup object URLs on unmount
  useEffect(() => {
    return () => {
      if (originalUrlRef.current) URL.revokeObjectURL(originalUrlRef.current);
      if (outputUrlRef.current) URL.revokeObjectURL(outputUrlRef.current);
    };
  }, []);

  // Load any File/Blob 100% client-side
  const loadImageFile = useCallback(
    (file, sourceMethod = 'upload') => {
      if (!file) return;
      if (!file.type.startsWith('image/')) {
        showToast('Please select or paste a valid image file.');
        return;
      }

      if (originalUrlRef.current) URL.revokeObjectURL(originalUrlRef.current);
      const url = URL.createObjectURL(file);
      originalUrlRef.current = url;

      const img = new Image();
      img.onload = () => {
        imgElementRef.current = img;
        const info = analyzeImage(img, file, sourceMethod);
        setSourceInfo(info);
        setOriginalPreview(url);
        setWidthPx(info.width);
        setHeightPx(info.height);
        setLockAspect(true);
        setFitMode('cover');
        setCropX(50);
        setCropY(50);
        setRotation(0);
        setFlipH(false);
        setFlipV(false);
        setActivePresetId(null);
        setEnhanceSignature(false);
        setTransparentBg(info.hasTransparency);

        // Smart default output format
        if (info.hasTransparency) {
          setOutputMime('image/png');
        } else if (info.mime === 'image/webp') {
          setOutputMime('image/webp');
        } else {
          setOutputMime('image/jpeg');
        }

        // Smart default target size state
        setUseTargetSize(false);

        if (sourceMethod === 'paste') {
          showToast(`Pasted ${info.width}×${info.height} image — ${CATEGORY_META[info.category].label}!`);
        } else if (sourceMethod === 'drop') {
          showToast(`Loaded ${info.name} — ${CATEGORY_META[info.category].label}!`);
        }
      };
      img.onerror = () => {
        showToast('Could not decode this image file. Try PNG, JPG, or WEBP.');
      };
      img.src = url;
    },
    [showToast]
  );

  // Global Ctrl+V / Cmd+V clipboard paste listener
  useEffect(() => {
    const handlePaste = (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          e.preventDefault();
          const blob = item.getAsFile();
          if (blob) {
            const ext = blob.type.split('/')[1] || 'png';
            const namedFile = new File([blob], `clipboard-screenshot.${ext}`, {
              type: blob.type,
            });
            loadImageFile(namedFile, 'paste');
          }
          return;
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [loadImageFile]);

  // Manual "Paste from Clipboard" button
  const handleClipboardButton = async () => {
    try {
      if (!navigator.clipboard?.read) {
        showToast('Press Ctrl+V (or Cmd+V) anywhere on this page to paste a screenshot!');
        return;
      }
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imgType = item.types.find((t) => t.startsWith('image/'));
        if (imgType) {
          const blob = await item.getType(imgType);
          const ext = imgType.split('/')[1] || 'png';
          const file = new File([blob], `clipboard-image.${ext}`, { type: imgType });
          loadImageFile(file, 'paste');
          return;
        }
      }
      showToast('No image found in your clipboard. Copy an image or take a screenshot first.');
    } catch {
      showToast('Press Ctrl+V (or Cmd+V) anywhere on this page to paste directly!');
    }
  };

  // Drag & Drop handlers
  const handleDragOver = (e) => {
    e.preventDefault();
    if (!isDragging) setIsDragging(true);
  };
  const handleDragLeave = (e) => {
    e.preventDefault();
    if (e.currentTarget.contains(e.relatedTarget)) return;
    setIsDragging(false);
  };
  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) loadImageFile(file, 'drop');
  };

  // Compute targetBytes from targetSizeVal + unit
  const targetBytes = useMemo(() => {
    const num = parseFloat(targetSizeVal);
    if (!Number.isFinite(num) || num <= 0) return 0;
    return targetSizeUnit === 'MB' ? Math.round(num * 1024 * 1024) : Math.round(num * 1024);
  }, [targetSizeVal, targetSizeUnit]);

  // Live debounced re-rendering whenever any parameter changes
  useEffect(() => {
    const img = imgElementRef.current;
    if (!img || !sourceInfo) return;

    let cancelled = false;
    setProcessing(true);

    const timer = setTimeout(async () => {
      try {
        const result = await generateResizedBlob(img, {
          targetW: Math.max(1, Math.min(8000, widthPx)),
          targetH: Math.max(1, Math.min(8000, heightPx)),
          fitMode,
          cropX,
          cropY,
          bgColor,
          transparentBg,
          rotation,
          flipH,
          flipV,
          enhanceSignature,
          outputMime,
          useTargetSize,
          targetBytes,
          manualQuality,
        });

        if (cancelled || !result.blob) return;

        if (outputUrlRef.current) URL.revokeObjectURL(outputUrlRef.current);
        const outUrl = URL.createObjectURL(result.blob);
        outputUrlRef.current = outUrl;

        setOutputPreview(outUrl);
        setOutputMeta({
          blob: result.blob,
          size: result.blob.size,
          width: Math.max(1, Math.min(8000, Math.round(widthPx))),
          height: Math.max(1, Math.min(8000, Math.round(heightPx))),
          mime: result.mimeUsed,
          qualityUsed: result.qualityUsed,
          switchedFromPng: result.switchedFromPng,
          targetMet: result.targetMet,
        });
      } finally {
        if (!cancelled) setProcessing(false);
      }
    }, 110);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    sourceInfo,
    widthPx,
    heightPx,
    fitMode,
    cropX,
    cropY,
    bgColor,
    transparentBg,
    rotation,
    flipH,
    flipV,
    enhanceSignature,
    outputMime,
    useTargetSize,
    targetBytes,
    manualQuality,
  ]);

  // Effective aspect ratio considering rotation
  const effectiveAspect = useMemo(() => {
    if (!sourceInfo) return 1;
    const isRot90 = Math.abs(rotation % 180) === 90;
    return isRot90 ? sourceInfo.height / sourceInfo.width : sourceInfo.width / sourceInfo.height;
  }, [sourceInfo, rotation]);

  // Dimension input handlers with unit conversion & aspect ratio lock
  const handleWidthInput = (rawVal) => {
    setActivePresetId(null);
    const px = unitToPx(rawVal, unit, dpi);
    const clampedW = Math.min(8000, Math.max(1, px));
    setWidthPx(clampedW);
    if (lockAspect && effectiveAspect) {
      setHeightPx(Math.min(8000, Math.max(1, Math.round(clampedW / effectiveAspect))));
    }
  };

  const handleHeightInput = (rawVal) => {
    setActivePresetId(null);
    const px = unitToPx(rawVal, unit, dpi);
    const clampedH = Math.min(8000, Math.max(1, px));
    setHeightPx(clampedH);
    if (lockAspect && effectiveAspect) {
      setWidthPx(Math.min(8000, Math.max(1, Math.round(clampedH * effectiveAspect))));
    }
  };

  const applyScalePercent = (pct) => {
    if (!sourceInfo) return;
    setActivePresetId(null);
    const isRot90 = Math.abs(rotation % 180) === 90;
    const baseW = isRot90 ? sourceInfo.height : sourceInfo.width;
    const baseH = isRot90 ? sourceInfo.width : sourceInfo.height;
    setWidthPx(Math.max(1, Math.round((baseW * pct) / 100)));
    setHeightPx(Math.max(1, Math.round((baseH * pct) / 100)));
  };

  const applyPreset = (preset) => {
    if (!sourceInfo) return;
    setActivePresetId(preset.id);
    setUnit('px');

    if (preset.w && preset.h) {
      setLockAspect(false);
      setWidthPx(preset.w);
      setHeightPx(preset.h);
    } else if (preset.w && !preset.h) {
      setLockAspect(true);
      setWidthPx(preset.w);
      setHeightPx(Math.max(1, Math.round(preset.w / effectiveAspect)));
    } else {
      setLockAspect(true);
      const isRot90 = Math.abs(rotation % 180) === 90;
      setWidthPx(isRot90 ? sourceInfo.height : sourceInfo.width);
      setHeightPx(isRot90 ? sourceInfo.width : sourceInfo.height);
    }

    if (preset.fit) setFitMode(preset.fit);
    if (preset.format) setOutputMime(preset.format);
    if (preset.targetKb) {
      setUseTargetSize(true);
      if (preset.targetKb >= 1024 && preset.targetKb % 1024 === 0) {
        setTargetSizeVal(String(preset.targetKb / 1024));
        setTargetSizeUnit('MB');
      } else {
        setTargetSizeVal(String(preset.targetKb));
        setTargetSizeUnit('KB');
      }
    }
    if (typeof preset.enhance === 'boolean') {
      setEnhanceSignature(preset.enhance);
    }
    showToast(`Applied "${preset.label}" preset`);
  };

  const handleRotate = (delta) => {
    const next = (rotation + delta + 360) % 360;
    setRotation(next);
    // Swap W & H so image stays proportional
    setWidthPx(heightPx);
    setHeightPx(widthPx);
  };

  const handleDownload = async () => {
    const img = imgElementRef.current;
    if (!img && !outputMeta?.blob) return;

    let finalBlob = outputMeta?.blob;
    let finalMime = outputMeta?.mime || outputMime;
    const finalW = Math.max(1, Math.min(8000, Math.round(widthPx)));
    const finalH = Math.max(1, Math.min(8000, Math.round(heightPx)));

    // Always ensure the downloaded file matches the exact current selected pixels
    if (!finalBlob || processing || outputMeta?.width !== finalW || outputMeta?.height !== finalH) {
      const fresh = await generateResizedBlob(img, {
        targetW: finalW,
        targetH: finalH,
        fitMode,
        cropX,
        cropY,
        bgColor,
        transparentBg,
        rotation,
        flipH,
        flipV,
        enhanceSignature,
        outputMime,
        useTargetSize,
        targetBytes,
        manualQuality,
      });
      if (!fresh?.blob) return;
      finalBlob = fresh.blob;
      finalMime = fresh.mimeUsed;
    }

    const extMap = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
    const ext = extMap[finalMime] || 'jpg';
    const baseName = (sourceInfo?.name || 'image').replace(/\.[^.]+$/, '');
    const sizeTag =
      finalBlob.size >= 1024 * 1024
        ? `${(finalBlob.size / (1024 * 1024)).toFixed(2)}MB`
        : `${Math.round(finalBlob.size / 1024)}KB`;

    const freshUrl = URL.createObjectURL(finalBlob);
    saveLocalUrlWithProgress({
      url: freshUrl,
      filename: `${baseName}-${finalW}x${finalH}-${sizeTag}.${ext}`,
      size: finalBlob.size || 0,
    });
    setTimeout(() => URL.revokeObjectURL(freshUrl), 15000);
    showToast(`Downloaded exact ${finalW}×${finalH} px (${formatBytes(finalBlob.size)})`);
  };

  const handleCopyOutput = async () => {
    if (!outputMeta?.blob) return;
    try {
      // Clipboard API reliably supports image/png
      let clipBlob = outputMeta.blob;
      if (clipBlob.type !== 'image/png' && imgElementRef.current) {
        const c = renderToCanvas(imgElementRef.current, {
          targetW: widthPx,
          targetH: heightPx,
          fitMode,
          bgColor,
          transparentBg,
          rotation,
          flipH,
          flipV,
          enhanceSignature,
          outputMime: 'image/png',
        });
        clipBlob = await canvasToBlob(c, 'image/png');
      }
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': clipBlob })]);
      showToast('Copied resized image to clipboard!');
    } catch {
      showToast('Clipboard copy not supported by this browser — use Download instead.');
    }
  };

  const handleReset = () => {
    if (originalUrlRef.current) URL.revokeObjectURL(originalUrlRef.current);
    if (outputUrlRef.current) URL.revokeObjectURL(outputUrlRef.current);
    originalUrlRef.current = null;
    outputUrlRef.current = null;
    imgElementRef.current = null;
    setSourceInfo(null);
    setOriginalPreview(null);
    setOutputPreview(null);
    setOutputMeta(null);
    setActivePresetId(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const categoryMeta = sourceInfo ? CATEGORY_META[sourceInfo.category] : null;
  const recommendedPresets = sourceInfo ? PRESETS[sourceInfo.category] || PRESETS.photo : [];

  const sizeDiffPct =
    sourceInfo?.size && outputMeta?.size
      ? Math.round(((outputMeta.size - sourceInfo.size) / sourceInfo.size) * 100)
      : null;

  return (
    <div
      className="min-h-screen py-8 sm:py-12 px-4 sm:px-6"
      style={{ background: 'var(--bg-base)' }}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Floating Toast */}
      {toast && (
        <div
          className="fixed bottom-6 right-6 z-50 px-4 py-3 rounded-xl text-sm font-semibold text-white shadow-xl flex items-center gap-2"
          style={{ background: '#0f172a', border: '1px solid rgba(255,255,255,0.12)' }}
        >
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
          {toast}
        </div>
      )}

      {/* Full-screen Drag Overlay when image already loaded */}
      {isDragging && sourceInfo && (
        <div className="fixed inset-0 z-50 bg-blue-600/20 backdrop-blur-sm flex items-center justify-center p-6 pointer-events-none">
          <div className="bg-white rounded-3xl px-10 py-8 shadow-2xl border-2 border-dashed border-blue-500 text-center">
            <p className="text-xl font-extrabold text-slate-900">Drop to replace image</p>
            <p className="text-sm text-slate-500 mt-1">Processed 100% locally in your browser</p>
          </div>
        </div>
      )}

      <div className="max-w-6xl mx-auto">
        {/* Back link */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <Link
            href="/#tools-section"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 hover:text-blue-600 transition-colors"
            style={{ textDecoration: 'none' }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 12H5M12 19l-7-7 7-7" />
            </svg>
            All Tools
          </Link>
        </div>

        {/* Hero Heading */}
        <div className="text-center max-w-3xl mx-auto mb-8">
          <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-slate-900 mb-3">
            Photo &amp; Signature <span className="gradient-text">Resizer</span>
          </h1>
          <p className="text-slate-600 text-sm sm:text-base leading-relaxed">
            Auto-detects photos, signatures, passports &amp; screenshots. Resize exact width, height, DPI, and target{' '}
            <span className="font-semibold text-slate-800">KB / MB</span> file size — drag &amp; drop or press{' '}
            <kbd className="px-1.5 py-0.5 text-xs font-bold bg-white border border-slate-300 rounded-md shadow-sm text-slate-700">
              Ctrl+V
            </kbd>{' '}
            to paste directly from your clipboard.
          </p>
        </div>

        {/* Hidden file input */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) loadImageFile(f, 'upload');
          }}
        />

        {/* ─── EMPTY STATE: Upload / Drag-Drop / Ctrl+V Zone ─────────────── */}
        {!sourceInfo ? (
          <div className="max-w-3xl mx-auto">
            <div
              onClick={() => fileInputRef.current?.click()}
              className="rounded-3xl p-8 sm:p-14 text-center cursor-pointer transition-all duration-200"
              style={{
                background: isDragging ? '#eff6ff' : '#ffffff',
                border: isDragging ? '2px dashed #2563eb' : '2px dashed #cbd5e1',
                boxShadow: isDragging
                  ? '0 18px 40px -12px rgba(37, 99, 235, 0.22)'
                  : '0 8px 30px -6px rgba(15, 23, 42, 0.06)',
              }}
            >
              <div
                className="w-16 h-16 rounded-2xl mx-auto mb-5 flex items-center justify-center"
                style={{
                  background: 'linear-gradient(135deg, rgba(16,185,129,0.14), rgba(37,99,235,0.14))',
                  border: '1px solid rgba(37,99,235,0.2)',
                  color: '#2563eb',
                }}
              >
                <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="17 8 12 3 7 8" />
                  <line x1="12" y1="3" x2="12" y2="15" />
                </svg>
              </div>

              <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 mb-2">
                Drop any Photo, Signature, or Screenshot here
              </h2>
              <p className="text-sm text-slate-500 mb-6">
                Supports JPG, PNG, WEBP, GIF, BMP, AVIF, SVG • Auto-detects image type &amp; suggests presets
              </p>

              <div
                className="flex flex-wrap items-center justify-center gap-3"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="btn-primary px-6 py-3 text-sm"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="3" width="18" height="18" rx="2" />
                    <circle cx="8.5" cy="8.5" r="1.5" />
                    <path d="M21 15l-5-5L5 21" />
                  </svg>
                  Choose Image
                </button>

                <button
                  type="button"
                  onClick={handleClipboardButton}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold border border-slate-300 bg-white text-slate-800 hover:border-blue-500 hover:text-blue-600 transition cursor-pointer shadow-sm"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
                    <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
                  </svg>
                  Paste Screenshot (Ctrl+V)
                </button>
              </div>
            </div>

            {/* Feature highlights under dropzone */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-6">
              {[
                {
                  title: 'Smart Auto-Detection',
                  desc: 'Instantly recognizes signatures, passport photos, documents & screenshots.',
                  color: '#7c3aed',
                },
                {
                  title: 'Exact KB / MB Target',
                  desc: 'Binary-search compression hits 20 KB, 50 KB, 100 KB, or 1 MB cleanly.',
                  color: '#2563eb',
                },
                {
                  title: 'Instant Speed',
                  desc: 'Resizes and previews photos & signatures in milliseconds right on your device.',
                  color: '#059669',
                },
              ].map((item) => (
                <div
                  key={item.title}
                  className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm"
                >
                  <div className="flex items-center gap-2 mb-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ background: item.color }}
                    />
                    <h3 className="text-sm font-bold text-slate-900">{item.title}</h3>
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        ) : (
          /* ─── ACTIVE WORKSPACE ──────────────────────────────────────────── */
          <div className="space-y-6">
            {/* Auto-Detected Intelligence Banner */}
            <div
              className="rounded-2xl p-4 sm:p-5 bg-white border shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              style={{ borderColor: categoryMeta.border }}
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold uppercase tracking-wide"
                    style={{
                      background: categoryMeta.bg,
                      color: categoryMeta.color,
                      border: `1px solid ${categoryMeta.border}`,
                    }}
                  >
                    <span className="w-2 h-2 rounded-full" style={{ background: categoryMeta.color }} />
                    {categoryMeta.label}
                  </span>
                  <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-700">
                    {sourceInfo.formatLabel}
                  </span>
                  <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600">
                    {sourceInfo.width} × {sourceInfo.height} px
                  </span>
                  <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600">
                    {formatBytes(sourceInfo.size)}
                  </span>
                  <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600">
                    Ratio {sourceInfo.readableRatio} ({sourceInfo.orientation})
                  </span>
                  {sourceInfo.hasTransparency && (
                    <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700">
                      Alpha / Transparent
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500">
                  <strong className="text-slate-700">Auto-analysis:</strong> {sourceInfo.reason}. {categoryMeta.tip}
                </p>
              </div>

              <div className="flex items-center gap-2 flex-shrink-0">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 transition cursor-pointer"
                >
                  Change Image
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600 transition cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>

            {/* Smart Recommended Presets Bar */}
            <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  Recommended Presets for {sourceInfo.category}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {(['signature', 'passport', 'photo', 'screenshot', 'document']).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() =>
                        setSourceInfo((prev) => (prev ? { ...prev, category: cat } : prev))
                      }
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold capitalize transition cursor-pointer ${
                        sourceInfo.category === cat
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {recommendedPresets.map((preset) => {
                  const active = activePresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyPreset(preset)}
                      className={`text-left p-3 rounded-xl border transition cursor-pointer ${
                        active
                          ? 'border-blue-600 bg-blue-50/70 shadow-sm'
                          : 'border-slate-200 bg-slate-50/60 hover:border-blue-400 hover:bg-white'
                      }`}
                    >
                      <div className="text-xs font-extrabold text-slate-900 truncate">
                        {preset.label}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {preset.w && preset.h
                          ? `${preset.w}×${preset.h} px`
                          : preset.w
                          ? `${preset.w}px wide`
                          : 'Original dims'}{' '}
                        • ≤{preset.targetKb >= 1024 ? `${preset.targetKb / 1024} MB` : `${preset.targetKb} KB`}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Main 2-Column Workspace: Controls (Left) + Live Preview (Right) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* LEFT: Resize, Storage & Transform Controls */}
              <div className="lg:col-span-5 space-y-5">
                {/* Dimensions Card */}
                <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wide">
                      1. Dimensions
                    </h2>
                    <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
                      {['px', 'mm', 'cm', 'in'].map((u) => (
                        <button
                          key={u}
                          type="button"
                          onClick={() => setUnit(u)}
                          className={`px-2.5 py-1 rounded-md text-xs font-bold transition cursor-pointer ${
                            unit === u ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {u}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Width & Height Inputs */}
                  <div className="grid grid-cols-11 gap-2 items-end">
                    <div className="col-span-5">
                      <label className="block text-xs font-bold text-slate-600 mb-1">
                        Width ({unit})
                      </label>
                      <input
                        type="number"
                        min="1"
                        step={unit === 'px' ? '1' : '0.1'}
                        value={pxToUnit(widthPx, unit, dpi)}
                        onChange={(e) => handleWidthInput(e.target.value)}
                        className="input-field py-2 text-sm font-semibold"
                      />
                    </div>

                    <div className="col-span-1 flex justify-center pb-2">
                      <button
                        type="button"
                        onClick={() => setLockAspect((v) => !v)}
                        title={lockAspect ? 'Aspect ratio locked' : 'Aspect ratio unlocked'}
                        className={`w-8 h-8 rounded-lg flex items-center justify-center border transition cursor-pointer ${
                          lockAspect
                            ? 'bg-blue-50 border-blue-300 text-blue-600'
                            : 'bg-slate-50 border-slate-200 text-slate-400'
                        }`}
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                          {lockAspect ? (
                            <>
                              <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                            </>
                          ) : (
                            <>
                              <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                              <path d="M7 11V7a5 5 0 0 1 9.9-1" />
                            </>
                          )}
                        </svg>
                      </button>
                    </div>

                    <div className="col-span-5">
                      <label className="block text-xs font-bold text-slate-600 mb-1">
                        Height ({unit})
                      </label>
                      <input
                        type="number"
                        min="1"
                        step={unit === 'px' ? '1' : '0.1'}
                        value={pxToUnit(heightPx, unit, dpi)}
                        onChange={(e) => handleHeightInput(e.target.value)}
                        className="input-field py-2 text-sm font-semibold"
                      />
                    </div>
                  </div>

                  {/* Physical unit DPI selector */}
                  {unit !== 'px' && (
                    <div className="flex items-center justify-between gap-3 pt-1">
                      <span className="text-xs font-semibold text-slate-600">
                        Print DPI ({widthPx} × {heightPx} px)
                      </span>
                      <div className="flex gap-1">
                        {[72, 96, 150, 300].map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => setDpi(d)}
                            className={`px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                              dpi === d ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {d}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Quick Scale Percentages */}
                  <div>
                    <span className="block text-[11px] font-bold text-slate-500 mb-1.5">
                      Quick Scale
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {[25, 50, 75, 100, 150, 200].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => applyScalePercent(pct)}
                          className="px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-100 hover:bg-blue-50 hover:text-blue-600 text-slate-700 transition cursor-pointer"
                        >
                          {pct}%
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Fit Mode */}
                  <div className="pt-2 border-t border-slate-100 space-y-2.5">
                    <span className="block text-xs font-bold text-slate-600">
                      Fit Mode (Zero Borders Default)
                    </span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {[
                        { id: 'cover', label: 'Fill (No Borders)' },
                        { id: 'stretch', label: 'Exact Stretch' },
                        { id: 'contain', label: 'Pad (Borders)' },
                      ].map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setFitMode(m.id)}
                          className={`py-2 px-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                            fitMode === m.id
                              ? 'border-blue-600 bg-blue-50 text-blue-700'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>

                    {fitMode === 'cover' && (
                      <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-slate-600">Crop Focus</span>
                          <div className="flex gap-1">
                            {[
                              { label: 'Top', x: 50, y: 15 },
                              { label: 'Center', x: 50, y: 50 },
                              { label: 'Bottom', x: 50, y: 85 },
                            ].map((p) => (
                              <button
                                key={p.label}
                                type="button"
                                onClick={() => { setCropX(p.x); setCropY(p.y); }}
                                className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                                  cropX === p.x && cropY === p.y
                                    ? 'bg-blue-600 text-white'
                                    : 'bg-white border border-slate-200 text-slate-600'
                                }`}
                              >
                                {p.label}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <label className="text-[10px] font-semibold text-slate-500">
                            Horizontal: {cropX}%
                            <input
                              type="range"
                              min="0"
                              max="100"
                              value={cropX}
                              onChange={(e) => setCropX(Number(e.target.value))}
                              className="w-full accent-blue-600"
                            />
                          </label>
                          <label className="text-[10px] font-semibold text-slate-500">
                            Vertical: {cropY}%
                            <input
                              type="range"
                              min="0"
                              max="100"
                              value={cropY}
                              onChange={(e) => setCropY(Number(e.target.value))}
                              className="w-full accent-blue-600"
                            />
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Target File Size (KB / MB) & Format Card */}
                <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wide">
                      2. Format &amp; Storage Size (KB / MB)
                    </h2>
                  </div>

                  {/* Format selector */}
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { mime: 'image/jpeg', label: 'JPEG (.jpg)' },
                      { mime: 'image/png', label: 'PNG (.png)' },
                      { mime: 'image/webp', label: 'WEBP (.webp)' },
                    ].map((fmt) => (
                      <button
                        key={fmt.mime}
                        type="button"
                        onClick={() => setOutputMime(fmt.mime)}
                        className={`py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                          outputMime === fmt.mime
                            ? 'border-blue-600 bg-blue-600 text-white shadow-sm'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-400'
                        }`}
                      >
                        {fmt.label}
                      </button>
                    ))}
                  </div>

                  {/* Target File Size Toggle */}
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-xs font-extrabold text-slate-900">
                          Exact Target File Size (KB / MB)
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Auto-compress to stay right under your limit
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={useTargetSize}
                        onClick={() => setUseTargetSize((v) => !v)}
                        className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer ${
                          useTargetSize ? 'bg-blue-600' : 'bg-slate-300'
                        }`}
                      >
                        <div
                          className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                            useTargetSize ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>

                    {useTargetSize ? (
                      <div className="space-y-2.5">
                        <div className="flex gap-2">
                          <input
                            type="number"
                            min="1"
                            step="any"
                            value={targetSizeVal}
                            onChange={(e) => {
                              setActivePresetId(null);
                              setTargetSizeVal(e.target.value);
                            }}
                            placeholder="e.g. 50"
                            className="input-field py-2 text-sm font-bold flex-1"
                          />
                          <div className="flex rounded-xl overflow-hidden border border-slate-300 bg-white">
                            {['KB', 'MB'].map((u) => (
                              <button
                                key={u}
                                type="button"
                                onClick={() => setTargetSizeUnit(u)}
                                className={`px-3.5 py-2 text-xs font-extrabold cursor-pointer ${
                                  targetSizeUnit === u
                                    ? 'bg-blue-600 text-white'
                                    : 'text-slate-600 hover:bg-slate-100'
                                }`}
                              >
                                {u}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {QUICK_SIZES.map((qs) => (
                            <button
                              key={qs.label}
                              type="button"
                              onClick={() => {
                                setTargetSizeVal(String(qs.val));
                                setTargetSizeUnit(qs.unit);
                              }}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                                String(qs.val) === targetSizeVal && qs.unit === targetSizeUnit
                                  ? 'bg-blue-600 text-white'
                                  : 'bg-white border border-slate-200 text-slate-600 hover:border-blue-400'
                              }`}
                            >
                              {qs.label}
                            </button>
                          ))}
                        </div>

                        {outputMeta?.switchedFromPng && (
                          <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                            Switched output to JPEG automatically because lossless PNG cannot be compressed to a strict target size.
                          </p>
                        )}
                        {outputMeta && !outputMeta.targetMet && (
                          <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                            At {widthPx}×{heightPx} px, smallest possible size is {formatBytes(outputMeta.size)}. Reduce dimensions slightly to reach {targetSizeVal} {targetSizeUnit}.
                          </p>
                        )}
                      </div>
                    ) : (
                      outputMime !== 'image/png' && (
                        <div>
                          <div className="flex justify-between text-xs font-bold text-slate-700 mb-1">
                            <span>Quality</span>
                            <span>{manualQuality}%</span>
                          </div>
                          <input
                            type="range"
                            min="10"
                            max="100"
                            value={manualQuality}
                            onChange={(e) => setManualQuality(Number(e.target.value))}
                            className="w-full accent-blue-600 cursor-pointer"
                          />
                        </div>
                      )
                    )}
                  </div>
                </div>

                {/* Transform & Signature Enhancer Card */}
                <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-4">
                  <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wide">
                    3. Transform &amp; Signature Cleanup
                  </h2>

                  <div className="grid grid-cols-4 gap-2">
                    <button
                      type="button"
                      onClick={() => handleRotate(-90)}
                      className="py-2 px-2 rounded-xl text-xs font-bold border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer"
                    >
                      ↺ 90° L
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRotate(90)}
                      className="py-2 px-2 rounded-xl text-xs font-bold border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer"
                    >
                      ↻ 90° R
                    </button>
                    <button
                      type="button"
                      onClick={() => setFlipH((v) => !v)}
                      className={`py-2 px-2 rounded-xl text-xs font-bold border cursor-pointer ${
                        flipH ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-slate-200 bg-slate-50 text-slate-700'
                      }`}
                    >
                      ⇄ Flip H
                    </button>
                    <button
                      type="button"
                      onClick={() => setFlipV((v) => !v)}
                      className={`py-2 px-2 rounded-xl text-xs font-bold border cursor-pointer ${
                        flipV ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-slate-200 bg-slate-50 text-slate-700'
                      }`}
                    >
                      ⇅ Flip V
                    </button>
                  </div>

                  {/* Signature Enhancer Toggle */}
                  <div className="flex items-center justify-between p-3 rounded-xl border border-violet-200 bg-violet-50/50">
                    <div>
                      <div className="text-xs font-extrabold text-violet-900">
                        Signature Ink Enhancer
                      </div>
                      <div className="text-[11px] text-violet-700">
                        Whitens paper background &amp; sharpens handwritten ink
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={enhanceSignature}
                      onClick={() => setEnhanceSignature((v) => !v)}
                      className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer flex-shrink-0 ${
                        enhanceSignature ? 'bg-violet-600' : 'bg-slate-300'
                      }`}
                    >
                      <div
                        className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                          enhanceSignature ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Background Fill (for Contain/JPEG) */}
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-bold text-slate-600">Background Fill</span>
                    <div className="flex items-center gap-2">
                      {(outputMime === 'image/png' || outputMime === 'image/webp') && (
                        <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={transparentBg}
                            onChange={(e) => setTransparentBg(e.target.checked)}
                            className="accent-blue-600"
                          />
                          Transparent
                        </label>
                      )}
                      <input
                        type="color"
                        value={bgColor}
                        disabled={transparentBg && (outputMime === 'image/png' || outputMime === 'image/webp')}
                        onChange={(e) => setBgColor(e.target.value)}
                        className="w-8 h-8 rounded-lg border border-slate-300 cursor-pointer"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* RIGHT: Live Preview & Instant Download */}
              <div className="lg:col-span-7 space-y-4 lg:sticky lg:top-24">
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  {/* Preview Top Bar */}
                  <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
                    <div className="flex items-center gap-1 bg-slate-200/70 p-1 rounded-lg">
                      {[
                        { id: 'output', label: 'Resized Output' },
                        { id: 'compare', label: 'Side-by-Side' },
                        { id: 'original', label: 'Original' },
                      ].map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setPreviewTab(tab.id)}
                          className={`px-3 py-1 rounded-md text-xs font-bold transition cursor-pointer ${
                            previewTab === tab.id
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    {processing ? (
                      <span className="text-xs font-bold text-blue-600 animate-pulse">
                        Updating preview…
                      </span>
                    ) : (
                      outputMeta && (
                        <div className="flex items-center gap-2 text-xs font-bold">
                          <span className="text-slate-700">
                            {outputMeta.width} × {outputMeta.height} px
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                            {formatBytes(outputMeta.size)}
                          </span>
                          {sizeDiffPct !== null && (
                            <span
                              className={`px-2 py-0.5 rounded-full ${
                                sizeDiffPct <= 0
                                  ? 'bg-blue-100 text-blue-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {sizeDiffPct > 0 ? `+${sizeDiffPct}%` : `${sizeDiffPct}%`}
                            </span>
                          )}
                        </div>
                      )
                    )}
                  </div>

                  {/* Preview Canvas Area (checkerboard background for transparency) */}
                  <div
                    className="p-6 min-h-[340px] max-h-[520px] flex items-center justify-center overflow-auto"
                    style={{
                      backgroundImage:
                        'linear-gradient(45deg, #f1f5f9 25%, transparent 25%), linear-gradient(-45deg, #f1f5f9 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #f1f5f9 75%), linear-gradient(-45deg, transparent 75%, #f1f5f9 75%)',
                      backgroundSize: '20px 20px',
                      backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
                      backgroundColor: '#ffffff',
                    }}
                  >
                    {previewTab === 'compare' ? (
                      <div className="grid grid-cols-2 gap-4 w-full items-center">
                        <div className="text-center space-y-2">
                          <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-900/80 text-white">
                            Original ({formatBytes(sourceInfo.size)})
                          </span>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={originalPreview}
                            alt="Original"
                            className="max-h-[360px] max-w-full mx-auto rounded-lg shadow-md border border-slate-200 object-contain"
                          />
                        </div>
                        <div className="text-center space-y-2">
                          <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-600 text-white">
                            Resized ({outputMeta ? formatBytes(outputMeta.size) : '…'})
                          </span>
                          {outputPreview && (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={outputPreview}
                              alt="Resized output"
                              className="max-h-[360px] max-w-full mx-auto rounded-lg shadow-md border border-blue-200 object-contain"
                            />
                          )}
                        </div>
                      </div>
                    ) : previewTab === 'original' ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={originalPreview}
                        alt="Original"
                        className="max-h-[440px] max-w-full rounded-lg shadow-md border border-slate-200 object-contain"
                      />
                    ) : (
                      outputPreview && (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={outputPreview}
                          alt="Resized output"
                          className="max-h-[440px] max-w-full rounded-lg shadow-md border border-slate-200 object-contain"
                        />
                      )
                    )}
                  </div>

                  {/* Output Stats & Download Action Bar */}
                  <div className="p-4 border-t border-slate-100 bg-white flex flex-col sm:flex-row items-center justify-between gap-3">
                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>
                        Format: <strong className="text-slate-800">{formatMimeLabel(outputMeta?.mime || outputMime)}</strong>
                      </span>
                      {outputMeta && outputMeta.mime !== 'image/png' && (
                        <span>
                          Quality: <strong className="text-slate-800">{outputMeta.qualityUsed}%</strong>
                        </span>
                      )}
                      <span className="text-emerald-700 font-semibold">
                        ✓ Ready to download
                      </span>
                    </div>

                    <div className="flex items-center gap-2.5 w-full sm:w-auto">
                      <button
                        type="button"
                        onClick={handleCopyOutput}
                        disabled={!outputPreview || processing}
                        className="flex-1 sm:flex-initial px-4 py-2.5 rounded-xl text-xs font-bold border border-slate-300 bg-white hover:border-blue-500 hover:text-blue-600 text-slate-700 transition cursor-pointer disabled:opacity-50"
                      >
                        Copy Image
                      </button>
                      <button
                        type="button"
                        onClick={handleDownload}
                        disabled={!outputPreview || processing}
                        className="flex-1 sm:flex-initial btn-primary px-6 py-2.5 text-sm justify-center disabled:opacity-50"
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                          <polyline points="7 10 12 15 17 10" />
                          <line x1="12" y1="15" x2="12" y2="3" />
                        </svg>
                        Download Resized
                      </button>
                    </div>
                  </div>
                </div>

                {/* Tip Footer */}
                <p className="text-center text-xs text-slate-400">
                  Tip: You can press <strong className="text-slate-600">Ctrl+V</strong> or drag &amp; drop a new image anywhere on this page at any time.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
