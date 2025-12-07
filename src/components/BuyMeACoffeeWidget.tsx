
'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { useIsMobile } from '@/hooks/use-mobile';

export function BuyMeACoffeeWidget() {
  const pathname = usePathname();
  const isMobile = useIsMobile();
  const isSessionPage = pathname.includes('/session/');

  if (isMobile && isSessionPage) {
    return null;
  }

  useEffect(() => {
    // Clean up any existing widget before creating a new one
    const existingWidget = document.getElementById('bmc-wbtn');
    if (existingWidget) {
      existingWidget.remove();
    }
    const existingScript = document.querySelector('script[data-name="BMC-Widget"]');
     if (existingScript) {
      existingScript.remove();
    }

    const script = document.createElement('script');
    script.setAttribute('data-name', 'BMC-Widget');
    script.setAttribute('data-cfasync', 'false');
    script.src = 'https://cdnjs.buymeacoffee.com/1.0.0/widget.prod.min.js';
    script.setAttribute('data-id', 'aegean09');
    script.setAttribute('data-description', 'Support me on Buy me a coffee!');
    script.setAttribute('data-message', '');
    script.setAttribute('data-color', '#7AFDFF');
    
    // Conditionally set position attributes
    if (isSessionPage) {
        script.setAttribute('data-position', 'Right'); // Or 'Left'
        script.setAttribute('data-x_margin', '18'); // Horizontal margin
        script.setAttribute('data-y_margin', '18'); // Vertical margin
    } else {
        script.setAttribute('data-position', 'Right');
        script.setAttribute('data-x_margin', '18');
        script.setAttribute('data-y_margin', '18');
    }

    script.async = true;

    script.onload = () => {
      // The BMC script uses DOMContentLoaded, so we dispatch it manually
      // for the widget to initialize properly in a Next.js environment.
      window.dispatchEvent(new Event('DOMContentLoaded'));
    };

    document.head.appendChild(script);

    return () => {
      // Cleanup on component unmount
      const toRemoveScript = document.querySelector('script[data-name="BMC-Widget"]');
      if (toRemoveScript) {
        toRemoveScript.remove();
      }
      const toRemoveWidget = document.getElementById('bmc-wbtn');
       if (toRemoveWidget) {
        toRemoveWidget.remove();
      }
    };
  }, [pathname, isSessionPage]); // Re-run effect if the path changes

  return null;
}
