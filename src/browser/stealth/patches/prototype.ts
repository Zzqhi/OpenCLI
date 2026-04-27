/**
 * Prototype integrity patches — must run BEFORE any other patch.
 *
 *  1. Re-entry guard — closure-scoped, no permanent global/prototype trace
 *  2. Function.prototype.toString — WeakMap-backed disguise so wrappers report
 *     `function name() { [native code] }` without per-instance toString overrides
 *     (per-instance overrides are detectable: `Function.hasOwnProperty('toString')`)
 *  3. console method re-wrap — CDP Runtime.enable replaces console.log etc.
 *     with bound versions whose toString leaks the binding; rewrap and disguise
 *  4. navigator.webdriver — accessor returning false; locked non-configurable
 *  5. globalThis._$dg — disguise helper exposed to subsequent patches; the
 *     engine deletes it after all patches have run
 *
 * NOT done here: replacing `eval` / `Function` constructor.
 *
 *   VM-based WAFs (Ruishu 6, Akamai Bot Manager) canary-check both globals'
 *   identity (`Function === window.Function`), prototype chain, and toString
 *   output. Replacing them with wrappers is an immediate detection signal —
 *   any benefit from stripping `debugger;` from dynamically built code is
 *   outweighed by the fingerprint we leak.
 *
 *   For static `debugger;` statements in parsed scripts, neutralize at the
 *   CDP level via `Debugger.setBreakpointsActive: false`. That runs at the
 *   protocol layer and is invisible to page JS.
 */
export function prototypePatchJs(): string {
  return `
    (() => {
      if (globalThis.__sp_proto_guard_applied) return;
      try {
        Object.defineProperty(globalThis, '__sp_proto_guard_applied', {
          value: 1, enumerable: false, configurable: true, writable: false,
        });
      } catch { return; }

      const _origToString = Function.prototype.toString;
      const _disguised = new WeakMap();
      try {
        Object.defineProperty(Function.prototype, 'toString', {
          value: function() {
            const override = _disguised.get(this);
            return override !== undefined ? override : _origToString.call(this);
          },
          writable: true, configurable: true,
        });
      } catch {}

      const _disguise = (fn, name) => {
        _disguised.set(fn, 'function ' + name + '() { [native code] }');
        try { Object.defineProperty(fn, 'name', { value: name, configurable: true }); } catch {}
        return fn;
      };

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

      try {
        const desc = Object.getOwnPropertyDescriptor(navigator, 'webdriver');
        if (desc && desc.configurable) {
          Object.defineProperty(navigator, 'webdriver', {
            get: () => false, configurable: false, enumerable: true,
          });
        }
      } catch {}

      try {
        Object.defineProperty(globalThis, '_$dg', {
          value: (fn, name) => {
            _disguised.set(fn, 'function ' + name + '() { [native code] }');
            try { Object.defineProperty(fn, 'name', { value: name, configurable: true }); } catch {}
            return fn;
          },
          enumerable: false, configurable: true, writable: false,
        });
      } catch {}

      try { delete globalThis.__sp_proto_guard_applied; } catch {}
    })();
  `;
}
