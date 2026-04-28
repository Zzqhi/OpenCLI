import type { ModulePatch } from '../../shared/types.js';

/**
 * Override WebGL UNMASKED_VENDOR / UNMASKED_RENDERER on both
 * WebGLRenderingContext (v1) and WebGL2RenderingContext.
 */
export const webglVendorPatch: ModulePatch = (profile) => {
  const vendor = JSON.stringify(profile.webglVendor);
  const renderer = JSON.stringify(profile.webglRenderer);
  return `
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
};
