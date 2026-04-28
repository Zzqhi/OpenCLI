/**
 * Environmental fingerprint patches — emits inline body.
 *
 *  - Canvas: deterministic noise (cached per element)
 *  - WebGL: override UNMASKED_VENDOR / UNMASKED_RENDERER on v1 + v2
 *  - PerformanceObserver: filter entries whose names match CDP/devtools tokens
 *  - Performance.getEntries / -ByType / -ByName: same filter
 *  - Window dimensions: fold outer into inner with clamped offset when the
 *    delta indicates a docked DevTools panel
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
    try {
      const _origToDataURL = HTMLCanvasElement.prototype.toDataURL;
      const _origToBlob = HTMLCanvasElement.prototype.toBlob;
      const _noise = ${noise};
      const _useNoise = _noise > 0;
      const _noiseCache = _useNoise ? new WeakMap() : null;

      const _toDataURL = function toDataURL(...args) {
        if (!_useNoise) return _origToDataURL.apply(this, args);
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
      _disguise(HTMLCanvasElement.prototype.toDataURL = _toDataURL, 'toDataURL');

      const _toBlob = function toBlob(callback, ...args) {
        if (_useNoise) { try { this.toDataURL(); } catch {} }
        return _origToBlob.call(this, callback, ...args);
      };
      _disguise(HTMLCanvasElement.prototype.toBlob = _toBlob, 'toBlob');
    } catch {}

    try {
      const _origGetParam = WebGLRenderingContext.prototype.getParameter;
      const _patchedGetParam = function getParameter(param) {
        const UNMASKED_VENDOR = 0x9245;
        const UNMASKED_RENDERER = 0x9246;
        if (param === UNMASKED_VENDOR) return ${vendor};
        if (param === UNMASKED_RENDERER) return ${renderer};
        return _origGetParam.call(this, param);
      };
      _disguise(WebGLRenderingContext.prototype.getParameter = _patchedGetParam, 'getParameter');
      if (typeof WebGL2RenderingContext !== 'undefined') {
        const _origGetParam2 = WebGL2RenderingContext.prototype.getParameter;
        const _patchedGetParam2 = function getParameter(param) {
          const UNMASKED_VENDOR = 0x9245;
          const UNMASKED_RENDERER = 0x9246;
          if (param === UNMASKED_VENDOR) return ${vendor};
          if (param === UNMASKED_RENDERER) return ${renderer};
          return _origGetParam2.call(this, param);
        };
        _disguise(WebGL2RenderingContext.prototype.getParameter = _patchedGetParam2, 'getParameter');
      }
    } catch {}

    try {
      // Walk the prototype chain to find where outerWidth lives — real
      // Chrome puts it on Window.prototype (or thereabouts). Patching the
      // window instance creates an own-property descriptor that defenders
      // probe with Object.getOwnPropertyDescriptor(window, 'outerWidth').
      const _findHost = function(name) {
        let p = globalThis;
        while (p) {
          if (Object.getOwnPropertyDescriptor(p, name)) return p;
          p = Object.getPrototypeOf(p);
        }
        return null;
      };
      const _hostW = _findHost('outerWidth');
      const _hostH = _findHost('outerHeight');
      const offset = 74; // stable, plausible chrome+titlebar height
      const _outerWGetter = function get() { return globalThis.innerWidth; };
      const _outerHGetter = function get() { return globalThis.innerHeight + offset; };
      _disguise(_outerWGetter, 'get outerWidth');
      _disguise(_outerHGetter, 'get outerHeight');
      if (_hostW) Object.defineProperty(_hostW, 'outerWidth',  { get: _outerWGetter, configurable: true, enumerable: true });
      if (_hostH) Object.defineProperty(_hostH, 'outerHeight', { get: _outerHGetter, configurable: true, enumerable: true });
    } catch {}
  `;
}
