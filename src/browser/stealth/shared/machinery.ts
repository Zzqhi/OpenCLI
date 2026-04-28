/**
 * Names that `buildMachineryJs()` introduces into the surrounding closure.
 * Every ModulePatch may reference these; nothing else is implicitly shared.
 */
export const MACHINERY_LOCALS = [
  '_origToString',
  '_disguised',
  '_disguise',
] as const;

/**
 * Emit the machinery prelude: idempotency sentinel + shared closure locals
 * `_origToString`, `_disguised`, `_disguise`, plus the Function.prototype.toString
 * disguise patch (using the class-static-method trick from Tier B.9).
 *
 * Must run FIRST inside any composer's outer IIFE. Subsequent invocations on
 * the same page short-circuit via the `__opencli_stealth_v1` sentinel.
 */
export function buildMachineryJs(): string {
  return `
    if (globalThis.__opencli_stealth_v1) return;
    try {
      Object.defineProperty(globalThis, '__opencli_stealth_v1', {
        value: 1, writable: false, configurable: false, enumerable: false,
      });
    } catch {}

    const _origToString = Function.prototype.toString;
    const _disguised = new WeakMap();

    class _ToStringContainer {
      static toString() {
        const o = _disguised.get(this);
        return o !== undefined ? o : _origToString.call(this);
      }
    }
    const _toStringPatch = _ToStringContainer.toString;
    _disguised.set(_toStringPatch, 'function toString() { [native code] }');
    try {
      Object.defineProperty(_toStringPatch, 'name', { value: 'toString', configurable: true });
      Object.defineProperty(Function.prototype, 'toString', {
        value: _toStringPatch, writable: true, configurable: true,
      });
    } catch {}

    const _disguise = (fn, name) => {
      _disguised.set(fn, 'function ' + name + '() { [native code] }');
      try { Object.defineProperty(fn, 'name', { value: name, configurable: true }); } catch {}
      return fn;
    };
  `;
}
