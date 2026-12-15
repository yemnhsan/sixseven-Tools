'use client';

import Link from 'next/link';
import { TOOLS_REGISTRY } from '@/lib/tools-registry';

export default function Footer() {
  return (
    <footer className="bg-white border-t border-zinc-200/80">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 pb-8 border-b border-zinc-200/80">
          {/* Brand & Extension */}
          <div className="md:col-span-4 space-y-3">
            <Link
              href="/"
              className="inline-block font-display font-bold text-base tracking-tight text-zinc-950"
              style={{ textDecoration: 'none' }}
            >
              SixSeven <span className="text-blue-600">Tools</span>
            </Link>
            <p className="text-xs text-zinc-500 leading-relaxed max-w-xs">
              Fast, free browser utilities hosted at{' '}
              <a
                href="https://sixseven.feehab.dev"
                className="text-zinc-700 font-medium hover:text-blue-600"
                style={{ textDecoration: 'none' }}
              >
                sixseven.feehab.dev
              </a>
              .
            </p>
            <div className="pt-1">
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('s7-open-extension-modal'))}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-950 hover:bg-blue-600 text-white text-xs font-semibold transition cursor-pointer"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M19.439 7.85c-.049.322.059.648.289.878l1.568 1.568c.47.47.706 1.087.706 1.704s-.235 1.233-.706 1.704l-1.611 1.611a.98.98 0 0 1-.837.276c-.47-.07-.802-.48-.968-.925a2.501 2.501 0 1 0-3.214 3.214c.446.166.855.497.925.968a.979.979 0 0 1-.276.837l-1.61 1.61a2.404 2.404 0 0 1-1.705.707 2.402 2.402 0 0 1-1.704-.706l-1.568-1.568a1.026 1.026 0 0 0-.877-.29c-.493.074-.84.504-1.02.968a2.5 2.5 0 1 1-3.237-3.237c.464-.18.894-.527.967-1.02a1.026 1.026 0 0 0-.289-.877l-1.568-1.568A2.402 2.402 0 0 1 1.998 12c0-.617.236-1.234.706-1.704L4.23 8.77c.24-.24.581-.353.917-.303.515.077.877.528 1.073 1.01a2.5 2.5 0 1 0 3.259-3.259c-.482-.196-.933-.558-1.01-1.073-.05-.336.062-.676.303-.917l1.525-1.525A2.402 2.402 0 0 1 12 2c.617 0 1.234.236 1.704.706l1.568 1.568c.23.23.556.338.877.29.493-.074.84-.504 1.02-.968a2.5 2.5 0 1 1 3.237 3.237c-.464.18-.894.527-.967 1.02Z" />
                </svg>
                Add as Extension
              </button>
            </div>
          </div>

          {/* All Live Tools Links */}
          <div className="md:col-span-8">
            <h3 className="font-mono-code text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-3">
              Tools
            </h3>
            <ul className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2">
              {TOOLS_REGISTRY.map((tool) => (
                <li key={tool.id}>
                  <Link
                    href={tool.href}
                    className="text-xs font-medium text-zinc-600 hover:text-zinc-950 transition"
                    style={{ textDecoration: 'none' }}
                  >
                    {tool.shortTitle}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-zinc-500">
          <span>© {new Date().getFullYear()} SixSeven Tools</span>
          <a
            href="https://feehab.dev"
            target="_blank"
            rel="noopener noreferrer"
            className="text-zinc-500 hover:text-zinc-900 transition"
            style={{ textDecoration: 'none' }}
          >
            feehab.dev
          </a>
        </div>
      </div>
    </footer>
  );
}
