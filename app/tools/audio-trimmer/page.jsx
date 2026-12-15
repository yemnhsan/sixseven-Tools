'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import Link from 'next/link';
import LoadingSpinner from '@/components/LoadingSpinner';
import { saveLocalUrlWithProgress, formatBytesCompact } from '@/lib/client-download';

function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00.0';
    const m = Math.floor(sec / 60);
    const s = (sec % 60).toFixed(1).padStart(4, '0');
    return `${m}:${s}`;
}

/**
 * Process trimmed slice of an AudioBuffer with stem mode, gain, peak normalize, and fades.
 */
function buildProcessedBuffer(audioCtx, srcBuffer, opts) {
    const { startSec, endSec, stemMode, gainPct, normalize, fadeInSec, fadeOutSec, speed } = opts;
    const sr = srcBuffer.sampleRate;
    const startSample = Math.max(0, Math.floor(startSec * sr));
    const endSample = Math.min(srcBuffer.length, Math.ceil(endSec * sr));
    const srcLen = Math.max(1, endSample - startSample);

    // Resample linearly if playback speed !== 1.0
    const outLen = Math.max(1, Math.floor(srcLen / speed));
    const numChannels = srcBuffer.numberOfChannels >= 2 ? 2 : 1;
    const outBuf = audioCtx.createBuffer(numChannels, outLen, sr);

    const srcL = srcBuffer.getChannelData(0);
    const srcR = numChannels === 2 ? srcBuffer.getChannelData(1) : srcL;

    const outL = outBuf.getChannelData(0);
    const outR = numChannels === 2 ? outBuf.getChannelData(1) : null;

    let maxPeak = 0;

    for (let i = 0; i < outLen; i++) {
        const pos = startSample + i * speed;
        const idx0 = Math.min(srcBuffer.length - 1, Math.floor(pos));
        const idx1 = Math.min(srcBuffer.length - 1, idx0 + 1);
        const frac = pos - idx0;

        const lSample = srcL[idx0] * (1 - frac) + srcL[idx1] * frac;
        const rSample = srcR[idx0] * (1 - frac) + srcR[idx1] * frac;

        let l = lSample;
        let r = rSample;

        if (numChannels === 2) {
            if (stemMode === 'instrumental') {
                // Phase-cancel centered vocals (L - R)
                const diff = (lSample - rSample) * 0.85;
                l = diff;
                r = -diff;
            } else if (stemMode === 'vocals') {
                // Isolate centered Mid channel (L + R) / 2
                const mid = (lSample + rSample) * 0.5;
                l = mid;
                r = mid;
            }
        }

        outL[i] = l;
        if (outR) outR[i] = r;

        const aL = Math.abs(l);
        const aR = Math.abs(r);
        if (aL > maxPeak) maxPeak = aL;
        if (aR > maxPeak) maxPeak = aR;
    }

    // Peak normalize to -0.5 dB (~0.944) if enabled, then apply manual gain
    const normFactor = normalize && maxPeak > 0.0001 ? 0.944 / maxPeak : 1;
    const totalGain = normFactor * (gainPct / 100);

    const fadeInSamples = Math.min(Math.floor(outLen * 0.45), Math.floor(fadeInSec * sr));
    const fadeOutSamples = Math.min(Math.floor(outLen * 0.45), Math.floor(fadeOutSec * sr));

    for (let i = 0; i < outLen; i++) {
        let env = 1;
        if (fadeInSamples > 0 && i < fadeInSamples) {
            env *= i / fadeInSamples;
        }
        if (fadeOutSamples > 0 && i >= outLen - fadeOutSamples) {
            env *= (outLen - 1 - i) / fadeOutSamples;
        }
        const mult = totalGain * env;
        outL[i] = Math.max(-1, Math.min(1, outL[i] * mult));
        if (outR) outR[i] = Math.max(-1, Math.min(1, outR[i] * mult));
    }

    return outBuf;
}

/**
 * Encode AudioBuffer into standard 16-bit PCM WAV Blob
 */
