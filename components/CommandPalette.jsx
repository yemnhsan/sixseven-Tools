'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { TOOLS_REGISTRY } from '@/lib/tools-registry';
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
      style={{ background: 'rgba(9, 9, 11, 0.45)', backdropFilter: 'blur(4px)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Search tools"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-white rounded-2xl overflow-hidden border border-zinc-200 shadow-2xl"
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-zinc-200/80">
          <svg
            width="16"
            height="16"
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
            placeholder="Search tools… (pdf, resize, qr, mp3, instagram)"
            className="w-full bg-transparent text-sm font-medium text-zinc-900 placeholder:text-zinc-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="px-2 py-0.5 rounded text-[11px] font-mono-code text-zinc-500 bg-zinc-100 hover:bg-zinc-200 cursor-pointer"
          >
            ESC
          </button>
        </div>

        <div className="max-h-[360px] overflow-y-auto p-1.5">
          {filteredTools.length > 0 ? (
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
                    className={`w-full text-left flex items-center gap-3 px-3 py-2 rounded-xl transition cursor-pointer ${
                      isActive ? 'bg-zinc-100' : 'hover:bg-zinc-50'
                    }`}
                  >
                    <div
                      className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
                      style={{
                        background: tool.accentBg,
                        color: tool.accent,
                      }}
                    >
                      <ToolIcon id={tool.id} size={16} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-zinc-900 truncate">
                        {tool.title}
                      </div>
                      <p className="text-xs text-zinc-500 truncate">{tool.description}</p>
                    </div>
                    <span
                      className={`text-xs font-mono-code ${
                        isActive ? 'text-blue-600' : 'text-zinc-300'
                      }`}
                    >
                      ↵
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="py-10 text-center text-sm text-zinc-500">
              No tool matched “{query}”
            </div>
          )}
        </div>

        <div className="px-4 py-2 bg-zinc-50 border-t border-zinc-200/80 flex items-center justify-between text-[11px] text-zinc-400 font-mono-code">
          <span>↑↓ Navigate · ↵ Open</span>
          <span>sixseven.feehab.dev</span>
        </div>
      </div>
    </div>
  );
}
