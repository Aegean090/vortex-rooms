'use client';

import { useEffect } from 'react';

export function BuyMeACoffeeButton() {
  useEffect(() => {
    const script = document.createElement('script');
    script.src = "https://cdnjs.buymeacoffee.com/1.0.0/button.prod.min.js";
    script.setAttribute('data-name', 'bmc-button');
    script.setAttribute('data-slug', 'aegean09');
    script.setAttribute('data-color', '#FFDD00');
    script.setAttribute('data-emoji', '');
    script.setAttribute('data-font', 'Poppins');
    script.setAttribute('data-text', 'Buy me a coffee');
    script.setAttribute('data-outline-color', '#000000');
    script.setAttribute('data-font-color', '#000000');
    script.setAttribute('data-coffee-color', '#ffffff');
    script.async = true;

    script.onload = () => {
        const ev = new Event('DOMContentLoaded', { bubbles: true });
        document.dispatchEvent(ev);
    }

    document.body.appendChild(script);

    return () => {
        // Attempt to find and remove the script and any created elements
        const button = document.querySelector(`[data-slug="${'aegean09'}"]`);
        if (button) {
            button.remove();
        }
        // It's tricky to remove the script itself without an ID, but we can try
        const scripts = document.querySelectorAll(`script[src="https://cdnjs.buymeacoffee.com/1.0.0/button.prod.min.js"]`);
        scripts.forEach(s => s.remove());
    };
  }, []);

  return null;
}
