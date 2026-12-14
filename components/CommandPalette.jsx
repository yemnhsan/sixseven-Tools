'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { TOOLS_REGISTRY, UPCOMING_ROADMAP } from '@/lib/tools-registry';
import { ToolIcon } from '@/components/ToolIcon';

export default function CommandPalette({ open, onClose }) {
  const router = useRouter();
  const inputRef = useRef(null);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const filteredTools = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return TOOLS_REGISTRY;
    return TOOLS_REGISTRY.filter((tool) => {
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
  }, [query]);

  const filteredUpcoming = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return UPCOMING_ROADMAP.filter((item) =>
      `${item.title} ${item.category} ${item.desc}`.toLowerCase().includes(q)
    );
  }, [query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) =>
          filteredTools.length ? (prev + 1) % filteredTools.length : 0
        );
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          filteredTools.length
            ? (prev - 1 + filteredTools.length) % filteredTools.length
            : 0
        );
      } else if (e.key === 'Enter' && filteredTools[activeIndex]) {
        e.preventDefault();
        const target = filteredTools[activeIndex];
        onClose();
        router.push(target.href);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, filteredTools, activeIndex, onClose, router]);

  if (!open) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[100] flex items-start justify-center pt-[12vh] px-4"
      style={{ background: 'rgba(9, 9, 11, 0.48)', backdropFilter: 'blur(6px)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Quick tool launcher"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl bg-white rounded-2xl overflow-hidden border border-zinc-200"
        style={{ boxShadow: '0 24px 64px -16px rgba(9, 9, 11, 0.32)' }}
      >
        {/* Search Input Header */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-zinc-200/80">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#71717a"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="flex-shrink-0"
          >
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a tool… (e.g. signature, 50kb, tiktok, watermark)"
            className="w-full bg-transparent text-sm font-medium text-zinc-900 placeholder:text-zinc-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="px-2 py-1 rounded-md text-[11px] font-mono-code font-semibold text-zinc-500 bg-zinc-100 hover:bg-zinc-200 transition cursor-pointer"
          >
            ESC
          </button>
        </div>

        {/* Results */}
        <div className="max-h-[380px] overflow-y-auto p-2">
          {filteredTools.length > 0 ? (
            <div>
              <div className="px-3 py-1.5 text-[11px] font-mono-code font-semibold uppercase tracking-wider text-zinc-400">
                Available Tools ({filteredTools.length})
              </div>
              <div className="space-y-0.5">
                {filteredTools.map((tool, idx) => {
                  const isActive = idx === activeIndex;
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => {
                        onClose();
                        router.push(tool.href);
                      }}
                      className={`w-full text-left flex items-center gap-3.5 px-3 py-2.5 rounded-xl transition cursor-pointer ${
                        isActive ? 'bg-zinc-100' : 'hover:bg-zinc-50'
                      }`}
                    >
                      <div
                        className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
                        style={{
                          background: tool.accentBg,
                          border: `1px solid ${tool.accentBorder}`,
                          color: tool.accent,
                        }}
                      >
                        <ToolIcon id={tool.id} size={18} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-zinc-900 truncate">
                            {tool.title}
                          </span>
                          <span className="text-[10px] font-mono-code font-semibold px-1.5 py-0.5 rounded bg-zinc-200/70 text-zinc-600">
                            {tool.privacyLabel}
                          </span>
                        </div>
                        <p className="text-xs text-zinc-500 truncate mt-0.5">
                          {tool.description}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-mono-code font-semibold transition ${
                          isActive ? 'text-blue-600' : 'text-zinc-300'
                        }`}
                      >
                        ↵
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="py-10 text-center">
              <p className="text-sm font-semibold text-zinc-700">
                No active tool matched “{query}”
              </p>
              <p className="text-xs text-zinc-400 mt-1">
                Try searching for photo, signature, watermark, video, or instagram.
              </p>
            </div>
          )}

          {filteredUpcoming.length > 0 && (
            <div className="mt-2 pt-2 border-t border-zinc-100">
              <div className="px-3 py-1.5 text-[11px] font-mono-code font-semibold uppercase tracking-wider text-zinc-400">
                Coming Soon on Road to 67
              </div>
              {filteredUpcoming.map((item) => (
                <div
                  key={item.number}
                  className="flex items-center justify-between px-3 py-2 rounded-xl opacity-70"
                >
                  <div>
                    <div className="text-xs font-bold text-zinc-700">{item.title}</div>
                    <div className="text-[11px] text-zinc-400">{item.desc}</div>
                  </div>
                  <span className="text-[10px] font-mono-code font-semibold px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-500">
                    Soon
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer hints */}
        <div className="px-4 py-2.5 bg-zinc-50 border-t border-zinc-200/80 flex items-center justify-between text-[11px] text-zinc-500 font-mono-code">
          <div className="flex items-center gap-3">
            <span>↑↓ Navigate</span>
            <span>↵ Launch</span>
          </div>
          <span>SixSeven · 67 Suite</span>
        </div>
      </div>
    </div>
  );
}
