'use client';

import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { saveLocalUrlWithProgress, formatBytesCompact } from '@/lib/client-download';

function formatClock(sec) {
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
}

export default function ScreenRecorderPage() {
    const [mode, setMode] = useState('screen'); // 'screen' | 'audio'
    const [status, setStatus] = useState('idle'); // 'idle' | 'recording' | 'paused' | 'done'

    // Screen mode options
    const [includeSystemAudio, setIncludeSystemAudio] = useState(true);
    const [includeMic, setIncludeMic] = useState(false);
    const [fps, setFps] = useState(60);

    // Audio-only mode source
    const [audioSource, setAudioSource] = useState('system'); // 'system' | 'mic' | 'both'

    const [seconds, setSeconds] = useState(0);
    const [error, setError] = useState('');
    const [audioCaptured, setAudioCaptured] = useState(false);
    const [audioLevel, setAudioLevel] = useState(0);
    const [recording, setRecording] = useState(null); // { url, size, ext, isAudioOnly }

    const mediaRecorderRef = useRef(null);
    const streamsRef = useRef([]);
    const audioCtxRef = useRef(null);
    const chunksRef = useRef([]);
    const timerRef = useRef(null);
    const meterRafRef = useRef(null);

    const stopAllTracks = () => {
        cancelAnimationFrame(meterRafRef.current);
        clearInterval(timerRef.current);
        streamsRef.current.forEach((s) => s.getTracks().forEach((t) => t.stop()));
        streamsRef.current = [];
        if (audioCtxRef.current) {
            try {
                audioCtxRef.current.close();
            } catch (_) {}
            audioCtxRef.current = null;
        }
        setAudioLevel(0);
    };

    useEffect(() => () => stopAllTracks(), []);

    const startAudioMeter = (ctx, stream) => {
        try {
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 256;
            const src = ctx.createMediaStreamSource(stream);
            src.connect(analyser);
            const data = new Uint8Array(analyser.frequencyBinCount);
            const tick = () => {
                analyser.getByteFrequencyData(data);
                let sum = 0;
                for (let i = 0; i < data.length; i++) sum += data[i];
                const avg = sum / data.length;
                setAudioLevel(Math.min(100, Math.round((avg / 140) * 100)));
                meterRafRef.current = requestAnimationFrame(tick);
            };
            meterRafRef.current = requestAnimationFrame(tick);
        } catch (_) {}
    };

    const startRecording = async () => {
        setError('');
        setRecording(null);
        setAudioCaptured(false);

        const isAudioOnly = mode === 'audio';
        const wantSystem = isAudioOnly ? audioSource === 'system' || audioSource === 'both' : includeSystemAudio;
        const wantMic = isAudioOnly ? audioSource === 'mic' || audioSource === 'both' : includeMic;

        try {
            let displayStream = null;
            const audioTracks = [];
            const videoTracks = [];

            // 1. Capture screen / tab (with internal systemAudio: 'include'!)
            if (!isAudioOnly || wantSystem) {
                if (!navigator.mediaDevices?.getDisplayMedia) {
                    throw new Error('Screen/System audio capture requires Chrome, Edge, or Brave on desktop.');
                }

                displayStream = await navigator.mediaDevices.getDisplayMedia({
                    video: isAudioOnly
                        ? { width: 160, height: 90, frameRate: 5 }
                        : { frameRate: { ideal: fps, max: fps } },
                    audio: wantSystem
                        ? {
                              echoCancellation: false,
                              noiseSuppression: false,
                              autoGainControl: false,
                              suppressLocalAudioPlayback: false,
                          }
                        : false,
                    systemAudio: wantSystem ? 'include' : 'exclude',
                    surfaceSwitching: 'include',
                    selfBrowserSurface: 'include',
                });

                streamsRef.current.push(displayStream);

                if (!isAudioOnly) {
                    videoTracks.push(...displayStream.getVideoTracks());
                }

                const sysAudio = displayStream.getAudioTracks();
                if (sysAudio.length > 0) {
                    audioTracks.push(...sysAudio);
                } else if (isAudioOnly && audioSource === 'system') {
                    stopAllTracks();
                    setError(
                        'No internal system audio was shared! In the browser popup, choose "Entire Screen" or a "Browser Tab" and turn ON the "Share system audio" / "Share tab audio" toggle at the bottom.'
                    );
                    return;
                }
            }

            // 2. Capture microphone if requested
            if (wantMic) {
                try {
                    const micStream = await navigator.mediaDevices.getUserMedia({
                        audio: {
                            echoCancellation: true,
                            noiseSuppression: true,
                            autoGainControl: true,
                        },
                    });
                    streamsRef.current.push(micStream);
                    audioTracks.push(...micStream.getAudioTracks());
                } catch {
                    if (isAudioOnly && audioSource === 'mic') {
                        stopAllTracks();
                        setError('Microphone access was denied. Please allow microphone permissions and try again.');
                        return;
                    }
                    setError('Microphone permission denied — recording without microphone.');
                }
            }

            if (isAudioOnly && audioTracks.length === 0) {
                stopAllTracks();
                setError('No audio track selected. Please enable System Audio or Microphone.');
                return;
            }

            // 3. Build final output tracks (resuming AudioContext cleanly if mixing multiple audio tracks!)
            const finalTracks = [...videoTracks];
            const actx = new (window.AudioContext || window.webkitAudioContext)();
            audioCtxRef.current = actx;
            if (actx.state === 'suspended') {
                await actx.resume();
            }

            if (audioTracks.length > 1) {
                const dest = actx.createMediaStreamDestination();
                for (const track of audioTracks) {
                    const src = actx.createMediaStreamSource(new MediaStream([track]));
                    src.connect(dest);
                }
                finalTracks.push(...dest.stream.getAudioTracks());
                startAudioMeter(actx, dest.stream);
                setAudioCaptured(true);
            } else if (audioTracks.length === 1) {
                finalTracks.push(audioTracks[0]);
                startAudioMeter(actx, new MediaStream([audioTracks[0]]));
                setAudioCaptured(true);
            }

            const finalStream = new MediaStream(finalTracks);

            // Pick best supported MediaRecorder MIME
            const mimeCandidates = isAudioOnly
                ? ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg']
                : ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
            const chosenMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';

            const recorder = new MediaRecorder(
                finalStream,
                chosenMime
                    ? {
                          mimeType: chosenMime,
                          ...(isAudioOnly ? { audioBitsPerSecond: 192_000 } : { videoBitsPerSecond: 6_000_000, audioBitsPerSecond: 192_000 }),
                      }
                    : undefined
            );

            chunksRef.current = [];
            recorder.ondataavailable = (e) => {
                if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
            };

            recorder.onstop = () => {
                const mime = chosenMime || (isAudioOnly ? 'audio/webm' : 'video/webm');
                const blob = new Blob(chunksRef.current, { type: mime });
                const ext = mime.includes('mp4') ? (isAudioOnly ? 'm4a' : 'mp4') : mime.includes('ogg') ? 'ogg' : 'webm';
                const url = URL.createObjectURL(blob);
                setRecording({ url, size: blob.size, ext, isAudioOnly });
                setStatus('done');
                stopAllTracks();
            };

            // Auto-stop if user clicks Chrome's native "Stop sharing" button
            if (displayStream && displayStream.getVideoTracks()[0]) {
                displayStream.getVideoTracks()[0].onended = () => {
                    if (recorder.state !== 'inactive') recorder.stop();
                };
            }

            mediaRecorderRef.current = recorder;
            recorder.start(500);
            setSeconds(0);
            setStatus('recording');

            timerRef.current = setInterval(() => {
                setSeconds((s) => s + 1);
            }, 1000);
        } catch (err) {
            stopAllTracks();
            if (err?.name !== 'NotAllowedError') {
                setError(err?.message || 'Could not start recording.');
            }
        }
    };

    const togglePause = () => {
        const rec = mediaRecorderRef.current;
        if (!rec) return;
        if (rec.state === 'recording') {
            rec.pause();
            clearInterval(timerRef.current);
            setStatus('paused');
        } else if (rec.state === 'paused') {
            rec.resume();
            timerRef.current = setInterval(() => setSeconds((s) => s + 1), 1000);
            setStatus('recording');
        }
    };

    const stopRecording = () => {
        const rec = mediaRecorderRef.current;
        if (rec && rec.state !== 'inactive') {
            rec.stop();
        }
    };

    return (
        <div className="min-h-screen py-8 sm:py-12 px-4 sm:px-6" style={{ background: 'var(--bg-base)' }}>
            <div className="max-w-3xl mx-auto">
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
                        Screen &amp; Audio <span className="gradient-text">Recorder</span>
                    </h1>
                    <p className="text-sm sm:text-base text-zinc-600">
                        Record 60fps screen or tab videos with internal system audio, or switch to Audio Only mode to capture clean internal/mic audio.
                    </p>
                </div>

                {/* Mode Switcher: Screen + Audio vs Audio Only */}
                {(status === 'idle' || status === 'done') && (
                    <div className="flex justify-center mb-6">
                        <div className="inline-flex p-1.5 rounded-2xl bg-white border border-zinc-200 shadow-xs gap-1">
                            <button
                                type="button"
                                onClick={() => {
                                    setMode('screen');
                                    setError('');
                                }}
                                className={`px-5 py-2 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
                                    mode === 'screen' ? 'bg-zinc-950 text-white' : 'text-zinc-600 hover:text-zinc-950'
                                }`}
                            >
                                Screen + Audio
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setMode('audio');
                                    setError('');
                                }}
                                className={`px-5 py-2 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
                                    mode === 'audio' ? 'bg-zinc-950 text-white' : 'text-zinc-600 hover:text-zinc-950'
                                }`}
                            >
                                Audio Only
                            </button>
                        </div>
                    </div>
                )}

                <div className="tool-card space-y-6">
                    {error && (
                        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold leading-relaxed">
                            {error}
                        </div>
                    )}

                    {/* Active Recording Banner + Live Audio Level Meter */}
                    {(status === 'recording' || status === 'paused') && (
                        <div className="p-5 rounded-2xl bg-zinc-950 text-white space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-4">
                                <div className="flex items-center gap-3">
                                    <span
                                        className={`w-3 h-3 rounded-full ${
                                            status === 'recording' ? 'bg-rose-500 animate-pulse' : 'bg-amber-400'
                                        }`}
                                    />
                                    <div>
                                        <p className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                                            {status === 'recording'
                                                ? mode === 'audio'
                                                    ? 'Recording Audio Only'
                                                    : 'Recording Screen Live'
                                                : 'Paused'}
                                        </p>
                                        <p className="font-mono-code text-2xl font-extrabold">{formatClock(seconds)}</p>
                                    </div>
                                </div>

                                <div className="flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={togglePause}
                                        className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold cursor-pointer"
                                    >
                                        {status === 'recording' ? 'Pause' : 'Resume'}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={stopRecording}
                                        className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-bold cursor-pointer"
                                    >
                                        ■ Stop &amp; Save
                                    </button>
                                </div>
                            </div>

                            {/* Live Audio Capture Status & Level Meter */}
                            <div className="pt-3 border-t border-white/10 space-y-2">
                                <div className="flex items-center justify-between text-xs">
                                    <span className={audioCaptured ? 'text-emerald-400 font-bold' : 'text-amber-300 font-bold'}>
                                        {audioCaptured
                                            ? '🔊 Audio Signal Active'
                                            : '🔇 Video Only (No system audio checkbox was checked in browser picker)'}
                                    </span>
                                    {audioCaptured && <span className="font-mono-code text-zinc-400">Level: {audioLevel}%</span>}
                                </div>
                                {audioCaptured && (
                                    <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                                        <div
                                            className="h-full rounded-full transition-all duration-75"
                                            style={{
                                                width: `${Math.max(4, audioLevel)}%`,
                                                background: 'linear-gradient(90deg, #10b981 0%, #3b82f6 100%)',
                                            }}
                                        />
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {/* Controls when idle or done */}
                    {(status === 'idle' || status === 'done') && (
                        <>
                            {mode === 'screen' ? (
                                <div className="space-y-4">
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                        <label className="p-3.5 rounded-xl border border-zinc-200 bg-zinc-50 flex items-center gap-2.5 cursor-pointer text-xs font-bold text-zinc-800">
                                            <input
                                                type="checkbox"
                                                checked={includeSystemAudio}
                                                onChange={(e) => setIncludeSystemAudio(e.target.checked)}
                                                className="w-4 h-4 accent-blue-600"
                                            />
                                            Internal System / Tab Audio
                                        </label>

                                        <label className="p-3.5 rounded-xl border border-zinc-200 bg-zinc-50 flex items-center gap-2.5 cursor-pointer text-xs font-bold text-zinc-800">
                                            <input
                                                type="checkbox"
                                                checked={includeMic}
                                                onChange={(e) => setIncludeMic(e.target.checked)}
                                                className="w-4 h-4 accent-blue-600"
                                            />
                                            Microphone Voice
                                        </label>

                                        <div className="p-2.5 rounded-xl border border-zinc-200 bg-zinc-50 flex items-center justify-between gap-2">
                                            <span className="text-xs font-bold text-zinc-700 pl-1">FPS</span>
                                            <div className="flex gap-1">
                                                {[30, 60].map((val) => (
                                                    <button
                                                        key={val}
                                                        type="button"
                                                        onClick={() => setFps(val)}
                                                        className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                                                            fps === val ? 'bg-zinc-950 text-white' : 'bg-white text-zinc-600 border border-zinc-200'
                                                        }`}
                                                    >
                                                        {val} fps
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    </div>

                                    {includeSystemAudio && (
                                        <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 text-xs text-blue-900">
                                            <strong>Internal Audio Tip:</strong> In the Chrome/Edge popup, pick <strong>Entire Screen</strong> or a <strong>Browser Tab</strong> and make sure the <strong>&ldquo;Also share system audio&rdquo;</strong> toggle at the bottom is turned ON.
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <div className="space-y-4">
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                        {[
                                            { id: 'system', label: 'Internal System / Tab Audio', desc: 'Records computer/tab sound only' },
                                            { id: 'mic', label: 'Microphone Only', desc: 'Voice notes & commentary' },
                                            { id: 'both', label: 'System + Microphone', desc: 'Mix both into one audio track' },
                                        ].map((opt) => (
                                            <button
                                                key={opt.id}
                                                type="button"
                                                onClick={() => setAudioSource(opt.id)}
                                                className={`p-3.5 rounded-xl border text-left transition cursor-pointer ${
                                                    audioSource === opt.id
                                                        ? 'border-blue-600 bg-blue-50/70'
                                                        : 'border-zinc-200 bg-white hover:border-zinc-300'
                                                }`}
                                            >
                                                <div className="text-xs font-bold text-zinc-950">{opt.label}</div>
                                                <div className="text-[11px] text-zinc-500 mt-0.5">{opt.desc}</div>
                                            </button>
                                        ))}
                                    </div>

                                    {(audioSource === 'system' || audioSource === 'both') && (
                                        <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 text-xs text-blue-900">
                                            <strong>Audio-Only Tip:</strong> Choose <strong>Entire Screen</strong> or any <strong>Tab</strong> with <strong>&ldquo;Share system/tab audio&rdquo;</strong> ON — we automatically discard the video and save pure audio only.
                                        </div>
                                    )}
                                </div>
                            )}

                            <button
                                type="button"
                                onClick={startRecording}
                                className="btn-primary w-full justify-center py-3.5 text-sm"
                            >
                                {mode === 'audio' ? '● Start Audio-Only Recording' : '● Start Screen Recording'}
                            </button>
                        </>
                    )}

                    {/* Playback & Download */}
                    {recording && (
                        <div className="space-y-4 pt-4 border-t border-zinc-100">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <span className="text-sm font-bold text-emerald-700">
                                    ✓ {recording.isAudioOnly ? 'Audio Recording Ready' : 'Screen Recording Ready'} ({formatClock(seconds)} ·{' '}
                                    {formatBytesCompact(recording.size)})
                                </span>
                                <button
                                    type="button"
                                    onClick={() =>
                                        saveLocalUrlWithProgress({
                                            url: recording.url,
                                            filename: `${recording.isAudioOnly ? 'audio' : 'screen'}-recording-${Date.now()}.${recording.ext}`,
                                            size: recording.size,
                                        })
                                    }
                                    className="btn-dark text-xs py-2.5 px-5"
                                >
                                    Download {recording.isAudioOnly ? 'Audio' : 'Video'} (.{recording.ext})
                                </button>
                            </div>

                            {recording.isAudioOnly ? (
                                <audio src={recording.url} controls className="w-full" />
                            ) : (
                                <video
                                    src={recording.url}
                                    controls
                                    className="w-full max-h-[420px] rounded-xl bg-black border border-zinc-200"
                                />
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
