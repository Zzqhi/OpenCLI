/**
 * Environmental fingerprint patches:
 *  - Canvas: deterministic noise injected into pixel data, cached per element
 *    so repeated toDataURL calls return the same value (cache-stable)
 *  - WebGL: override UNMASKED_VENDOR / UNMASKED_RENDERER on both v1 and v2
 *  - PerformanceObserver: filter entries whose names match CDP/devtools patterns
 *  - Performance.getEntries / -ByType / -ByName: same filter
 *  - Window dimensions: when DevTools is docked the outer/inner delta is
 *    suspicious; fold outer into inner with a clamped, plausible offset
 */
export function environmentPatchJs(fp: {
  canvasNoise: number;
  webglVendor: string;
  webglRenderer: string;
}): string {
  const noise = fp.canvasNoise;
  const vendor = JSON.stringify(fp.webglVendor);
  const renderer = JSON.stringify(fp.webglRenderer);
  return `
    (() => {
      try {
        const _origToDataURL = HTMLCanvasElement.prototype.toDataURL;
        const _origToBlob = HTMLCanvasElement.prototype.toBlob;
        const _noise = ${noise};
        const _noiseCache = new WeakMap();

        HTMLCanvasElement.prototype.toDataURL = function(...args) {
          if (_noiseCache.has(this)) return _noiseCache.get(this);
          try {
            const ctx = this.getContext('2d');
            if (ctx) {
              const w = this.width || 1;
              const h = this.height || 1;
              const imageData = ctx.getImageData(0, 0, w, h);
              const step = Math.max(1, Math.floor(imageData.data.length / 40));
              for (let i = 0; i < imageData.data.length; i += step) {
                imageData.data[i] = (imageData.data[i] + Math.floor(_noise * 255 * ((i % 7) + 1))) % 256;
              }
              ctx.putImageData(imageData, 0, 0);
            }
          } catch {}
          const result = _origToDataURL.apply(this, args);
          _noiseCache.set(this, result);
          return result;
        };

        HTMLCanvasElement.prototype.toBlob = function(callback, ...args) {
          try { this.toDataURL(); } catch {}
          return _origToBlob.call(this, callback, ...args);
        };
      } catch {}

      try {
        const _origGetParam = WebGLRenderingContext.prototype.getParameter;
        WebGLRenderingContext.prototype.getParameter = function(param) {
          const UNMASKED_VENDOR = 0x9245;
          const UNMASKED_RENDERER = 0x9246;
          if (param === UNMASKED_VENDOR) return ${vendor};
          if (param === UNMASKED_RENDERER) return ${renderer};
          return _origGetParam.call(this, param);
        };
        if (typeof WebGL2RenderingContext !== 'undefined') {
          const _origGetParam2 = WebGL2RenderingContext.prototype.getParameter;
          WebGL2RenderingContext.prototype.getParameter = function(param) {
            const UNMASKED_VENDOR = 0x9245;
            const UNMASKED_RENDERER = 0x9246;
            if (param === UNMASKED_VENDOR) return ${vendor};
            if (param === UNMASKED_RENDERER) return ${renderer};
            return _origGetParam2.call(this, param);
          };
        }
      } catch {}

      try {
        const _suspiciousPatterns = ['debugger', 'devtools', '__puppeteer', '__playwright', 'pptr:', 'cdp'];
        const _isSuspicious = (name) => _suspiciousPatterns.some(p => name.includes(p));
        const _OrigObserver = PerformanceObserver;

        function _PatchedObserver(callback) {
          const wrappedCallback = (list, observer) => {
            const filtered = list.getEntries().filter(e => !_isSuspicious(e.name || ''));
            if (filtered.length > 0) {
              callback({
                getEntries: () => filtered,
                getEntriesByName: (n, t) => filtered.filter(e => e.name === n && (!t || e.entryType === t)),
                getEntriesByType: (t) => filtered.filter(e => e.entryType === t),
              }, observer);
            }
          };
          return new _OrigObserver(wrappedCallback);
        }
        _PatchedObserver.prototype = _OrigObserver.prototype;
        Object.setPrototypeOf(_PatchedObserver, _OrigObserver);
        _PatchedObserver.supportedEntryTypes = _OrigObserver.supportedEntryTypes;
        Object.defineProperty(_PatchedObserver, 'name', { value: 'PerformanceObserver', configurable: true });
        globalThis.PerformanceObserver = _PatchedObserver;
      } catch {}

      try {
        const _suspiciousPatterns = ['debugger', 'devtools', '__puppeteer', '__playwright', 'pptr:', 'cdp'];
        const _filter = (entries) => Array.isArray(entries) ? entries.filter(e => !_suspiciousPatterns.some(p => (e.name || '').includes(p))) : entries;
        const _origGE = Performance.prototype.getEntries;
        const _origGBT = Performance.prototype.getEntriesByType;
        const _origGBN = Performance.prototype.getEntriesByName;
        Performance.prototype.getEntries = function() { return _filter(_origGE.call(this)); };
        Performance.prototype.getEntriesByType = function(t) { return _filter(_origGBT.call(this, t)); };
        Performance.prototype.getEntriesByName = function(n, t) { return _filter(_origGBN.call(this, n, t)); };
      } catch {}

      try {
        const wd = globalThis.outerWidth - globalThis.innerWidth;
        const hd = globalThis.outerHeight - globalThis.innerHeight;
        if (wd > 100 || hd > 200) {
          Object.defineProperty(globalThis, 'outerWidth', { get: () => globalThis.innerWidth, configurable: true });
          const offset = Math.max(40, Math.min(120, hd));
          Object.defineProperty(globalThis, 'outerHeight', { get: () => globalThis.innerHeight + offset, configurable: true });
        }
      } catch {}
    })();
  `;
}
