'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';

const WORDS = [
    'amber', 'atlas', 'breeze', 'cedar', 'cobalt', 'comet', 'coral', 'delta',
    'ember', 'falcon', 'flint', 'glacier', 'harbor', 'indigo', 'jasper', 'kestrel',
    'lantern', 'maple', 'nebula', 'obsidian', 'orbit', 'pebble', 'prism', 'quartz',
    'raven', 'redwood', 'saffron', 'signal', 'silver', 'solstice', 'sparrow', 'summit',
    'timber', 'topaz', 'velvet', 'vertex', 'voyage', 'willow', 'zephyr', 'zenith',
];

function secureRandomInt(max) {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return arr[0] % max;
}

function makeOnePassword({ pwMode, length, wordCount, useUpper, useLower, useNums, useSyms }) {
    if (pwMode === 'passphrase') {
        const picked = [];
        for (let i = 0; i < wordCount; i++) {
            picked.push(WORDS[secureRandomInt(WORDS.length)]);
        }
        const num = secureRandomInt(90) + 10;
        return `${picked.join('-')}-${num}`;
    }

    let charset = '';
    if (useUpper) charset += 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    if (useLower) charset += 'abcdefghijkmnopqrstuvwxyz';
    if (useNums) charset += '23456789';
    if (useSyms) charset += '!@#$%^&*()-_=+[]{}';
    if (!charset) charset = 'abcdefghijkmnopqrstuvwxyz23456789';

    let out = '';
    for (let i = 0; i < length; i++) {
        out += charset[secureRandomInt(charset.length)];
    }
    return out;
}

