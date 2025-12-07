
'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { useIsMobile } from '@/hooks/use-mobile';

export function BuyMeACoffeeWidget() {
  const pathname = usePathname();
  const isMobile = useIsMobile();
  const isSessionPage = pathname.includes('/session/');

  const shouldHideWidget = isMobile && isSessionPage;

  useEffect(() => {
    // Always clean up existing widget and script first
    const existingWidget = document.getElementById('bmc-wbtn');
    if (existingWidget) {
      existingWidget.remove();
    }
    const existingScript = document.querySelector('script[data-name="BMC-Widget"]');
    if (existingScript) {
      existingScript.remove();
    }

    // If the condition to hide is met, do not proceed to add the script.
    if (shouldHideWidget) {
      return;
    }

    // If the condition is not met, create and append the script.
    const script = document.createElement('script');
    script.setAttribute('data-name', 'BMC-Widget');
    script.setAttribute('data-cfasync', 'false');
    script.src = 'https://cdnjs.buymeacoffee.com/1.0.0/widget.prod.min.js';
    script.setAttribute('data-id', 'aegean09');
    script.setAttribute('data-description', 'Support me on Buy me a coffee!');
    script.setAttribute('data-message', '');
    script.setAttribute('data-color', '#7AFDFF');
    
    if (isSessionPage) {
        script.setAttribute('data-position', 'Right');
        script.setAttribute('data-x_margin', '18');
        script.setAttribute('data-y_margin', '18');
    } else {
        script.setAttribute('data-position', 'Right');
        script.setAttribute('data-x_margin', '18');
        script.setAttribute('data-y_margin', '18');
    }

    script.async = true;

    script.onload = () => {
      window.dispatchEvent(new Event('DOMContentLoaded'));
    };

    document.head.appendChild(script);

    // The cleanup function for this useEffect will run when the component unmounts
    // or when its dependencies change, ensuring we don't leave scripts behind.
    return () => {
      const toRemoveScript = document.querySelector('script[data-name="BMC-Widget"]');
      if (toRemoveScript) {
        toRemoveScript.remove();
      }
      const toRemoveWidget = document.getElementById('bmc-wbtn');
       if (toRemoveWidget) {
        toRemoveWidget.remove();
      }
    };
  }, [pathname, isSessionPage, shouldHideWidget]); // Re-run effect if visibility logic changes

  // The component itself renders nothing, it only manages the script side-effect.
  return null;
}
