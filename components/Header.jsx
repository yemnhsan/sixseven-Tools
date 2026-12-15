'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, useEffect, useRef } from 'react';
import { TOOLS_REGISTRY } from '@/lib/tools-registry';
import { ToolIcon } from '@/components/ToolIcon';
import CommandPalette from '@/components/CommandPalette';

export default function Header() {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 10);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
        setToolsMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    setToolsMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!toolsMenuOpen) return;
    const onClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setToolsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [toolsMenuOpen]);

  return (
    <>
      <header
        className="sticky top-0 z-50 transition-colors duration-150"
        style={{
          background: scrolled ? 'rgba(250, 250, 251, 0.92)' : 'rgba(250, 250, 251, 0.8)',
          backdropFilter: 'blur(12px)',
          WebkitBackdropFilter: 'blur(12px)',
          borderBottom: scrolled ? '1px solid #e4e4e7' : '1px solid rgba(228, 228, 231, 0.6)',
        }}
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          {/* Left: Wordmark & Primary Nav */}
          <div className="flex items-center gap-6">
            <Link
              href="/"
              className="font-display font-bold text-[1.06rem] tracking-tight text-zinc-950"
              style={{ textDecoration: 'none' }}
            >
              SixSeven <span className="text-blue-600">Tools</span>
            </Link>

            <nav className="hidden md:flex items-center gap-1" ref={menuRef}>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setToolsMenuOpen((v) => !v)}
                  className={`btn-ghost ${toolsMenuOpen ? 'bg-zinc-900/5 text-zinc-950' : ''}`}
                  aria-expanded={toolsMenuOpen}
                >
                  All Tools
                  <svg
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className={`transition-transform duration-150 ${toolsMenuOpen ? 'rotate-180' : ''}`}
                  >
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                </button>

                {toolsMenuOpen && (
                  <div
                    className="absolute left-0 mt-2 w-[460px] bg-white rounded-2xl border border-zinc-200 p-2.5 z-50"
                    style={{ boxShadow: '0 20px 50px -14px rgba(9, 9, 11, 0.14)' }}
                  >
                    <div className="grid grid-cols-2 gap-1 max-h-[420px] overflow-y-auto">
                      {TOOLS_REGISTRY.map((tool) => {
                        const active = pathname === tool.href;
                        return (
                          <Link
                            key={tool.id}
                            href={tool.href}
                            className={`flex items-center gap-2.5 p-2 rounded-xl transition ${
                              active ? 'bg-blue-50 text-blue-700' : 'hover:bg-zinc-50 text-zinc-800'
                            }`}
                            style={{ textDecoration: 'none' }}
                          >
                            <div
                              className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
                              style={{
                                background: tool.accentBg,
                                color: tool.accent,
                              }}
                            >
                              <ToolIcon id={tool.id} size={15} />
                            </div>
                            <span className="text-xs font-semibold truncate">{tool.shortTitle}</span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <Link
                href="/tools/photo-signature-resizer"
                className={`btn-ghost ${
                  pathname === '/tools/photo-signature-resizer' ? 'text-zinc-950 bg-zinc-900/5' : ''
                }`}
              >
                Photo Resizer
              </Link>

              <Link
                href="/tools/pdf-studio"
                className={`btn-ghost ${
                  pathname === '/tools/pdf-studio' ? 'text-zinc-950 bg-zinc-900/5' : ''
                }`}
              >
                PDF Studio
              </Link>

              <Link
                href="/tools/social-downloader"
                className={`btn-ghost ${
                  pathname === '/tools/social-downloader' ? 'text-zinc-950 bg-zinc-900/5' : ''
                }`}
              >
                Downloader
              </Link>
            </nav>
          </div>

          {/* Right: Quick Search Trigger Only (No Profile Login Icon) */}
          <button
            type="button"
            onClick={() => setCmdOpen(true)}
            className="flex items-center gap-2.5 h-8 px-3 rounded-lg bg-white border border-zinc-200 hover:border-zinc-300 text-zinc-500 hover:text-zinc-800 transition cursor-pointer"
            aria-label="Search tools (Ctrl+K)"
          >
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <span className="hidden sm:inline text-xs text-zinc-400 pr-2">Search tools…</span>
            <kbd className="font-mono-code text-[10px] font-medium px-1.5 py-0.5 rounded bg-zinc-100 border border-zinc-200 text-zinc-500">
              Ctrl K
            </kbd>
          </button>
        </div>
      </header>

      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />
    </>
  );
}
