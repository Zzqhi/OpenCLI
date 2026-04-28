import { webdriverPatch } from '../anti-detection/modules/webdriver.js';
import { descriptorRelocationPatch } from '../anti-detection/modules/descriptor-relocation.js';
import { DEFAULT_PROFILE } from '../identity/profile.js';

/**
 * Navigator patches — emits inline body. Uses _disguise from shared closure.
 *
 *  - webdriver: prototype-level accessor (NOT instance own-property)
 *  - plugins: PluginArray-shaped, but instanceof checks still fail; see #4
 *  - languages: frozen accessor on Navigator.prototype, fresh array per access
 *  - permissions.query: universal wrapper with disguised toString
 *  - deviceMemory / hardwareConcurrency: fingerprint-pinned
 *  - connection: NetworkInformation-branded real EventTarget (P2.10)
 *  - getBattery: BatteryManager-branded real EventTarget with jittered delay (Tier A.7)
 */
export function navigatorPatchJs(opts?: { deviceMemory?: number; hardwareConcurrency?: number }): string {
  const deviceMemory = opts?.deviceMemory ?? 8;
  const hardwareConcurrency = opts?.hardwareConcurrency ?? 8;
  return `
    const _navProto = Object.getPrototypeOf(navigator);

  ${webdriverPatch(DEFAULT_PROFILE)}

    ${descriptorRelocationPatch({ ...DEFAULT_PROFILE, deviceMemory, hardwareConcurrency })}

    try {
      const _seedLangs = navigator.languages && navigator.languages.length > 0
        ? [...navigator.languages]
        : ['en-US', 'en'];
      const _langGetter = function get() { return Object.freeze([..._seedLangs]); };
      _disguise(_langGetter, 'get languages');
      Object.defineProperty(_navProto, 'languages', {
        get: _langGetter, configurable: true, enumerable: true,
      });
    } catch {}

    try {
      const _wrapQuery = function wrapQuery(orig) {
        const _patched = function query(opts) {
          const result = orig.call(this, opts);
          if (!opts || opts.name !== 'notifications') return result;
          // Only rewrite headless's 'denied' to 'prompt'. Leave 'granted'
          // and 'prompt' untouched.
          return Promise.resolve(result).then(r => (r && r.state === 'denied')
            ? Object.assign(Object.create(Object.getPrototypeOf(r) || Object.prototype), r, { state: 'prompt' })
            : r);
        };
        _disguise(_patched, 'query');
        return _patched;
      };
      // Prefer wrapping at the prototype level (matches real Chrome's shape).
      const _hasProtoQuery = typeof Permissions !== 'undefined' && Permissions.prototype && typeof Permissions.prototype.query === 'function';
      if (_hasProtoQuery) {
        Permissions.prototype.query = _wrapQuery(Permissions.prototype.query);
      }
      // Only fall back to the instance-level wrap when the prototype path wasn't available.
      // This prevents double-wrapping when navigator.permissions.query and Permissions.prototype.query
      // reference the same underlying function (which would happen if the prototype branch fired and
      // some runtime additionally reflected the wrapped function as an instance own).
      if (!_hasProtoQuery && navigator.permissions && typeof navigator.permissions.query === 'function'
          && Object.prototype.hasOwnProperty.call(navigator.permissions, 'query')) {
        navigator.permissions.query = _wrapQuery(navigator.permissions.query);
      }
    } catch {}
  `;
}
