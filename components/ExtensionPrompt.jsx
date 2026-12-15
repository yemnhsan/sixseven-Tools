'use client';

import { useState, useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { downloadFileWithProgress } from '@/lib/client-download';

/**
 * Smart Browser Extension Prompt + Install Modal
 * - Never pops up instantly on arrival!
 * - Detects genuine browsing (scroll depth >= 220px OR navigating to a 2nd page + >= 10s on site).
 * - Also listens for custom event "s7-open-extension-modal" triggered by the Footer "Add as Extension" button!
 */
export default function ExtensionPrompt() {
    const pathname = usePathname();
    const [showBanner, setShowBanner] = useState(false);
    const [showModal, setShowModal] = useState(false);
    const [downloading, setDownloading] = useState(false);
    const [downloaded, setDownloaded] = useState(false);

    const visitedPagesRef = useRef(new Set());
    const hasScrolledRef = useRef(false);
    const readyTimeRef = useRef(false);

    // Listen for manual Footer "Add as Extension" button click
    useEffect(() => {
        const onOpen = () => {
            setShowBanner(false);
            setShowModal(true);
        };
        window.addEventListener('s7-open-extension-modal', onOpen);
        return () => window.removeEventListener('s7-open-extension-modal', onOpen);
    }, []);

    // Track browsing engagement before showing the soft non-blocking prompt
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const dismissed = localStorage.getItem('s7_ext_dismissed_v1');
        if (dismissed) return;

        visitedPagesRef.current.add(pathname);

        const maybeShow = () => {
            if (localStorage.getItem('s7_ext_dismissed_v1')) return;
            const engaged = hasScrolledRef.current || visitedPagesRef.current.size >= 2;
            if (readyTimeRef.current && engaged) {
                setShowBanner(true);
            }
        };

        const onScroll = () => {
            if (window.scrollY > 220) {
                hasScrolledRef.current = true;
                maybeShow();
            }
        };

        const timer = setTimeout(() => {
            readyTimeRef.current = true;
            maybeShow();
        }, 10000); // Wait at least 10 seconds of real browsing — never instant!

        window.addEventListener('scroll', onScroll, { passive: true });
        return () => {
            clearTimeout(timer);
            window.removeEventListener('scroll', onScroll);
        };
    }, [pathname]);

    const dismissBanner = () => {
        setShowBanner(false);
        try {
            localStorage.setItem('s7_ext_dismissed_v1', '1');
        } catch (_) {}
    };

    const handleDownloadExtension = async () => {
        if (downloading) return;
        setDownloading(true);
        try {
            await downloadFileWithProgress({
                url: '/api/extension-download',
                filename: 'sixseven-tools-extension.zip',
            });
            setDownloaded(true);
            try {
                localStorage.setItem('s7_ext_dismissed_v1', '1');
            } catch (_) {}
        } catch (_) {} finally {
            setDownloading(false);
        }
    };

    return (
        <>
            {/* Soft Browsing-Detected Extension Popup (Bottom-Left) */}
            {showBanner && !showModal && (
                <div
                    role="dialog"
                    aria-label="Add SixSeven Tools as Extension"
                    className="fixed bottom-5 left-5 z-[9990] w-[330px] max-w-[calc(100vw-2.5rem)] rounded-2xl bg-white border border-zinc-200 p-4 shadow-2xl"
                    style={{ boxShadow: '0 20px 50px -12px rgba(9, 9, 11, 0.22)' }}
                >
                    <div className="flex items-start justify-between gap-2 mb-2">
                        <div className="flex items-center gap-2">
                            <span className="w-8 h-8 rounded-xl bg-blue-50 border border-blue-200 text-blue-600 flex items-center justify-center flex-shrink-0">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M19.439 7.85c-.049.322.059.648.289.878l1.568 1.568c.47.47.706 1.087.706 1.704s-.235 1.233-.706 1.704l-1.611 1.611a.98.98 0 0 1-.837.276c-.47-.07-.802-.48-.968-.925a2.501 2.501 0 1 0-3.214 3.214c.446.166.855.497.925.968a.979.979 0 0 1-.276.837l-1.61 1.61a2.404 2.404 0 0 1-1.705.707 2.402 2.402 0 0 1-1.704-.706l-1.568-1.568a1.026 1.026 0 0 0-.877-.29c-.493.074-.84.504-1.02.968a2.5 2.5 0 1 1-3.237-3.237c.464-.18.894-.527.967-1.02a1.026 1.026 0 0 0-.289-.877l-1.568-1.568A2.402 2.402 0 0 1 1.998 12c0-.617.236-1.234.706-1.704L4.23 8.77c.24-.24.581-.353.917-.303.515.077.877.528 1.073 1.01a2.5 2.5 0 1 0 3.259-3.259c-.482-.196-.933-.558-1.01-1.073-.05-.336.062-.676.303-.917l1.525-1.525A2.402 2.402 0 0 1 12 2c.617 0 1.234.236 1.704.706l1.568 1.568c.23.23.556.338.877.29.493-.074.84-.504 1.02-.968a2.5 2.5 0 1 1 3.237 3.237c-.464.18-.894.527-.967 1.02Z" />
                                </svg>
                            </span>
                            <div>
                                <p className="text-xs font-extrabold text-zinc-950 leading-tight">
                                    Add SixSeven Tools Extension
                                </p>
                                <p className="text-[11px] text-zinc-500">
                                    1-click toolbar access to all tools
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={dismissBanner}
                            className="text-zinc-400 hover:text-zinc-700 text-xs font-bold px-1.5 py-0.5 cursor-pointer"
                            aria-label="Dismiss"
                        >
                            ✕
                        </button>
                    </div>

                    <p className="text-xs text-zinc-600 leading-relaxed mb-3">
                        Launch Photo Resizer, PDF Studio, Video Downloader &amp; more directly from your Chrome, Edge, or Brave toolbar.
                    </p>

                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => {
                                setShowBanner(false);
                                setShowModal(true);
                            }}
                            className="btn-primary flex-1 justify-center py-2 text-xs"
                        >
                            Add as Extension
                        </button>
                        <button
                            type="button"
                            onClick={dismissBanner}
                            className="px-3 py-2 rounded-xl border border-zinc-200 text-xs font-semibold text-zinc-500 hover:text-zinc-800 cursor-pointer"
                        >
                            Later
                        </button>
                    </div>
                </div>
            )}

            {/* Install Extension Modal */}
            {showModal && (
                <div
                    onClick={() => setShowModal(false)}
                    className="fixed inset-0 z-[9992] bg-zinc-950/55 backdrop-blur-sm flex items-center justify-center p-4"
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        className="bg-white border border-zinc-200 rounded-2xl p-6 max-w-md w-full relative shadow-2xl space-y-4"
                    >
                        <button
                            type="button"
                            onClick={() => setShowModal(false)}
                            className="absolute top-4 right-4 w-8 h-8 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-600 font-bold flex items-center justify-center cursor-pointer"
                            aria-label="Close"
                        >
                            ✕
                        </button>

                        <div>
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 border border-blue-200 text-blue-700 text-[11px] font-bold mb-2">
                                Chrome · Edge · Brave · Opera
                            </span>
                            <h3 className="font-display text-xl font-bold text-zinc-950">
                                Add SixSeven Tools as an Extension
                            </h3>
                            <p className="text-xs text-zinc-500 mt-1">
                                Pin all 13+ utilities right inside your browser toolbar with instant search.
                            </p>
                        </div>

                        <button
                            type="button"
                            disabled={downloading}
                            onClick={handleDownloadExtension}
                            className="btn-primary w-full justify-center py-3 text-sm"
                        >
                            {downloading
                                ? 'Packaging Extension…'
                                : downloaded
                                ? '✓ Extension Downloaded — Download Again'
                                : 'Download Browser Extension (.zip)'}
                        </button>

                        <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200 space-y-2 text-xs text-zinc-600">
                            <p className="font-bold text-zinc-900">Quick 15-second install:</p>
                            <ol className="list-decimal pl-4 space-y-1">
                                <li>Unzip <code className="font-mono-code bg-white px-1 rounded border">sixseven-tools-extension.zip</code>.</li>
                                <li>Open <code className="font-mono-code bg-white px-1 rounded border">chrome://extensions</code> (or <code className="font-mono-code bg-white px-1 rounded border">edge://extensions</code>).</li>
                                <li>Enable <strong>Developer mode</strong> (top-right toggle).</li>
                                <li>Click <strong>Load unpacked</strong> and pick the unzipped folder.</li>
                            </ol>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