function encodeWavBlob(audioBuffer) {
    const numChannels = audioBuffer.numberOfChannels;
    const sampleRate = audioBuffer.sampleRate;
    const length = audioBuffer.length;
    const bytesPerSample = 2;
    const blockAlign = numChannels * bytesPerSample;
    const dataSize = length * blockAlign;
    const buffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buffer);

    const writeStr = (offset, str) => {
        for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
    };

    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * blockAlign, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, dataSize, true);

    const channels = [];
    for (let c = 0; c < numChannels; c++) channels.push(audioBuffer.getChannelData(c));

    let offset = 44;
    for (let i = 0; i < length; i++) {
        for (let c = 0; c < numChannels; c++) {
            const s = Math.max(-1, Math.min(1, channels[c][i]));
            view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
            offset += 2;
        }
    }

    return new Blob([buffer], { type: 'audio/wav' });
}

export default function AudioTrimmerPage() {
    const fileInputRef = useRef(null);
    const waveCanvasRef = useRef(null);
    const audioCtxRef = useRef(null);
    const sourceNodeRef = useRef(null);
    const rafRef = useRef(null);

    const [fileName, setFileName] = useState('');
    const [audioBuffer, setAudioBuffer] = useState(null);
    const [decoding, setDecoding] = useState(false);
    const [exporting, setExporting] = useState(false);
    const [error, setError] = useState('');

    // Trim & Studio controls
    const [startSec, setStartSec] = useState(0);
    const [endSec, setEndSec] = useState(10);
    const [stemMode, setStemMode] = useState('full'); // 'full' | 'instrumental' | 'vocals'
    const [normalize, setNormalize] = useState(true);
    const [gainPct, setGainPct] = useState(100);
    const [fadeInSec, setFadeInSec] = useState(0);
    const [fadeOutSec, setFadeOutSec] = useState(0);
    const [speed, setSpeed] = useState(1);

    // Playback state
    const [isPlaying, setIsPlaying] = useState(false);
    const [playheadSec, setPlayheadSec] = useState(0);

    const getAudioCtx = () => {
        if (!audioCtxRef.current) {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            audioCtxRef.current = new Ctx();
        }
        return audioCtxRef.current;
    };

    const stopPlayback = useCallback(() => {
        if (sourceNodeRef.current) {
            try {
                sourceNodeRef.current.stop();
                sourceNodeRef.current.disconnect();
            } catch (_) {}
            sourceNodeRef.current = null;
        }
        cancelAnimationFrame(rafRef.current);
        setIsPlaying(false);
    }, []);

    useEffect(() => () => stopPlayback(), [stopPlayback]);

    const loadAudioFile = async (file) => {
        if (!file) return;
        stopPlayback();
        setDecoding(true);
        setError('');
        try {
            const ctx = getAudioCtx();
            const arr = await file.arrayBuffer();
            const decoded = await ctx.decodeAudioData(arr);
            setFileName(file.name);
            setAudioBuffer(decoded);
            setStartSec(0);
            setEndSec(Number(decoded.duration.toFixed(1)));
            setPlayheadSec(0);
        } catch {
            setError('Could not decode this file. Try MP3, WAV, M4A, OGG, or MP4.');
        } finally {
            setDecoding(false);
        }
    };

    // Draw high-DPI waveform with trim selection & live playhead
    useEffect(() => {
        const canvas = waveCanvasRef.current;
        if (!canvas || !audioBuffer) return;

        const dpr = window.devicePixelRatio || 1;
        const cssW = canvas.clientWidth || 720;
        const cssH = 140;
        canvas.width = cssW * dpr;
        canvas.height = cssH * dpr;

        const ctx = canvas.getContext('2d');
        ctx.scale(dpr, dpr);

        ctx.fillStyle = '#09090b';
        ctx.fillRect(0, 0, cssW, cssH);

        const duration = audioBuffer.duration || 1;
        const xStart = (startSec / duration) * cssW;
        const xEnd = (endSec / duration) * cssW;

        // Highlight selected trim region
        ctx.fillStyle = 'rgba(37, 99, 235, 0.22)';
        ctx.fillRect(xStart, 0, Math.max(2, xEnd - xStart), cssH);

        // Draw waveform bars
        const data = audioBuffer.getChannelData(0);
        const bars = Math.min(260, Math.floor(cssW / 3));
        const step = Math.floor(data.length / bars);
        const barW = cssW / bars;

        for (let i = 0; i < bars; i++) {
            let max = 0;
            const base = i * step;
            for (let j = 0; j < step; j += Math.max(1, Math.floor(step / 32))) {
                const v = Math.abs(data[base + j] || 0);
                if (v > max) max = v;
            }
            const x = i * barW;
            const h = Math.max(3, max * (cssH * 0.84));
            const inRegion = x >= xStart && x <= xEnd;
            ctx.fillStyle = inRegion ? '#60a5fa' : '#3f3f46';
            ctx.fillRect(x, (cssH - h) / 2, Math.max(1.5, barW - 1.2), h);
        }

        // Trim boundary handles
        ctx.fillStyle = '#10b981';
        ctx.fillRect(xStart, 0, 2.5, cssH);
        ctx.fillStyle = '#f43f5e';
        ctx.fillRect(Math.max(0, xEnd - 2.5), 0, 2.5, cssH);

        // Live Playhead
        if (isPlaying) {
            const px = (playheadSec / duration) * cssW;
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(px, 0, 2, cssH);
        }
    }, [audioBuffer, startSec, endSec, isPlaying, playheadSec]);

    const handlePlaySelection = () => {
        if (!audioBuffer) return;
        if (isPlaying) {
            stopPlayback();
            return;
        }

        const ctx = getAudioCtx();
        if (ctx.state === 'suspended') ctx.resume();

        const processed = buildProcessedBuffer(ctx, audioBuffer, {
            startSec,
            endSec,
            stemMode,
            gainPct,
            normalize,
            fadeInSec,
            fadeOutSec,
            speed,
        });

        const node = ctx.createBufferSource();
        node.buffer = processed;
        node.connect(ctx.destination);

        const startedAt = ctx.currentTime;
        const playDur = processed.duration;

        node.onended = () => {
            setIsPlaying(false);
            cancelAnimationFrame(rafRef.current);
        };

        sourceNodeRef.current = node;
        node.start(0);
        setIsPlaying(true);

        const tick = () => {
            const elapsed = ctx.currentTime - startedAt;
            if (elapsed <= playDur) {
                setPlayheadSec(startSec + elapsed * speed);
                rafRef.current = requestAnimationFrame(tick);
            }
        };
        rafRef.current = requestAnimationFrame(tick);
    };

    const handleExportWav = () => {
        if (!audioBuffer) return;
        setExporting(true);
        setTimeout(() => {
            try {
                const ctx = getAudioCtx();
                const processed = buildProcessedBuffer(ctx, audioBuffer, {
                    startSec,
                    endSec,
                    stemMode,
                    gainPct,
                    normalize,
                    fadeInSec,
                    fadeOutSec,
                    speed,
                });
                const wavBlob = encodeWavBlob(processed);
                const url = URL.createObjectURL(wavBlob);
                const base = (fileName || 'audio').replace(/\.[^.]+$/, '');
                const suffix = stemMode === 'full' ? 'trimmed' : stemMode;
                saveLocalUrlWithProgress({
                    url,
                    filename: `${base}-${suffix}.wav`,
                    size: wavBlob.size,
                });
                setTimeout(() => URL.revokeObjectURL(url), 8000);
            } finally {
                setExporting(false);
            }
        }, 120);
    };

    const totalDur = audioBuffer?.duration || 0;
    const clipDur = Math.max(0, (endSec - startSec) / speed);

    return (
        <div
            className="min-h-screen py-8 sm:py-12 px-4 sm:px-6"
            style={{ background: 'var(--bg-base)' }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer?.files?.[0];
                if (f) loadAudioFile(f);
            }}
        >
            <div className="max-w-4xl mx-auto">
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
                        Audio &amp; Stem <span className="gradient-text">Trimmer</span>
                    </h1>
                    <p className="text-sm sm:text-base text-zinc-600">
                        Trim audio or video clips with a live waveform, split vocals/instrumental stems, normalize loudness, add fades, and export clean WAV locally.
                    </p>
                </div>

                <input
                    ref={fileInputRef}
                    type="file"
                    accept="audio/*,video/mp4,video/webm"
                    className="hidden"
                    onChange={(e) => loadAudioFile(e.target.files?.[0])}
                />

                {error && (
                    <div className="mb-5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                        {error}
                    </div>
                )}

                {!audioBuffer ? (
                    <div
                        onClick={() => fileInputRef.current?.click()}
                        className="max-w-2xl mx-auto bg-white rounded-3xl border-2 border-dashed border-zinc-300 hover:border-blue-500 p-12 text-center cursor-pointer transition shadow-xs"
                    >
                        {decoding ? (
                            <div className="flex flex-col items-center gap-3 py-4">
                                <LoadingSpinner size="lg" />
                                <p className="text-sm font-bold text-zinc-700">Decoding audio waveform…</p>
                            </div>
                        ) : (
                            <>
                                <div className="w-14 h-14 rounded-2xl bg-violet-50 border border-violet-200 text-violet-600 flex items-center justify-center mx-auto mb-4">
                                    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <path d="M9 18V5l12-2v13" />
                                        <circle cx="6" cy="18" r="3" />
                                        <circle cx="18" cy="16" r="3" />
                                    </svg>
                                </div>
                                <h2 className="font-display text-xl font-bold text-zinc-950 mb-1.5">
                                    Drop any Audio or MP4 Video File
                                </h2>
                                <p className="text-xs sm:text-sm text-zinc-500 mb-6">
                                    Supports MP3, WAV, M4A, OGG, FLAC, and MP4 audio extraction
                                </p>
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        fileInputRef.current?.click();
                                    }}
                                    className="btn-primary px-6 py-2.5"
                                >
                                    Choose Audio File
                                </button>
                            </>
                        )}
                    </div>
                ) : (
                    <div className="tool-card space-y-6">
                        {/* File Header */}
                        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-zinc-100">
                            <div className="min-w-0">
                                <h2 className="font-display font-bold text-base text-zinc-950 truncate">{fileName}</h2>
                                <p className="text-xs font-mono-code text-zinc-500">
                                    Total: {formatTime(totalDur)} · Selected Clip: {formatTime(clipDur)} · {audioBuffer.sampleRate} Hz ·{' '}
                                    {audioBuffer.numberOfChannels === 2 ? 'Stereo' : 'Mono'}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => {
                                    stopPlayback();
                                    setAudioBuffer(null);
                                }}
                                className="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-600 text-xs font-bold cursor-pointer"
                            >
                                Change File
                            </button>
                        </div>

                        {/* Waveform Canvas */}
                        <div className="rounded-2xl overflow-hidden border border-zinc-800 bg-zinc-950">
                            <canvas ref={waveCanvasRef} className="w-full h-[140px] block" />
                        </div>

                        {/* Start / End Trim Sliders */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="p-3.5 rounded-xl bg-zinc-50 border border-zinc-200">
                                <div className="flex justify-between text-xs font-bold text-emerald-700 mb-1.5">
                                    <span>Start Time</span>
                                    <span className="font-mono-code">{formatTime(startSec)}</span>
                                </div>
                                <input
                                    type="range"
                                    min="0"
                                    max={Math.max(0.1, endSec - 0.2)}
                                    step="0.1"
                                    value={startSec}
                                    onChange={(e) => {
                                        stopPlayback();
                                        setStartSec(Number(e.target.value));
                                    }}
                                    className="w-full accent-emerald-600"
                                />
                            </div>

                            <div className="p-3.5 rounded-xl bg-zinc-50 border border-zinc-200">
                                <div className="flex justify-between text-xs font-bold text-rose-700 mb-1.5">
                                    <span>End Time</span>
                                    <span className="font-mono-code">{formatTime(endSec)}</span>
                                </div>
                                <input
                                    type="range"
                                    min={Math.min(totalDur, startSec + 0.2)}
                                    max={totalDur}
                                    step="0.1"
                                    value={endSec}
                                    onChange={(e) => {
                                        stopPlayback();
                                        setEndSec(Number(e.target.value));
                                    }}
                                    className="w-full accent-rose-600"
                                />
                            </div>
                        </div>

                        {/* Stem Isolation Mode */}
                        <div>
                            <label className="block text-xs font-bold text-zinc-700 mb-2">
                                Stem Mode (Stereo Mid/Side Processing)
                            </label>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                {[
                                    { id: 'full', label: 'Full Mix', desc: 'Original stereo audio' },
                                    { id: 'instrumental', label: 'Instrumental / Karaoke', desc: 'Removes center vocals' },
                                    { id: 'vocals', label: 'Center / Vocals Focus', desc: 'Isolates mid-channel' },
                                ].map((m) => (
                                    <button
                                        key={m.id}
                                        type="button"
                                        onClick={() => {
                                            stopPlayback();
                                            setStemMode(m.id);
                                        }}
                                        className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                                            stemMode === m.id
                                                ? 'border-blue-600 bg-blue-50/70'
                                                : 'border-zinc-200 bg-white hover:border-zinc-300'
                                        }`}
                                    >
                                        <div className="text-xs font-bold text-zinc-950">{m.label}</div>
                                        <div className="text-[11px] text-zinc-500 mt-0.5">{m.desc}</div>
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Gain, Speed, Fades & Normalize */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 pt-2 border-t border-zinc-100">
                            <div>
                                <div className="flex justify-between text-xs font-bold text-zinc-700 mb-1">
                                    <span>Volume</span>
                                    <span>{gainPct}%</span>
                                </div>
                                <input
                                    type="range"
                                    min="25"
                                    max="200"
                                    value={gainPct}
                                    onChange={(e) => setGainPct(Number(e.target.value))}
                                    className="w-full accent-blue-600"
                                />
                            </div>

                            <div>
                                <div className="flex justify-between text-xs font-bold text-zinc-700 mb-1">
                                    <span>Speed</span>
                                    <span>{speed.toFixed(2)}x</span>
                                </div>
                                <input
                                    type="range"
                                    min="0.6"
                                    max="1.5"
                                    step="0.05"
                                    value={speed}
                                    onChange={(e) => {
                                        stopPlayback();
                                        setSpeed(Number(e.target.value));
                                    }}
                                    className="w-full accent-blue-600"
                                />
                            </div>

                            <div>
                                <div className="flex justify-between text-xs font-bold text-zinc-700 mb-1">
                                    <span>Fade In</span>
                                    <span>{fadeInSec}s</span>
                                </div>
                                <input
                                    type="range"
                                    min="0"
                                    max="5"
                                    step="0.5"
                                    value={fadeInSec}
                                    onChange={(e) => setFadeInSec(Number(e.target.value))}
                                    className="w-full accent-blue-600"
                                />
                            </div>

                            <div>
                                <div className="flex justify-between text-xs font-bold text-zinc-700 mb-1">
                                    <span>Fade Out</span>
                                    <span>{fadeOutSec}s</span>
                                </div>
                                <input
                                    type="range"
                                    min="0"
                                    max="5"
                                    step="0.5"
                                    value={fadeOutSec}
                                    onChange={(e) => setFadeOutSec(Number(e.target.value))}
                                    className="w-full accent-blue-600"
                                />
                            </div>
                        </div>

                        <label className="inline-flex items-center gap-2 text-xs font-bold text-zinc-700 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={normalize}
                                onChange={(e) => setNormalize(e.target.checked)}
                                className="w-4 h-4 accent-blue-600"
                            />
                            Auto-Normalize Loudness (Peak -0.5 dB, zero clipping)
                        </label>

                        {/* Action Buttons */}
                        <div className="flex flex-col sm:flex-row gap-3 pt-2">
                            <button
                                type="button"
                                onClick={handlePlaySelection}
                                className="flex-1 btn-dark justify-center py-3 text-sm"
                            >
                                {isPlaying ? '■ Stop Preview' : `▶ Preview Clip (${formatTime(clipDur)})`}
                            </button>
                            <button
                                type="button"
                                disabled={exporting}
                                onClick={handleExportWav}
                                className="flex-1 btn-primary justify-center py-3 text-sm"
                            >
                                {exporting ? <LoadingSpinner size="sm" /> : 'Download Processed WAV'}
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
