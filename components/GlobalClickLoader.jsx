'use client';

import { useEffect, useState, useRef, Suspense } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

function LoaderCore() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [navigating, setNavigating] = useState(false);
  const [progress, setProgress] = useState(0);
  const [ripples, setRipples] = useState([]);
  const timerRef = useRef(null);
  const failSafeRef = useRef(null);

  // Stop navigation loader when route finishes changing
  useEffect(() => {
    if (navigating) {
      setProgress(100);
      clearInterval(timerRef.current);
      clearTimeout(failSafeRef.current);
      const done = setTimeout(() => {
        setNavigating(false);
        setProgress(0);
      }, 240);
      return () => clearTimeout(done);
    }
  }, [pathname, searchParams]); // eslint-disable-line react-hooks/exhaustive-deps

  // Global click listener: route transition bar + tactile click feedback on every click
  useEffect(() => {
    const startNavProgress = () => {
      clearInterval(timerRef.current);
      clearTimeout(failSafeRef.current);
      setNavigating(true);
      setProgress(22);

      timerRef.current = setInterval(() => {
        setProgress((prev) => {
          if (prev >= 90) return prev;
          return prev + Math.max(2, (90 - prev) * 0.18);
        });
      }, 140);

      // Fail-safe reset in case navigation is aborted or same-page
      failSafeRef.current = setTimeout(() => {
        clearInterval(timerRef.current);
        setNavigating(false);
        setProgress(0);
      }, 8000);
    };

    const handleClick = (e) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

      // Subtle tactile click pulse on any interactive element
      const interactive = e.target?.closest?.('a, button, [role="button"], input[type="submit"], label');
      if (interactive && !interactive.disabled) {
        const id = Date.now() + Math.random();
        const x = e.clientX;
        const y = e.clientY;
        if (x > 0 || y > 0) {
          setRipples((prev) => [...prev.slice(-4), { id, x, y }]);
          setTimeout(() => {
            setRipples((prev) => prev.filter((r) => r.id !== id));
          }, 420);
        }
      }

      // Check if clicking an internal Next.js navigation link to a different route
      const anchor = e.target?.closest?.('a[href]');
      if (!anchor) return;
      if (anchor.hasAttribute('download') || anchor.target === '_blank') return;

      const href = anchor.getAttribute('href');
      if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) return;

      try {
        const url = new URL(href, window.location.origin);
        if (url.origin !== window.location.origin) return;
        const samePage = url.pathname === window.location.pathname && url.search === window.location.search;
        if (!samePage) {
          startNavProgress();
        }
      } catch (_) {}
    };

    document.addEventListener('click', handleClick, true);
    return () => {
      document.removeEventListener('click', handleClick, true);
      clearInterval(timerRef.current);
      clearTimeout(failSafeRef.current);
    };
  }, []);

  return (
    <>
      <style>{`
        @keyframes s7-click-ring {
          0%   { transform: translate(-50%, -50%) scale(0.35); opacity: 0.75; }
          100% { transform: translate(-50%, -50%) scale(2.2);  opacity: 0; }
        }
      `}</style>

      {/* Top Route Progress Bar */}
      {navigating && (
        <>
          <div
            aria-hidden="true"
            className="fixed top-0 left-0 right-0 z-[9999] h-[3px] pointer-events-none bg-transparent"
          >
            <div
              className="h-full transition-all duration-150 ease-out"
              style={{
                width: `${progress}%`,
                background: 'linear-gradient(90deg, #2563eb 0%, #4f46e5 55%, #10b981 100%)',
                boxShadow: '0 0 12px rgba(37, 99, 235, 0.65)',
              }}
            />
          </div>

          {/* Crisp non-blocking floating loading indicator */}
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[9998] pointer-events-none flex items-center gap-2.5 px-4 py-2 rounded-full bg-zinc-950/92 text-white text-xs font-semibold shadow-xl border border-white/10 backdrop-blur-md"
          >
            <span
              className="w-3.5 h-3.5 rounded-full border-2 border-white/25 border-t-blue-400 animate-spin"
              aria-hidden="true"
            />
            <span>Loading…</span>
          </div>
        </>
      )}

      {/* Tactile Click Feedback Rings */}
      {ripples.map((r) => (
        <span
          key={r.id}
          aria-hidden="true"
          className="fixed z-[9997] pointer-events-none rounded-full"
          style={{
            left: r.x,
            top: r.y,
            width: 24,
            height: 24,
            border: '2px solid rgba(37, 99, 235, 0.55)',
            background: 'rgba(37, 99, 235, 0.1)',
            animation: 's7-click-ring 0.4s cubic-bezier(0.2, 0.8, 0.2, 1) forwards',
          }}
        />
      ))}
    </>
  );
}

export default function GlobalClickLoader() {
  return (
    <Suspense fallback={null}>
      <LoaderCore />
    </Suspense>
  );
}
