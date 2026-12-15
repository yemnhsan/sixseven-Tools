'use client';

import { useEffect, useState, useRef, Suspense } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

/**
 * Clean top navigation progress bar on route transitions (zero visual clutter).
 */
function LoaderCore() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [navigating, setNavigating] = useState(false);
  const [progress, setProgress] = useState(0);
  const timerRef = useRef(null);
  const failSafeRef = useRef(null);

  useEffect(() => {
    if (navigating) {
      setProgress(100);
      clearInterval(timerRef.current);
      clearTimeout(failSafeRef.current);
      const done = setTimeout(() => {
        setNavigating(false);
        setProgress(0);
      }, 200);
      return () => clearTimeout(done);
    }
  }, [pathname, searchParams]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const startNavProgress = () => {
      clearInterval(timerRef.current);
      clearTimeout(failSafeRef.current);
      setNavigating(true);
      setProgress(25);

      timerRef.current = setInterval(() => {
        setProgress((prev) => (prev >= 90 ? prev : prev + Math.max(2, (90 - prev) * 0.2)));
      }, 120);

      failSafeRef.current = setTimeout(() => {
        clearInterval(timerRef.current);
        setNavigating(false);
        setProgress(0);
      }, 7000);
    };

    const handleClick = (e) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const anchor = e.target?.closest?.('a[href]');
      if (!anchor || anchor.hasAttribute('download') || anchor.target === '_blank') return;

      const href = anchor.getAttribute('href');
      if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) return;

      try {
        const url = new URL(href, window.location.origin);
        if (url.origin !== window.location.origin) return;
        if (url.pathname !== window.location.pathname || url.search !== window.location.search) {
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

  if (!navigating) return null;

  return (
    <div
      aria-hidden="true"
      className="fixed top-0 left-0 right-0 z-[9999] h-[2.5px] pointer-events-none"
    >
      <div
        className="h-full transition-all duration-150 ease-out"
        style={{
          width: `${progress}%`,
          background: '#2563eb',
        }}
      />
    </div>
  );
}

export default function GlobalClickLoader() {
  return (
    <Suspense fallback={null}>
      <LoaderCore />
    </Suspense>
  );
}
