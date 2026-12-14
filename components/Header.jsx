'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, useEffect, useRef } from 'react';
import { TOOLS_REGISTRY, TARGET_TOOL_COUNT } from '@/lib/tools-registry';
import { ToolIcon } from '@/components/ToolIcon';
import CommandPalette from '@/components/CommandPalette';

export default function Header() {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [isSignUpView, setIsSignUpView] = useState(false);
  const menuRef = useRef(null);

  // Subtle header border elevation on scroll
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Global Ctrl+K / Cmd+K shortcut for Command Palette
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

  // Close tools dropdown when clicking outside or navigating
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
        className="sticky top-0 z-50 transition-colors duration-200"
        style={{
          background: scrolled ? 'rgba(250, 250, 251, 0.88)' : 'rgba(250, 250, 251, 0.72)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          borderBottom: scrolled ? '1px solid #e4e4e7' : '1px solid rgba(228, 228, 231, 0.5)',
        }}
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          {/* Left: Brand 67 Mark & Wordmark */}
          <div className="flex items-center gap-6">
            <Link
              href="/"
              className="flex items-center group"
              style={{ textDecoration: 'none' }}
            >
              <div className="flex flex-col leading-none">
                <span
                  className="font-display font-bold text-[1.12rem] tracking-tight text-zinc-950"
                >
                  SixSeven<span className="text-blue-600">Tools</span>
                </span>
                <span className="font-mono-code text-[10px] font-semibold text-zinc-400 tracking-wide mt-0.5">
                  {String(TOOLS_REGISTRY.length).padStart(2, '0')}/{TARGET_TOOL_COUNT} LIVE
                </span>
              </div>
            </Link>

            {/* Desktop Primary Nav */}
            <nav className="hidden md:flex items-center gap-1" ref={menuRef}>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setToolsMenuOpen((v) => !v)}
                  className={`btn-ghost ${toolsMenuOpen ? 'bg-zinc-900/5 text-zinc-950' : ''}`}
                  aria-expanded={toolsMenuOpen}
                >
                  Tools
                  <svg
                    width="14"
                    height="14"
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

                {/* Mega Dropdown Menu */}
                {toolsMenuOpen && (
                  <div
                    className="absolute left-0 mt-2 w-[380px] bg-white rounded-2xl border border-zinc-200 p-2 z-50"
                    style={{ boxShadow: '0 20px 50px -14px rgba(9, 9, 11, 0.16)' }}
                  >
                    <div className="px-3 py-1.5 flex items-center justify-between">
                      <span className="text-[11px] font-mono-code font-semibold uppercase tracking-wider text-zinc-400">
                        Active Suite
                      </span>
                      <span className="text-[11px] font-mono-code font-semibold text-emerald-600">
                        Free · No Login
                      </span>
                    </div>
                    <div className="space-y-0.5">
                      {TOOLS_REGISTRY.map((tool) => {
                        const active = pathname === tool.href;
                        return (
                          <Link
                            key={tool.id}
                            href={tool.href}
                            className={`flex items-start gap-3 p-2.5 rounded-xl transition ${
                              active ? 'bg-blue-50/70' : 'hover:bg-zinc-50'
                            }`}
                            style={{ textDecoration: 'none' }}
                          >
                            <div
                              className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5"
                              style={{
                                background: tool.accentBg,
                                border: `1px solid ${tool.accentBorder}`,
                                color: tool.accent,
                              }}
                            >
                              <ToolIcon id={tool.id} size={16} />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-zinc-900 truncate">
                                  {tool.title}
                                </span>
                                <span className="font-mono-code text-[10px] font-semibold text-zinc-400">
                                  {tool.number}
                                </span>
                              </div>
                              <p className="text-[11px] text-zinc-500 line-clamp-1 mt-0.5">
                                {tool.description}
                              </p>
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                    <div className="mt-1.5 pt-2 border-t border-zinc-100 px-2 pb-1 flex items-center justify-between">
                      <Link
                        href="/#tools-section"
                        onClick={(e) => {
                          setToolsMenuOpen(false);
                          if (pathname === '/') {
                            e.preventDefault();
                            const el = document.getElementById('tools-section');
                            if (el) {
                              window.scrollTo({
                                top: el.getBoundingClientRect().top + window.scrollY - 76,
                                behavior: 'smooth',
                              });
                            }
                          }
                        }}
                        className="text-xs font-semibold text-blue-600 hover:text-blue-700"
                        style={{ textDecoration: 'none' }}
                      >
                        Browse full catalog →
                      </Link>
                      <span className="text-[10px] font-mono-code text-zinc-400">
                        Road to {TARGET_TOOL_COUNT}
                      </span>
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
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono-code font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                  NEW
                </span>
              </Link>

              <Link
                href="/#roadmap"
                onClick={(e) => {
                  if (pathname === '/') {
                    e.preventDefault();
                    const el = document.getElementById('roadmap');
                    if (el) {
                      window.scrollTo({
                        top: el.getBoundingClientRect().top + window.scrollY - 76,
                        behavior: 'smooth',
                      });
                    }
                  }
                }}
                className="btn-ghost"
              >
                Road to 67
              </Link>
            </nav>
          </div>

          {/* Right: Command Palette Search Trigger + Account */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="flex items-center gap-2.5 h-9 px-3 sm:px-3.5 rounded-xl bg-white border border-zinc-200 hover:border-zinc-300 text-zinc-500 hover:text-zinc-800 transition cursor-pointer shadow-xs"
              aria-label="Search tools (Ctrl+K)"
            >
              <svg
                width="14"
                height="14"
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
              <span className="hidden sm:inline text-xs font-medium text-zinc-400 pr-2">
                Search tools…
              </span>
              <kbd className="font-mono-code text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-zinc-100 border border-zinc-200 text-zinc-500">
                Ctrl K
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => setShowAuthModal(true)}
              className="w-9 h-9 rounded-xl flex items-center justify-center border border-zinc-200 bg-white hover:border-zinc-300 text-zinc-600 hover:text-zinc-950 transition cursor-pointer shadow-xs"
              title="Account Profile"
              aria-label="Account Profile"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
            </button>
          </div>
        </div>
      </header>

      {/* Global Ctrl+K Command Palette */}
      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />

      {/* Account / Login Modal (Preserved & Restyled) */}
      {showAuthModal && (
        <div
          onClick={() => setShowAuthModal(false)}
          className="fixed inset-0 z-50 bg-zinc-950/50 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-zinc-200 rounded-2xl p-6 sm:p-7 max-w-sm w-full text-center relative shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setShowAuthModal(false)}
              className="absolute top-3.5 right-3.5 text-zinc-400 hover:text-zinc-700 w-8 h-8 rounded-lg bg-zinc-100 flex items-center justify-center font-bold cursor-pointer"
              aria-label="Close"
            >
              ✕
            </button>

            <h3 className="font-display text-xl font-bold text-zinc-950 mb-1 mt-1">
              {isSignUpView ? 'SixSeven Accounts' : 'Sign In'}
            </h3>
            <p className="text-xs text-zinc-500 mb-5">
              {isSignUpView
                ? 'Cloud sync & saved presets are coming soon.'
                : 'Sign in to access synced tool preferences.'}
            </p>

            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl mb-5 text-emerald-900 text-xs text-left flex items-start gap-2.5">
              <svg
                className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
              >
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
              <div className="leading-relaxed">
                <p className="font-bold text-emerald-950 mb-0.5">No Account Needed Right Now</p>
                <p className="text-[11px] text-emerald-800">
                  Every tool on SixSevenTools is 100% unlocked, free, and privacy-first without signing in.
                </p>
              </div>
            </div>

            <div className="space-y-3 opacity-55 pointer-events-none">
              {isSignUpView && (
                <input
                  type="text"
                  disabled
                  placeholder="Full Name"
                  className="input-field w-full text-sm bg-zinc-50 text-zinc-400"
                />
              )}
              <input
                type="email"
                disabled
                placeholder="name@example.com"
                className="input-field w-full text-sm bg-zinc-50 text-zinc-400"
              />
              <input
                type="password"
                disabled
                placeholder="••••••••"
                className="input-field w-full text-sm bg-zinc-50 text-zinc-400"
              />
              <button
                type="button"
                disabled
                className="btn-dark w-full justify-center py-2.5 text-sm cursor-not-allowed"
              >
                {isSignUpView ? 'Sign Up (Coming Soon)' : 'Sign In (Coming Soon)'}
              </button>
            </div>

            <div className="mt-5 pt-4 border-t border-zinc-100 text-xs text-zinc-500">
              {isSignUpView ? (
                <p>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => setIsSignUpView(false)}
                    className="text-blue-600 font-semibold hover:underline cursor-pointer"
                  >
                    Sign In
                  </button>
                </p>
              ) : (
                <p>
                  New to SixSeven?{' '}
                  <button
                    type="button"
                    onClick={() => setIsSignUpView(true)}
                    className="text-blue-600 font-semibold hover:underline cursor-pointer"
                  >
                    See upcoming accounts
                  </button>
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
