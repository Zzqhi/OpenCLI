/**
 * Iframe contentWindow consistency patch — emits inline body.
 *
 * Anti-bot scripts create iframes and read contentWindow.chrome,
 * contentWindow.navigator.webdriver, and Function.prototype.toString from
 * inside the iframe — values must match the parent. Fresh iframe contexts
 * skip our pre-document scripts, so we propagate the patches via a getter
 * on HTMLIFrameElement.prototype.contentWindow.
 *
 * Also propagates the parent's outerWidth/outerHeight descriptors so the
 * dimension defense applied by environment.ts is visible in nested frames.
 */
export function iframePatchJs(): string {
  return `
    try {
      const _origDesc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow');
      if (_origDesc && _origDesc.get) {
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
                  // Patch on the iframe's Navigator.prototype so
                  // Object.getOwnPropertyDescriptor(iframe.navigator, 'webdriver')
                  // returns undefined like real Chrome — placing it on the
                  // instance leaves a discoverable own-descriptor.
                  const _ifNavProto = w.Object.getPrototypeOf(w.navigator);
                  const _ifDesc = w.Object.getOwnPropertyDescriptor(_ifNavProto, 'webdriver');
                  if (_ifDesc && _ifDesc.configurable) {
                    w.Object.defineProperty(_ifNavProto, 'webdriver', {
                      get: function() { return false; },
                      configurable: true, enumerable: true,
                    });
                  }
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
      }
    } catch {}
  `;
}
