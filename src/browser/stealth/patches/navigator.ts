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
        // Real Chrome's PluginArray.length lives on the prototype as an
        // accessor backed by internal slots; we can't reproduce that exactly,
        // but defining length as a getter on the instance is closer to native
        // shape than a data property.
        const _defLen = (obj, n) => {
          Object.defineProperty(obj, 'length', {
            get: () => n, configurable: true, enumerable: false,
          });
        };

        const pluginArray = {};
        const _pluginCtor = typeof Plugin !== 'undefined' ? Plugin : null;
        const _mimeCtor = typeof MimeType !== 'undefined' ? MimeType : null;

        for (let i = 0; i < entries.length; i++) {
          const plugin = Object.assign({}, entries[i]);
          for (let m = 0; m < mimeData.length; m++) {
            const mime = Object.assign({}, mimeData[m], { enabledPlugin: plugin });
            plugin[m] = mime;
            // Branded MimeType: instanceof MimeType → true
            if (_mimeCtor && _mimeCtor.prototype) {
              try { Object.setPrototypeOf(mime, MimeType.prototype); } catch {}
            }
          }
          _defLen(plugin, mimeData.length);
          plugin.item = function(index) { return plugin[index] || null; };
          plugin.namedItem = function(name) {
            for (let m = 0; m < plugin.length; m++) {
              if (plugin[m] && plugin[m].type === name) return plugin[m];
            }
            return null;
          };
          // Branded Plugin: instanceof Plugin → true
          if (_pluginCtor && _pluginCtor.prototype) {
            try { Object.setPrototypeOf(plugin, Plugin.prototype); } catch {}
          }
          pluginArray[i] = plugin;
        }

        _defLen(pluginArray, entries.length);
        pluginArray.item = function(index) { return pluginArray[index] || null; };
        pluginArray.namedItem = function(name) {
          for (let i = 0; i < pluginArray.length; i++) {
            if (pluginArray[i].name === name) return pluginArray[i];
          }
          return null;
        };
        pluginArray.refresh = function() {};
        pluginArray[Symbol.iterator] = function*() {
          for (let i = 0; i < pluginArray.length; i++) yield pluginArray[i];
        };
        Object.defineProperty(pluginArray, Symbol.toStringTag, {
          value: 'PluginArray',
          configurable: true,
        });
        // Branded PluginArray: instanceof PluginArray → true. Done last so
        // own item/namedItem/refresh shadow the prototype's (which would not
        // see our slot data anyway).
        if (typeof PluginArray !== 'undefined' && PluginArray.prototype) {
          try { Object.setPrototypeOf(pluginArray, PluginArray.prototype); } catch {}
        }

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

    // Permissions.prototype.query is intentionally NOT wrapped.
    // The previous wrap had two leaks:
    //   1. swallowed TypeError on unrecognized permission names — real Chrome
    //      rejects, we resolved with state prompt — fingerprint mismatch
    //   2. fallback returned a plain object, not PermissionStatus
    // The original headless-Chrome notifications bug the wrap was guarding
    // against is gone in modern --headless=new. Letting native query through
    // gives us zero attack surface here.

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
        // fire — fixing the probe:
        //    conn.addEventListener('change', fn); conn.dispatchEvent(new Event('change'))
        //   real Chrome: fn called
        //   previous:    fn never called (addEventListener was a noop)
        // setPrototypeOf to NetworkInformation.prototype if available so
        // instanceof NetworkInformation also passes. Properties remain as
        // own data — real Chrome puts them on the prototype as accessors
        // backed by internal slots we cannot reproduce, so own-data is the
        // closest we can get.
        const conn = new EventTarget();
        Object.assign(conn, {
          effectiveType: '4g',
          downlink: 10,
          rtt: 50,
          saveData: false,
          onchange: null,
        });
        if (typeof NetworkInformation !== 'undefined' && NetworkInformation.prototype) {
          try { Object.setPrototypeOf(conn, NetworkInformation.prototype); } catch {}
        }
        Object.defineProperty(_navProto, 'connection', {
          get: () => conn, configurable: true, enumerable: true,
        });
      }
    } catch {}

    try {
      const batteryLevel = 0.35 + (${deviceMemory} % 5) * 0.12;
      const battery = new EventTarget();
      Object.assign(battery, {
        charging: ${deviceMemory} % 2 === 0,
        chargingTime: ${deviceMemory} % 2 === 0 ? 3600 : Infinity,
        dischargingTime: ${deviceMemory} % 2 === 0 ? Infinity : 14400,
        level: Math.min(batteryLevel, 1),
        onchargingchange: null,
        onchargingtimechange: null,
        ondischargingtimechange: null,
        onlevelchange: null,
      });
      if (typeof BatteryManager !== 'undefined' && BatteryManager.prototype) {
        try { Object.setPrototypeOf(battery, BatteryManager.prototype); } catch {}
      }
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
