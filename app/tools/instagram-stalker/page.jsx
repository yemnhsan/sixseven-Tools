'use client';

import { useState, useEffect, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import LoadingSpinner from '@/components/LoadingSpinner';
import ErrorMessage from '@/components/ErrorMessage';

function formatNumber(num) {
    if (!num && num !== 0) return '0';
    if (typeof num === 'string') return num;
    if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
    if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
    return num.toString();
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

function InstagramViewerContent() {
    const searchParams = useSearchParams();
    const [input, setInput] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [profileData, setProfileData] = useState(null);
    const [activeTab, setActiveTab] = useState('all'); // 'all' | 'reels' | 'carousels'

    // In-App Modals (ZERO redirects to instagram.com!)
    const [showAvatarModal, setShowAvatarModal] = useState(false);
    const [activePostIndex, setActivePostIndex] = useState(null);
    const [activeSlideIndex, setActiveSlideIndex] = useState(0);
    const [videoBlobUrl, setVideoBlobUrl] = useState(null);
    const [loadingVideo, setLoadingVideo] = useState(false);
    const [videoErr, setVideoErr] = useState('');

    // In-App Story / Highlight Viewer Modal
    const [activeHighlight, setActiveHighlight] = useState(null);
    const [highlightSlideIdx, setHighlightSlideIdx] = useState(0);

    const fetchProfile = useCallback(async (handleOrUrl) => {
        const clean = (handleOrUrl || '').trim();
        if (!clean) {
            setError('Please enter an Instagram username or profile link.');
            return;
        }

        setLoading(true);
        setError('');
        setProfileData(null);
        setActiveTab('all');
        setActivePostIndex(null);
        setActiveHighlight(null);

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

    // Auto-load if navigated via ?u=username (e.g. from Non-Followers Checker)
    useEffect(() => {
        const u = searchParams.get('u');
        if (u) {
            setInput(u);
            fetchProfile(u);
        }
    }, [searchParams, fetchProfile]);

    // Cleanup video object URL when switching or closing post modal
    useEffect(() => {
        return () => {
            if (videoBlobUrl) URL.revokeObjectURL(videoBlobUrl);
        };
    }, [videoBlobUrl]);

    const visiblePosts = (profileData?.posts || []).filter((p) => {
        if (activeTab === 'reels') return p.isVideo;
        if (activeTab === 'carousels') return p.isCarousel || (p.slides?.length || 0) > 1;
        return true;
    });

    const activePost = activePostIndex !== null ? visiblePosts[activePostIndex] : null;

    const openPostModal = (idx) => {
        if (videoBlobUrl) {
            URL.revokeObjectURL(videoBlobUrl);
            setVideoBlobUrl(null);
        }
        setVideoErr('');
        setLoadingVideo(false);
        setActivePostIndex(idx);
        setActiveSlideIndex(0);
    };

    const closePostModal = () => {
        if (videoBlobUrl) {
            URL.revokeObjectURL(videoBlobUrl);
            setVideoBlobUrl(null);
        }
        setVideoErr('');
        setLoadingVideo(false);
        setActivePostIndex(null);
    };

    // Keyboard navigation for Post Lightbox & Highlight Story Player
    useEffect(() => {
        const onKeyDown = (e) => {
            if (e.key === 'Escape') {
                setShowAvatarModal(false);
                closePostModal();
                setActiveHighlight(null);
            } else if (activeHighlight) {
                if (e.key === 'ArrowRight') {
                    setHighlightSlideIdx((i) =>
                        i < activeHighlight.items.length - 1 ? i + 1 : 0
                    );
                } else if (e.key === 'ArrowLeft') {
                    setHighlightSlideIdx((i) =>
                        i > 0 ? i - 1 : activeHighlight.items.length - 1
                    );
                }
            } else if (activePost) {
                const slidesCount = activePost.slides?.length || 1;
                if (e.key === 'ArrowRight') {
                    if (activeSlideIndex < slidesCount - 1) {
                        setActiveSlideIndex((s) => s + 1);
                    } else if (activePostIndex < visiblePosts.length - 1) {
                        openPostModal(activePostIndex + 1);
                    }
                } else if (e.key === 'ArrowLeft') {
                    if (activeSlideIndex > 0) {
                        setActiveSlideIndex((s) => s - 1);
                    } else if (activePostIndex > 0) {
                        openPostModal(activePostIndex - 1);
                    }
                }
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    });

    // Play video post directly in-app using our own /api/download stream (no redirect!)
    const handlePlayVideoInApp = async (post) => {
        if (!post?.postUrl) return;
        setLoadingVideo(true);
        setVideoErr('');
        try {
            const res = await fetch('/api/download', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ url: post.postUrl, format: 'mp4', quality: '720' }),
            });
            if (!res.ok) {
                const data = await res.json().catch(() => ({}));
                throw new Error(data.error || 'Could not load video stream.');
            }
            const blob = await res.blob();
            const objUrl = URL.createObjectURL(blob);
            setVideoBlobUrl(objUrl);
        } catch (err) {
            setVideoErr(err.message || 'Video preview unavailable for this post.');
        } finally {
            setLoadingVideo(false);
        }
    };

    const currentSlide = activePost?.slides?.[activeSlideIndex] || null;

    return (
        <div className="min-h-screen py-8 sm:py-10 px-4 sm:px-6" style={{ background: 'var(--bg-base)' }}>
            <div className="max-w-4xl mx-auto">
                {/* Top Navigation */}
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

                {/* Search Header Bar */}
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
                                Instagram Viewer
                            </h1>
                        </div>
                        <span className="text-xs font-medium text-zinc-500">
                            Full in-app viewer — posts, carousels, highlights &amp; HD avatars right here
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
                                placeholder="Username or profile link (e.g. cristiano, nasa, instagram.com/leomessi)…"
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

                    {/* Quick Picks */}
                    <div className="flex items-center gap-2 mt-3.5 text-xs flex-wrap">
                        <span className="font-semibold text-zinc-400">Try:</span>
                        {['cristiano', 'leomessi', 'nasa', 'instagram'].map((handle) => (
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

                {/* Loading Skeleton (Authentic Instagram Profile Skeleton) */}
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
                        <div className="flex gap-5 py-6 overflow-hidden">
                            {[1, 2, 3, 4].map((n) => (
                                <div key={n} className="flex flex-col items-center gap-2">
                                    <div className="w-16 h-16 rounded-full bg-zinc-200" />
                                    <div className="w-12 h-2.5 bg-zinc-100 rounded" />
                                </div>
                            ))}
                        </div>
                        <div className="grid grid-cols-3 gap-1.5 sm:gap-3 pt-4">
                            {[1, 2, 3, 4, 5, 6].map((n) => (
                                <div key={n} className="aspect-square bg-zinc-200 rounded-md" />
                            ))}
                        </div>
                    </div>
                )}

                {/* ─── AUTHENTIC IN-APP INSTAGRAM PROFILE UI ─────────────────────── */}
                {profileData && !loading && (
                    <div className="bg-white border border-zinc-200 rounded-2xl overflow-hidden shadow-xs">
                        {/* Profile Top Section (Instagram Desktop Layout) */}
                        <div className="p-6 sm:p-8 sm:pb-6">
                            <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6 sm:gap-10">
                                {/* Story-Ring Profile Picture — opens HD Modal in-app */}
                                <div className="flex flex-col items-center flex-shrink-0">
                                    <button
                                        type="button"
                                        onClick={() => setShowAvatarModal(true)}
                                        className="relative w-28 h-28 sm:w-36 sm:h-36 rounded-full p-[3px] bg-gradient-to-tr from-yellow-400 via-pink-500 to-purple-600 cursor-pointer group focus:outline-none"
                                        title="View Full HD Profile Picture"
                                    >
                                        <div className="w-full h-full rounded-full p-[3px] bg-white overflow-hidden">
                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                            <img
                                                src={profileData.proxiedPic || profileData.profilePicUrl}
                                                alt={profileData.username}
                                                referrerPolicy="no-referrer"
                                                className="w-full h-full rounded-full object-cover group-hover:scale-105 transition-transform duration-200 bg-zinc-100"
                                            />
                                        </div>
                                        <span className="absolute inset-0 rounded-full bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-bold">
                                            View HD
                                        </span>
                                    </button>
                                </div>

                                {/* Right Info Column */}
                                <div className="flex-1 min-w-0 text-center sm:text-left w-full">
                                    {/* Username + Verified + Actions */}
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

                                        {profileData.downloadPic && (
                                            <a
                                                href={profileData.downloadPic}
                                                download={`${profileData.username}_profile_hd.jpg`}
                                                className="sm:ml-auto inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-bold transition"
                                                style={{ textDecoration: 'none' }}
                                            >
                                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                                                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                                                    <polyline points="7 10 12 15 17 10" />
                                                    <line x1="12" y1="15" x2="12" y2="3" />
                                                </svg>
                                                Save HD Photo
                                            </a>
                                        )}
                                    </div>

                                    {/* Instagram Horizontal Stats Row */}
                                    <div className="flex items-center justify-center sm:justify-start gap-6 sm:gap-9 mb-4 text-sm sm:text-base">
                                        <div>
                                            <span className="font-bold text-zinc-950">{formatNumber(profileData.postsCount)}</span>{' '}
                                            <span className="text-zinc-600">posts</span>
                                        </div>
                                        <div>
                                            <span className="font-bold text-zinc-950">{formatNumber(profileData.followersCount)}</span>{' '}
                                            <span className="text-zinc-600">followers</span>
                                        </div>
                                        <div>
                                            <span className="font-bold text-zinc-950">{formatNumber(profileData.followingCount)}</span>{' '}
                                            <span className="text-zinc-600">following</span>
                                        </div>
                                    </div>

                                    {/* Full Name & Bio */}
                                    <div className="space-y-1 text-sm">
                                        <p className="font-bold text-zinc-950">{profileData.fullName}</p>
                                        {profileData.bio && (
                                            <p className="text-zinc-700 whitespace-pre-wrap leading-relaxed max-w-xl mx-auto sm:mx-0">
                                                {profileData.bio}
                                            </p>
                                        )}
                                        {profileData.website && (
                                            <p className="text-xs font-semibold text-blue-600 break-all">
                                                {profileData.website}
                                            </p>
                                        )}
                                    </div>
                                </div>
                            </div>

                            {/* ─── INSTAGRAM HIGHLIGHTS / STORY TRAY (100% IN-APP) ─── */}
                            {profileData.highlights && profileData.highlights.length > 0 && (
                                <div className="mt-7 pt-5 border-t border-zinc-100">
                                    <div className="flex items-center gap-5 sm:gap-7 overflow-x-auto pb-2">
                                        {profileData.highlights.map((hl) => (
                                            <button
                                                key={hl.id}
                                                type="button"
                                                onClick={() => {
                                                    setActiveHighlight(hl);
                                                    setHighlightSlideIdx(0);
                                                }}
                                                className="flex flex-col items-center gap-1.5 flex-shrink-0 group cursor-pointer focus:outline-none"
                                            >
                                                <div className="w-[68px] h-[68px] sm:w-[76px] sm:h-[76px] rounded-full p-[2px] border border-zinc-300 group-hover:border-pink-500 transition">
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
                                                <span className="text-xs font-semibold text-zinc-800 max-w-[76px] truncate">
                                                    {hl.title}
                                                </span>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* ─── INSTAGRAM PROFILE TABS ───────────────────────────── */}
                        <div className="border-t border-zinc-200 flex items-center justify-center gap-8 sm:gap-14">
                            {[
                                { id: 'all', label: 'POSTS', count: profileData.posts?.length || 0 },
                                {
                                    id: 'carousels',
                                    label: 'ALBUMS',
                                    count: (profileData.posts || []).filter((p) => p.isCarousel || (p.slides?.length || 0) > 1).length,
                                },
                                {
                                    id: 'reels',
                                    label: 'REELS / VIDEO',
                                    count: (profileData.posts || []).filter((p) => p.isVideo).length,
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
                                        <span>{t.label}</span>
                                        <span className="font-mono-code text-[10px] opacity-75">({t.count})</span>
                                    </button>
                                );
                            })}
                        </div>

                        {/* ─── AUTHENTIC 3-COLUMN INSTAGRAM MEDIA GRID ──────────── */}
                        <div className="p-1 sm:p-2">
                            {visiblePosts.length > 0 ? (
                                <div className="grid grid-cols-3 gap-1 sm:gap-1.5">
                                    {visiblePosts.map((post, idx) => (
                                        <button
                                            key={post.id}
                                            type="button"
                                            onClick={() => openPostModal(idx)}
                                            className="relative aspect-square overflow-hidden bg-zinc-100 group cursor-pointer focus:outline-none text-left"
                                        >
                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                            <img
                                                src={post.proxiedThumbnail}
                                                alt={post.caption || `Post ${idx + 1}`}
                                                referrerPolicy="no-referrer"
                                                loading="lazy"
                                                className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                                            />

                                            {/* Top-right media badges (Carousel / Video / Pinned) */}
                                            <div className="absolute top-2 right-2 flex items-center gap-1 pointer-events-none">
                                                {post.isPinned && (
                                                    <span className="bg-black/65 text-white text-[10px] font-bold px-1.5 py-0.5 rounded">
                                                        Pinned
                                                    </span>
                                                )}
                                                {(post.slides?.length || 0) > 1 && (
                                                    <span className="bg-black/65 text-white p-1 rounded-md">
                                                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
                                                            <rect x="7" y="7" width="14" height="14" rx="2" />
                                                            <path d="M5 17H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v1" />
                                                        </svg>
                                                    </span>
                                                )}
                                                {post.isVideo && (
                                                    <span className="bg-black/65 text-white p-1 rounded-md">
                                                        <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
                                                            <polygon points="6 4 20 12 6 20 6 4" />
                                                        </svg>
                                                    </span>
                                                )}
                                            </div>

                                            {/* Instagram Hover Overlay */}
                                            <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center p-3 text-white">
                                                <div className="flex items-center gap-4 text-xs sm:text-sm font-bold">
                                                    {post.likes > 0 && (
                                                        <span className="flex items-center gap-1">
                                                            ♥ {formatNumber(post.likes)}
                                                        </span>
                                                    )}
                                                    {post.comments > 0 && (
                                                        <span className="flex items-center gap-1">
                                                            💬 {formatNumber(post.comments)}
                                                        </span>
                                                    )}
                                                    {post.likes === 0 && post.comments === 0 && (
                                                        <span>View Full Post</span>
                                                    )}
                                                </div>
                                                {(post.slides?.length || 0) > 1 && (
                                                    <span className="text-[11px] text-white/85 mt-1">
                                                        {post.slides.length} photos
                                                    </span>
                                                )}
                                            </div>
                                        </button>
                                    ))}
                                </div>
                            ) : (
                                <div className="py-16 text-center text-zinc-500 text-sm">
                                    {profileData.isPrivate
                                        ? 'This account is private. Posts are hidden by Instagram.'
                                        : 'No media items in this tab.'}
                                </div>
                            )}
                        </div>
                    </div>
                )}
            </div>

            {/* ─── IN-APP HD PROFILE PICTURE MODAL ───────────────────────────────── */}
            {showAvatarModal && profileData && (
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
                        <p className="text-xs text-zinc-500 mb-4">Full-Resolution Profile Picture</p>
                        <div className="aspect-square w-full rounded-xl overflow-hidden bg-zinc-100 border border-zinc-200 mb-4">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                                src={profileData.proxiedPic || profileData.profilePicUrl}
                                alt={profileData.username}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                            />
                        </div>
                        {profileData.downloadPic && (
                            <a
                                href={profileData.downloadPic}
                                download={`${profileData.username}_profile_hd.jpg`}
                                className="btn-dark w-full justify-center py-2.5 text-sm"
                                style={{ textDecoration: 'none' }}
                            >
                                Download HD Profile Picture
                            </a>
                        )}
                    </div>
                </div>
            )}

            {/* ─── IN-APP INSTAGRAM POST LIGHTBOX (NO REDIRECT TO INSTAGRAM!) ──── */}
            {activePost && profileData && (
                <div
                    onClick={closePostModal}
                    className="fixed inset-0 z-[85] bg-black/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-6"
                >
                    {/* Previous / Next Post Arrows */}
                    {activePostIndex > 0 && (
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                openPostModal(activePostIndex - 1);
                            }}
                            className="hidden md:flex fixed left-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 hover:bg-white text-zinc-900 items-center justify-center shadow-lg cursor-pointer z-10"
                            aria-label="Previous post"
                        >
                            ‹
                        </button>
                    )}
                    {activePostIndex < visiblePosts.length - 1 && (
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                openPostModal(activePostIndex + 1);
                            }}
                            className="hidden md:flex fixed right-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 hover:bg-white text-zinc-900 items-center justify-center shadow-lg cursor-pointer z-10"
                            aria-label="Next post"
                        >
                            ›
                        </button>
                    )}

                    <div
                        onClick={(e) => e.stopPropagation()}
                        className="bg-white rounded-2xl overflow-hidden max-w-4xl w-full max-h-[90vh] grid grid-cols-1 md:grid-cols-12 shadow-2xl relative"
                    >
                        {/* Close button */}
                        <button
                            type="button"
                            onClick={closePostModal}
                            className="absolute top-3 right-3 z-20 w-8 h-8 rounded-full bg-black/60 hover:bg-black/80 text-white font-bold flex items-center justify-center cursor-pointer"
                            aria-label="Close post"
                        >
                            ✕
                        </button>

                        {/* Left: Full Media / Carousel / In-App Video Player */}
                        <div className="md:col-span-7 bg-zinc-950 flex items-center justify-center relative min-h-[300px] max-h-[65vh] md:max-h-[85vh]">
                            {videoBlobUrl ? (
                                <video
                                    src={videoBlobUrl}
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
                                        alt={activePost.caption || 'Instagram post'}
                                        referrerPolicy="no-referrer"
                                        className="w-full h-full max-h-[65vh] md:max-h-[85vh] object-contain"
                                    />

                                    {/* Play Video button right inside the modal for video/reel posts */}
                                    {activePost.isVideo && (
                                        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/30">
                                            <button
                                                type="button"
                                                onClick={() => handlePlayVideoInApp(activePost)}
                                                disabled={loadingVideo}
                                                className="px-5 py-3 rounded-full bg-white/95 hover:bg-white text-zinc-950 font-bold text-sm shadow-xl flex items-center gap-2 cursor-pointer transition"
                                            >
                                                {loadingVideo ? (
                                                    <>
                                                        <LoadingSpinner size="sm" />
                                                        <span>Loading Video…</span>
                                                    </>
                                                ) : (
                                                    <>
                                                        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                                                            <polygon points="6 4 20 12 6 20 6 4" />
                                                        </svg>
                                                        <span>Play Video Here</span>
                                                    </>
                                                )}
                                            </button>
                                            {videoErr && (
                                                <p className="mt-2 px-3 py-1 rounded-lg bg-black/80 text-rose-300 text-xs max-w-xs text-center">
                                                    {videoErr}
                                                </p>
                                            )}
                                        </div>
                                    )}

                                    {/* Carousel Slide Controls */}
                                    {(activePost.slides?.length || 0) > 1 && (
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

                        {/* Right: Instagram Post Details Panel */}
                        <div className="md:col-span-5 flex flex-col max-h-[35vh] md:max-h-[85vh] bg-white">
                            {/* Author Header */}
                            <div className="p-4 border-b border-zinc-100 flex items-center gap-3 pr-12">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                    src={profileData.proxiedPic || profileData.profilePicUrl}
                                    alt={profileData.username}
                                    referrerPolicy="no-referrer"
                                    className="w-8 h-8 rounded-full object-cover border border-zinc-200"
                                />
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

                            {/* Caption Scroll Area */}
                            <div className="p-4 flex-1 overflow-y-auto text-sm text-zinc-800 leading-relaxed whitespace-pre-wrap">
                                {activePost.caption ? (
                                    <p>
                                        <span className="font-bold text-zinc-950 mr-1.5">{profileData.username}</span>
                                        {activePost.caption}
                                    </p>
                                ) : (
                                    <p className="text-zinc-400 italic">No caption on this post.</p>
                                )}
                            </div>

                            {/* Stats & Direct Download Footer */}
                            <div className="p-4 border-t border-zinc-100 bg-zinc-50/70 space-y-3">
                                <div className="flex items-center justify-between text-xs font-semibold text-zinc-600">
                                    <div className="flex items-center gap-4">
                                        {activePost.likes > 0 && <span>♥ {formatNumber(activePost.likes)} likes</span>}
                                        {activePost.comments > 0 && <span>💬 {formatNumber(activePost.comments)} comments</span>}
                                        {(activePost.slides?.length || 0) > 1 && (
                                            <span>
                                                Slide {activeSlideIndex + 1} / {activePost.slides.length}
                                            </span>
                                        )}
                                    </div>
                                    <span>
                                        Post {activePostIndex + 1} of {visiblePosts.length}
                                    </span>
                                </div>

                                <div className="flex gap-2">
                                    {(currentSlide?.downloadUrl || activePost.downloadThumbnail) && (
                                        <a
                                            href={videoBlobUrl || currentSlide?.downloadUrl || activePost.downloadThumbnail}
                                            download={
                                                videoBlobUrl
                                                    ? `${profileData.username}_${activePost.id}.mp4`
                                                    : `${profileData.username}_${activePost.id}_${activeSlideIndex + 1}.jpg`
                                            }
                                            className="btn-primary flex-1 justify-center py-2.5 text-xs"
                                            style={{ textDecoration: 'none' }}
                                        >
                                            Download {videoBlobUrl ? 'Video' : 'Photo'}
                                        </a>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* ─── IN-APP INSTAGRAM STORY / HIGHLIGHT VIEWER MODAL ───────────────── */}
            {activeHighlight && profileData && (
                <div
                    onClick={() => setActiveHighlight(null)}
                    className="fixed inset-0 z-[90] bg-zinc-950/95 backdrop-blur-md flex items-center justify-center p-4"
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        className="relative w-full max-w-[400px] aspect-[9/16] max-h-[88vh] rounded-2xl overflow-hidden bg-black shadow-2xl border border-white/10 flex flex-col"
                    >
                        {/* Top Story Progress Bars */}
                        <div className="absolute top-3 left-3 right-3 z-20 flex gap-1">
                            {activeHighlight.items.map((_, idx) => (
                                <div key={idx} className="h-[3px] flex-1 rounded-full bg-white/30 overflow-hidden">
                                    <div
                                        className="h-full bg-white transition-all duration-200"
                                        style={{ width: idx <= highlightSlideIdx ? '100%' : '0%' }}
                                    />
                                </div>
                            ))}
                        </div>

                        {/* Story Header */}
                        <div className="absolute top-6 left-3 right-3 z-20 flex items-center justify-between text-white">
                            <div className="flex items-center gap-2.5">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                    src={profileData.proxiedPic || profileData.profilePicUrl}
                                    alt={profileData.username}
                                    referrerPolicy="no-referrer"
                                    className="w-8 h-8 rounded-full object-cover border border-white/40"
                                />
                                <div>
                                    <p className="text-xs font-bold leading-tight">{profileData.username}</p>
                                    <p className="text-[11px] text-white/75">{activeHighlight.title}</p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setActiveHighlight(null)}
                                className="w-8 h-8 rounded-full bg-black/45 hover:bg-black/75 text-white flex items-center justify-center font-bold cursor-pointer"
                                aria-label="Close highlight"
                            >
                                ✕
                            </button>
                        </div>

                        {/* Story Image */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                            src={activeHighlight.items[highlightSlideIdx]?.proxiedUrl}
                            alt={activeHighlight.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-contain bg-black"
                        />

                        {/* Tap Left / Right Navigation Zones */}
                        <button
                            type="button"
                            onClick={() =>
                                setHighlightSlideIdx((i) =>
                                    i > 0 ? i - 1 : activeHighlight.items.length - 1
                                )
                            }
                            className="absolute inset-y-16 left-0 w-1/3 z-10 cursor-pointer bg-transparent border-0"
                            aria-label="Previous highlight slide"
                        />
                        <button
                            type="button"
                            onClick={() =>
                                setHighlightSlideIdx((i) =>
                                    i < activeHighlight.items.length - 1 ? i + 1 : 0
                                )
                            }
                            className="absolute inset-y-16 right-0 w-2/3 z-10 cursor-pointer bg-transparent border-0"
                            aria-label="Next highlight slide"
                        />

                        {/* Bottom Caption & Download */}
                        <div className="absolute bottom-0 inset-x-0 z-20 p-4 bg-gradient-to-t from-black/90 via-black/50 to-transparent text-white space-y-2.5">
                            {activeHighlight.items[highlightSlideIdx]?.caption && (
                                <p className="text-xs text-white/90 line-clamp-3 leading-relaxed">
                                    {activeHighlight.items[highlightSlideIdx].caption}
                                </p>
                            )}
                            <div className="flex items-center justify-between">
                                <span className="text-[11px] font-mono-code text-white/70">
                                    {highlightSlideIdx + 1} / {activeHighlight.items.length}
                                </span>
                                {activeHighlight.items[highlightSlideIdx]?.downloadUrl && (
                                    <a
                                        href={activeHighlight.items[highlightSlideIdx].downloadUrl}
                                        download={`${profileData.username}_highlight_${highlightSlideIdx + 1}.jpg`}
                                        className="px-3.5 py-1.5 rounded-full bg-white text-zinc-950 text-xs font-bold hover:bg-zinc-200 transition"
                                        style={{ textDecoration: 'none' }}
                                    >
                                        Download
                                    </a>
                                )}
                            </div>
                        </div>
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
