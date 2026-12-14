'use client';

import { useState, useCallback, useRef } from 'react';
import Link from 'next/link';
import LoadingSpinner from '@/components/LoadingSpinner';
import ErrorMessage from '@/components/ErrorMessage';

/* ─── Parsers (Supports BOTH Instagram JSON and HTML Exports) ────────────── */
function extractUsernamesFromJson(json) {
    const usernames = new Set();

    function walk(node) {
        if (!node) return;
        if (Array.isArray(node)) {
            node.forEach(walk);
            return;
        }
        if (typeof node === 'object') {
            if (
                typeof node.title === 'string' &&
                node.title.trim() &&
                Array.isArray(node.string_list_data) &&
                node.string_list_data.length > 0
            ) {
                const u = node.title.trim().toLowerCase();
                if (u && /^[a-z0-9._]{1,30}$/.test(u)) usernames.add(u);
            }

            if (Array.isArray(node.string_list_data)) {
                node.string_list_data.forEach((item) => {
                    if (item && typeof item.value === 'string' && item.value.trim()) {
                        const u = item.value.trim().toLowerCase();
                        if (/^[a-z0-9._]{1,30}$/.test(u)) usernames.add(u);
                    }
                    if (item && typeof item.href === 'string') {
                        const m = item.href.match(/instagram\.com\/(?:_u\/)?([A-Za-z0-9._]+)/i);
                        if (m && m[1]) usernames.add(decodeURIComponent(m[1]).toLowerCase());
                    }
                });
            }

            Object.values(node).forEach((child) => {
                if (child && (typeof child === 'object' || Array.isArray(child))) walk(child);
            });
        }
    }

    walk(json);
    return usernames;
}

function extractUsernamesFromHtml(html) {
    const usernames = new Set();
    const regex = /instagram\.com\/(?:_u\/)?([A-Za-z0-9._]{1,30})/gi;
    const reserved = new Set(['p', 'reel', 'reels', 'stories', 'explore', 'accounts', 'direct', 'tv', 'about']);
    let m;
    while ((m = regex.exec(html)) !== null) {
        const u = m[1].toLowerCase();
        if (!reserved.has(u)) usernames.add(u);
    }
    return usernames;
}

function parseInstagramExportText(text, fileName = '') {
    const trimmed = (text || '').trim();
    if (fileName.toLowerCase().endsWith('.html') || trimmed.startsWith('<')) {
        return extractUsernamesFromHtml(trimmed);
    }
    const json = JSON.parse(trimmed);
    if (json && typeof json === 'object' && !Array.isArray(json)) {
        const key = Object.keys(json).find(
            (k) => Array.isArray(json[k]) && (k.includes('follow') || k.includes('relationship'))
        );
        if (key) return extractUsernamesFromJson(json[key]);
    }
    return extractUsernamesFromJson(json);
}

function parseCompactCount(val) {
    if (typeof val === 'number') return val;
    if (!val || typeof val !== 'string') return 0;
    const s = val.trim().replace(/,/g, '').toUpperCase();
    const mult = s.endsWith('M') ? 1_000_000 : s.endsWith('K') ? 1_000 : 1;
    const num = parseFloat(s.replace(/[KM]$/, ''));
    return Number.isFinite(num) ? Math.round(num * mult) : 0;
}

