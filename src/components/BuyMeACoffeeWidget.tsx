
'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { useIsMobile } from '@/hooks/use-mobile';

export function BuyMeACoffeeWidget() {
  const pathname = usePathname();
  const isMobile = useIsMobile();
  const isSessionPage = pathname.includes('/session/');
  const shouldHideWidget = isMobile && isSessionPage;

  // Script'in sadece 1 kere yüklenmesi için guard
  const scriptLoadedRef = useRef(false);

  useEffect(() => {
    // 1) Script'i sadece ilk sefer ekle
    if (!scriptLoadedRef.current && !shouldHideWidget) {
      const script = document.createElement('script');
      script.setAttribute('data-name', 'BMC-Widget');
      script.setAttribute('data-cfasync', 'false');
      script.src = 'https://cdnjs.buymeacoffee.com/1.0.0/widget.prod.min.js';
      script.setAttribute('data-id', 'aegean09');
      script.setAttribute('data-description', 'Support me on Buy me a coffee!');
      script.setAttribute('data-message', '');
      script.setAttribute('data-color', '#7AFDFF');
      script.setAttribute('data-position', 'Right');
      script.setAttribute('data-x_margin', '18');
      script.setAttribute('data-y_margin', '18');
      script.async = true;

      script.onload = () => {
        // Next/SPA ortamında BMC bazen DOMContentLoaded bekliyor,
        // ama bunu da sadece ilk sefer yapalım.
        if (!(window as any).__bmcDomLoadedOnce) {
          window.dispatchEvent(new Event('DOMContentLoaded'));
          (window as any).__bmcDomLoadedOnce = true;
        }

        const btn = document.getElementById('bmc-wbtn');
        if (btn && shouldHideWidget) {
          (btn as HTMLDivElement).style.display = 'none';
        }
      };

      document.head.appendChild(script);
      scriptLoadedRef.current = true;
    }

    // 2) Her pathname değiştiğinde sadece butonun görünürlüğünü ayarla
    const toggleVisibility = () => {
      const btn = document.getElementById('bmc-wbtn');
      if (!btn) return;
      (btn as HTMLDivElement).style.display = shouldHideWidget ? 'none' : 'block';
    };

    // Script daha önce yüklenip buton eklenmişse:
    toggleVisibility();

  }, [shouldHideWidget]);

  return null;
}
