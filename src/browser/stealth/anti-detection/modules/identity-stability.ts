import type { ModulePatch } from '../../shared/types.js';

/**
 * Identity-stability patches: make reference and constructor equality match
 * real Chrome. Three concerns:
 *   - navigator.languages returns a fresh frozen array per access (so
 *     navigator.languages === navigator.languages is false).
 *   - PerformanceObserver is an ES `class extends`, so instances'
 *     .constructor reference identity holds; entry list branded with
 *     PerformanceObserverEntryList.prototype.
 *   - Performance.prototype.{getEntries,getEntriesByType,getEntriesByName}
 *     filter out CDP/devtools entries (uses the same suspicious-pattern
 *     list as PerformanceObserver — kept in sync here).
 */
export const identityStabilityPatch: ModulePatch = () => `
  try {
    const _isNavProto = Object.getPrototypeOf(navigator);
    const _seedLangs = navigator.languages && navigator.languages.length > 0
      ? [...navigator.languages]
      : ['en-US', 'en'];
    const _langGetter = function get() { return Object.freeze([..._seedLangs]); };
    _disguise(_langGetter, 'get languages');
    Object.defineProperty(_isNavProto, 'languages', {
      get: _langGetter, configurable: true, enumerable: true,
    });
  } catch {}

  try {
    const _suspiciousPatterns = ['debugger', 'devtools', '__puppeteer', '__playwright', 'pptr:'];
    const _isSuspicious = (name) => _suspiciousPatterns.some(p => name.includes(p));
    const _OrigObserver = PerformanceObserver;

    // Brand the wrapped list with PerformanceObserverEntryList.prototype so
    // probes like \`list instanceof PerformanceObserverEntryList\` and
    // \`list.constructor.name === 'PerformanceObserverEntryList'\` still pass.
    const _PEEL = (typeof PerformanceObserverEntryList !== 'undefined')
      ? PerformanceObserverEntryList.prototype
      : Object.prototype;
    const _wrapList = (filtered) => {
      const out = Object.create(_PEEL);
      Object.defineProperty(out, 'getEntries',       { value: _disguise(function getEntries()       { return filtered; }, 'getEntries'),       writable: true, configurable: true });
      Object.defineProperty(out, 'getEntriesByName', { value: _disguise(function getEntriesByName(n, t) { return filtered.filter(e => e.name === n && (!t || e.entryType === t)); }, 'getEntriesByName'), writable: true, configurable: true });
      Object.defineProperty(out, 'getEntriesByType', { value: _disguise(function getEntriesByType(t)    { return filtered.filter(e => e.entryType === t); }, 'getEntriesByType'),    writable: true, configurable: true });
      return out;
    };

    class _PatchedObserver extends _OrigObserver {
      constructor(callback) {
        super((list, observer) => {
          const filtered = list.getEntries().filter(e => !_isSuspicious(e.name || ''));
          if (filtered.length === 0) return;
          callback(_wrapList(filtered), observer);
        });
      }
    }

    // Class declarations already set prototype.constructor === _PatchedObserver,
    // and \`extends\` makes instanceof PerformanceObserver still pass through the chain.
    // Real Chrome exposes supportedEntryTypes as a static accessor. Cloning
    // the descriptor preserves accessor form so probes like
    //   Object.getOwnPropertyDescriptor(PerformanceObserver, 'supportedEntryTypes').get
    // return a function (real Chrome) instead of undefined (data form).
    const _setDesc = Object.getOwnPropertyDescriptor(_OrigObserver, 'supportedEntryTypes');
    if (_setDesc) {
      Object.defineProperty(_PatchedObserver, 'supportedEntryTypes', _setDesc);
    }
    // Disguise so PerformanceObserver.toString() returns the native form.
    _disguise(_PatchedObserver, 'PerformanceObserver');
    globalThis.PerformanceObserver = _PatchedObserver;
  } catch {}

  try {
    const _suspiciousPatternsP = ['debugger', 'devtools', '__puppeteer', '__playwright', 'pptr:'];
    const _filter = (entries) => Array.isArray(entries) ? entries.filter(e => !_suspiciousPatternsP.some(p => (e.name || '').includes(p))) : entries;
    const _origGE = Performance.prototype.getEntries;
    const _origGBT = Performance.prototype.getEntriesByType;
    const _origGBN = Performance.prototype.getEntriesByName;
    const _patchedGE = function getEntries() { return _filter(_origGE.call(this)); };
    const _patchedGBT = function getEntriesByType(t) { return _filter(_origGBT.call(this, t)); };
    const _patchedGBN = function getEntriesByName(n, t) { return _filter(_origGBN.call(this, n, t)); };
    _disguise(Performance.prototype.getEntries = _patchedGE, 'getEntries');
    _disguise(Performance.prototype.getEntriesByType = _patchedGBT, 'getEntriesByType');
    _disguise(Performance.prototype.getEntriesByName = _patchedGBN, 'getEntriesByName');
  } catch {}
`;
