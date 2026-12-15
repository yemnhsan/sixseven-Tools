'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { TOOLS_REGISTRY, TOOL_CATEGORIES } from '@/lib/tools-registry';
import { ToolIcon } from '@/components/ToolIcon';

export default function HomePage() {
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredTools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return TOOLS_REGISTRY.filter((tool) => {
      if (selectedCategory !== 'all' && tool.category !== selectedCategory) return false;
      if (!q) return true;
      const haystack = [
        tool.title,
        tool.shortTitle,
        tool.categoryLabel,
        tool.description,
        ...tool.tags,
        ...tool.keywords,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [selectedCategory, searchQuery]);

  const categoryCounts = useMemo(() => {
    const counts = { all: TOOLS_REGISTRY.length };
    for (const tool of TOOLS_REGISTRY) {
      counts[tool.category] = (counts[tool.category] || 0) + 1;
    }
    return counts;
  }, []);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-10 pb-20 sm:pt-14 sm:pb-24">
      {/* Compact, Direct Header */}
      <div className="max-w-2xl mb-8">
        <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-zinc-950 mb-2.5">
          Everyday web utilities, ready immediately.
        </h1>
        <p className="text-sm sm:text-base text-zinc-600 leading-relaxed">
          {TOOLS_REGISTRY.length} free tools for images, PDFs, media downloads, Instagram, audio, and code — no sign-up, no paywalls.
        </p>
      </div>

      {/* Filter Tabs + Inline Search */}
      <div
        id="tools-section"
        className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-6 mb-6 border-b border-zinc-200/80"
        style={{ scrollMarginTop: '72px' }}
      >
        <div className="flex flex-wrap items-center gap-1.5">
          {TOOL_CATEGORIES.map((cat) => {
            const active = selectedCategory === cat.id;
            const count = categoryCounts[cat.id] || 0;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${
                  active
                    ? 'bg-zinc-950 text-white'
                    : 'bg-white border border-zinc-200 text-zinc-600 hover:text-zinc-950 hover:border-zinc-300'
                }`}
              >
                <span>{cat.label}</span>
                <span
                  className={`font-mono-code text-[10px] ${
                    active ? 'text-zinc-400' : 'text-zinc-400'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative md:w-72">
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
            placeholder="Filter tools (e.g. pdf, resize, qr, mp3)…"
            className="w-full h-9 pl-9 pr-8 rounded-lg bg-white border border-zinc-200 text-xs font-medium text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:border-blue-500 transition"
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

      {/* Tools Grid */}
      {filteredTools.length === 0 ? (
        <div className="bg-white border border-zinc-200 rounded-2xl p-12 text-center">
          <p className="font-display text-base font-bold text-zinc-900">
            No tools match “{searchQuery}”
          </p>
          <button
            type="button"
            onClick={() => {
              setSelectedCategory('all');
              setSearchQuery('');
            }}
            className="mt-3 px-4 py-2 rounded-lg bg-zinc-950 text-white text-xs font-semibold cursor-pointer"
          >
            Show all tools
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredTools.map((tool) => (
            <Link
              key={tool.id}
              href={tool.href}
              className="group flex flex-col bg-white border border-zinc-200 hover:border-zinc-400 rounded-2xl p-5 transition-all duration-150 hover:shadow-md"
              style={{ textDecoration: 'none' }}
            >
              <div className="flex items-center justify-between gap-3 mb-4">
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
                  style={{
                    background: tool.accentBg,
                    color: tool.accent,
                  }}
                >
                  <ToolIcon id={tool.id} size={19} />
                </div>
                <span className="font-mono-code text-[11px] font-medium text-zinc-400">
                  {tool.categoryLabel}
                </span>
              </div>

              <h2 className="font-display text-base font-bold tracking-tight text-zinc-950 group-hover:text-blue-600 transition-colors mb-1.5">
                {tool.title}
              </h2>

              <p className="text-xs sm:text-[13px] text-zinc-600 leading-relaxed flex-grow mb-4">
                {tool.description}
              </p>

              <div className="flex items-center justify-between pt-3 border-t border-zinc-100 text-xs font-semibold text-zinc-500 group-hover:text-zinc-950 transition-colors">
                <span>{tool.cta}</span>
                <span className="transition-transform duration-150 group-hover:translate-x-1">→</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
