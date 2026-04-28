import type { ModulePatch } from '../../shared/types.js';

/**
 * Narrow Permissions.query wrap: rewrites notifications=denied → prompt
 * (the headless tell), preserves PermissionStatus prototype on rewrite,
 * leaves all other permission names untouched. Wraps both
 * Permissions.prototype.query (real Chrome shape) and
 * navigator.permissions.query own-callable (test/plain-object shape) — but
 * uses _hasProtoQuery to avoid double-wrapping when both branches see
 * the same underlying function.
 */
export const permissionsMaskPatch: ModulePatch = () => `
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
