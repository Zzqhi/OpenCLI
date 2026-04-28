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
      const _suspiciousPatterns = ['debugger', 'devtools', '__puppeteer', '__playwright', 'pptr:'];
      const _isSuspicious = (name) => _suspiciousPatterns.some(p => name.includes(p));
      const _OrigObserver = PerformanceObserver;

      // Brand the wrapped list with PerformanceObserverEntryList.prototype so
      // probes like \`list instanceof PerformanceObserverEntryList\` and
      // \`list.constructor.name === 'PerformanceObserverEntryList'\` still pass.
      const _PEEL = (typeof PerformanceObserverEntryList !== 'undefined')
        ? PerformanceObserverEntryList.prototype
        : Object.prototype;
      const _wrapList = (filtered) => {
        const out = Object.create(_PEEL);
        Object.defineProperty(out, 'getEntries',       { value: _disguise(function getEntries()       { return filtered; }, 'getEntries'),       writable: true, configurable: true });
        Object.defineProperty(out, 'getEntriesByName', { value: _disguise(function getEntriesByName(n, t) { return filtered.filter(e => e.name === n && (!t || e.entryType === t)); }, 'getEntriesByName'), writable: true, configurable: true });
        Object.defineProperty(out, 'getEntriesByType', { value: _disguise(function getEntriesByType(t)    { return filtered.filter(e => e.entryType === t); }, 'getEntriesByType'),    writable: true, configurable: true });
        return out;
      };

      class _PatchedObserver extends _OrigObserver {
        constructor(callback) {
          super((list, observer) => {
            const filtered = list.getEntries().filter(e => !_isSuspicious(e.name || ''));
            if (filtered.length === 0) return;
            callback(_wrapList(filtered), observer);
          });
        }
      }

      // Class declarations already set prototype.constructor === _PatchedObserver,
      // and \`extends\` makes instanceof PerformanceObserver still pass through the chain.
      // Real Chrome exposes supportedEntryTypes as a static accessor. Cloning
      // the descriptor preserves accessor form so probes like
      //   Object.getOwnPropertyDescriptor(PerformanceObserver, 'supportedEntryTypes').get
      // return a function (real Chrome) instead of undefined (data form).
      const _setDesc = Object.getOwnPropertyDescriptor(_OrigObserver, 'supportedEntryTypes');
      if (_setDesc) {
        Object.defineProperty(_PatchedObserver, 'supportedEntryTypes', _setDesc);
      }
      // Disguise so PerformanceObserver.toString() returns the native form.
      _disguise(_PatchedObserver, 'PerformanceObserver');
      globalThis.PerformanceObserver = _PatchedObserver;
    } catch {}

    try {
      const _suspiciousPatterns = ['debugger', 'devtools', '__puppeteer', '__playwright', 'pptr:'];
      const _filter = (entries) => Array.isArray(entries) ? entries.filter(e => !_suspiciousPatterns.some(p => (e.name || '').includes(p))) : entries;
      const _origGE = Performance.prototype.getEntries;
      const _origGBT = Performance.prototype.getEntriesByType;
      const _origGBN = Performance.prototype.getEntriesByName;
      const _patchedGE = function getEntries() { return _filter(_origGE.call(this)); };
      const _patchedGBT = function getEntriesByType(t) { return _filter(_origGBT.call(this, t)); };
      const _patchedGBN = function getEntriesByName(n, t) { return _filter(_origGBN.call(this, n, t)); };
      _disguise(Performance.prototype.getEntries = _patchedGE, 'getEntries');
      _disguise(Performance.prototype.getEntriesByType = _patchedGBT, 'getEntriesByType');
      _disguise(Performance.prototype.getEntriesByName = _patchedGBN, 'getEntriesByName');
    } catch {}

    try {
      const wd = globalThis.outerWidth - globalThis.innerWidth;
      const hd = globalThis.outerHeight - globalThis.innerHeight;
      if (wd > 100 || hd > 200) {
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
        const offset = Math.max(40, Math.min(120, hd));
        const _outerWGetter = function get() { return globalThis.innerWidth; };
        const _outerHGetter = function get() { return globalThis.innerHeight + offset; };
        _disguise(_outerWGetter, 'get outerWidth');
        _disguise(_outerHGetter, 'get outerHeight');
        if (_hostW) {
          Object.defineProperty(_hostW, 'outerWidth', {
            get: _outerWGetter, configurable: true, enumerable: true,
          });
        }
        if (_hostH) {
          Object.defineProperty(_hostH, 'outerHeight', {
            get: _outerHGetter, configurable: true, enumerable: true,
          });
        }
      }
    } catch {}
  `;
}
