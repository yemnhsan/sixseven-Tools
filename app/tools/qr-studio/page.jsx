'use client';

import { useState, useEffect, useRef, useMemo } from 'react';
import Link from 'next/link';
import QRCode from 'qrcode';
import LoadingSpinner from '@/components/LoadingSpinner';
import { saveLocalUrlWithProgress } from '@/lib/client-download';

const QR_MODES = [
    { id: 'url', label: 'Website URL' },
    { id: 'wifi', label: 'Wi-Fi' },
    { id: 'whatsapp', label: 'WhatsApp' },
    { id: 'email', label: 'Email' },
    { id: 'text', label: 'Plain Text' },
];

export default function QrStudioPage() {
    const canvasRef = useRef(null);
    const [activeSection, setActiveSection] = useState('qr'); // 'qr' | 'shortlink'

    // QR content inputs
    const [qrMode, setQrMode] = useState('url');
    const [urlVal, setUrlVal] = useState('https://sixseven.feehab.dev');
    const [textVal, setTextVal] = useState('Hello from SixSevenTools!');
    const [wifiSsid, setWifiSsid] = useState('');
    const [wifiPass, setWifiPass] = useState('');
    const [wifiEnc, setWifiEnc] = useState('WPA');
    const [waPhone, setWaPhone] = useState('');
    const [waMsg, setWaMsg] = useState('');
    const [emailAddr, setEmailAddr] = useState('');
    const [emailSubj, setEmailSubj] = useState('');

    // QR style options
    const [fgColor, setFgColor] = useState('#09090b');
    const [bgColor, setBgColor] = useState('#ffffff');
    const [qrSize, setQrSize] = useState(1024);
    const [ecLevel, setEcLevel] = useState('H');
    const [logoUrl, setLogoUrl] = useState(null);
    const [svgString, setSvgString] = useState('');

    // Shortlink state
    const [longUrl, setLongUrl] = useState('');
    const [shortening, setShortening] = useState(false);
    const [shortErr, setShortErr] = useState('');
    const [shortHistory, setShortHistory] = useState([]);
    const [copiedUrl, setCopiedUrl] = useState('');

    const qrPayload = useMemo(() => {
        switch (qrMode) {
            case 'url':
                return urlVal.trim() || 'https://sixseven.feehab.dev';
            case 'wifi':
                return `WIFI:T:${wifiEnc};S:${wifiSsid.trim()};P:${wifiPass};;`;
            case 'whatsapp': {
                const digits = waPhone.replace(/[^\d]/g, '');
                const q = waMsg.trim() ? `?text=${encodeURIComponent(waMsg.trim())}` : '';
                return `https://wa.me/${digits}${q}`;
            }
            case 'email': {
                const sub = emailSubj.trim() ? `?subject=${encodeURIComponent(emailSubj.trim())}` : '';
                return `mailto:${emailAddr.trim()}${sub}`;
            }
            case 'text':
            default:
                return textVal || 'SixSevenTools';
        }
    }, [qrMode, urlVal, textVal, wifiSsid, wifiPass, wifiEnc, waPhone, waMsg, emailAddr, emailSubj]);

    // Render crisp Canvas QR (with optional centered logo) + SVG string
    useEffect(() => {
        let cancelled = false;
        const level = logoUrl ? 'H' : ecLevel;

        QRCode.toString(qrPayload, {
            type: 'svg',
            errorCorrectionLevel: level,
            margin: 2,
            color: { dark: fgColor, light: bgColor },
        })
            .then((svg) => {
                if (!cancelled) setSvgString(svg);
            })
            .catch(() => {});

        const canvas = canvasRef.current;
        if (!canvas) return;
        canvas.width = qrSize;
        canvas.height = qrSize;

        QRCode.toCanvas(
            canvas,
            qrPayload,
            {
                width: qrSize,
                margin: 2,
                errorCorrectionLevel: level,
                color: { dark: fgColor, light: bgColor },
            },
            (err) => {
                if (err || cancelled || !logoUrl) return;
                const ctx = canvas.getContext('2d');
                const logoImg = new Image();
                logoImg.onload = () => {
                    if (cancelled) return;
                    const boxSize = Math.round(qrSize * 0.22);
                    const pad = Math.round(boxSize * 0.12);
                    const bx = Math.round((qrSize - boxSize) / 2);
                    const by = Math.round((qrSize - boxSize) / 2);

                    ctx.fillStyle = bgColor;
                    ctx.beginPath();
                    ctx.roundRect(bx - pad, by - pad, boxSize + pad * 2, boxSize + pad * 2, Math.round(boxSize * 0.18));
                    ctx.fill();

                    ctx.drawImage(logoImg, bx, by, boxSize, boxSize);
                };
                logoImg.src = logoUrl;
            }
        );

        return () => {
            cancelled = true;
        };
    }, [qrPayload, fgColor, bgColor, qrSize, ecLevel, logoUrl]);

    const handleDownloadPng = () => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        canvas.toBlob((blob) => {
            if (!blob) return;
            const url = URL.createObjectURL(blob);
            saveLocalUrlWithProgress({
                url,
                filename: `qr-${qrMode}-${qrSize}px.png`,
                size: blob.size,
            });
            setTimeout(() => URL.revokeObjectURL(url), 5000);
        }, 'image/png');
    };

    const handleDownloadSvg = () => {
        if (!svgString) return;
        const blob = new Blob([svgString], { type: 'image/svg+xml' });
        const url = URL.createObjectURL(blob);
        saveLocalUrlWithProgress({
            url,
            filename: `qr-${qrMode}-vector.svg`,
            size: blob.size,
        });
        setTimeout(() => URL.revokeObjectURL(url), 5000);
    };

    const handleShorten = async (e) => {
        e.preventDefault();
        if (!longUrl.trim()) return;
        setShortening(true);
        setShortErr('');
        try {
            const res = await fetch('/api/shorten', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ url: longUrl.trim() }),
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                throw new Error(data.error || 'Could not shorten URL.');
            }
            setShortHistory((prev) => [data, ...prev.slice(0, 9)]);
            setLongUrl('');
        } catch (err) {
            setShortErr(err.message);
        } finally {
            setShortening(false);
        }
    };

    const copyText = (txt) => {
        navigator.clipboard.writeText(txt);
        setCopiedUrl(txt);
        setTimeout(() => setCopiedUrl(''), 2000);
    };

    return (
        <div className="min-h-screen py-8 sm:py-12 px-4 sm:px-6" style={{ background: 'var(--bg-base)' }}>
            <div className="max-w-5xl mx-auto">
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
                        QR &amp; Shortlink <span className="gradient-text">Studio</span>
                    </h1>
                    <p className="text-sm sm:text-base text-zinc-600">
                        Generate custom vector SVG &amp; HD PNG QR codes with logo embeds, or shorten long links into clean shareable URLs.
                    </p>
                </div>

                {/* Switcher */}
                <div className="flex justify-center mb-8">
                    <div className="inline-flex p-1.5 rounded-2xl bg-white border border-zinc-200 shadow-xs gap-1">
                        <button
                            type="button"
                            onClick={() => setActiveSection('qr')}
                            className={`px-5 py-2 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
                                activeSection === 'qr' ? 'bg-zinc-950 text-white' : 'text-zinc-600 hover:text-zinc-950'
                            }`}
                        >
                            QR Code Generator
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveSection('shortlink')}
                            className={`px-5 py-2 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
                                activeSection === 'shortlink' ? 'bg-zinc-950 text-white' : 'text-zinc-600 hover:text-zinc-950'
                            }`}
                        >
                            URL Shortener
                        </button>
                    </div>
                </div>

                {activeSection === 'qr' ? (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                        {/* Left Controls */}
                        <div className="lg:col-span-7 bg-white rounded-2xl border border-zinc-200 p-5 sm:p-6 shadow-xs space-y-5">
                            {/* QR Content Type */}
                            <div className="flex flex-wrap gap-1.5">
                                {QR_MODES.map((m) => (
                                    <button
                                        key={m.id}
                                        type="button"
                                        onClick={() => setQrMode(m.id)}
                                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                                            qrMode === m.id
                                                ? 'bg-blue-600 text-white'
                                                : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200'
                                        }`}
                                    >
                                        {m.label}
                                    </button>
                                ))}
                            </div>

                            {/* Dynamic Fields */}
                            {qrMode === 'url' && (
                                <div>
                                    <label className="block text-xs font-bold text-zinc-700 mb-1.5">Destination URL</label>
                                    <input
                                        type="url"
                                        value={urlVal}
                                        onChange={(e) => setUrlVal(e.target.value)}
                                        placeholder="https://example.com"
                                        className="input-field"
                                    />
                                </div>
                            )}

                            {qrMode === 'wifi' && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-xs font-bold text-zinc-700 mb-1">Network Name (SSID)</label>
                                        <input
                                            type="text"
                                            value={wifiSsid}
                                            onChange={(e) => setWifiSsid(e.target.value)}
                                            placeholder="MyHomeWiFi"
                                            className="input-field py-2 text-sm"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-zinc-700 mb-1">Password</label>
                                        <input
                                            type="text"
                                            value={wifiPass}
                                            onChange={(e) => setWifiPass(e.target.value)}
                                            placeholder="••••••••"
                                            className="input-field py-2 text-sm"
                                        />
                                    </div>
                                    <div className="sm:col-span-2 flex gap-2">
                                        {['WPA', 'WEP', 'nopass'].map((enc) => (
                                            <button
                                                key={enc}
                                                type="button"
                                                onClick={() => setWifiEnc(enc)}
                                                className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                                                    wifiEnc === enc ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-zinc-200 text-zinc-600'
                                                }`}
                                            >
                                                {enc === 'nopass' ? 'Open (No Password)' : enc}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {qrMode === 'whatsapp' && (
                                <div className="space-y-3">
                                    <div>
                                        <label className="block text-xs font-bold text-zinc-700 mb-1">Phone Number (with country code)</label>
                                        <input
                                            type="text"
                                            value={waPhone}
                                            onChange={(e) => setWaPhone(e.target.value)}
                                            placeholder="e.g. 8801712345678"
                                            className="input-field py-2 text-sm"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-zinc-700 mb-1">Pre-filled Message (optional)</label>
                                        <input
                                            type="text"
                                            value={waMsg}
                                            onChange={(e) => setWaMsg(e.target.value)}
                                            placeholder="Hi! I scanned your QR code."
                                            className="input-field py-2 text-sm"
                                        />
                                    </div>
                                </div>
                            )}

                            {qrMode === 'email' && (
                                <div className="space-y-3">
                                    <input
                                        type="email"
                                        value={emailAddr}
                                        onChange={(e) => setEmailAddr(e.target.value)}
                                        placeholder="hello@example.com"
                                        className="input-field py-2 text-sm"
                                    />
                                    <input
                                        type="text"
                                        value={emailSubj}
                                        onChange={(e) => setEmailSubj(e.target.value)}
                                        placeholder="Subject (optional)"
                                        className="input-field py-2 text-sm"
                                    />
                                </div>
                            )}

                            {qrMode === 'text' && (
                                <textarea
                                    rows={3}
                                    value={textVal}
                                    onChange={(e) => setTextVal(e.target.value)}
                                    placeholder="Any text, coupon code, or note…"
                                    className="input-field text-sm"
                                />
                            )}

                            {/* Styling & Logo */}
                            <div className="pt-4 border-t border-zinc-100 grid grid-cols-2 sm:grid-cols-3 gap-4">
                                <div>
                                    <label className="block text-xs font-bold text-zinc-600 mb-1.5">QR Color</label>
                                    <div className="flex items-center gap-2">
                                        <input
                                            type="color"
                                            value={fgColor}
                                            onChange={(e) => setFgColor(e.target.value)}
                                            className="w-9 h-9 rounded-lg border border-zinc-300 cursor-pointer"
                                        />
                                        <span className="font-mono-code text-xs text-zinc-500">{fgColor}</span>
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-zinc-600 mb-1.5">Background</label>
                                    <div className="flex items-center gap-2">
                                        <input
                                            type="color"
                                            value={bgColor}
                                            onChange={(e) => setBgColor(e.target.value)}
                                            className="w-9 h-9 rounded-lg border border-zinc-300 cursor-pointer"
                                        />
                                        <span className="font-mono-code text-xs text-zinc-500">{bgColor}</span>
                                    </div>
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-zinc-600 mb-1.5">Resolution</label>
                                    <select
                                        value={qrSize}
                                        onChange={(e) => setQrSize(Number(e.target.value))}
                                        className="input-field py-2 text-xs font-bold"
                                    >
                                        <option value={512}>512 × 512 px</option>
                                        <option value={1024}>1024 × 1024 px</option>
                                        <option value={2048}>2048 × 2048 px</option>
                                    </select>
                                </div>
                            </div>

                            {/* Optional Center Logo Upload */}
                            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-zinc-50 border border-zinc-200">
                                <div>
                                    <p className="text-xs font-bold text-zinc-900">Center Logo Embed (optional)</p>
                                    <p className="text-[11px] text-zinc-500">Uses High (30%) error correction so phones still scan fast</p>
                                </div>
                                <div className="flex items-center gap-2">
                                    <label className="px-3 py-1.5 rounded-lg bg-white border border-zinc-300 hover:border-blue-500 text-xs font-bold text-zinc-700 cursor-pointer">
                                        {logoUrl ? 'Change Logo' : 'Upload Logo'}
                                        <input
                                            type="file"
                                            accept="image/*"
                                            className="hidden"
                                            onChange={(e) => {
                                                const f = e.target.files?.[0];
                                                if (f) setLogoUrl(URL.createObjectURL(f));
                                            }}
                                        />
                                    </label>
                                    {logoUrl && (
                                        <button
                                            type="button"
                                            onClick={() => setLogoUrl(null)}
                                            className="px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-600 text-xs font-bold cursor-pointer"
                                        >
                                            Remove
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Right Live QR Preview & Export */}
                        <div className="lg:col-span-5 bg-white rounded-2xl border border-zinc-200 p-6 shadow-xs text-center space-y-5 lg:sticky lg:top-24">
                            <div className="inline-block p-4 rounded-2xl border border-zinc-200 bg-zinc-50 shadow-inner">
                                <canvas
                                    ref={canvasRef}
                                    className="w-[240px] h-[240px] sm:w-[260px] sm:h-[260px] rounded-lg block"
                                />
                            </div>

                            <div className="grid grid-cols-2 gap-2.5">
                                <button
                                    type="button"
                                    onClick={handleDownloadPng}
                                    className="btn-primary justify-center py-2.5 text-xs"
                                >
                                    Download PNG ({qrSize}px)
                                </button>
                                <button
                                    type="button"
                                    onClick={handleDownloadSvg}
                                    className="btn-dark justify-center py-2.5 text-xs"
                                >
                                    Download Vector SVG
                                </button>
                            </div>
                        </div>
                    </div>
                ) : (
                    /* ─── URL SHORTENER SECTION ───────────────────────────────────── */
                    <div className="max-w-2xl mx-auto tool-card space-y-5">
                        {shortErr && (
                            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                                {shortErr}
                            </div>
                        )}

                        <form onSubmit={handleShorten} className="flex flex-col sm:flex-row gap-2.5">
                            <input
                                type="text"
                                value={longUrl}
                                onChange={(e) => setLongUrl(e.target.value)}
                                placeholder="Paste any long URL (https://example.com/very/long/link)…"
                                className="input-field flex-1"
                            />
                            <button
                                type="submit"
                                disabled={shortening || !longUrl.trim()}
                                className="btn-primary px-6 py-3 justify-center whitespace-nowrap disabled:opacity-50"
                            >
                                {shortening ? (
                                    <>
                                        <LoadingSpinner size="sm" />
                                        <span>Shortening…</span>
                                    </>
                                ) : (
                                    'Shorten Link'
                                )}
                            </button>
                        </form>

                        {shortHistory.length > 0 && (
                            <div className="space-y-2.5 pt-2">
                                {shortHistory.map((item, idx) => (
                                    <div
                                        key={`${item.shortUrl}_${idx}`}
                                        className="p-4 rounded-xl bg-zinc-50 border border-zinc-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                                    >
                                        <div className="min-w-0">
                                            <a
                                                href={item.shortUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="text-sm font-extrabold text-blue-600 hover:underline break-all"
                                            >
                                                {item.shortUrl}
                                            </a>
                                            <p className="text-xs text-zinc-400 truncate mt-0.5">{item.originalUrl}</p>
                                        </div>
                                        <div className="flex items-center gap-2 flex-shrink-0">
                                            <button
                                                type="button"
                                                onClick={() => copyText(item.shortUrl)}
                                                className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                                                    copiedUrl === item.shortUrl
                                                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                                        : 'bg-white border-zinc-300 text-zinc-700'
                                                }`}
                                            >
                                                {copiedUrl === item.shortUrl ? 'Copied!' : 'Copy'}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setQrMode('url');
                                                    setUrlVal(item.shortUrl);
                                                    setActiveSection('qr');
                                                }}
                                                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-zinc-950 text-white cursor-pointer"
                                            >
                                                Make QR →
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}
