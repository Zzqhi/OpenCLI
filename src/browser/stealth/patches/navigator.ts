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

    try {
      // navigator.webdriver — define on Navigator.prototype so
      // Object.getOwnPropertyDescriptor(navigator, 'webdriver') returns undefined,
      // matching real Chrome. Also avoids leaking an instance-level descriptor.
      const _wdDesc = Object.getOwnPropertyDescriptor(_navProto, 'webdriver');
      if (_wdDesc && _wdDesc.configurable) {
        const _wdGetter = function() { return false; };
        _disguise(_wdGetter, 'get webdriver');
        Object.defineProperty(_navProto, 'webdriver', {
          get: _wdGetter,
          configurable: true, enumerable: true,
        });
      }
    } catch {}

    try {
      if (!navigator.plugins || navigator.plugins.length === 0) {
        const mimeData = [
          { type: 'application/pdf', suffixes: 'pdf', description: 'Portable Document Format' },
          { type: 'text/pdf', suffixes: 'pdf', description: 'Portable Document Format' },
        ];
        const entries = [
          { name: 'PDF Viewer', filename: 'internal-pdf-viewer', description: 'Portable Document Format' },
          { name: 'Chrome PDF Viewer', filename: 'internal-pdf-viewer', description: '' },
          { name: 'Chromium PDF Viewer', filename: 'internal-pdf-viewer', description: '' },
          { name: 'Microsoft Edge PDF Viewer', filename: 'internal-pdf-viewer', description: '' },
          { name: 'WebKit built-in PDF', filename: 'internal-pdf-viewer', description: '' },
        ];
        const _mimeCtor = typeof MimeType !== 'undefined' ? MimeType : null;

        const pluginArray = {};

        for (let i = 0; i < entries.length; i++) {
          // Per-entry shim prototype that inherits from Plugin.prototype.
          const _pluginShim = (typeof Plugin !== 'undefined')
            ? Object.create(Plugin.prototype)
            : Object.create(Object.prototype);
          const _e = entries[i];
          Object.defineProperty(_pluginShim, 'name',        { get: () => _e.name,        configurable: true, enumerable: true });
          Object.defineProperty(_pluginShim, 'filename',    { get: () => _e.filename,    configurable: true, enumerable: true });
          Object.defineProperty(_pluginShim, 'description', { get: () => _e.description, configurable: true, enumerable: true });

          const plugin = Object.create(_pluginShim);
          for (let m = 0; m < mimeData.length; m++) {
            const mime = Object.assign({}, mimeData[m], { enabledPlugin: plugin });
            plugin[m] = mime;
            if (_mimeCtor && _mimeCtor.prototype) {
              try { Object.setPrototypeOf(mime, MimeType.prototype); } catch {}
            }
          }
          // length own data property on the plugin instance — real Chrome keeps it as own data.
          Object.defineProperty(plugin, 'length', { value: mimeData.length, writable: false, configurable: true, enumerable: false });
          // Plugin.prototype's item/namedItem aren't reachable in real Chrome via the
          // shim chain alone (since Plugin.prototype itself doesn't have own item/namedItem
          // in the IDL — they're on PluginArray, not Plugin). So install them on the
          // per-instance shim prototype, disguised:
          const _entryItem = function item(idx) { return plugin[idx] || null; };
          const _entryNamed = function namedItem(name) {
            for (let m = 0; m < plugin.length; m++) {
              if (plugin[m] && plugin[m].type === name) return plugin[m];
            }
            return null;
          };
          _disguise(_entryItem, 'item');
          _disguise(_entryNamed, 'namedItem');
          Object.defineProperty(_pluginShim, 'item',      { value: _entryItem,  writable: true, configurable: true });
          Object.defineProperty(_pluginShim, 'namedItem', { value: _entryNamed, writable: true, configurable: true });
          pluginArray[i] = plugin;
        }

        // PluginArray shim prototype.
        const _pluginArrayShim = (typeof PluginArray !== 'undefined')
          ? Object.create(PluginArray.prototype)
          : Object.create(Object.prototype);
        const _itemFn = function item(index) { return pluginArray[index] || null; };
        const _namedItemFn = function namedItem(name) {
          for (let i = 0; i < pluginArray.length; i++) {
            if (pluginArray[i] && pluginArray[i].name === name) return pluginArray[i];
          }
          return null;
        };
        const _refreshFn = function refresh() {};
        _disguise(_itemFn, 'item');
        _disguise(_namedItemFn, 'namedItem');
        _disguise(_refreshFn, 'refresh');
        Object.defineProperty(_pluginArrayShim, 'item',      { value: _itemFn,      writable: true, configurable: true });
        Object.defineProperty(_pluginArrayShim, 'namedItem', { value: _namedItemFn, writable: true, configurable: true });
        Object.defineProperty(_pluginArrayShim, 'refresh',   { value: _refreshFn,   writable: true, configurable: true });
        const _pluginIterator = function* values() {
          for (let i = 0; i < pluginArray.length; i++) yield pluginArray[i];
        };
        _disguise(_pluginIterator, 'values');
        Object.defineProperty(_pluginArrayShim, Symbol.iterator, {
          value: _pluginIterator,
          writable: true, configurable: true,
        });
        Object.defineProperty(_pluginArrayShim, Symbol.toStringTag, {
          value: 'PluginArray', configurable: true,
        });

        // length own data property on the array instance — real Chrome keeps it own.
        Object.defineProperty(pluginArray, 'length', {
          value: entries.length, writable: false, configurable: true, enumerable: false,
        });
        // Branded PluginArray: instanceof PluginArray → true via _pluginArrayShim chain.
        Object.setPrototypeOf(pluginArray, _pluginArrayShim);

        Object.defineProperty(_navProto, 'plugins', {
          get: () => pluginArray, configurable: true, enumerable: true,
        });
      }
    } catch {}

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

    try {
      const _dmGetter = function get() { return ${deviceMemory}; };
      _disguise(_dmGetter, 'get deviceMemory');
      Object.defineProperty(_navProto, 'deviceMemory', {
        get: _dmGetter, configurable: true, enumerable: true,
      });
    } catch {}

    try {
      const _hcGetter = function get() { return ${hardwareConcurrency}; };
      _disguise(_hcGetter, 'get hardwareConcurrency');
      Object.defineProperty(_navProto, 'hardwareConcurrency', {
        get: _hcGetter, configurable: true, enumerable: true,
      });
    } catch {}

    try {
      if (!navigator.connection) {
        // Real navigator.connection is a NetworkInformation, which extends
        // EventTarget. Constructing a real EventTarget via the constructor
        // gives the instance a real EventTarget internal slot so
        // addEventListener / removeEventListener / dispatchEvent actually
        // fire.
        //
        // Tier B.11: move field accessors off the instance onto a per-instance
        // shim prototype so Object.getOwnPropertyDescriptor(conn, 'effectiveType')
        // returns undefined — matching real Chrome's prototype-accessor shape.
        // _connShim inherits from NetworkInformation.prototype (or EventTarget.prototype
        // as fallback), and conn = new EventTarget() then inherits from _connShim.
        const _connShim = (typeof NetworkInformation !== 'undefined' && NetworkInformation.prototype)
          ? Object.create(NetworkInformation.prototype)
          : Object.create(EventTarget.prototype);
        const _connData = { effectiveType: '4g', downlink: 10, rtt: 50, saveData: false, onchange: null };
        for (const k of Object.keys(_connData)) {
          Object.defineProperty(_connShim, k, {
            get: () => _connData[k],
            set: (v) => { _connData[k] = v; },
            configurable: true,
            enumerable: true,
          });
        }
        const conn = new EventTarget();
        Object.setPrototypeOf(conn, _connShim);
        Object.defineProperty(_navProto, 'connection', {
          get: () => conn, configurable: true, enumerable: true,
        });
      }
    } catch {}

    try {
      const batteryLevel = 0.35 + (${deviceMemory} % 5) * 0.12;
      const _batteryShim = (typeof BatteryManager !== 'undefined' && BatteryManager.prototype)
        ? Object.create(BatteryManager.prototype)
        : Object.create(EventTarget.prototype);
      const _batteryData = {
        charging: ${deviceMemory} % 2 === 0,
        chargingTime: ${deviceMemory} % 2 === 0 ? 3600 : Infinity,
        dischargingTime: ${deviceMemory} % 2 === 0 ? Infinity : 14400,
        level: Math.min(batteryLevel, 1),
        onchargingchange: null,
        onchargingtimechange: null,
        ondischargingtimechange: null,
        onlevelchange: null,
      };
      for (const k of Object.keys(_batteryData)) {
        Object.defineProperty(_batteryShim, k, {
          get: () => _batteryData[k],
          set: (v) => { _batteryData[k] = v; },
          configurable: true,
          enumerable: true,
        });
      }
      const battery = new EventTarget();
      Object.setPrototypeOf(battery, _batteryShim);
      // Real Chrome's getBattery() is async-with-hardware-query: 0.5-30ms.
      // Promise.resolve(...) resolves on the next microtask (sub-ms),
      // which is a measurable timing fingerprint. Bridge through
      // setTimeout to land on a macrotask with a small deterministic
      // delay derived from the fingerprint seed. Jittered delay so timing
      // stddev > 0 across multiple calls.
      const _baseDelay = 1 + (${deviceMemory} % 4);
      const getBattery = function getBattery() {
        return new Promise(function(resolve) {
          const jitter = Math.floor(Math.random() * 4);
          setTimeout(function() { resolve(battery); }, _baseDelay + jitter);
        });
      };
      _disguise(getBattery, 'getBattery');
      Object.defineProperty(_navProto, 'getBattery', {
        value: getBattery, writable: true, configurable: true, enumerable: false,
      });
    } catch {}
  `;
}
