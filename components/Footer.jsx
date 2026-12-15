'use client';

import Link from 'next/link';
import { useLanguage } from '@/contexts/LanguageContext';
import { TOOLS_REGISTRY, TARGET_TOOL_COUNT } from '@/lib/tools-registry';

export default function Footer() {
  const { t } = useLanguage();

  return (
    <footer className="bg-white border-t border-zinc-200/80">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-12 pb-8">
        {/* Multi-Column Top Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-8 pb-10 border-b border-zinc-200/80">
          {/* Brand Column */}
          <div className="lg:col-span-5 space-y-3.5">
            <Link
              href="/"
              className="inline-flex items-center"
              style={{ textDecoration: 'none' }}
            >
              <span className="font-display font-bold text-lg tracking-tight text-zinc-950">
                SixSeven<span className="text-blue-600">Tools</span>
              </span>
            </Link>
            <p className="text-sm text-zinc-500 leading-relaxed max-w-sm">
              Weird name. Seriously sharp web utilities. Built to save you time on everyday media,
              photo, signature, and social workflows — with zero accounts and browser-first privacy.
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-zinc-100 text-[11px] font-mono-code font-semibold text-zinc-600">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                {String(TOOLS_REGISTRY.length).padStart(2, '0')} / {TARGET_TOOL_COUNT} tools shipped
              </div>
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('s7-open-extension-modal'))}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-zinc-950 hover:bg-blue-600 text-white text-xs font-bold transition cursor-pointer shadow-xs"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M19.439 7.85c-.049.322.059.648.289.878l1.568 1.568c.47.47.706 1.087.706 1.704s-.235 1.233-.706 1.704l-1.611 1.611a.98.98 0 0 1-.837.276c-.47-.07-.802-.48-.968-.925a2.501 2.501 0 1 0-3.214 3.214c.446.166.855.497.925.968a.979.979 0 0 1-.276.837l-1.61 1.61a2.404 2.404 0 0 1-1.705.707 2.402 2.402 0 0 1-1.704-.706l-1.568-1.568a1.026 1.026 0 0 0-.877-.29c-.493.074-.84.504-1.02.968a2.5 2.5 0 1 1-3.237-3.237c.464-.18.894-.527.967-1.02a1.026 1.026 0 0 0-.289-.877l-1.568-1.568A2.402 2.402 0 0 1 1.998 12c0-.617.236-1.234.706-1.704L4.23 8.77c.24-.24.581-.353.917-.303.515.077.877.528 1.073 1.01a2.5 2.5 0 1 0 3.259-3.259c-.482-.196-.933-.558-1.01-1.073-.05-.336.062-.676.303-.917l1.525-1.525A2.402 2.402 0 0 1 12 2c.617 0 1.234.236 1.704.706l1.568 1.568c.23.23.556.338.877.29.493-.074.84-.504 1.02-.968a2.5 2.5 0 1 1 3.237 3.237c-.464.18-.894.527-.967 1.02Z" />
                </svg>
                Add as Extension
              </button>
            </div>
          </div>

          {/* All Tools Column (Auto-synced with Registry) */}
          <div className="lg:col-span-4 space-y-3">
            <h3 className="font-mono-code text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              Active Tools
            </h3>
            <ul className="space-y-2">
              {TOOLS_REGISTRY.map((tool) => (
                <li key={tool.id}>
                  <Link
                    href={tool.href}
                    className="group inline-flex items-center gap-2 text-sm text-zinc-600 hover:text-zinc-950 transition"
                    style={{ textDecoration: 'none' }}
                  >
                    <span className="font-mono-code text-[11px] text-zinc-400 group-hover:text-blue-600 transition">
                      {tool.number}
                    </span>
                    <span className="font-medium">{tool.title}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Privacy & Quick Info Column */}
          <div className="lg:col-span-3 space-y-3">
            <h3 className="font-mono-code text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              Standards
            </h3>
            <ul className="space-y-2 text-sm text-zinc-500">
              <li className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                Fast photo &amp; signature resizing
              </li>
              <li className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                Multi-platform media downloads
              </li>
              <li className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-violet-500" />
                Global Ctrl+K fast launcher
              </li>
              <li className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-zinc-400" />
                100% free · No sign-up wall
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Legal & Credit Row */}
        <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500">
          <span>{t('footer.copyright')}</span>

          <a
            href="https://feehab.dev"
            target="_blank"
            rel="noopener noreferrer"
            className="text-zinc-500 hover:text-blue-600 transition"
            style={{ textDecoration: 'none' }}
          >
            Crafted by <span className="font-semibold text-zinc-700 hover:text-blue-600">Yeomun Hasan</span>
          </a>

          <div className="flex items-center gap-5">
            <a href="#tools-section" className="text-zinc-500 hover:text-zinc-900 transition" style={{ textDecoration: 'none' }}>
              {t('footer.privacy')}
            </a>
            <a href="#roadmap" className="text-zinc-500 hover:text-zinc-900 transition" style={{ textDecoration: 'none' }}>
              {t('footer.terms')}
            </a>
            <a href="https://feehab.dev" target="_blank" rel="noopener noreferrer" className="text-zinc-500 hover:text-zinc-900 transition" style={{ textDecoration: 'none' }}>
              {t('footer.contact')}
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
