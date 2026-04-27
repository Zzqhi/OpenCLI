/**
 * Iframe contentWindow consistency patch.
 *
 * Anti-bot scripts create iframes and read contentWindow.chrome,
 * contentWindow.navigator.webdriver, and Function.prototype.toString from
 * inside the iframe — values must match the parent. Fresh iframe contexts
 * skip our pre-document scripts, so we propagate the patches via a getter
 * on HTMLIFrameElement.prototype.contentWindow.
 *
 * We also propagate the parent's outerWidth/outerHeight descriptors so that
 * the dimension defense applied by environment.ts is visible in nested
 * frames.
 */
export function iframePatchJs(): string {
  return `
    (() => {
      try {
        const _origDesc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow');
        if (!_origDesc || !_origDesc.get) return;
        Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {
          get: function() {
            const w = _origDesc.get.call(this);
            if (!w) return w;
            try {
              if (!w.chrome && globalThis.chrome) {
                Object.defineProperty(w, 'chrome', {
                  value: globalThis.chrome, writable: true, configurable: true,
                });
              }
              const parentToString = Function.prototype.toString;
              if (w.Function && w.Function.prototype.toString !== parentToString) {
                try {
                  Object.defineProperty(w.Function.prototype, 'toString', {
                    value: parentToString, writable: true, configurable: true,
                  });
                } catch {}
              }
              try {
                if (w.navigator && w.navigator.webdriver !== false) {
                  Object.defineProperty(w.navigator, 'webdriver', {
                    get: () => false, configurable: false, enumerable: true,
                  });
                }
              } catch {}
              try {
                const parentOWDesc = Object.getOwnPropertyDescriptor(globalThis, 'outerWidth');
                const parentOHDesc = Object.getOwnPropertyDescriptor(globalThis, 'outerHeight');
                if (parentOWDesc && parentOWDesc.get) {
                  try { Object.defineProperty(w, 'outerWidth', parentOWDesc); } catch {}
                }
                if (parentOHDesc && parentOHDesc.get) {
                  try { Object.defineProperty(w, 'outerHeight', parentOHDesc); } catch {}
                }
              } catch {}
            } catch {}
            return w;
          },
          configurable: true,
        });
      } catch {}
    })();
  `;
}
