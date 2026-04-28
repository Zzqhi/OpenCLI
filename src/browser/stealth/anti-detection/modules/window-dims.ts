import type { ModulePatch } from '../../shared/types.js';

/**
 * Window outer dimensions: fold outer into inner with stable +74 offset.
 * Always-on (no DevTools-presence gate; T10 lifted that gate). Disguised
 * getters so Object.getOwnPropertyDescriptor(Window.prototype, 'outerWidth').get.toString()
 * still reports native form.
 */
export const windowDimsPatch: ModulePatch = () => `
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