/* ─── Multi-File Upload Card (Supports JSON + HTML) ──────────────────────── */
function UploadCard({ label, description, color, count, filesCount, error, onFilesSelected }) {
    const [dragging, setDragging] = useState(false);
    const inputRef = useRef(null);

    const handleDrop = useCallback(
        (e) => {
            e.preventDefault();
            setDragging(false);
            const files = Array.from(e.dataTransfer?.files || []);
            if (files.length > 0) onFilesSelected(files);
        },
        [onFilesSelected]
    );

    return (
        <div
            onClick={() => inputRef.current?.click()}
            onDragEnter={(e) => { e.preventDefault(); setDragging(true); }}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            className="rounded-2xl p-6 text-center cursor-pointer transition bg-white"
            style={{
                border: `2px dashed ${dragging ? color : count > 0 ? `${color}88` : '#cbd5e1'}`,
                background: dragging ? `${color}08` : '#ffffff',
            }}
        >
            <input
                ref={inputRef}
                type="file"
                accept=".json,.html,.htm"
                multiple
                className="hidden"
                onChange={(e) => {
                    const files = Array.from(e.target.files || []);
                    if (files.length > 0) onFilesSelected(files);
                }}
            />
            <p className="font-display font-bold text-base text-zinc-950 mb-1">{label}</p>
            <p className="text-xs text-zinc-500 mb-4 leading-relaxed">{description}</p>

            {count > 0 ? (
                <span
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold"
                    style={{ background: `${color}15`, color }}
                >
                    ✓ {count.toLocaleString()} accounts ({filesCount} {filesCount === 1 ? 'file' : 'files'})
                </span>
            ) : (
                <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-zinc-100 text-zinc-600 border border-zinc-200">
                    Upload .json or .html
                </span>
            )}

            {error && <p className="text-xs text-rose-600 font-medium mt-3">{error}</p>}
        </div>
    );
}

