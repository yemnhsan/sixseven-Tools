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
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-zinc-100 text-[11px] font-mono-code font-semibold text-zinc-600">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              {String(TOOLS_REGISTRY.length).padStart(2, '0')} / {TARGET_TOOL_COUNT} tools shipped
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
