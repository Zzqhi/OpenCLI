/**
 * Environmental fingerprint patches — emits inline body.
 *
 *  - WebGL: override UNMASKED_VENDOR / UNMASKED_RENDERER on v1 + v2
 *
 * Canvas noise has been extracted to
 * anti-fingerprint/modules/canvas-noise.ts (RT14).
 * Window dimensions have been extracted to
 * anti-detection/modules/window-dims.ts (RT12).
 */
export function environmentPatchJs(fp: {
  webglVendor: string;
  webglRenderer: string;
}): string {
  const vendor = JSON.stringify(fp.webglVendor);
  const renderer = JSON.stringify(fp.webglRenderer);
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
}
