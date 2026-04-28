import type { ModulePatch } from '../../shared/types.js';

/**
 * navigator.webdriver — getter on Navigator.prototype returning false. The
 * Object.getOwnPropertyDescriptor(navigator, 'webdriver') probe sees
 * undefined just like real (non-automated) Chrome.
 */
export const webdriverPatch: ModulePatch = () => `
  try {
    const _wdNavProto = Object.getPrototypeOf(navigator);
    const _wdDesc = Object.getOwnPropertyDescriptor(_wdNavProto, 'webdriver');
    if (_wdDesc && _wdDesc.configurable) {
      const _wdGetter = function get() { return false; };
      _disguise(_wdGetter, 'get webdriver');
      Object.defineProperty(_wdNavProto, 'webdriver', {
        get: _wdGetter,
        configurable: true, enumerable: true,
      });
    }
  } catch {}
`;