export default function PasswordHashPage() {
    const [tab, setTab] = useState('password'); // 'password' | 'uuid' | 'hash'
    const [copied, setCopied] = useState('');

    // Password state
    const [pwMode, setPwMode] = useState('random'); // 'random' | 'passphrase'
    const [length, setLength] = useState(18);
    const [wordCount, setWordCount] = useState(4);
    const [useUpper, setUseUpper] = useState(true);
    const [useLower, setUseLower] = useState(true);
    const [useNums, setUseNums] = useState(true);
    const [useSyms, setUseSyms] = useState(true);
    const [showPassword, setShowPassword] = useState(true);
    const [password, setPassword] = useState('Generating…');
    const [quickList, setQuickList] = useState([]);

    // UUID state
    const [uuidCount, setUuidCount] = useState(5);
    const [uuids, setUuids] = useState([]);

    // Hash & Base64 state
    const [hashInput, setHashInput] = useState('SixSeven Tools');
    const [hashes, setHashes] = useState({ sha256: '', sha512: '', sha1: '' });
    const [b64Output, setB64Output] = useState('');

    const copyVal = (text, key) => {
        if (!text) return;
        navigator.clipboard.writeText(text);
        setCopied(key);
        setTimeout(() => setCopied(''), 1800);
    };

    const generatePassword = useCallback(() => {
        if (typeof window === 'undefined' || !window.crypto) return;
        const opts = { pwMode, length, wordCount, useUpper, useLower, useNums, useSyms };
        const main = makeOnePassword(opts);
        const extras = Array.from({ length: 4 }, () => makeOnePassword(opts));
        setPassword(main);
        setQuickList(extras);
    }, [pwMode, length, wordCount, useUpper, useLower, useNums, useSyms]);

    const generateUuids = useCallback(() => {
        if (typeof window === 'undefined' || !window.crypto?.randomUUID) return;
        const arr = [];
        for (let i = 0; i < uuidCount; i++) arr.push(crypto.randomUUID());
        setUuids(arr);
    }, [uuidCount]);

    useEffect(() => {
        generatePassword();
    }, [generatePassword]);

    useEffect(() => {
        generateUuids();
    }, [generateUuids]);

    // Live Web Crypto SHA-256 / SHA-512 / SHA-1 + Base64
    useEffect(() => {
        let cancelled = false;
        const enc = new TextEncoder().encode(hashInput);

        try {
            const bytes = Array.from(enc, (b) => String.fromCharCode(b)).join('');
            setB64Output(btoa(bytes));
        } catch {
            setB64Output('');
        }

        if (typeof window === 'undefined' || !window.crypto?.subtle) return;
        const toHex = (buf) =>
            Array.from(new Uint8Array(buf))
                .map((b) => b.toString(16).padStart(2, '0'))
                .join('');

        Promise.all([
            crypto.subtle.digest('SHA-256', enc),
            crypto.subtle.digest('SHA-512', enc),
            crypto.subtle.digest('SHA-1', enc),
        ]).then(([s256, s512, s1]) => {
            if (!cancelled) {
                setHashes({ sha256: toHex(s256), sha512: toHex(s512), sha1: toHex(s1) });
            }
        });

        return () => {
            cancelled = true;
        };
    }, [hashInput]);

    const entropyBits =
        pwMode === 'passphrase'
            ? Math.round(wordCount * Math.log2(WORDS.length) + 6.5)
            : Math.round(
                  length *
                      Math.log2(
                          Math.max(
                              1,
                              (useUpper ? 24 : 0) + (useLower ? 25 : 0) + (useNums ? 8 : 0) + (useSyms ? 18 : 0)
                          )
                      )
              );

    const strengthPct = Math.min(100, Math.round((entropyBits / 110) * 100));

    return (
        <div className="min-h-screen py-8 sm:py-12 px-4 sm:px-6" style={{ background: 'var(--bg-base)' }}>
            <div className="max-w-4xl mx-auto space-y-6">
                <div>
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

                <div className="text-center max-w-2xl mx-auto">
                    <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-zinc-950 mb-2">
                        Password &amp; <span className="gradient-text">Hash Generator</span>
                    </h1>
                    <p className="text-sm sm:text-base text-zinc-600">
                        Cryptographically secure passwords &amp; passphrases, bulk UUID v4 generator, and instant SHA-256 / SHA-512 / Base64 tools offline.
                    </p>
                </div>

                <div className="flex justify-center">
                    <div className="inline-flex p-1.5 rounded-2xl bg-white border border-zinc-200 shadow-xs gap-1">
                        {[
                            { id: 'password', label: 'Passwords' },
                            { id: 'uuid', label: 'UUID v4' },
                            { id: 'hash', label: 'SHA-256 & Base64' },
                        ].map((t) => (
                            <button
                                key={t.id}
                                type="button"
                                onClick={() => setTab(t.id)}
                                className={`px-5 py-2 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
                                    tab === t.id ? 'bg-zinc-950 text-white' : 'text-zinc-600 hover:text-zinc-950'
                                }`}
                            >
                                {t.label}
                            </button>
                        ))}
                    </div>
                </div>

                {/* TAB 1: PASSWORD & PASSPHRASE */}
                {tab === 'password' && (
                    <div className="tool-card space-y-5">
                        {/* High-Contrast Visible Generated Password Box */}
                        <div className="p-5 rounded-2xl bg-zinc-950 text-white border border-zinc-800 space-y-3">
                            <div className="flex items-center justify-between text-[11px] font-mono-code uppercase tracking-wider text-zinc-400">
                                <span>Generated Password</span>
                                <button
                                    type="button"
                                    onClick={() => setShowPassword((v) => !v)}
                                    className="text-blue-400 hover:text-blue-300 font-bold cursor-pointer"
                                >
                                    {showPassword ? 'Hide' : 'Show'}
                                </button>
                            </div>

                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                <input
                                    type={showPassword ? 'text' : 'password'}
                                    readOnly
                                    value={password}
                                    onClick={(e) => e.currentTarget.select()}
                                    aria-label="Generated password"
                                    className="w-full bg-white/10 border border-white/15 rounded-xl px-4 py-3 font-mono-code text-lg sm:text-xl font-extrabold text-white tracking-wider focus:outline-none focus:border-blue-400"
                                />
                                <div className="flex items-center gap-2 flex-shrink-0">
                                    <button
                                        type="button"
                                        onClick={() => copyVal(password, 'pw')}
                                        className="px-4 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-bold cursor-pointer whitespace-nowrap"
                                    >
                                        {copied === 'pw' ? '✓ Copied!' : 'Copy'}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={generatePassword}
                                        className="px-4 py-3 rounded-xl bg-white/12 hover:bg-white/20 text-xs font-bold cursor-pointer whitespace-nowrap"
                                    >
                                        ↻ New
                                    </button>
                                </div>
                            </div>

                            {/* Strength Bar */}
                            <div className="space-y-1 pt-1">
                                <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                                    <div
                                        className="h-full rounded-full transition-all duration-200"
                                        style={{
                                            width: `${strengthPct}%`,
                                            background:
                                                entropyBits >= 80
                                                    ? '#10b981'
                                                    : entropyBits >= 55
                                                    ? '#3b82f6'
                                                    : '#f59e0b',
                                        }}
                                    />
                                </div>
                                <div className="flex items-center justify-between text-[11px] font-mono-code">
                                    <span className="text-zinc-400">Strength</span>
                                    <span
                                        className={
                                            entropyBits >= 80
                                                ? 'text-emerald-400 font-bold'
                                                : entropyBits >= 55
                                                ? 'text-blue-400 font-bold'
                                                : 'text-amber-400 font-bold'
                                        }
                                    >
                                        {entropyBits} bits ·{' '}
                                        {entropyBits >= 80 ? 'Unbreakable' : entropyBits >= 55 ? 'Strong' : 'Moderate'}
                                    </span>
                                </div>
                            </div>
                        </div>

                        <div className="flex flex-wrap gap-2">
                            <button
                                type="button"
                                onClick={() => setPwMode('random')}
                                className={`px-4 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                                    pwMode === 'random' ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-zinc-200 text-zinc-600'
                                }`}
                            >
                                Random Characters
                            </button>
                            <button
                                type="button"
                                onClick={() => setPwMode('passphrase')}
                                className={`px-4 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                                    pwMode === 'passphrase' ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-zinc-200 text-zinc-600'
                                }`}
                            >
                                Memorable Passphrase
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setHashInput(password);
                                    setTab('hash');
                                }}
                                className="sm:ml-auto px-3.5 py-2 rounded-xl text-xs font-bold border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 text-zinc-700 cursor-pointer"
                            >
                                Hash This Password →
                            </button>
                        </div>

                        {pwMode === 'random' ? (
                            <>
                                <div>
                                    <div className="flex justify-between text-xs font-bold text-zinc-700 mb-1">
                                        <span>Length</span>
                                        <span className="font-mono-code">{length} chars</span>
                                    </div>
                                    <input
                                        type="range"
                                        min="8"
                                        max="64"
                                        value={length}
                                        onChange={(e) => setLength(Number(e.target.value))}
                                        className="w-full accent-blue-600"
                                    />
                                </div>
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                                    {[
                                        { label: 'Uppercase (A-Z)', val: useUpper, set: setUseUpper },
                                        { label: 'Lowercase (a-z)', val: useLower, set: setUseLower },
                                        { label: 'Numbers (0-9)', val: useNums, set: setUseNums },
                                        { label: 'Symbols (!@#$)', val: useSyms, set: setUseSyms },
                                    ].map((opt) => (
                                        <label
                                            key={opt.label}
                                            className="p-3 rounded-xl border border-zinc-200 bg-zinc-50 flex items-center gap-2 text-xs font-bold text-zinc-700 cursor-pointer"
                                        >
                                            <input
                                                type="checkbox"
                                                checked={opt.val}
                                                onChange={(e) => opt.set(e.target.checked)}
                                                className="accent-blue-600"
                                            />
                                            {opt.label}
                                        </label>
                                    ))}
                                </div>
                            </>
                        ) : (
                            <div>
                                <div className="flex justify-between text-xs font-bold text-zinc-700 mb-1">
                                    <span>Words</span>
                                    <span className="font-mono-code">{wordCount} words</span>
                                </div>
                                <input
                                    type="range"
                                    min="3"
                                    max="8"
                                    value={wordCount}
                                    onChange={(e) => setWordCount(Number(e.target.value))}
                                    className="w-full accent-blue-600"
                                />
                            </div>
                        )}

                        {/* More Instant Visible Password Options */}
                        {quickList.length > 0 && (
                            <div className="pt-4 border-t border-zinc-100 space-y-2">
                                <span className="text-[11px] font-mono-code font-bold uppercase text-zinc-400">
                                    More Instant Options
                                </span>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    {quickList.map((pw, idx) => (
                                        <div
                                            key={`${pw}_${idx}`}
                                            className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-zinc-50 border border-zinc-200"
                                        >
                                            <code className="font-mono-code text-xs font-semibold text-zinc-800 truncate">
                                                {showPassword ? pw : '••••••••••••••••'}
                                            </code>
                                            <button
                                                type="button"
                                                onClick={() => copyVal(pw, `q_${idx}`)}
                                                className="text-[11px] font-bold text-blue-600 hover:underline flex-shrink-0 cursor-pointer"
                                            >
                                                {copied === `q_${idx}` ? 'Copied' : 'Copy'}
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {/* TAB 2: UUID v4 */}
                {tab === 'uuid' && (
                    <div className="tool-card space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <label className="flex items-center gap-2 text-xs font-bold text-zinc-700">
                                Quantity:
                                <input
                                    type="number"
                                    min="1"
                                    max="50"
                                    value={uuidCount}
                                    onChange={(e) => setUuidCount(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
                                    className="input-field py-1.5 w-20 text-xs font-bold"
                                />
                            </label>
                            <div className="flex gap-2">
                                <button
                                    type="button"
                                    onClick={generateUuids}
                                    className="btn-primary text-xs py-2 px-4"
                                >
                                    ↻ Generate New
                                </button>
                                <button
                                    type="button"
                                    onClick={() => copyVal(uuids.join('\n'), 'all-uuid')}
                                    className="btn-dark text-xs py-2 px-4"
                                >
                                    {copied === 'all-uuid' ? '✓ Copied All' : 'Copy All'}
                                </button>
                            </div>
                        </div>

                        <div className="space-y-1.5 max-h-[380px] overflow-y-auto">
                            {uuids.map((id) => (
                                <div
                                    key={id}
                                    className="flex items-center justify-between px-3.5 py-2 rounded-xl bg-zinc-50 border border-zinc-200 font-mono-code text-xs text-zinc-800"
                                >
                                    <span className="truncate">{id}</span>
                                    <button
                                        type="button"
                                        onClick={() => copyVal(id, id)}
                                        className="text-blue-600 font-bold ml-3 cursor-pointer"
                                    >
                                        {copied === id ? 'Copied' : 'Copy'}
                                    </button>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* TAB 3: SHA-256 / SHA-512 / BASE64 */}
                {tab === 'hash' && (
                    <div className="tool-card space-y-4">
                        <div>
                            <label className="block text-xs font-bold text-zinc-700 mb-1.5">Input Text</label>
                            <textarea
                                rows={3}
                                value={hashInput}
                                onChange={(e) => setHashInput(e.target.value)}
                                placeholder="Type or paste any text to hash or Base64 encode…"
                                className="input-field text-sm font-mono-code"
                            />
                        </div>

                        {[
                            { id: 'sha256', label: 'SHA-256', val: hashes.sha256 },
                            { id: 'sha512', label: 'SHA-512', val: hashes.sha512 },
                            { id: 'sha1', label: 'SHA-1', val: hashes.sha1 },
                            { id: 'b64', label: 'Base64 Encoded', val: b64Output },
                        ].map((row) => (
                            <div key={row.id} className="p-3.5 rounded-xl bg-zinc-50 border border-zinc-200 space-y-1.5">
                                <div className="flex items-center justify-between">
                                    <span className="text-[11px] font-mono-code font-bold uppercase text-zinc-500">
                                        {row.label}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => copyVal(row.val, row.id)}
                                        className="text-xs font-bold text-blue-600 hover:underline cursor-pointer"
                                    >
                                        {copied === row.id ? '✓ Copied' : 'Copy'}
                                    </button>
                                </div>
                                <code className="block font-mono-code text-xs text-zinc-900 break-all">
                                    {row.val || '—'}
                                </code>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}
