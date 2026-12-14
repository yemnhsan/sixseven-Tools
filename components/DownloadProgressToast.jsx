'use client';

import { useEffect, useState } from 'react';
import { formatBytesCompact, formatEta } from '@/lib/client-download';

/**
 * Global Floating Download Progress Card
 * Shows live percentage (0%–100%), downloaded MB / total MB, speed, and time left
 * whenever ANY file is being downloaded anywhere on SixSevenTools.
 */
export default function DownloadProgressToast() {
    const [items, setItems] = useState([]);

    useEffect(() => {
        const handler = (e) => {
            const detail = e.detail;
            if (!detail?.id) return;

            setItems((prev) => {
                const idx = prev.findIndex((it) => it.id === detail.id);
                if (idx === -1) {
                    return [...prev.slice(-2), detail];
                }
                const next = [...prev];
                next[idx] = { ...next[idx], ...detail };
                return next;
            });

            if (detail.status === 'done' || detail.status === 'error') {
                setTimeout(() => {
                    setItems((prev) => prev.filter((it) => it.id !== detail.id));
                }, 4800);
            }
        };

        window.addEventListener('s7-download-progress', handler);
        return () => window.removeEventListener('s7-download-progress', handler);
    }, []);

    if (items.length === 0) return null;

    return (
        <div
            className="fixed bottom-5 right-5 z-[9995] flex flex-col gap-2.5 w-[320px] max-w-[calc(100vw-2.5rem)]"
            role="region"
            aria-label="Active downloads"
        >
            {items.map((item) => {
                const isDone = item.status === 'done';
                const isError = item.status === 'error';

                return (
                    <div
                        key={item.id}
                        className="rounded-2xl p-3.5 bg-zinc-950/95 text-white border border-white/12 shadow-2xl backdrop-blur-md"
                    >
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                            <span className="text-xs font-bold truncate flex-1 text-zinc-100">
                                {item.filename || 'Downloading…'}
                            </span>
                            <span
                                className={`font-mono-code text-xs font-extrabold flex-shrink-0 ${
                                    isDone
                                        ? 'text-emerald-400'
                                        : isError
                                        ? 'text-rose-400'
                                        : 'text-blue-400'
                                }`}
                            >
                                {isError ? 'Error' : `${item.percent ?? 0}%`}
                            </span>
                        </div>

                        {/* Progress Bar */}
                        <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden mb-2">
                            <div
                                className="h-full rounded-full transition-all duration-150 ease-out"
                                style={{
                                    width: `${isError ? 100 : Math.max(3, item.percent || 0)}%`,
                                    background: isError
                                        ? '#f43f5e'
                                        : isDone
                                        ? '#10b981'
                                        : 'linear-gradient(90deg, #3b82f6 0%, #10b981 100%)',
                                }}
                            />
                        </div>

                        {/* Size, Speed & ETA Metadata */}
                        <div className="flex items-center justify-between text-[11px] font-mono-code text-zinc-400 gap-2">
                            <span className="truncate">
                                {isError
                                    ? item.error
                                    : isDone
                                    ? `✓ ${formatBytesCompact(item.total)} in ${item.elapsedSec}s`
                                    : item.total > 0
                                    ? `${formatBytesCompact(item.loaded)} / ${formatBytesCompact(item.total)}`
                                    : item.loaded > 0
                                    ? `${formatBytesCompact(item.loaded)} downloaded`
                                    : item.phase || 'Preparing…'}
                            </span>

                            {!isDone && !isError && (
                                <span className="flex-shrink-0 text-zinc-300">
                                    {item.etaSeconds !== null && item.etaSeconds !== undefined
                                        ? formatEta(item.etaSeconds)
                                        : item.speedBps > 0
                                        ? `${formatBytesCompact(item.speedBps)}/s`
                                        : ''}
                                </span>
                            )}
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
