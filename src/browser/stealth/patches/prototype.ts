/**
 * Prototype integrity patch — emits an inline body, not an IIFE.
 *
 * Runs inside the composer's outer IIFE which provides `_disguise` and
 * `_disguised` from the shared closure. Patches:
 *   - console method re-wrap (CDP Runtime.enable replaces the bound versions
 *     and leaks via toString)
 *   - navigator.webdriver — handled by the navigator patch at the prototype
 *     level; not done here to avoid double-defining the descriptor
 *
 * NOT done here: replacing `eval` / `Function` constructor. VM-based WAFs
 * (Ruishu 6, Akamai Bot Manager) canary-check both globals' identity and
 * toString — wrapping them is a strong detection signal. For static
 * `debugger;` neutralise at the CDP layer via
 * `Debugger.setBreakpointsActive: false` (invisible to page JS).
 */
export function prototypePatchJs(): string {
  return `
    try {
      const methods = ['log','warn','error','info','debug','table','trace','dir',
        'group','groupEnd','groupCollapsed','clear','count','assert',
        'profile','profileEnd','time','timeEnd','timeStamp'];
      for (const m of methods) {
        if (typeof console[m] !== 'function') continue;
        const orig = console[m];
        try {
          const str = _origToString.call(orig);
          if (str === 'function ' + m + '() { [native code] }') continue;
        } catch {}
        const wrapper = function() { return orig.apply(console, arguments); };
        Object.defineProperty(wrapper, 'length', { value: orig.length || 0, configurable: true });
        _disguise(wrapper, m);
        try { console[m] = wrapper; } catch {}
      }
    } catch {}
  `;
}
