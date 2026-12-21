import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { Keyboard } from '@capacitor/keyboard';

function isExternalPage(href: string): boolean {
  return href.startsWith('http://') || href.startsWith('https://');
}

/** Native-only chrome. The website build renders nothing here. */
export default function NativeShell() {
  const native = Capacitor.isNativePlatform();
  const [offline, setOffline] = useState(native && typeof navigator !== 'undefined' && !navigator.onLine);

  useEffect(() => {
    if (!native) return;
    void Keyboard.setAccessoryBarVisible({ isVisible: false });
    const onOffline = () => setOffline(true);
    const onOnline = () => setOffline(false);
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);

    const onClick = (event: MouseEvent) => {
      const anchor = (event.target as HTMLElement | null)?.closest?.('a');
      if (!anchor) return;
      const href = anchor.getAttribute('href') || '';
      if (href.startsWith('tel:') || href.startsWith('mailto:')) return;
      if (anchor.target === '_blank' && isExternalPage(href)) {
        event.preventDefault();
        void Browser.open({ url: href });
      }
    };
    document.addEventListener('click', onClick);

    let startX = 0;
    let startY = 0;
    let tracking = false;
    const down = (event: PointerEvent) => {
      tracking = event.clientX <= 24;
      startX = event.clientX;
      startY = event.clientY;
    };
    const up = (event: PointerEvent) => {
      if (!tracking) return;
      tracking = false;
      const dx = event.clientX - startX;
      const dy = Math.abs(event.clientY - startY);
      if (dx > 80 && dy < 80 && window.history.length > 1) window.history.back();
    };
    window.addEventListener('pointerdown', down);
    window.addEventListener('pointerup', up);

    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('click', onClick);
      window.removeEventListener('pointerdown', down);
      window.removeEventListener('pointerup', up);
    };
  }, [native]);

  if (!offline) return null;
  return (
    <p
      className="fixed inset-x-0 top-0 z-[80] bg-base px-4 py-2 text-center font-spec text-[10px] uppercase tracking-widest text-fg"
      style={{ paddingTop: 'max(8px, env(safe-area-inset-top))' }}
      data-testid="offline-line"
    >
      You're offline
    </p>
  );
}
