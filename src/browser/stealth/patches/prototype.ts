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
        // Step 1: delete any CDP-installed own-shadow on the console
        // instance. Real Chrome keeps console clean — methods inherit from
        // Console.prototype, so Object.getOwnPropertyDescriptor(console, m)
        // returns undefined. CDP Runtime.enable installs bound versions as
        // own properties; deleting them re-exposes the pristine prototype
        // method which still reports the native toString.
        try { delete console[m]; } catch {}
        const after = console[m];
        if (typeof after !== 'function') continue;
        try {
          const str = _origToString.call(after);
          if (str === 'function ' + m + '() { [native code] }') continue;
        } catch {}
        // Fallback: Console.prototype itself was modified (rare). Wrap at
        // the prototype level — affects all Console instances but matches
        // real Chrome's shape better than instance-level shadows.
        if (typeof Console !== 'undefined' && Console.prototype) {
          const protoFn = Console.prototype[m];
          if (typeof protoFn === 'function') {
            const wrapper = function() { return protoFn.apply(this, arguments); };
            Object.defineProperty(wrapper, 'length', { value: protoFn.length || 0, configurable: true });
            _disguise(wrapper, m);
            try { Console.prototype[m] = wrapper; } catch {}
          }
        }
      }
    } catch {}
  `;
}
