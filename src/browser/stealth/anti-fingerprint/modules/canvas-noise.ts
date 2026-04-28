import type { ModulePatch } from '../../shared/types.js';

/**
 * Canvas pixel-noise injection. Returns an empty string when profile.canvasNoise
 * is 0 (pass-through; no wrap). When non-zero, wraps toDataURL/toBlob through
 * a deterministic noise injector keyed off canvasNoise magnitude.
 *
 * The wrapper functions are disguised so toString reports native form.
 */
export const canvasNoisePatch: ModulePatch = (profile) => {
  if (profile.canvasNoise <= 0) return '';
  return `
    try {
      const _origToDataURL = HTMLCanvasElement.prototype.toDataURL;
      const _origToBlob = HTMLCanvasElement.prototype.toBlob;
      const _noise = ${profile.canvasNoise};
      const _noiseCache = new WeakMap();

      const _toDataURL = function toDataURL(...args) {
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
        try { this.toDataURL(); } catch {}
        return _origToBlob.call(this, callback, ...args);
      };
      _disguise(HTMLCanvasElement.prototype.toBlob = _toBlob, 'toBlob');
    } catch {}
  `;
};
