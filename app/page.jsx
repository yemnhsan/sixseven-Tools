'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import {
  TOOLS_REGISTRY,
  TOOL_CATEGORIES,
  UPCOMING_ROADMAP,
  TARGET_TOOL_COUNT,
} from '@/lib/tools-registry';
import { ToolIcon } from '@/components/ToolIcon';
import { WaitlistHero } from '@/components/WaitlistHero';

const PRINCIPLES = [
  {
    code: '01',
    title: 'Fast & Private',
    desc: 'Photo & Signature Resizer and Non-Followers Checker run directly in your browser for instant results and maximum privacy.',
    accent: '#059669',
  },
  {
    code: '02',
    title: 'Zero Accounts. Zero Friction.',
    desc: 'No forced sign-ups, no "login to unlock HD", no watermarked outputs. Drop a file or press Ctrl+V and get your result in seconds.',
    accent: '#2563eb',
  },
  {
    code: '03',
    title: 'Engineered to Scale to 67',
    desc: 'Built with a unified Ctrl+K launcher and category engine so finding the right utility stays instant whether we have 5 tools or 67.',
    accent: '#7c3aed',
  },
];

export default function HomePage() {
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [clientOnly, setClientOnly] = useState(false);

  const filteredTools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return TOOLS_REGISTRY.filter((tool) => {
      if (selectedCategory !== 'all' && tool.category !== selectedCategory) return false;
      if (clientOnly && tool.privacy !== 'client') return false;
      if (!q) return true;
      const haystack = [
        tool.title,
        tool.categoryLabel,
        tool.description,
        tool.badge,
        ...tool.tags,
        ...tool.keywords,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [selectedCategory, searchQuery, clientOnly]);

  const categoryCounts = useMemo(() => {
    const counts = { all: TOOLS_REGISTRY.length };
    for (const tool of TOOLS_REGISTRY) {
      counts[tool.category] = (counts[tool.category] || 0) + 1;
    }
    return counts;
  }, []);

  const scrollToSection = (id) => {
    const el = document.getElementById(id);
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - 76;
    window.scrollTo({ top, behavior: 'smooth' });
  };

  const progressPct = Math.max(
    8,
    Math.round((TOOLS_REGISTRY.length / TARGET_TOOL_COUNT) * 100)
  );

  const isDefaultUnfilteredView =
    selectedCategory === 'all' && !searchQuery.trim() && !clientOnly;

  return (
    <div className="relative overflow-x-clip">
      {/* ─── HERO SECTION ─────────────────────────────────────────────────── */}
      <section className="relative bg-studio-grid border-b border-zinc-200/80">
        {/* Soft ambient radial light — pure CSS, zero repaint cost */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(65% 55% at 22% 0%, rgba(37, 99, 235, 0.09) 0%, transparent 70%), radial-gradient(50% 50% at 85% 15%, rgba(16, 185, 129, 0.07) 0%, transparent 68%), linear-gradient(to bottom, transparent 65%, #fafafb 100%)',
          }}
        />

        <div className="relative max-w-6xl mx-auto px-4 sm:px-6 pt-12 pb-14 sm:pt-16 sm:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-center">
            {/* Left Editorial Column */}
            <div className="lg:col-span-7 space-y-6">
              {/* Live 67 Counter Badge */}
              <div className="inline-flex flex-wrap items-center gap-2">
                <span className="glow-badge">
                  <span className="glow-badge-dot" />
                  <span className="font-mono-code text-[11px] font-bold tracking-tight text-zinc-900">
                    {String(TOOLS_REGISTRY.length).padStart(2, '0')} / {TARGET_TOOL_COUNT} TOOLS LIVE
                  </span>
                  <span className="text-zinc-300">·</span>
                  <span className="text-zinc-600 font-medium">Zero Sign-Up</span>
                </span>
              </div>

              {/* Bold Display Headline */}
              <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.6rem] font-bold tracking-[-0.04em] leading-[1.04] text-zinc-950">
                Funny name.
                <br />
                <span className="gradient-text">Seriously sharp</span> tools.
              </h1>

              {/* Value Proposition */}
              <p className="text-base sm:text-lg text-zinc-600 max-w-xl leading-relaxed">
                <strong className="font-semibold text-zinc-900">SixSevenTools</strong> is your
                no-nonsense internet utility deck — resize photos &amp; signatures to exact{' '}
                <span className="font-mono-code text-sm font-semibold text-zinc-800">KB/MB</span>,
                erase AI watermarks, download HD social media, and inspect profiles without
                paywalls or accounts.
              </p>

              {/* Primary CTAs */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => scrollToSection('tools-section')}
                  className="btn-dark px-6 py-3 text-sm"
                >
                  Explore All Tools
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M12 5v14M5 12l7 7 7-7" />
                  </svg>
                </button>

                <Link
                  href="/tools/photo-signature-resizer"
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold bg-white text-zinc-900 border border-zinc-300 hover:border-zinc-900 transition shadow-xs"
                  style={{ textDecoration: 'none' }}
                >
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  Try Photo &amp; Signature Resizer
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M5 12h14M12 5l7 7-7 7" />
                  </svg>
                </Link>
              </div>

              {/* Micro Telemetry Bar */}
              <div className="pt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-zinc-500 font-medium">
                <span className="inline-flex items-center gap-1.5">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  Client-side privacy
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#2563eb" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  Ctrl+V &amp; Drag-Drop ready
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#7c3aed" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  Rated 6/7 (basically perfect)
                </span>
              </div>
            </div>

            {/* Right Signature "67" Workbench Deck */}
            <div className="lg:col-span-5">
              <div
                className="relative rounded-3xl overflow-hidden border border-zinc-800 p-5 sm:p-6 text-white bg-dark-grid"
                style={{
                  backgroundColor: '#09090b',
                  boxShadow:
                    '0 28px 60px -18px rgba(9, 9, 11, 0.35), inset 0 1px 0 rgba(255,255,255,0.08)',
                }}
              >
                {/* Oversized Architectural "67" Background Monogram */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none select-none absolute -right-4 -bottom-8 font-display font-bold leading-none tracking-[-0.08em]"
                  style={{
                    fontSize: '10.5rem',
                    color: 'rgba(255,255,255,0.035)',
                  }}
                >
                  67
                </div>

                {/* Ambient corner glow */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-20 -right-16 w-56 h-56 rounded-full"
                  style={{
                    background:
                      'radial-gradient(circle, rgba(37, 99, 235, 0.28) 0%, transparent 70%)',
                  }}
                />

                {/* Deck Header */}
                <div className="relative flex items-center justify-between pb-4 mb-4 border-b border-white/10">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.8)]" />
                    <span className="font-mono-code text-[11px] font-semibold uppercase tracking-widest text-zinc-300">
                      SIXSEVEN // QUICK DECK
                    </span>
                  </div>
                  <span className="font-mono-code text-[10px] font-semibold px-2 py-0.5 rounded-md bg-white/10 text-zinc-300 border border-white/10">
                    v2.0
                  </span>
                </div>

                {/* Quick-Launch Tool Rows */}
                <div className="relative space-y-2 mb-5">
                  {TOOLS_REGISTRY.slice(0, 4).map((tool) => (
                    <Link
                      key={tool.id}
                      href={tool.href}
                      className="group flex items-center justify-between gap-3 p-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] hover:border-white/20 transition"
                      style={{ textDecoration: 'none' }}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="font-mono-code text-[11px] font-semibold text-zinc-500">
                          {tool.number}
                        </span>
                        <div
                          className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
                          style={{
                            background: 'rgba(255,255,255,0.08)',
                            color: '#ffffff',
                          }}
                        >
                          <ToolIcon id={tool.id} size={15} />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs sm:text-[13px] font-semibold text-white truncate">
                            {tool.title}
                          </div>
                          <div className="text-[11px] text-zinc-400 truncate">
                            {tool.badge} · {tool.privacyLabel}
                          </div>
                        </div>
                      </div>
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="text-zinc-500 group-hover:text-white group-hover:translate-x-0.5 transition flex-shrink-0"
                      >
                        <path d="M5 12h14M12 5l7 7-7 7" />
                      </svg>
                    </Link>
                  ))}
                </div>

                {/* Road to 67 Progress Footer */}
                <div className="relative pt-3 border-t border-white/10">
                  <div className="flex items-center justify-between text-[11px] font-mono-code mb-2">
                    <span className="text-zinc-400">ROAD TO 67 UTILITIES</span>
                    <span className="text-blue-400 font-semibold">
                      {TOOLS_REGISTRY.length} / {TARGET_TOOL_COUNT} SHIPPED
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${progressPct}%`,
                        background: 'linear-gradient(90deg, #3b82f6 0%, #10b981 100%)',
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ─── ALL TOOLS DIRECTORY (SCALABLE HUB) ────────────────────────────── */}
      <section
        id="tools-section"
        className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-20"
        style={{ scrollMarginTop: '72px' }}
      >
        {/* Section Heading + Live Filter Toolbar */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <span className="font-mono-code text-xs font-semibold uppercase tracking-widest text-blue-600">
              Utility Directory
            </span>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 mt-1">
              All Tools — Ready Instantly
            </h2>
          </div>
          <p className="text-sm text-zinc-500 max-w-md">
            Pick a utility below or press{' '}
            <kbd className="font-mono-code text-[11px] font-semibold px-1.5 py-0.5 rounded bg-white border border-zinc-300 text-zinc-700">
              Ctrl K
            </kbd>{' '}
            anywhere on the site to jump instantly.
          </p>
        </div>

        {/* Category Pills + Search + Privacy Filter */}
        <div className="bg-white border border-zinc-200 rounded-2xl p-3 mb-8 shadow-xs flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          {/* Categories */}
          <div className="flex flex-wrap items-center gap-1.5">
            {TOOL_CATEGORIES.map((cat) => {
              const active = selectedCategory === cat.id;
              const count = categoryCounts[cat.id] || 0;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${
                    active
                      ? 'bg-zinc-950 text-white shadow-xs'
                      : 'bg-transparent text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950'
                  }`}
                >
                  <span>{cat.label}</span>
                  <span
                    className={`font-mono-code text-[10px] px-1.5 py-0.5 rounded-md ${
                      active ? 'bg-white/15 text-zinc-200' : 'bg-zinc-100 text-zinc-500'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Right Controls: Client-Only Toggle + Inline Search */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <button
              type="button"
              onClick={() => setClientOnly((v) => !v)}
              className={`px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
                clientOnly
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                  : 'bg-zinc-50 border-zinc-200 text-zinc-600 hover:border-zinc-300'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  clientOnly ? 'bg-emerald-500' : 'bg-zinc-400'
                }`}
              />
              Browser-Only
            </button>

            <div className="relative sm:w-64">
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#71717a"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              >
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter tools (e.g. signature, kb)…"
                className="w-full h-9 pl-9 pr-8 rounded-xl bg-zinc-50 border border-zinc-200 text-xs font-medium text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:bg-white focus:border-blue-500 transition"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 text-xs font-bold cursor-pointer"
                  aria-label="Clear search"
                >
                  ✕
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Tool Cards Grid */}
        {filteredTools.length === 0 ? (
          <div className="bg-white border border-dashed border-zinc-300 rounded-2xl p-12 text-center">
            <p className="font-display text-lg font-bold text-zinc-900">
              No tools match your current filter
            </p>
            <p className="text-sm text-zinc-500 mt-1 mb-4">
              Try clearing your search query or switching back to All Tools.
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('all');
                setSearchQuery('');
                setClientOnly(false);
              }}
              className="btn-dark text-xs py-2 px-4"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-6 gap-5">
            {filteredTools.map((tool, index) => {
              // Featured top 2 cards span 3 cols each (2-up bento) when unfiltered; remaining span 2 cols each (3-up grid)
              const colSpanClass =
                isDefaultUnfilteredView && index < 2 ? 'md:col-span-3' : 'md:col-span-2';

              return (
                <Link
                  key={tool.id}
                  href={tool.href}
                  className={`studio-tool-card ${colSpanClass}`}
                >
                  {/* Top Row: Index + Icon + Privacy Badge */}
                  <div className="flex items-start justify-between gap-3 mb-5">
                    <div className="flex items-center gap-3">
                      <div
                        className="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0"
                        style={{
                          background: tool.accentBg,
                          border: `1px solid ${tool.accentBorder}`,
                          color: tool.accent,
                        }}
                      >
                        <ToolIcon id={tool.id} size={20} />
                      </div>
                      <span className="font-mono-code text-xs font-semibold text-zinc-400">
                        /{tool.number}
                      </span>
                    </div>

                    <span
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold"
                      style={{
                        background:
                          tool.privacy === 'client'
                            ? 'rgba(5, 150, 105, 0.08)'
                            : 'rgba(9, 9, 11, 0.045)',
                        color: tool.privacy === 'client' ? '#047857' : '#3f3f46',
                        border:
                          tool.privacy === 'client'
                            ? '1px solid rgba(5, 150, 105, 0.22)'
                            : '1px solid rgba(9, 9, 11, 0.08)',
                      }}
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{
                          background: tool.privacy === 'client' ? '#10b981' : tool.accent,
                        }}
                      />
                      {tool.privacyLabel}
                    </span>
                  </div>

                  {/* Title & Description */}
                  <h3 className="font-display text-lg font-bold tracking-tight text-zinc-950 mb-2">
                    {tool.title}
                  </h3>
                  <p className="text-sm text-zinc-600 leading-relaxed flex-grow mb-5">
                    {tool.description}
                  </p>

                  {/* Capability Tags */}
                  <div className="flex flex-wrap gap-1.5 mb-5">
                    {tool.tags.map((tag) => (
                      <span
                        key={tag}
                        className="font-mono-code text-[11px] font-medium px-2 py-0.5 rounded-md bg-zinc-100 text-zinc-600"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>

                  {/* Action Footer */}
                  <div className="pt-4 border-t border-zinc-100 flex items-center justify-between text-sm font-semibold">
                    <span style={{ color: tool.accent }}>{tool.cta}</span>
                    <span
                      className="tool-arrow w-7 h-7 rounded-lg flex items-center justify-center"
                      style={{
                        background: tool.accentBg,
                        color: tool.accent,
                      }}
                    >
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M5 12h14M12 5l7 7-7 7" />
                      </svg>
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* ─── ROAD TO 67 (UPCOMING TOOLS PREVIEW) ───────────────────────────── */}
      <section
        id="roadmap"
        className="border-y border-zinc-200/80 bg-white/70"
        style={{ scrollMarginTop: '72px' }}
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-16">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-8">
            <div>
              <span className="font-mono-code text-xs font-semibold uppercase tracking-widest text-zinc-400">
                Building Toward 67
              </span>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 mt-1">
                Next up in the workshop
              </h2>
            </div>
            <span className="font-mono-code text-xs font-semibold text-zinc-500">
              {TARGET_TOOL_COUNT - TOOLS_REGISTRY.length} slots open · Suggest a tool below ↓
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {UPCOMING_ROADMAP.map((item) => (
              <div
                key={item.number}
                className="rounded-2xl border border-dashed border-zinc-300 bg-zinc-50/70 p-5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="font-mono-code text-xs font-bold text-zinc-400">
                      /{item.number}
                    </span>
                    <span className="font-mono-code text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full bg-white border border-zinc-200 text-zinc-500">
                      In Queue
                    </span>
                  </div>
                  <h3 className="font-display text-base font-bold text-zinc-800 mb-1.5">
                    {item.title}
                  </h3>
                  <p className="text-xs text-zinc-500 leading-relaxed">{item.desc}</p>
                </div>
                <div className="mt-4 pt-3 border-t border-zinc-200/70 text-[11px] font-mono-code text-zinc-400">
                  {item.category}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ─── ARCHITECTURE / WHY SIXSEVEN STRIP ─────────────────────────────── */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-20">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-14">
          {PRINCIPLES.map((item) => (
            <div
              key={item.code}
              className="bg-white rounded-2xl border border-zinc-200 p-6 shadow-xs"
            >
              <div className="flex items-center justify-between mb-4">
                <span
                  className="font-mono-code text-xs font-bold px-2.5 py-1 rounded-lg"
                  style={{
                    background: `${item.accent}14`,
                    color: item.accent,
                  }}
                >
                  {item.code}
                </span>
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ background: item.accent }}
                />
              </div>
              <h3 className="font-display text-lg font-bold text-zinc-950 mb-2">
                {item.title}
              </h3>
              <p className="text-sm text-zinc-600 leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>

        {/* Waitlist / Request a Tool Banner */}
        <WaitlistHero />
      </section>
    </div>
  );
}