/* ─── Account Row (Inspects In-App in our Instagram Viewer!) ─────────────── */
function AccountRow({ username, badgeText, badgeColor }) {
    const [copied, setCopied] = useState(false);

    const copyHandle = () => {
        navigator.clipboard.writeText(`@${username}`);
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
    };

    const initials = username.slice(0, 2).toUpperCase();
    const hue = (username.charCodeAt(0) * 37 + (username.charCodeAt(1) || 7) * 17) % 360;

    return (
        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-white border border-zinc-100 hover:border-zinc-300 transition">
            <div className="flex items-center gap-3 min-w-0">
                <div
                    className="w-9 h-9 rounded-full flex items-center justify-center text-white text-xs font-bold flex-shrink-0"
                    style={{ background: `linear-gradient(135deg, hsl(${hue},68%,50%), hsl(${(hue + 40) % 360},68%,58%))` }}
                >
                    {initials}
                </div>
                <div className="min-w-0">
                    <p className="text-sm font-bold text-zinc-950 truncate">@{username}</p>
                    <p className="text-[11px] font-medium" style={{ color: badgeColor }}>
                        {badgeText}
                    </p>
                </div>
            </div>

            <div className="flex items-center gap-2 flex-shrink-0">
                <Link
                    href={`/tools/instagram-stalker?u=${encodeURIComponent(username)}`}
                    className="px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-zinc-950 text-zinc-700 hover:text-white text-xs font-semibold transition"
                    style={{ textDecoration: 'none' }}
                >
                    Inspect Profile
                </Link>
                <button
                    type="button"
                    onClick={copyHandle}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                        copied
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : 'bg-white border-zinc-200 text-zinc-600 hover:border-zinc-400'
                    }`}
                >
                    {copied ? 'Copied' : 'Copy'}
                </button>
            </div>
        </div>
    );
}

/* ─── Main Page ───────────────────────────────────────────────────────────── */
export default function NonFollowersPage() {
    const [mode, setMode] = useState('profile'); // 'profile' | 'export'

    // Mode 1: Check by Instagram Profile Link / Username
    const [profileInput, setProfileInput] = useState('');
    const [profileLoading, setProfileLoading] = useState(false);
    const [profileError, setProfileError] = useState('');
    const [profileResult, setProfileResult] = useState(null);

    // Mode 2: Exact Export Analyzer (JSON & HTML, multi-file)
    const [followingSet, setFollowingSet] = useState(null);
    const [followingFiles, setFollowingFiles] = useState(0);
    const [followingErr, setFollowingErr] = useState('');

    const [followersSet, setFollowersSet] = useState(null);
    const [followersFiles, setFollowersFiles] = useState(0);
    const [followersErr, setFollowersErr] = useState('');

    const [analyzing, setAnalyzing] = useState(false);
    const [analyzed, setAnalyzed] = useState(false);
    const [nonFollowers, setNonFollowers] = useState([]);
    const [mutuals, setMutuals] = useState([]);
    const [fans, setFans] = useState([]);
    const [tab, setTab] = useState('non-followers');
    const [search, setSearch] = useState('');

    // Mode 1 Handler
    const handleProfileCheck = async (e) => {
        if (e) e.preventDefault();
        const raw = profileInput.trim();
        if (!raw) {
            setProfileError('Please paste an Instagram profile link or username.');
            return;
        }

        setProfileLoading(true);
        setProfileError('');
        setProfileResult(null);

        try {
            const res = await fetch('/api/instagram-stalk', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username: raw }),
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                throw new Error(data.error || 'Could not inspect this Instagram profile.');
            }
            setProfileResult(data.data);
        } catch (err) {
            setProfileError(err.message || 'Failed to check profile.');
        } finally {
            setProfileLoading(false);
        }
    };

    // Mode 2 File Readers (supports selecting multiple files like followers_1.json + followers_2.json)
    const readFilesIntoSet = async (files, setter, countSetter, errSetter) => {
        errSetter('');
        const merged = new Set();
        try {
            for (const file of files) {
                const text = await file.text();
                const parsed = parseInstagramExportText(text, file.name);
                parsed.forEach((u) => merged.add(u));
            }
            if (merged.size === 0) {
                errSetter('0 accounts found. Upload your following.json/html or followers_1.json/html file.');
                return;
            }
            setter(merged);
            countSetter(files.length);
        } catch {
            errSetter('Could not parse file. Make sure it is a valid Instagram JSON or HTML export.');
        }
    };

    const handleAnalyzeExport = () => {
        if (!followingSet || !followersSet) return;
        setAnalyzing(true);
        setTimeout(() => {
            const nonBack = [...followingSet].filter((u) => !followersSet.has(u)).sort();
            const mut = [...followingSet].filter((u) => followersSet.has(u)).sort();
            const fanList = [...followersSet].filter((u) => !followingSet.has(u)).sort();
            setNonFollowers(nonBack);
            setMutuals(mut);
            setFans(fanList);
            setAnalyzed(true);
            setAnalyzing(false);
        }, 250);
    };

    const resetExport = () => {
        setFollowingSet(null);
        setFollowersSet(null);
        setFollowingFiles(0);
        setFollowersFiles(0);
        setFollowingErr('');
        setFollowersErr('');
        setAnalyzed(false);
        setNonFollowers([]);
        setMutuals([]);
        setFans([]);
        setSearch('');
        setTab('non-followers');
    };

    const activeList = tab === 'non-followers' ? nonFollowers : tab === 'mutuals' ? mutuals : fans;
    const filteredList = activeList.filter((u) => u.includes(search.toLowerCase().replace('@', '').trim()));

    const exportListTxt = () => {
        const content = filteredList.map((u) => `@${u}`).join('\n');
        const blob = new Blob([content], { type: 'text/plain' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `instagram-${tab}.txt`;
        a.click();
        URL.revokeObjectURL(a.href);
    };

    // Computed profile link metrics
    const fNum = profileResult ? parseCompactCount(profileResult.followersCount) : 0;
    const flNum = profileResult ? parseCompactCount(profileResult.followingCount) : 0;
    const followRatio = flNum > 0 ? (fNum / flNum).toFixed(2) : fNum > 0 ? '∞' : '0';

    return (
        <div className="min-h-screen py-8 sm:py-12 px-4 sm:px-6" style={{ background: 'var(--bg-base)' }}>
            <div className="max-w-4xl mx-auto">
                {/* Back Link */}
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

                {/* Page Title */}
                <div className="text-center max-w-2xl mx-auto mb-8">
                    <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-zinc-950 mb-2.5">
                        Instagram <span className="gradient-text">Non-Followers Checker</span>
                    </h1>
                    <p className="text-sm sm:text-base text-zinc-600">
                        Check follower balance by Instagram profile link, or upload your official Instagram export (JSON or HTML) for the 100% exact list of accounts not following you back.
                    </p>
                </div>

                {/* Mode Switcher Tabs */}
                <div className="flex justify-center mb-8">
                    <div className="inline-flex p-1.5 rounded-2xl bg-white border border-zinc-200 shadow-xs gap-1">
                        <button
                            type="button"
                            onClick={() => setMode('profile')}
                            className={`px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
                                mode === 'profile'
                                    ? 'bg-zinc-950 text-white shadow-xs'
                                    : 'text-zinc-600 hover:text-zinc-950'
                            }`}
                        >
                            Check by Profile Link
                        </button>
                        <button
                            type="button"
                            onClick={() => setMode('export')}
                            className={`px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
                                mode === 'export'
                                    ? 'bg-zinc-950 text-white shadow-xs'
                                    : 'text-zinc-600 hover:text-zinc-950'
                            }`}
                        >
                            Exact List (JSON / HTML Export)
                        </button>
                    </div>
                </div>

                {/* ─── MODE 1: CHECK BY INSTAGRAM PROFILE LINK ───────────────────── */}
                {mode === 'profile' ? (
                    <div className="space-y-6">
                        <div className="tool-card">
                            <ErrorMessage message={profileError} />
                            <form onSubmit={handleProfileCheck} className="flex flex-col sm:flex-row gap-3">
                                <input
                                    type="text"
                                    value={profileInput}
                                    onChange={(e) => setProfileInput(e.target.value)}
                                    placeholder="Paste Instagram profile link (https://instagram.com/username) or @username…"
                                    className="input-field flex-1"
                                />
                                <button
                                    type="submit"
                                    disabled={profileLoading}
                                    className="btn-primary px-6 py-3 justify-center whitespace-nowrap"
                                >
                                    {profileLoading ? (
                                        <>
                                            <LoadingSpinner size="sm" />
                                            <span>Analyzing…</span>
                                        </>
                                    ) : (
                                        'Analyze Profile'
                                    )}
                                </button>
                            </form>
                        </div>

                        {profileResult && (
                            <div className="bg-white border border-zinc-200 rounded-2xl p-6 shadow-xs space-y-6">
                                {/* Profile Header */}
                                <div className="flex flex-col sm:flex-row items-center gap-5 pb-5 border-b border-zinc-100">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                        src={profileResult.proxiedPic || profileResult.profilePicUrl}
                                        alt={profileResult.username}
                                        referrerPolicy="no-referrer"
                                        className="w-20 h-20 rounded-full object-cover border-2 border-pink-500 p-0.5 bg-white"
                                    />
                                    <div className="text-center sm:text-left flex-1 min-w-0">
                                        <div className="flex items-center justify-center sm:justify-start gap-2">
                                            <h2 className="font-display text-xl font-bold text-zinc-950">
                                                @{profileResult.username}
                                            </h2>
                                            {profileResult.isVerified && (
                                                <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-sky-500 text-white text-[10px]">
                                                    ✓
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-sm font-semibold text-zinc-700">{profileResult.fullName}</p>
                                        {profileResult.bio && (
                                            <p className="text-xs text-zinc-500 mt-1 line-clamp-2">{profileResult.bio}</p>
                                        )}
                                    </div>
                                    <Link
                                        href={`/tools/instagram-stalker?u=${encodeURIComponent(profileResult.username)}`}
                                        className="btn-dark text-xs py-2.5 px-4 whitespace-nowrap"
                                        style={{ textDecoration: 'none' }}
                                    >
                                        Open Full Viewer →
                                    </Link>
                                </div>

                                {/* Live Follower / Following Metrics */}
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                                    <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200 text-center">
                                        <p className="text-[11px] font-mono-code font-bold uppercase text-zinc-400">Followers</p>
                                        <p className="text-2xl font-black text-zinc-950 mt-1">{profileResult.followersCount}</p>
                                    </div>
                                    <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200 text-center">
                                        <p className="text-[11px] font-mono-code font-bold uppercase text-zinc-400">Following</p>
                                        <p className="text-2xl font-black text-zinc-950 mt-1">{profileResult.followingCount}</p>
                                    </div>
                                    <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200 text-center">
                                        <p className="text-[11px] font-mono-code font-bold uppercase text-blue-600">Follow Ratio</p>
                                        <p className="text-2xl font-black text-blue-950 mt-1">{followRatio}x</p>
                                    </div>
                                    <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 text-center">
                                        <p className="text-[11px] font-mono-code font-bold uppercase text-amber-700">Min Unfollowed</p>
                                        <p className="text-2xl font-black text-amber-950 mt-1">
                                            {flNum > fNum ? `≥ ${(flNum - fNum).toLocaleString()}` : '0+'}
                                        </p>
                                    </div>
                                </div>

                                {/* Honest Explanation + 1-Click Exact List CTA */}
                                <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                    <div className="text-xs text-zinc-600 leading-relaxed">
                                        <p className="font-bold text-zinc-900 mb-1">
                                            Want the exact username-by-username Non-Followers list?
                                        </p>
                                        <p>
                                            Instagram locks the full follower/following username graph behind login so public profile links only expose totals &amp; public posts. To safely get every exact username without risking your password, use our <strong>JSON / HTML Export Analyzer</strong>.
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setMode('export')}
                                        className="btn-primary px-4 py-2.5 text-xs whitespace-nowrap justify-center"
                                    >
                                        Switch to Exact List →
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                ) : !analyzed ? (
                    /* ─── MODE 2: UPLOAD STEP (JSON & HTML, MULTI-FILE) ─────────── */
                    <div className="space-y-6">
                        <div className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-xs">
                            <h2 className="font-display text-sm font-bold text-zinc-950 mb-2.5">
                                How to get your official Instagram list (takes 2 minutes, 100% safe):
                            </h2>
                            <ol className="text-xs sm:text-sm text-zinc-600 space-y-1.5 list-decimal pl-5">
                                <li>Open Instagram → <strong>Settings</strong> → <strong>Accounts Center</strong> → <strong>Your information and permissions</strong>.</li>
                                <li>Tap <strong>Download your information</strong> → select only <strong>Followers and following</strong> (JSON or HTML both work!).</li>
                                <li>Unzip the email download and drop your <strong>following</strong> and <strong>followers</strong> file(s) below.</li>
                            </ol>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <UploadCard
                                label="1. Following File"
                                description="Drop following.json or following.html"
                                color="#2563eb"
                                count={followingSet?.size || 0}
                                filesCount={followingFiles}
                                error={followingErr}
                                onFilesSelected={(files) =>
                                    readFilesIntoSet(files, setFollowingSet, setFollowingFiles, setFollowingErr)
                                }
                            />
                            <UploadCard
                                label="2. Followers File(s)"
                                description="Drop followers_1.json (you can select multiple files at once)"
                                color="#e11d48"
                                count={followersSet?.size || 0}
                                filesCount={followersFiles}
                                error={followersErr}
                                onFilesSelected={(files) =>
                                    readFilesIntoSet(files, setFollowersSet, setFollowersFiles, setFollowersErr)
                                }
                            />
                        </div>

                        <button
                            type="button"
                            onClick={handleAnalyzeExport}
                            disabled={!followingSet || !followersSet || analyzing}
                            className="btn-primary w-full justify-center py-3.5 text-sm disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {analyzing ? (
                                <>
                                    <LoadingSpinner size="sm" />
                                    <span>Comparing Followers &amp; Following…</span>
                                </>
                            ) : !followingSet || !followersSet ? (
                                'Upload Both Files to Find Non-Followers'
                            ) : (
                                `Find Non-Followers (${followingSet.size.toLocaleString()} vs ${followersSet.size.toLocaleString()})`
                            )}
                        </button>
                    </div>
                ) : (
                    /* ─── MODE 2: RESULTS STEP ──────────────────────────────────── */
                    <div className="space-y-6">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                            {[
                                { label: 'You Follow', val: followingSet.size, color: '#2563eb' },
                                { label: 'Follow You', val: followersSet.size, color: '#e11d48' },
                                { label: 'Not Following Back', val: nonFollowers.length, color: '#d97706' },
                                { label: 'Mutuals', val: mutuals.length, color: '#059669' },
                            ].map((s) => (
                                <div key={s.label} className="bg-white border border-zinc-200 rounded-2xl p-4 text-center shadow-xs">
                                    <p className="text-[11px] font-mono-code font-bold uppercase" style={{ color: s.color }}>
                                        {s.label}
                                    </p>
                                    <p className="text-2xl font-black text-zinc-950 mt-1">{s.val.toLocaleString()}</p>
                                </div>
                            ))}
                        </div>

                        <div className="bg-white border border-zinc-200 rounded-2xl overflow-hidden shadow-xs">
                            <div className="p-4 border-b border-zinc-100 flex flex-wrap items-center justify-between gap-3">
                                <div className="flex flex-wrap gap-1.5 bg-zinc-100 p-1 rounded-xl">
                                    {[
                                        { id: 'non-followers', label: `Not Following Back (${nonFollowers.length})` },
                                        { id: 'mutuals', label: `Mutuals (${mutuals.length})` },
                                        { id: 'fans', label: `Fans (${fans.length})` },
                                    ].map((t) => (
                                        <button
                                            key={t.id}
                                            type="button"
                                            onClick={() => {
                                                setTab(t.id);
                                                setSearch('');
                                            }}
                                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                                                tab === t.id ? 'bg-white text-zinc-950 shadow-xs' : 'text-zinc-600'
                                            }`}
                                        >
                                            {t.label}
                                        </button>
                                    ))}
                                </div>

                                <div className="flex items-center gap-2 flex-1 sm:flex-initial">
                                    <input
                                        type="text"
                                        value={search}
                                        onChange={(e) => setSearch(e.target.value)}
                                        placeholder="Filter @username…"
                                        className="input-field py-1.5 text-xs flex-1 sm:w-44"
                                    />
                                    <button
                                        type="button"
                                        onClick={exportListTxt}
                                        className="px-3 py-1.5 rounded-lg text-xs font-bold border border-zinc-200 bg-white hover:border-blue-500 text-zinc-700 cursor-pointer whitespace-nowrap"
                                    >
                                        Export .txt
                                    </button>
                                    <button
                                        type="button"
                                        onClick={resetExport}
                                        className="px-3 py-1.5 rounded-lg text-xs font-bold border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 cursor-pointer whitespace-nowrap"
                                    >
                                        Reset
                                    </button>
                                </div>
                            </div>

                            <div className="p-4 max-h-[520px] overflow-y-auto space-y-2 bg-zinc-50/50">
                                {filteredList.length === 0 ? (
                                    <div className="py-12 text-center text-sm text-zinc-500">
                                        {search ? `No matches for "${search}"` : 'No accounts in this list.'}
                                    </div>
                                ) : (
                                    filteredList.map((u) => (
                                        <AccountRow
                                            key={u}
                                            username={u}
                                            badgeText={
                                                tab === 'non-followers'
                                                    ? 'Does not follow you back'
                                                    : tab === 'mutuals'
                                                    ? 'Mutual follow'
                                                    : 'Follows you (you do not follow back)'
                                            }
                                            badgeColor={
                                                tab === 'non-followers'
                                                    ? '#d97706'
                                                    : tab === 'mutuals'
                                                    ? '#059669'
                                                    : '#2563eb'
                                            }
                                        />
                                    ))
                                )}
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
