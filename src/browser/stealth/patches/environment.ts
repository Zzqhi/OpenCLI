/**
 * Environmental fingerprint patches — emits inline body.
 *
 *  - Canvas: deterministic noise (cached per element)
 *  - WebGL: override UNMASKED_VENDOR / UNMASKED_RENDERER on v1 + v2
 *
 * Window dimensions have been extracted to
 * anti-detection/modules/window-dims.ts (RT12).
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

  `;
}
