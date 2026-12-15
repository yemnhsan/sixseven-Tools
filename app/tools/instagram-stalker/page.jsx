'use client';

import { useState, useEffect, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import LoadingSpinner from '@/components/LoadingSpinner';
import ErrorMessage from '@/components/ErrorMessage';
import { downloadFileWithProgress } from '@/lib/client-download';

function formatCount(num) {
    if (num === null || num === undefined) return '0';
    if (typeof num === 'string') return num;
    if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
    if (num >= 10_000) return `${(num / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
    return num.toLocaleString();
}

function formatExactNumber(num) {
    if (num === null || num === undefined) return '0';
    if (typeof num === 'number') return num.toLocaleString();
    return String(num);
}

function formatDate(unixSec) {
    if (!unixSec) return '';
    try {
        return new Date(unixSec * 1000).toLocaleDateString(undefined, {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
        });
    } catch {
        return '';
    }
}

function formatTimeAgo(unixSec) {
    if (!unixSec) return '';
    const diff = Math.max(0, Math.floor(Date.now() / 1000) - unixSec);
    if (diff < 60) return 'just now';
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
}

/* Clean Instagram Default Silhouette SVG when user has NO profile picture */
function NoProfilePicAvatar({ className = 'w-full h-full' }) {
    return (
        <div
            className={`${className} rounded-full bg-zinc-200 flex flex-col items-center justify-center text-zinc-400 select-none`}
            aria-label="No profile picture"
        >
            <svg className="w-1/2 h-1/2" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 12c2.76 0 5-2.24 5-5s-2.24-5-5-5-5 2.24-5 5 2.24 5 5 5zm0 2c-3.34 0-10 1.68-10 5v2h20v-2c0-3.32-6.66-5-10-5z" />
            </svg>
        </div>
    );
}

function InstagramViewerContent() {
    const searchParams = useSearchParams();
    const [input, setInput] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [profileData, setProfileData] = useState(null);
    const [avatarFailed, setAvatarFailed] = useState(false);
    const [activeTab, setActiveTab] = useState('posts'); // 'posts' | 'reels' | 'carousels'
    const [downloadingKey, setDownloadingKey] = useState(null);

    // HD Avatar Modal
    const [showAvatarModal, setShowAvatarModal] = useState(false);

    // Post / Reel Lightbox Modal
    const [activePostList, setActivePostList] = useState([]);
    const [activePostIndex, setActivePostIndex] = useState(null);
    const [activeSlideIndex, setActiveSlideIndex] = useState(0);
    const [resolvedVideo, setResolvedVideo] = useState(null); // { proxiedVideoUrl, downloadVideoUrl, filename }
    const [loadingVideo, setLoadingVideo] = useState(false);
    const [videoErr, setVideoErr] = useState('');

    // Real Story & Real Highlight Viewer Modal
    const [storyViewer, setStoryViewer] = useState(null); // { mode: 'highlight'|'story', title, items: [], loading, error, gated }
    const [storySlideIdx, setStorySlideIdx] = useState(0);

    const hasRealAvatar = Boolean(profileData?.hasProfilePic && profileData?.proxiedPic && !avatarFailed);

    const triggerDownload = async (url, filename, key) => {
        if (!url || downloadingKey) return;
        setDownloadingKey(key);
        try {
            await downloadFileWithProgress({ url, filename });
        } catch (_) {
            // Error is shown in global DownloadProgressToast
        } finally {
            setDownloadingKey(null);
        }
    };

    const fetchProfile = useCallback(async (handleOrUrl) => {
        const clean = (handleOrUrl || '').trim();
        if (!clean) {
            setError('Please enter an Instagram username or profile link.');
            return;
        }

        setLoading(true);
        setError('');
        setProfileData(null);
        setAvatarFailed(false);
        setActiveTab('posts');
        setActivePostIndex(null);
        setStoryViewer(null);

        try {
            const res = await fetch('/api/instagram-stalk', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username: clean }),
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                throw new Error(data.error || 'Could not fetch profile.');
            }
            setProfileData(data.data);
        } catch (err) {
            setError(err.message || 'Failed to load profile.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        const u = searchParams.get('u');
        if (u) {
            setInput(u);
            fetchProfile(u);
        }
    }, [searchParams, fetchProfile]);

    // Lists per tab
    const postsList = profileData?.posts || [];
    const reelsList = profileData?.reels || [];
    const carouselsList = postsList.filter((p) => p.isCarousel || (p.slides?.length || 0) > 1);

    const currentGridItems =
        activeTab === 'reels' ? reelsList : activeTab === 'carousels' ? carouselsList : postsList;

    const activePost = activePostIndex !== null ? activePostList[activePostIndex] : null;

    // Auto-resolve direct video stream when opening a video/reel post in lightbox!
    const resolveVideoForPost = useCallback(
        async (post) => {
            if (!post?.isVideo) return;
            if (post.proxiedVideoUrl) {
                setResolvedVideo({
                    proxiedVideoUrl: post.proxiedVideoUrl,
                    downloadVideoUrl: post.downloadVideoUrl,
                    filename: `${profileData?.username || 'ig'}_${post.id}.mp4`,
                });
                return;
            }
            if (!post.code) return;

            setLoadingVideo(true);
            setVideoErr('');
            try {
                const res = await fetch('/api/instagram-media', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        action: 'post',
                        code: post.code,
                        username: profileData?.username || 'instagram',
                    }),
                });
                const data = await res.json();
                if (res.ok && data.success && data.data?.proxiedVideoUrl) {
                    setResolvedVideo(data.data);
                } else {
                    throw new Error(data.error || 'Direct stream unavailable');
                }
            } catch {
                // Fallback to yt-dlp /api/download if direct page stream was gated
                if (post.postUrl) {
                    try {
                        const dlRes = await fetch('/api/download', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ url: post.postUrl, format: 'mp4', quality: '720' }),
                        });
                        if (!dlRes.ok) throw new Error('Could not stream video');
                        const blob = await dlRes.blob();
                        const blobUrl = URL.createObjectURL(blob);
                        setResolvedVideo({
                            proxiedVideoUrl: blobUrl,
                            downloadVideoUrl: blobUrl,
                            isBlob: true,
                            filename: `${profileData?.username || 'ig'}_${post.id}.mp4`,
                        });
                    } catch (e2) {
                        setVideoErr(e2.message || 'Video preview unavailable for this post.');
                    }
                }
            } finally {
                setLoadingVideo(false);
            }
        },
        [profileData?.username]
    );

    const openPostModal = (list, idx) => {
        if (resolvedVideo?.isBlob && resolvedVideo.proxiedVideoUrl) {
            URL.revokeObjectURL(resolvedVideo.proxiedVideoUrl);
        }
        setResolvedVideo(null);
        setVideoErr('');
        setLoadingVideo(false);
        setActivePostList(list);
        setActivePostIndex(idx);
        setActiveSlideIndex(0);

        const target = list[idx];
        if (target?.isVideo) {
            resolveVideoForPost(target);
        }
    };

    const closePostModal = () => {
        if (resolvedVideo?.isBlob && resolvedVideo.proxiedVideoUrl) {
            URL.revokeObjectURL(resolvedVideo.proxiedVideoUrl);
        }
        setResolvedVideo(null);
        setVideoErr('');
        setLoadingVideo(false);
        setActivePostIndex(null);
    };

    // Open REAL Highlight by fetching /api/instagram-highlight
    const openRealHighlight = async (hl) => {
        if (!hl?.id || !profileData) return;
        setStorySlideIdx(0);
        setStoryViewer({
            mode: 'highlight',
            id: hl.id,
            title: hl.title,
            cover: hl.cover,
            items: [],
            loading: true,
            error: '',
            gated: false,
        });

        try {
            const res = await fetch('/api/instagram-highlight', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ highlightId: hl.id, username: profileData.username }),
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                throw new Error(data.error || 'Could not load highlight.');
            }
            setStoryViewer({
                mode: 'highlight',
                id: hl.id,
                title: data.data.title || hl.title,
                cover: hl.cover,
                items: data.data.items || [],
                loading: false,
                error: '',
                gated: false,
            });
        } catch (err) {
            setStoryViewer((prev) =>
                prev
                    ? {
                          ...prev,
                          loading: false,
                          error: err.message || 'Failed to load highlight slides.',
                      }
                    : null
            );
        }
    };

    // Click Profile Picture -> Just like Instagram:
    // If active story is posted, open Active Story Viewer! Otherwise open HD Profile Picture (if equipped).
    const handleProfileAvatarClick = async () => {
        if (!profileData) return;

        if (profileData.hasActiveStory) {
            setStorySlideIdx(0);
            setStoryViewer({
                mode: 'story',
                title: `@${profileData.username} · Active Story`,
                items: [],
                loading: true,
                error: '',
                gated: false,
            });

            try {
                const res = await fetch('/api/instagram-media', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: 'stories', username: profileData.username }),
                });
                const data = await res.json();
                if (res.ok && data.success && data.data?.items?.length > 0) {
                    setStoryViewer({
                        mode: 'story',
                        title: `@${profileData.username} · Story`,
                        items: data.data.items,
                        loading: false,
                        error: '',
                        gated: false,
                    });
                } else {
                    setStoryViewer({
                        mode: 'story',
                        title: `@${profileData.username} · Active Story`,
                        items: [],
                        loading: false,
                        error: '',
                        gated: true,
                    });
                }
            } catch {
                setStoryViewer({
                    mode: 'story',
                    title: `@${profileData.username} · Active Story`,
                    items: [],
                    loading: false,
                    error: '',
                    gated: true,
                });
            }
            return;
        }

        if (hasRealAvatar) {
            setShowAvatarModal(true);
        }
    };

    // Keyboard navigation
    useEffect(() => {
        const onKeyDown = (e) => {
            if (e.key === 'Escape') {
                setShowAvatarModal(false);
                closePostModal();
                setStoryViewer(null);
            } else if (storyViewer && storyViewer.items.length > 0) {
                if (e.key === 'ArrowRight') {
                    setStorySlideIdx((i) => (i < storyViewer.items.length - 1 ? i + 1 : 0));
                } else if (e.key === 'ArrowLeft') {
                    setStorySlideIdx((i) => (i > 0 ? i - 1 : storyViewer.items.length - 1));
                }
            } else if (activePost) {
                const slidesCount = activePost.slides?.length || 1;
                if (e.key === 'ArrowRight') {
                    if (!activePost.isVideo && activeSlideIndex < slidesCount - 1) {
                        setActiveSlideIndex((s) => s + 1);
                    } else if (activePostIndex < activePostList.length - 1) {
                        openPostModal(activePostList, activePostIndex + 1);
                    }
                } else if (e.key === 'ArrowLeft') {
                    if (!activePost.isVideo && activeSlideIndex > 0) {
                        setActiveSlideIndex((s) => s - 1);
                    } else if (activePostIndex > 0) {
                        openPostModal(activePostList, activePostIndex - 1);
                    }
                }
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    });

    const currentSlide = activePost?.slides?.[activeSlideIndex] || null;
    const currentStoryItem = storyViewer?.items?.[storySlideIdx] || null;

    return (
        <div className="min-h-screen py-8 sm:py-10 px-4 sm:px-6" style={{ background: 'var(--bg-base)' }}>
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

                {/* Search Card */}
                <div className="bg-white border border-zinc-200 rounded-2xl p-4 sm:p-5 shadow-xs mb-6">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                        <div className="flex items-center gap-2.5">
                            <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
                                <defs>
                                    <linearGradient id="ig-hdr-grad" x1="0%" y1="100%" x2="100%" y2="0%">
                                        <stop offset="0%" stopColor="#FD5949" />
                                        <stop offset="50%" stopColor="#D6249F" />
                                        <stop offset="100%" stopColor="#285AEB" />
                                    </linearGradient>
                                </defs>
                                <path fill="url(#ig-hdr-grad)" d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
                            </svg>
                            <h1 className="font-display text-lg sm:text-xl font-bold text-zinc-950">
                                Anonymous Instagram Viewer
                            </h1>
                        </div>
                        <span className="text-xs font-medium text-zinc-500">
                            Posts, reels, highlights, stories &amp; avatars — 100% in-app
                        </span>
                    </div>

                    <ErrorMessage message={error} />

                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            fetchProfile(input);
                        }}
                        className="flex flex-col sm:flex-row gap-2.5"
                    >
                        <div className="flex-1 flex rounded-xl border border-zinc-300 focus-within:border-pink-500 focus-within:ring-2 focus-within:ring-pink-100 bg-white overflow-hidden transition">
                            <span className="inline-flex items-center px-3.5 bg-zinc-50 border-r border-zinc-200 text-zinc-500 font-bold text-sm select-none">
                                @
                            </span>
                            <input
                                type="text"
                                value={input}
                                onChange={(e) => setInput(e.target.value)}
                                placeholder="Username or profile link (e.g. nasa, cristiano, leomessi)…"
                                className="w-full px-3.5 py-2.5 text-sm font-medium text-zinc-900 placeholder:text-zinc-400 outline-none bg-transparent"
                            />
                        </div>
                        <button
                            type="submit"
                            disabled={loading}
                            className="btn-dark px-6 py-2.5 justify-center whitespace-nowrap"
                        >
                            {loading ? (
                                <>
                                    <LoadingSpinner size="sm" />
                                    <span>Loading Profile…</span>
                                </>
                            ) : (
                                'View Profile'
                            )}
                        </button>
                    </form>

                    <div className="flex items-center gap-2 mt-3.5 text-xs flex-wrap">
                        <span className="font-semibold text-zinc-400">Try:</span>
                        {['nasa', 'cristiano', 'leomessi', 'instagram'].map((handle) => (
                            <button
                                key={handle}
                                type="button"
                                disabled={loading}
                                onClick={() => {
                                    setInput(handle);
                                    fetchProfile(handle);
                                }}
                                className="px-2.5 py-1 rounded-full bg-zinc-100 hover:bg-zinc-200 text-zinc-700 font-semibold transition cursor-pointer disabled:opacity-50"
                            >
                                @{handle}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Loading Skeleton */}
                {loading && (
                    <div className="bg-white border border-zinc-200 rounded-2xl p-6 sm:p-8 shadow-xs animate-pulse">
                        <div className="flex flex-col sm:flex-row items-center gap-8 pb-8 border-b border-zinc-100">
                            <div className="w-32 h-32 rounded-full bg-zinc-200 flex-shrink-0" />
                            <div className="flex-1 w-full space-y-3">
                                <div className="h-6 w-44 bg-zinc-200 rounded-lg mx-auto sm:mx-0" />
                                <div className="flex justify-center sm:justify-start gap-6">
                                    <div className="h-4 w-20 bg-zinc-200 rounded" />
                                    <div className="h-4 w-24 bg-zinc-200 rounded" />
                                    <div className="h-4 w-20 bg-zinc-200 rounded" />
                                </div>
                                <div className="h-4 w-64 bg-zinc-100 rounded mx-auto sm:mx-0" />
                            </div>
                        </div>
                        <div className="grid grid-cols-3 gap-1.5 sm:gap-2 pt-6">
                            {[1, 2, 3, 4, 5, 6].map((n) => (
                                <div key={n} className="aspect-square bg-zinc-200 rounded-md" />
                            ))}
                        </div>
                    </div>
                )}

                {/* ─── AUTHENTIC INSTAGRAM PROFILE VIEW ───────────────────────────── */}
                {profileData && !loading && (
                    <div className="bg-white border border-zinc-200 rounded-2xl overflow-hidden shadow-xs">
                        {/* Profile Top Header */}
                        <div className="p-6 sm:p-8 sm:pb-6">
                            <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6 sm:gap-10">
                                {/* Profile Picture Column (Handles: No Profile Pic, Active Story Ring, or Normal HD Avatar) */}
                                <div className="flex flex-col items-center flex-shrink-0">
                                    <button
                                        type="button"
                                        onClick={handleProfileAvatarClick}
                                        disabled={!hasRealAvatar && !profileData.hasActiveStory}
                                        className={`relative w-28 h-28 sm:w-36 sm:h-36 rounded-full p-[3.5px] transition focus:outline-none group ${
                                            profileData.hasActiveStory
                                                ? 'bg-gradient-to-tr from-yellow-400 via-pink-500 to-purple-600 cursor-pointer shadow-md'
                                                : hasRealAvatar
                                                ? 'bg-zinc-200 hover:bg-zinc-300 cursor-pointer'
                                                : 'bg-zinc-200 cursor-default'
                                        }`}
                                        title={
                                            profileData.hasActiveStory
                                                ? 'Active Story posted — Click to view Story'
                                                : hasRealAvatar
                                                ? 'Click to view HD Profile Picture'
                                                : 'No profile picture equipped'
                                        }
                                    >
                                        <div className="w-full h-full rounded-full p-[3px] bg-white overflow-hidden">
                                            {hasRealAvatar ? (
                                                /* eslint-disable-next-line @next/next/no-img-element */
                                                <img
                                                    src={profileData.proxiedPic}
                                                    alt={profileData.username}
                                                    referrerPolicy="no-referrer"
                                                    onError={() => setAvatarFailed(true)}
                                                    className="w-full h-full rounded-full object-cover group-hover:scale-105 transition-transform duration-200 bg-zinc-100"
                                                />
                                            ) : (
                                                <NoProfilePicAvatar />
                                            )}
                                        </div>

                                        {/* Active Story Pill Badge (like Instagram Live/Story ring) */}
                                        {profileData.hasActiveStory && (
                                            <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-pink-600 to-purple-600 text-white text-[10px] font-extrabold uppercase tracking-wider shadow border-2 border-white whitespace-nowrap">
                                                Story · {formatTimeAgo(profileData.latestStoryTimestamp)}
                                            </span>
                                        )}

                                        {hasRealAvatar && !profileData.hasActiveStory && (
                                            <span className="absolute inset-0 rounded-full bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-bold">
                                                View HD
                                            </span>
                                        )}
                                    </button>

                                    {/* Explicit "No Profile Picture" label when account has none equipped */}
                                    {!hasRealAvatar ? (
                                        <span className="mt-2.5 px-2.5 py-0.5 rounded-full bg-zinc-100 border border-zinc-200 text-[11px] font-semibold text-zinc-500">
                                            No Profile Picture
                                        </span>
                                    ) : (
                                        profileData.hasActiveStory && (
                                            <button
                                                type="button"
                                                onClick={() => setShowAvatarModal(true)}
                                                className="mt-3 text-[11px] font-semibold text-zinc-500 hover:text-zinc-900 underline cursor-pointer"
                                            >
                                                View HD Avatar
                                            </button>
                                        )
                                    )}
                                </div>

                                {/* Profile Details Column */}
                                <div className="flex-1 min-w-0 text-center sm:text-left w-full">
                                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 mb-4">
                                        <h2 className="text-xl sm:text-2xl font-bold text-zinc-950 tracking-tight">
                                            {profileData.username}
                                        </h2>
                                        {profileData.isVerified && (
                                            <span
                                                className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-sky-500 text-white"
                                                title="Verified"
                                            >
                                                <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2">
                                                    <polyline points="20 6 9 17 4 12" />
                                                </svg>
                                            </span>
                                        )}
                                        <span
                                            className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                                                profileData.isPrivate
                                                    ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                                    : 'bg-zinc-100 text-zinc-600 border border-zinc-200'
                                            }`}
                                        >
                                            {profileData.isPrivate ? 'Private' : 'Public'}
                                        </span>

                                        {hasRealAvatar && profileData.downloadPic && (
                                            <button
                                                type="button"
                                                disabled={Boolean(downloadingKey)}
                                                onClick={() =>
                                                    triggerDownload(
                                                        profileData.downloadPic,
                                                        `${profileData.username}_avatar_hd.jpg`,
                                                        'avatar'
                                                    )
                                                }
                                                className="sm:ml-auto inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-bold transition cursor-pointer disabled:opacity-50"
                                            >
                                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                                                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                                                    <polyline points="7 10 12 15 17 10" />
                                                    <line x1="12" y1="15" x2="12" y2="3" />
                                                </svg>
                                                {downloadingKey === 'avatar' ? 'Downloading…' : 'Save HD Avatar'}
                                            </button>
                                        )}
                                    </div>

                                    {/* Exact Actual Counts Row */}
                                    <div className="flex items-center justify-center sm:justify-start gap-6 sm:gap-9 mb-4 text-sm sm:text-base">
                                        <div title={`${formatExactNumber(profileData.postsCount)} total posts`}>
                                            <span className="font-bold text-zinc-950">
                                                {formatExactNumber(profileData.postsCount)}
                                            </span>{' '}
                                            <span className="text-zinc-600">posts</span>
                                        </div>
                                        <div title={formatExactNumber(profileData.followersCount)}>
                                            <span className="font-bold text-zinc-950">
                                                {formatCount(profileData.followersCount)}
                                            </span>{' '}
                                            <span className="text-zinc-600">followers</span>
                                        </div>
                                        <div title={formatExactNumber(profileData.followingCount)}>
                                            <span className="font-bold text-zinc-950">
                                                {formatCount(profileData.followingCount)}
                                            </span>{' '}
                                            <span className="text-zinc-600">following</span>
                                        </div>
                                    </div>

                                    {/* Name, Bio & Link */}
                                    <div className="space-y-1 text-sm">
                                        <p className="font-bold text-zinc-950">{profileData.fullName}</p>
                                        {profileData.bio && (
                                            <p className="text-zinc-700 whitespace-pre-wrap leading-relaxed max-w-xl mx-auto sm:mx-0">
                                                {profileData.bio}
                                            </p>
                                        )}
                                        {profileData.website && (
                                            <p className="text-xs font-semibold text-blue-600 break-all pt-0.5">
                                                {profileData.website}
                                            </p>
                                        )}
                                    </div>
                                </div>
                            </div>

                            {/* ─── 100% REAL INSTAGRAM HIGHLIGHTS ROW ───────────────── */}
                            {profileData.highlights && profileData.highlights.length > 0 && (
                                <div className="mt-7 pt-5 border-t border-zinc-100">
                                    <div className="flex items-center gap-5 sm:gap-7 overflow-x-auto pb-2">
                                        {profileData.highlights.map((hl) => (
                                            <button
                                                key={hl.id}
                                                type="button"
                                                onClick={() => openRealHighlight(hl)}
                                                className="flex flex-col items-center gap-1.5 flex-shrink-0 group cursor-pointer focus:outline-none"
                                                title={`Open "${hl.title}" highlight`}
                                            >
                                                <div className="w-[68px] h-[68px] sm:w-[78px] sm:h-[78px] rounded-full p-[2.5px] border border-zinc-300 group-hover:border-zinc-500 transition">
                                                    <div className="w-full h-full rounded-full p-[2px] bg-white overflow-hidden">
                                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                                        <img
                                                            src={hl.cover}
                                                            alt={hl.title}
                                                            referrerPolicy="no-referrer"
                                                            className="w-full h-full rounded-full object-cover group-hover:scale-105 transition-transform bg-zinc-100"
                                                        />
                                                    </div>
                                                </div>
                                                <span className="text-xs font-medium text-zinc-800 max-w-[78px] truncate">
                                                    {hl.title}
                                                </span>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* ─── INSTAGRAM PROFILE TABS (POSTS · REELS · CAROUSELS) ──── */}
                        <div className="border-t border-zinc-200 flex items-center justify-center gap-8 sm:gap-14">
                            {[
                                {
                                    id: 'posts',
                                    label: 'POSTS',
                                    count: postsList.length,
                                    icon: (
                                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                                            <rect x="3" y="3" width="18" height="18" rx="1" />
                                            <line x1="9" y1="3" x2="9" y2="21" />
                                            <line x1="15" y1="3" x2="15" y2="21" />
                                            <line x1="3" y1="9" x2="21" y2="9" />
                                            <line x1="3" y1="15" x2="21" y2="15" />
                                        </svg>
                                    ),
                                },
                                {
                                    id: 'reels',
                                    label: 'REELS',
                                    count: reelsList.length,
                                    icon: (
                                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                                            <rect x="2" y="2" width="20" height="20" rx="4" />
                                            <polygon points="10 8 16 12 10 16 10 8" fill="currentColor" />
                                        </svg>
                                    ),
                                },
                                {
                                    id: 'carousels',
                                    label: 'CAROUSELS',
                                    count: carouselsList.length,
                                    icon: (
                                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                                            <rect x="7" y="7" width="14" height="14" rx="2" />
                                            <path d="M5 17H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v1" />
                                        </svg>
                                    ),
                                },
                            ].map((t) => {
                                const active = activeTab === t.id;
                                return (
                                    <button
                                        key={t.id}
                                        type="button"
                                        onClick={() => setActiveTab(t.id)}
                                        className={`py-3.5 text-xs font-bold tracking-widest border-t-2 -mt-[1px] transition cursor-pointer flex items-center gap-1.5 ${
                                            active
                                                ? 'border-zinc-950 text-zinc-950'
                                                : 'border-transparent text-zinc-400 hover:text-zinc-700'
                                        }`}
                                    >
                                        {t.icon}
                                        <span>{t.label}</span>
                                        <span className="font-mono-code text-[10px] opacity-75">({t.count})</span>
                                    </button>
                                );
                            })}
                        </div>

                        {/* Actual Total Posts Subtitle Bar */}
                        {activeTab === 'posts' && !profileData.isPrivate && postsList.length > 0 && (
                            <div className="px-4 py-2 bg-zinc-50 border-t border-b border-zinc-100 flex items-center justify-between text-xs text-zinc-500">
                                <span>
                                    Showing latest <strong className="text-zinc-800">{postsList.length}</strong> of{' '}
                                    <strong className="text-zinc-800">{formatExactNumber(profileData.postsCount)}</strong> actual posts
                                </span>
                                <span>Click any post to view full album or video</span>
                            </div>
                        )}

                        {/* ─── MEDIA GRID (1:1 FOR POSTS, 9:16 VERTICAL FOR REELS) ──── */}
                        <div className="p-1 sm:p-2">
                            {currentGridItems.length > 0 ? (
                                <div className="grid grid-cols-3 gap-1 sm:gap-1.5">
                                    {currentGridItems.map((item, idx) => (
                                        <button
                                            key={item.id}
                                            type="button"
                                            onClick={() => openPostModal(currentGridItems, idx)}
                                            className={`relative ${
                                                activeTab === 'reels' ? 'aspect-[9/16]' : 'aspect-square'
                                            } overflow-hidden bg-zinc-100 group cursor-pointer focus:outline-none text-left`}
                                        >
                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                            <img
                                                src={item.proxiedThumbnail}
                                                alt={item.caption || `Media ${idx + 1}`}
                                                referrerPolicy="no-referrer"
                                                loading="lazy"
                                                className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                                            />

                                            {/* Top-right indicators */}
                                            <div className="absolute top-2 right-2 flex items-center gap-1 pointer-events-none">
                                                {item.isPinned && (
                                                    <span className="bg-black/65 text-white text-[10px] font-bold px-1.5 py-0.5 rounded">
                                                        Pinned
                                                    </span>
                                                )}
                                                {(item.slides?.length || 0) > 1 && (
                                                    <span className="bg-black/65 text-white p-1 rounded-md">
                                                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
                                                            <rect x="7" y="7" width="14" height="14" rx="2" />
                                                            <path d="M5 17H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v1" />
                                                        </svg>
                                                    </span>
                                                )}
                                                {item.isVideo && (
                                                    <span className="bg-black/65 text-white p-1 rounded-md">
                                                        <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
                                                            <polygon points="6 4 20 12 6 20 6 4" />
                                                        </svg>
                                                    </span>
                                                )}
                                            </div>

                                            {/* Bottom-left Reel views/play badge */}
                                            {activeTab === 'reels' && (
                                                <div className="absolute bottom-2 left-2 flex items-center gap-1 text-white text-xs font-bold drop-shadow pointer-events-none">
                                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                                                        <polygon points="6 4 20 12 6 20 6 4" />
                                                    </svg>
                                                    <span>{item.views > 0 ? formatCount(item.views) : 'Reel'}</span>
                                                </div>
                                            )}

                                            {/* Hover Overlay */}
                                            <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center p-3 text-white">
                                                <div className="flex items-center gap-4 text-xs sm:text-sm font-bold">
                                                    {item.likes > 0 && <span>♥ {formatCount(item.likes)}</span>}
                                                    {item.comments > 0 && <span>💬 {formatCount(item.comments)}</span>}
                                                    {item.likes === 0 && item.comments === 0 && (
                                                        <span>{item.isVideo ? '▶ Watch Video' : 'Open Post'}</span>
                                                    )}
                                                </div>
                                                {(item.slides?.length || 0) > 1 && (
                                                    <span className="text-[11px] text-white/85 mt-1">
                                                        {item.slides.length} slides
                                                    </span>
                                                )}
                                            </div>
                                        </button>
                                    ))}
                                </div>
                            ) : (
                                <div className="py-16 text-center text-zinc-500 text-sm">
                                    {profileData.isPrivate
                                        ? 'This account is private. Media is only visible to approved followers.'
                                        : activeTab === 'reels'
                                        ? 'No reels or videos posted on this account.'
                                        : activeTab === 'carousels'
                                        ? 'No multi-photo carousel albums in recent posts.'
                                        : 'No posts published on this account.'}
                                </div>
                            )}
                        </div>
                    </div>
                )}
            </div>

            {/* ─── HD PROFILE PICTURE MODAL ──────────────────────────────────────── */}
            {showAvatarModal && profileData && hasRealAvatar && (
                <div
                    onClick={() => setShowAvatarModal(false)}
                    className="fixed inset-0 z-[80] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        className="bg-white rounded-2xl p-5 max-w-md w-full text-center relative shadow-2xl"
                    >
                        <button
                            type="button"
                            onClick={() => setShowAvatarModal(false)}
                            className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full bg-zinc-100 hover:bg-zinc-200 text-zinc-700 font-bold flex items-center justify-center cursor-pointer"
                            aria-label="Close"
                        >
                            ✕
                        </button>
                        <h3 className="font-bold text-zinc-950 text-base">@{profileData.username}</h3>
                        <p className="text-xs text-zinc-500 mb-4">Profile Picture</p>
                        <div className="aspect-square w-full rounded-xl overflow-hidden bg-zinc-100 border border-zinc-200 mb-4">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                                src={profileData.proxiedPic}
                                alt={profileData.username}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                            />
                        </div>
                        {profileData.downloadPic && (
                            <button
                                type="button"
                                disabled={Boolean(downloadingKey)}
                                onClick={() =>
                                    triggerDownload(
                                        profileData.downloadPic,
                                        `${profileData.username}_avatar_hd.jpg`,
                                        'modal-avatar'
                                    )
                                }
                                className="btn-dark w-full justify-center py-2.5 text-sm"
                            >
                                {downloadingKey === 'modal-avatar' ? 'Downloading…' : 'Download HD Profile Picture'}
                            </button>
                        )}
                    </div>
                </div>
            )}

            {/* ─── IN-APP POST & REEL LIGHTBOX MODAL ────────────────────────────── */}
            {activePost && profileData && (
                <div
                    onClick={closePostModal}
                    className="fixed inset-0 z-[85] bg-black/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-6"
                >
                    {activePostIndex > 0 && (
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                openPostModal(activePostList, activePostIndex - 1);
                            }}
                            className="hidden md:flex fixed left-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 hover:bg-white text-zinc-900 items-center justify-center shadow-lg cursor-pointer z-10 font-bold text-xl"
                            aria-label="Previous post"
                        >
                            ‹
                        </button>
                    )}
                    {activePostIndex < activePostList.length - 1 && (
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                openPostModal(activePostList, activePostIndex + 1);
                            }}
                            className="hidden md:flex fixed right-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 hover:bg-white text-zinc-900 items-center justify-center shadow-lg cursor-pointer z-10 font-bold text-xl"
                            aria-label="Next post"
                        >
                            ›
                        </button>
                    )}

                    <div
                        onClick={(e) => e.stopPropagation()}
                        className="bg-white rounded-2xl overflow-hidden max-w-4xl w-full max-h-[90vh] grid grid-cols-1 md:grid-cols-12 shadow-2xl relative"
                    >
                        <button
                            type="button"
                            onClick={closePostModal}
                            className="absolute top-3 right-3 z-20 w-8 h-8 rounded-full bg-black/60 hover:bg-black/80 text-white font-bold flex items-center justify-center cursor-pointer"
                            aria-label="Close"
                        >
                            ✕
                        </button>

                        {/* Left Media Stage */}
                        <div className="md:col-span-7 bg-zinc-950 flex items-center justify-center relative min-h-[320px] max-h-[65vh] md:max-h-[85vh]">
                            {activePost.isVideo && resolvedVideo?.proxiedVideoUrl ? (
                                <video
                                    key={resolvedVideo.proxiedVideoUrl}
                                    src={resolvedVideo.proxiedVideoUrl}
                                    poster={activePost.proxiedThumbnail}
                                    controls
                                    autoPlay
                                    playsInline
                                    className="w-full h-full max-h-[65vh] md:max-h-[85vh] object-contain"
                                />
                            ) : (
                                <>
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                        src={currentSlide?.proxiedUrl || activePost.proxiedThumbnail}
                                        alt={activePost.caption || 'Instagram media'}
                                        referrerPolicy="no-referrer"
                                        className="w-full h-full max-h-[65vh] md:max-h-[85vh] object-contain"
                                    />

                                    {activePost.isVideo && (
                                        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/35">
                                            {loadingVideo ? (
                                                <div className="px-5 py-3 rounded-full bg-white/95 text-zinc-950 font-bold text-sm shadow-xl flex items-center gap-2.5">
                                                    <LoadingSpinner size="sm" />
                                                    <span>Loading Reel / Video…</span>
                                                </div>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={() => resolveVideoForPost(activePost)}
                                                    className="px-5 py-3 rounded-full bg-white/95 hover:bg-white text-zinc-950 font-bold text-sm shadow-xl flex items-center gap-2 cursor-pointer"
                                                >
                                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                                                        <polygon points="6 4 20 12 6 20 6 4" />
                                                    </svg>
                                                    <span>Play Video</span>
                                                </button>
                                            )}
                                            {videoErr && (
                                                <p className="mt-2 px-3 py-1 rounded-lg bg-black/80 text-rose-300 text-xs max-w-xs text-center">
                                                    {videoErr}
                                                </p>
                                            )}
                                        </div>
                                    )}

                                    {!activePost.isVideo && (activePost.slides?.length || 0) > 1 && (
                                        <>
                                            {activeSlideIndex > 0 && (
                                                <button
                                                    type="button"
                                                    onClick={() => setActiveSlideIndex((s) => s - 1)}
                                                    className="absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 text-zinc-900 font-bold flex items-center justify-center shadow cursor-pointer"
                                                >
                                                    ‹
                                                </button>
                                            )}
                                            {activeSlideIndex < activePost.slides.length - 1 && (
                                                <button
                                                    type="button"
                                                    onClick={() => setActiveSlideIndex((s) => s + 1)}
                                                    className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 text-zinc-900 font-bold flex items-center justify-center shadow cursor-pointer"
                                                >
                                                    ›
                                                </button>
                                            )}
                                            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 bg-black/55 px-2.5 py-1 rounded-full">
                                                {activePost.slides.map((_, sIdx) => (
                                                    <button
                                                        key={sIdx}
                                                        type="button"
                                                        onClick={() => setActiveSlideIndex(sIdx)}
                                                        className={`w-1.5 h-1.5 rounded-full cursor-pointer transition ${
                                                            sIdx === activeSlideIndex ? 'bg-white scale-125' : 'bg-white/40'
                                                        }`}
                                                        aria-label={`Slide ${sIdx + 1}`}
                                                    />
                                                ))}
                                            </div>
                                        </>
                                    )}
                                </>
                            )}
                        </div>

                        {/* Right Details Panel */}
                        <div className="md:col-span-5 flex flex-col max-h-[35vh] md:max-h-[85vh] bg-white">
                            <div className="p-4 border-b border-zinc-100 flex items-center gap-3 pr-12">
                                <div className="w-8 h-8 rounded-full overflow-hidden border border-zinc-200 flex-shrink-0">
                                    {hasRealAvatar ? (
                                        /* eslint-disable-next-line @next/next/no-img-element */
                                        <img
                                            src={profileData.proxiedPic}
                                            alt={profileData.username}
                                            referrerPolicy="no-referrer"
                                            className="w-full h-full object-cover"
                                        />
                                    ) : (
                                        <NoProfilePicAvatar />
                                    )}
                                </div>
                                <div className="min-w-0">
                                    <div className="flex items-center gap-1">
                                        <span className="font-bold text-sm text-zinc-950 truncate">
                                            {profileData.username}
                                        </span>
                                        {profileData.isVerified && (
                                            <span className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-full bg-sky-500 text-white">
                                                <svg className="w-2.5 h-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2">
                                                    <polyline points="20 6 9 17 4 12" />
                                                </svg>
                                            </span>
                                        )}
                                    </div>
                                    {activePost.takenAt && (
                                        <p className="text-[11px] text-zinc-400">{formatDate(activePost.takenAt)}</p>
                                    )}
                                </div>
                            </div>

                            <div className="p-4 flex-1 overflow-y-auto text-sm text-zinc-800 leading-relaxed whitespace-pre-wrap">
                                {activePost.caption || resolvedVideo?.caption ? (
                                    <p>
                                        <span className="font-bold text-zinc-950 mr-1.5">{profileData.username}</span>
                                        {activePost.caption || resolvedVideo?.caption}
                                    </p>
                                ) : (
                                    <p className="text-zinc-400 italic">No caption on this post.</p>
                                )}
                            </div>

                            <div className="p-4 border-t border-zinc-100 bg-zinc-50/70 space-y-3">
                                <div className="flex items-center justify-between text-xs font-semibold text-zinc-600">
                                    <div className="flex items-center gap-3">
                                        {activePost.likes > 0 && <span>♥ {formatCount(activePost.likes)}</span>}
                                        {activePost.comments > 0 && <span>💬 {formatCount(activePost.comments)}</span>}
                                        {!activePost.isVideo && (activePost.slides?.length || 0) > 1 && (
                                            <span>
                                                Slide {activeSlideIndex + 1} / {activePost.slides.length}
                                            </span>
                                        )}
                                    </div>
                                    <span>
                                        {activePostIndex + 1} of {activePostList.length}
                                    </span>
                                </div>

                                <button
                                    type="button"
                                    disabled={
                                        Boolean(downloadingKey) ||
                                        (activePost.isVideo && loadingVideo && !resolvedVideo?.downloadVideoUrl)
                                    }
                                    onClick={() => {
                                        if (activePost.isVideo && resolvedVideo?.downloadVideoUrl) {
                                            triggerDownload(
                                                resolvedVideo.downloadVideoUrl,
                                                resolvedVideo.filename || `${profileData.username}_${activePost.id}.mp4`,
                                                `post-${activePost.id}`
                                            );
                                        } else {
                                            const dlUrl = currentSlide?.downloadUrl || activePost.downloadThumbnail;
                                            triggerDownload(
                                                dlUrl,
                                                `${profileData.username}_${activePost.id}_${activeSlideIndex + 1}.jpg`,
                                                `post-${activePost.id}`
                                            );
                                        }
                                    }}
                                    className="btn-primary w-full justify-center py-2.5 text-xs disabled:opacity-50"
                                >
                                    {downloadingKey === `post-${activePost.id}`
                                        ? 'Downloading…'
                                        : activePost.isVideo
                                        ? resolvedVideo?.downloadVideoUrl
                                            ? 'Download Video (MP4)'
                                            : 'Preparing Video…'
                                        : 'Download Photo (HD)'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* ─── REAL HIGHLIGHT & ACTIVE STORY VIEWER MODAL ────────────────────── */}
            {storyViewer && profileData && (
                <div
                    onClick={() => setStoryViewer(null)}
                    className="fixed inset-0 z-[90] bg-zinc-950/95 backdrop-blur-md flex items-center justify-center p-4"
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        className="relative w-full max-w-[400px] aspect-[9/16] max-h-[88vh] rounded-2xl overflow-hidden bg-black shadow-2xl border border-white/12 flex flex-col"
                    >
                        {/* Top Segmented Story Progress Bars */}
                        {storyViewer.items.length > 0 && (
                            <div className="absolute top-3 left-3 right-3 z-20 flex gap-1">
                                {storyViewer.items.map((_, idx) => (
                                    <div key={idx} className="h-[3px] flex-1 rounded-full bg-white/30 overflow-hidden">
                                        <div
                                            className="h-full bg-white transition-all duration-200"
                                            style={{ width: idx <= storySlideIdx ? '100%' : '0%' }}
                                        />
                                    </div>
                                ))}
                            </div>
                        )}

                        {/* Story Header */}
                        <div className="absolute top-6 left-3 right-3 z-20 flex items-center justify-between text-white">
                            <div className="flex items-center gap-2.5 min-w-0">
                                <div className="w-8 h-8 rounded-full overflow-hidden border border-white/40 flex-shrink-0">
                                    {hasRealAvatar ? (
                                        /* eslint-disable-next-line @next/next/no-img-element */
                                        <img
                                            src={profileData.proxiedPic}
                                            alt={profileData.username}
                                            referrerPolicy="no-referrer"
                                            className="w-full h-full object-cover"
                                        />
                                    ) : (
                                        <NoProfilePicAvatar />
                                    )}
                                </div>
                                <div className="min-w-0">
                                    <p className="text-xs font-bold leading-tight truncate">
                                        {profileData.username}
                                    </p>
                                    <p className="text-[11px] text-white/75 truncate">
                                        {storyViewer.title}
                                        {currentStoryItem?.takenAt ? ` · ${formatDate(currentStoryItem.takenAt)}` : ''}
                                    </p>
                                </div>
                            </div>

                            <div className="flex items-center gap-1.5 flex-shrink-0">
                                {storyViewer.mode === 'story' && hasRealAvatar && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setStoryViewer(null);
                                            setShowAvatarModal(true);
                                        }}
                                        className="px-2.5 py-1 rounded-full bg-white/15 hover:bg-white/25 text-white text-[11px] font-semibold cursor-pointer"
                                    >
                                        HD Avatar
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() => setStoryViewer(null)}
                                    className="w-8 h-8 rounded-full bg-black/45 hover:bg-black/75 text-white flex items-center justify-center font-bold cursor-pointer"
                                    aria-label="Close viewer"
                                >
                                    ✕
                                </button>
                            </div>
                        </div>

                        {/* Story Body */}
                        {storyViewer.loading ? (
                            <div className="flex-1 flex flex-col items-center justify-center text-white gap-3 p-6">
                                <LoadingSpinner size="lg" />
                                <p className="text-xs font-semibold text-zinc-300">
                                    Loading {storyViewer.mode === 'story' ? 'active story' : 'highlight slides'}…
                                </p>
                            </div>
                        ) : storyViewer.error ? (
                            <div className="flex-1 flex flex-col items-center justify-center text-center text-white p-6 gap-3">
                                <p className="text-sm font-bold text-rose-300">{storyViewer.error}</p>
                                <button
                                    type="button"
                                    onClick={() => setStoryViewer(null)}
                                    className="px-4 py-2 rounded-full bg-white/15 text-xs font-bold cursor-pointer"
                                >
                                    Close
                                </button>
                            </div>
                        ) : storyViewer.gated ? (
                            <div className="flex-1 flex flex-col items-center justify-center text-center text-white p-7 gap-4">
                                <div className="w-16 h-16 rounded-full p-[2.5px] bg-gradient-to-tr from-yellow-400 via-pink-500 to-purple-600">
                                    <div className="w-full h-full rounded-full overflow-hidden bg-black">
                                        {hasRealAvatar ? (
                                            /* eslint-disable-next-line @next/next/no-img-element */
                                            <img
                                                src={profileData.proxiedPic}
                                                alt={profileData.username}
                                                className="w-full h-full object-cover"
                                            />
                                        ) : (
                                            <NoProfilePicAvatar />
                                        )}
                                    </div>
                                </div>
                                <div>
                                    <p className="text-sm font-bold text-white mb-1">
                                        Active Story Posted {formatTimeAgo(profileData.latestStoryTimestamp)}
                                    </p>
                                    <p className="text-xs text-zinc-400 leading-relaxed">
                                        @{profileData.username} currently has a live 24-hour story, which Instagram restricts to logged-in sessions. All saved Highlights, Reels, and Posts on this profile are unlocked and viewable right here.
                                    </p>
                                </div>
                                {profileData.highlights?.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => openRealHighlight(profileData.highlights[0])}
                                        className="px-5 py-2.5 rounded-full bg-white text-zinc-950 text-xs font-bold hover:bg-zinc-200 transition cursor-pointer"
                                    >
                                        Watch Latest Highlight (“{profileData.highlights[0].title}”)
                                    </button>
                                )}
                            </div>
                        ) : (
                            currentStoryItem && (
                                <>
                                    <div className="flex-1 flex items-center justify-center bg-black overflow-hidden">
                                        {currentStoryItem.isVideo && currentStoryItem.proxiedVideoUrl ? (
                                            <video
                                                key={currentStoryItem.proxiedVideoUrl}
                                                src={currentStoryItem.proxiedVideoUrl}
                                                poster={currentStoryItem.proxiedImageUrl}
                                                controls
                                                autoPlay
                                                playsInline
                                                onEnded={() => {
                                                    if (storySlideIdx < storyViewer.items.length - 1) {
                                                        setStorySlideIdx((i) => i + 1);
                                                    }
                                                }}
                                                className="w-full h-full object-contain bg-black"
                                            />
                                        ) : (
                                            /* eslint-disable-next-line @next/next/no-img-element */
                                            <img
                                                src={currentStoryItem.proxiedImageUrl}
                                                alt={storyViewer.title}
                                                referrerPolicy="no-referrer"
                                                className="w-full h-full object-contain bg-black"
                                            />
                                        )}
                                    </div>

                                    {/* Left / Right Navigation Arrows */}
                                    {storyViewer.items.length > 1 && (
                                        <>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setStorySlideIdx((i) =>
                                                        i > 0 ? i - 1 : storyViewer.items.length - 1
                                                    )
                                                }
                                                className="absolute left-2.5 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-black/50 hover:bg-black/80 text-white font-bold flex items-center justify-center cursor-pointer"
                                                aria-label="Previous slide"
                                            >
                                                ‹
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setStorySlideIdx((i) =>
                                                        i < storyViewer.items.length - 1 ? i + 1 : 0
                                                    )
                                                }
                                                className="absolute right-2.5 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-black/50 hover:bg-black/80 text-white font-bold flex items-center justify-center cursor-pointer"
                                                aria-label="Next slide"
                                            >
                                                ›
                                            </button>
                                        </>
                                    )}

                                    {/* Bottom Download Bar */}
                                    <div className="p-3.5 bg-zinc-950/90 border-t border-white/10 z-20 flex items-center justify-between text-white">
                                        <span className="text-[11px] font-mono-code text-white/70">
                                            {storySlideIdx + 1} / {storyViewer.items.length}{' '}
                                            {currentStoryItem.isVideo ? '· Video' : '· Photo'}
                                        </span>
                                        {currentStoryItem.downloadUrl && (
                                            <button
                                                type="button"
                                                disabled={Boolean(downloadingKey)}
                                                onClick={() =>
                                                    triggerDownload(
                                                        currentStoryItem.downloadUrl,
                                                        currentStoryItem.filename || `highlight_${storySlideIdx + 1}`,
                                                        `hl-${currentStoryItem.id}`
                                                    )
                                                }
                                                className="px-4 py-1.5 rounded-full bg-white text-zinc-950 text-xs font-bold hover:bg-zinc-200 transition cursor-pointer disabled:opacity-50"
                                            >
                                                {downloadingKey === `hl-${currentStoryItem.id}`
                                                    ? 'Downloading…'
                                                    : `Download ${currentStoryItem.isVideo ? 'Video' : 'Photo'}`}
                                            </button>
                                        )}
                                    </div>
                                </>
                            )
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}

export default function InstagramStalkerPage() {
    return (
        <Suspense
            fallback={
                <div className="min-h-screen flex items-center justify-center">
                    <LoadingSpinner size="lg" />
                </div>
            }
        >
            <InstagramViewerContent />
        </Suspense>
    );
}
