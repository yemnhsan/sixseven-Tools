'use client';

import { useState } from 'react';
import { TOOLS_REGISTRY, TARGET_TOOL_COUNT } from '@/lib/tools-registry';

export function WaitlistHero() {
  const [email, setEmail] = useState('');
  const [idea, setIdea] = useState('');
  const [status, setStatus] = useState('idle'); // 'idle' | 'loading' | 'success'

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!email.trim()) return;
    setStatus('loading');
    setTimeout(() => {
      setStatus('success');
      setEmail('');
      setIdea('');
    }, 600);
  };

  const remaining = TARGET_TOOL_COUNT - TOOLS_REGISTRY.length;

  return (
    <div
      className="relative w-full rounded-3xl overflow-hidden border border-zinc-800 bg-dark-grid"
      style={{
        backgroundColor: '#09090b',
        boxShadow: '0 24px 60px -20px rgba(9, 9, 11, 0.35)',
      }}
    >
      {/* Subtle pure-CSS cobalt & emerald ambient glow (zero external CDN images) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(55% 65% at 15% 0%, rgba(37, 99, 235, 0.24) 0%, transparent 70%), radial-gradient(45% 60% at 90% 100%, rgba(16, 185, 129, 0.16) 0%, transparent 70%)',
        }}
      />

      {/* Oversized subtle 67 watermark */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute -right-6 -top-10 font-display font-bold leading-none tracking-[-0.08em]"
        style={{
          fontSize: '14rem',
          color: 'rgba(255,255,255,0.03)',
        }}
      >
        67
      </div>

      <div className="relative px-6 py-12 sm:px-12 sm:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* Left copy */}
        <div className="lg:col-span-6 space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/5 border border-white/10">
            <span className="w-2 h-2 rounded-full bg-blue-400" />
            <span className="font-mono-code text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
              {remaining} Tools Left to Hit 67
            </span>
          </div>

          <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white leading-[1.1]">
            Tell us what tool to build next.
          </h2>
          <p className="text-sm sm:text-base text-zinc-400 leading-relaxed max-w-md">
            Need a PDF shrinker, audio cutter, or niche converter? Drop your email and tool idea —
            we ship the most-requested utilities first.
          </p>
        </div>

        {/* Right form */}
        <div className="lg:col-span-6">
          {status === 'success' ? (
            <div className="rounded-2xl p-6 bg-emerald-500/10 border border-emerald-500/30 text-center space-y-2">
              <div className="w-10 h-10 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto">
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              </div>
              <h3 className="font-display text-lg font-bold text-white">
                You’re on the 67 Drop List!
              </h3>
              <p className="text-xs text-zinc-300">
                We’ll ping you when the next batch of tools goes live.
              </p>
              <button
                type="button"
                onClick={() => setStatus('idle')}
                className="mt-2 text-xs font-semibold text-blue-400 hover:text-blue-300 cursor-pointer"
              >
                Submit another idea →
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3">
              <input
                type="text"
                value={idea}
                onChange={(e) => setIdea(e.target.value)}
                placeholder="Tool idea (optional) — e.g. PDF to JPG under 100KB"
                className="w-full h-12 px-4 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-blue-500 transition"
              />
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="email"
                  required
                  value={email}
                  disabled={status === 'loading'}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@domain.com"
                  className="flex-1 h-12 px-4 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-blue-500 transition"
                />
                <button
                  type="submit"
                  disabled={status === 'loading'}
                  className="h-12 px-6 rounded-xl font-semibold text-sm text-white bg-blue-600 hover:bg-blue-500 transition cursor-pointer whitespace-nowrap shadow-lg shadow-blue-600/25 disabled:opacity-60"
                >
                  {status === 'loading' ? 'Joining…' : 'Notify Me →'}
                </button>
              </div>
              <p className="text-[11px] font-mono-code text-zinc-500">
                Zero spam. Only real tool launches.
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
