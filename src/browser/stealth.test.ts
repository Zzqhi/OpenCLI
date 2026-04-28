import { describe, it, expect, beforeEach } from 'vitest';
import { JSDOM } from 'jsdom';
import { generateStealthJs, _clearStealthCache } from './stealth.js';

/**
 * Tests for the stealth anti-detection module.
 *
 * We test the generated JS string for expected content and structure. Eval
 * in Node is fragile because patches target browser globals (navigator,
 * Performance, HTMLIFrameElement) that don't exist or behave differently in
 * Node, so we verify the code string contains the right patches and is
 * syntactically valid.
 */

describe('generateStealthJs', () => {
  beforeEach(() => _clearStealthCache());

  it('returns a non-empty string', () => {
    const code = generateStealthJs();
    expect(typeof code).toBe('string');
    expect(code.length).toBeGreaterThan(0);
  });

  it('generates syntactically valid JavaScript', () => {
    const code = generateStealthJs();
    expect(() => new Function(code)).not.toThrow();
  });

  it('caches by fingerprint', () => {
    const a = generateStealthJs();
    const b = generateStealthJs();
    expect(a).toBe(b);
  });

  it('returns different scripts for different fingerprints', () => {
    const a = generateStealthJs({ deviceMemory: 4 });
    const b = generateStealthJs({ deviceMemory: 16 });
    expect(a).not.toBe(b);
    // deviceMemory is now a getter accessor — value appears in getter body
    expect(a).toContain('return 4');
    expect(b).toContain('return 16');
  });

  // ── prototype patch ─────────────────────────────────────────────
  it('patches navigator.webdriver at the prototype level', () => {
    const code = generateStealthJs();
    expect(code).toContain("'webdriver'");
    // Now defined on Navigator.prototype, getter returns false. See P2.1
    // detection-vector tests below for stricter shape assertions.
    expect(code).toContain('return false;');
  });

  it('uses WeakMap-based toString disguise', () => {
    const code = generateStealthJs();
    expect(code).toContain('_origToString');
    expect(code).toContain('WeakMap');
    expect(code).toContain('_disguised');
  });

  it('rewraps console methods to defeat CDP toString leak', () => {
    const code = generateStealthJs();
    expect(code).toContain("'log'");
    expect(code).toContain("'warn'");
    expect(code).toContain("'error'");
    expect(code).toContain('[native code]');
  });

  it('keeps _disguise helper closure-only — no globalThis exposure', () => {
    // P1.1: previous design exposed globalThis._$dg to subsequent patches.
    // Defenders could probe it during the brief window between patches
    // (document_start scripts can interleave). The composer now passes the
    // helper via lexical closure instead.
    const code = generateStealthJs();
    expect(code).not.toMatch(/globalThis\.\s*_\$dg/);
    expect(code).not.toContain("'_$dg'");
  });

  it('does NOT replace eval or Function constructor', () => {
    // VM-based WAFs canary-check these globals. Replacing them is a
    // detection signal — see stealth.ts JSDoc.
    const code = generateStealthJs();
    expect(code).not.toContain('window.eval =');
    expect(code).not.toContain('window.Function =');
    expect(code).not.toContain('_PatchedFunction');
  });

  // ── navigator patch ────────────────────────────────────────────
  it('shapes navigator.plugins as PluginArray', () => {
    const code = generateStealthJs();
    expect(code).toContain('navigator.plugins');
    expect(code).toContain('PluginArray');
    expect(code).toContain('Symbol.iterator');
    expect(code).toContain('PDF Viewer');
  });

  it('freezes navigator.languages', () => {
    const code = generateStealthJs();
    expect(code).toContain('navigator.languages');
    expect(code).toContain('Object.freeze');
  });

  it('Permissions.query is wrapped narrowly: only notifications=denied is rewritten (P2.4 → Tier B.17)', () => {
    const code = generateStealthJs();
    // Wrap exists now:
    expect(code).toMatch(/Permissions\.prototype\.query\s*=\s*_wrapQuery/);
    // But it must only target notifications=denied:
    expect(code).toContain("opts.name !== 'notifications'");
    expect(code).toContain("r.state === 'denied'");
  });

  it('Permissions.query rewrites notifications "denied"→"prompt" only (Tier B.17)', async () => {
    const dom = new JSDOM('<!doctype html><html></html>', { runScripts: 'outside-only' });
    // Stub a permissions API where notifications resolves 'denied'.
    dom.window.eval(`
      navigator.permissions = {
        query(opts) {
          const map = { notifications: 'denied', geolocation: 'prompt', camera: 'denied' };
          return Promise.resolve({ state: map[opts.name] || 'prompt', name: opts.name });
        },
      };
    `);
    dom.window.eval(generateStealthJs());
    const a = await dom.window.navigator.permissions.query({ name: 'notifications' });
    const b = await dom.window.navigator.permissions.query({ name: 'camera' });
    expect(a.state).toBe('prompt');   // rewritten to mask headless
    expect(b.state).toBe('denied');   // unrelated permission untouched
  });

  it('pins deviceMemory and hardwareConcurrency', () => {
    const code = generateStealthJs({ deviceMemory: 16, hardwareConcurrency: 12 });
    expect(code).toContain("'deviceMemory'");
    expect(code).toContain("'hardwareConcurrency'");
    // Now accessor getters on Navigator.prototype — values appear in getter body
    expect(code).toContain('return 16');
    expect(code).toContain('return 12');
  });

  it('stubs navigator.connection NetworkInformation', () => {
    const code = generateStealthJs();
    expect(code).toContain("'connection'");
    expect(code).toContain("effectiveType: '4g'");
  });

  it('stubs navigator.getBattery', () => {
    const code = generateStealthJs();
    expect(code).toContain("'getBattery'");
    expect(code).toContain('charging');
    expect(code).toContain('level');
  });

  // ── chrome-object patch ────────────────────────────────────────
  it('provides full chrome.runtime stub', () => {
    const code = generateStealthJs();
    expect(code).toContain('runtimeStub');
    expect(code).toContain('connect');
    expect(code).toContain('sendMessage');
    expect(code).toContain('getManifest');
    expect(code).toContain('getPlatformInfo');
    // lastError: null was removed — real Chrome leaves it undefined when no error pends (Tier B.16)
    expect(code).not.toContain('lastError: null');
  });

  it('includes loadTimes and csi on chrome stub', () => {
    const code = generateStealthJs();
    expect(code).toContain('loadTimes');
    expect(code).toContain('csi');
  });

  it('maps platform string to chrome.runtime OS/arch', () => {
    const win = generateStealthJs({ platform: 'Win32' });
    const mac = generateStealthJs({ platform: 'MacIntel' });
    expect(win).toContain('"win"');
    expect(mac).toContain('"mac"');
  });

  // ── globals patch ───────────────────────────────────────────────
  it('strips ChromeDriver / Playwright / Puppeteer / Selenium artifacts', () => {
    const code = generateStealthJs();
    expect(code).toContain("'cdc_'");
    expect(code).toContain("'__cdc_'");
    expect(code).toContain("'$cdc_'");
    expect(code).toContain("'__playwright'");
    expect(code).toContain("'__puppeteer'");
    expect(code).toContain("'__selenium'");
    expect(code).toContain("'__webdriver'");
  });

  it('cleans document $cdc_ and $chrome_ properties', () => {
    const code = generateStealthJs();
    expect(code).toContain("'$cdc_'");
    expect(code).toContain("'$chrome_'");
  });

  // ── environment patch ──────────────────────────────────────────
  it('injects deterministic Canvas noise', () => {
    const code = generateStealthJs({ canvasNoise: 0.005 });
    expect(code).toContain('HTMLCanvasElement.prototype.toDataURL');
    expect(code).toContain('HTMLCanvasElement.prototype.toBlob');
    expect(code).toContain('_noiseCache');
    expect(code).toContain('0.005');
  });

  it('overrides WebGL UNMASKED_VENDOR / UNMASKED_RENDERER', () => {
    const code = generateStealthJs({ webglVendor: 'Test Vendor', webglRenderer: 'Test Renderer' });
    expect(code).toContain('UNMASKED_VENDOR');
    expect(code).toContain('UNMASKED_RENDERER');
    expect(code).toContain('"Test Vendor"');
    expect(code).toContain('"Test Renderer"');
    expect(code).toContain('WebGL2RenderingContext');
  });

  it('wraps PerformanceObserver to filter suspicious entries', () => {
    const code = generateStealthJs();
    expect(code).toContain('PerformanceObserver');
    expect(code).toContain('_PatchedObserver');
    expect(code).toContain('supportedEntryTypes');
  });

  it('filters Performance API entries', () => {
    const code = generateStealthJs();
    expect(code).toContain('getEntries');
    expect(code).toContain('getEntriesByType');
    expect(code).toContain('getEntriesByName');
    expect(code).toContain('_suspiciousPatterns');
  });

  it('defends window dimension detection', () => {
    const code = generateStealthJs();
    expect(code).toContain('outerWidth');
    expect(code).toContain('outerHeight');
    expect(code).toContain('innerWidth');
    expect(code).toContain('innerHeight');
  });

  // ── iframe patch ────────────────────────────────────────────────
  it('propagates chrome and webdriver into iframe contentWindow', () => {
    const code = generateStealthJs();
    expect(code).toContain('HTMLIFrameElement');
    expect(code).toContain('contentWindow');
    expect(code).toContain('w.chrome');
    expect(code).toContain('w.navigator');
    expect(code).toContain('webdriver');
  });

  it('propagates outerWidth/outerHeight descriptors into iframes', () => {
    const code = generateStealthJs();
    expect(code).toContain('parentOWDesc');
    expect(code).toContain('parentOHDesc');
  });

  // errors patch removed in P2.6 — see detection-vector test below.

  // ── detection-vector regressions ────────────────────────────────
  // Each test below encodes a probe a defender could run. Failing means we
  // have leaked a fingerprint surface; fixing it brings the test green.

  describe('detection vectors', () => {
    it('P1.1: does not expose _$dg helper on globalThis', () => {
      const code = generateStealthJs();
      // _$dg must live in closure only — no globalThis assignment, no
      // defineProperty against globalThis using that name.
      expect(code).not.toMatch(/globalThis\.\s*_\$dg/);
      expect(code).not.toMatch(/defineProperty\(\s*globalThis\s*,\s*['"]_\$dg['"]/);
    });

    it('P1.1: leaves no opencli/sp_ sentinel on globalThis after run', () => {
      const code = generateStealthJs();
      // Allowlist: real Chrome globals we legitimately patch when missing,
      // plus the idempotency sentinel (non-enumerable, non-configurable —
      // intentional by design, see Tier C.14).
      const allow = new Set(['chrome', '__opencli_stealth_v1']);
      const matches = code.match(/defineProperty\(\s*globalThis\s*,\s*['"]([^'"]+)['"]/g) ?? [];
      const names = matches
        .map((m) => m.match(/['"]([^'"]+)['"]/)?.[1])
        .filter((n): n is string => !!n && !allow.has(n));
      expect(names).toEqual([]);
    });

    it('P1.2: self-disguises the Function.prototype.toString replacement', () => {
      const code = generateStealthJs();
      // The replacement function must itself report
      //   "function toString() { [native code] }"
      // when its toString is invoked. That requires it to be entered into
      // the _disguised WeakMap with that exact override string.
      expect(code).toMatch(/_disguised\s*\.\s*set\s*\([^,]+,\s*['"]function toString\(\) \{ \[native code\] \}['"]\s*\)/);
    });

    it('P2.1: patches webdriver on Navigator.prototype, not the instance', () => {
      const code = generateStealthJs();
      // Real Chrome:
      //   Object.getOwnPropertyDescriptor(navigator, 'webdriver') === undefined
      //   Object.getOwnPropertyDescriptor(Navigator.prototype, 'webdriver') is the getter
      // We must defineProperty against the prototype, never the instance.
      expect(code).not.toMatch(/defineProperty\(\s*navigator\s*,\s*['"]webdriver['"]/);
      // The patch lives in navigator.ts as `_navProto = Object.getPrototypeOf(navigator)`
      expect(code).toMatch(/Object\.getPrototypeOf\(navigator\)/);
    });

    it('P2.1: same prototype-level fix is applied inside iframes', () => {
      const code = generateStealthJs();
      // iframe.ts patches the iframe's Navigator.prototype, not w.navigator
      expect(code).not.toMatch(/defineProperty\(\s*w\.navigator\s*,\s*['"]webdriver['"]/);
      expect(code).toMatch(/getPrototypeOf\(\s*w\.navigator\s*\)/);
    });

    it('P2.2: plugins / Plugin / MimeType have correct prototype chains', () => {
      const code = generateStealthJs();
      // Probes:
      //   navigator.plugins instanceof PluginArray            → must be true
      //   Object.getPrototypeOf(navigator.plugins) === PluginArray.prototype
      //   navigator.plugins[0] instanceof Plugin              → must be true
      //   navigator.plugins[0][0] instanceof MimeType         → must be true
      // We achieve this via a shim-prototype pattern:
      //   - pluginArray prototype chain: pluginArray → _pluginArrayShim → PluginArray.prototype
      //   - plugin prototype chain: plugin → _pluginShim → Plugin.prototype
      //   - mime: Object.setPrototypeOf(mime, MimeType.prototype) (unchanged)
      // _pluginArrayShim inherits from PluginArray.prototype so instanceof passes.
      // _pluginShim inherits from Plugin.prototype so instanceof passes.
      expect(code).toMatch(/Object\.setPrototypeOf\(\s*pluginArray\s*,\s*_pluginArrayShim\s*\)/);
      expect(code).toMatch(/Object\.create\(\s*Plugin\.prototype\s*\)/);
      expect(code).toMatch(/Object\.setPrototypeOf\(\s*mime\s*,\s*MimeType\.prototype\s*\)/);
    });

    it('P2.2: length is a non-writable own data property', () => {
      const code = generateStealthJs();
      // Real Chrome keeps PluginArray.length as an own data property on the
      // instance (not a prototype accessor). We define it as own data with
      // writable: false so a probe like:
      //   Object.getOwnPropertyDescriptor(navigator.plugins, 'length').writable
      // returns false, and the property is non-configurable enough to prevent
      // shadowing. The value is the entry count.
      expect(code).toMatch(/defineProperty\(\s*pluginArray\s*,\s*'length'\s*,\s*\{[^}]*value:\s*entries\.length/);
    });

    it('P2.4 → Tier B.17: Permissions.prototype.query is wrapped narrowly (notifications=denied only)', () => {
      const code = generateStealthJs();
      // The narrow wrap introduced in Tier B.17 only rewrites
      // notifications=denied→prompt. All other names and states pass through.
      // This avoids the original P2.4 leaks (swallowed TypeError, plain-object
      // fallback) while still masking the headless tells.
      expect(code).toMatch(/Permissions\.prototype\.query\s*=\s*_wrapQuery/);
      expect(code).toContain("opts.name !== 'notifications'");
      expect(code).toContain("r.state === 'denied'");
    });

    it('P2.5: outerWidth/outerHeight patched at the prototype level', () => {
      const code = generateStealthJs();
      // Probe: Object.getOwnPropertyDescriptor(window, 'outerWidth')
      //   real Chrome: undefined  (descriptor lives on Window.prototype chain)
      //   previous:    { get: ƒ, configurable: true }  (own-property leak)
      // We must NOT defineProperty against globalThis/window directly for
      // these accessors. Instead walk the prototype chain to where they
      // live, and replace the descriptor there.
      expect(code).not.toMatch(/defineProperty\(\s*globalThis\s*,\s*['"]outerWidth['"]/);
      expect(code).not.toMatch(/defineProperty\(\s*globalThis\s*,\s*['"]outerHeight['"]/);
      expect(code).not.toMatch(/defineProperty\(\s*window\s*,\s*['"]outerWidth['"]/);
      // The prototype-walk pattern uses Object.getPrototypeOf for the
      // outer-dimension lookup.
      expect(code).toMatch(/getOwnPropertyDescriptor\([^,]+,\s*['"]outerWidth['"]/);
    });

    it('P2.6: does not patch Error.prototype.stack', () => {
      const code = generateStealthJs();
      // Probe: Object.getOwnPropertyDescriptor(Error.prototype, 'stack')
      //   real Chrome: undefined (V8 sets stack lazily as own-property on
      //                each Error instance, no prototype descriptor)
      //   previous:    { get: ƒ, configurable: true }  ← own-property leak
      // Worse, the previous patch was guarded by `if (_origDescriptor.get)`
      // which is FALSE in real Chrome — so the filter never actually fired
      // even where it was supposed to. Pure leak with no benefit.
      // Filtering CDP source URLs from stacks should happen at the CDP
      // injection site via //# sourceURL= rather than via prototype hooks.
      expect(code).not.toMatch(/defineProperty\(\s*Error\.prototype\s*,/);
      expect(code).not.toContain('Error.prepareStackTrace');
    });

    it('P2.7: PerformanceObserver.supportedEntryTypes preserves getter shape', () => {
      const code = generateStealthJs();
      // Probe:
      //   const d = Object.getOwnPropertyDescriptor(PerformanceObserver, 'supportedEntryTypes')
      //   d.get vs d.writable
      //   real Chrome: { get: ƒ, set: undefined, ... }       — accessor form
      //   previous:    { value: [...], writable: true, ... } — data form
      // We must clone the original descriptor onto the wrapper to keep the
      // accessor shape, not assign as a data property.
      expect(code).not.toMatch(/_PatchedObserver\.supportedEntryTypes\s*=\s*_OrigObserver\.supportedEntryTypes/);
      expect(code).toMatch(/getOwnPropertyDescriptor\([^,]*_OrigObserver[^,]*,\s*['"]supportedEntryTypes['"]/);
    });

    it('P2.7: PerformanceObserver wrapper has disguised native toString', () => {
      const code = generateStealthJs();
      // Probe: PerformanceObserver.toString().includes('[native code]')
      //   real Chrome: true
      //   previous:    false (leaked the wrapper source)
      expect(code).toMatch(/_disguise\(\s*_PatchedObserver\s*,\s*['"]PerformanceObserver['"]\s*\)/);
    });

    it('P2.8: iframe contentWindow patches run once per window via WeakSet', () => {
      const code = generateStealthJs();
      // Probe — timing-based:
      //   const t0 = performance.now();
      //   for (let i = 0; i < 100000; i++) iframe.contentWindow;
      //   performance.now() - t0
      //   real Chrome: <5ms
      //   previous:    >50ms (full patch logic ran on every access)
      // Fix: WeakSet sentinel so subsequent accesses short-circuit.
      expect(code).toMatch(/new WeakSet\(\)/);
      // The getter must early-return when already patched.
      expect(code).toMatch(/_iframePatched\.has\(\s*w\s*\)/);
      expect(code).toMatch(/_iframePatched\.add\(\s*w\s*\)/);
    });

    it('P2.9: navigator.getBattery resolves async, not via Promise.resolve', () => {
      const code = generateStealthJs();
      // Probe:
      //   const t0 = performance.now();
      //   await navigator.getBattery();
      //   const dt = performance.now() - t0;
      //   real Chrome: 0.5 - 30ms (hardware query)
      //   previous:    <0.05ms (Promise.resolve resolved on next microtask)
      // setTimeout puts the resolution on the macrotask queue, giving a
      // realistic delay > 1ms.
      expect(code).not.toMatch(/return Promise\.resolve\(battery\)/);
      expect(code).toMatch(/setTimeout\(/);
    });

    it('P3.3: console methods patched at Console.prototype, not instance', () => {
      const code = generateStealthJs();
      // Probe:
      //   Object.getOwnPropertyDescriptor(console, 'log')
      //   real Chrome: undefined (console.log inherits from Console.prototype)
      //   previous:    { value: ƒ, ... }   ← own-property leak
      // First step is `delete console[m]` to remove any CDP-installed own
      // shadow. If the prototype's method is already pristine, we stop
      // there. Otherwise we patch Console.prototype, not the instance.
      expect(code).not.toMatch(/console\[m\]\s*=\s*wrapper/);
      expect(code).toMatch(/delete\s+console\[m\]/);
      expect(code).toMatch(/Console\.prototype\[m\]/);
    });

    it('P2.10: navigator.connection is a real EventTarget', () => {
      const code = generateStealthJs();
      // Probes:
      //   navigator.connection instanceof EventTarget     (real: true, prev: false)
      //   navigator.connection instanceof NetworkInformation (real: true, prev: false)
      //   const fired = []; ev.addEventListener('change', e => fired.push(e));
      //   ev.dispatchEvent(new Event('change'))           (real: fires, prev: noop)
      // Fix: construct a real EventTarget instance, then setPrototypeOf to
      // a per-instance shim that inherits from NetworkInformation.prototype.
      // The conn itself inherits the EventTarget internal slot for real event
      // dispatch, and the shim prototype chain grants instanceof NetworkInformation.
      expect(code).toMatch(/new EventTarget\(\)/);
      // Tier B.11: conn now setPrototypeOf'd to _connShim (not directly to
      // NetworkInformation.prototype). _connShim itself inherits from
      // NetworkInformation.prototype so the instanceof chain is preserved.
      expect(code).toMatch(/setPrototypeOf\(\s*conn\s*,\s*_connShim\s*\)/);
      expect(code).toMatch(/Object\.create\(\s*NetworkInformation\.prototype\s*\)/);
      // No more noop addEventListener / dispatchEvent on connection
      expect(code).not.toMatch(/addEventListener:\s*function\s*\(\s*\)\s*\{\s*\}\s*,[\s\S]*removeEventListener:\s*function\s*\(\s*\)\s*\{\s*\}\s*,[\s\S]*dispatchEvent:\s*function\s*\(\s*\)\s*\{\s*return true;\s*\}\s*,[\s\S]*Object\.defineProperty\(navigator,\s*['"]connection['"]/);
    });
  });

  it('disguises every overridden native method (Tier A.1)', () => {
    // WebGL and Performance disguises appear with default fingerprint.
    const code = generateStealthJs();
    // Each native-method override must pass through _disguise so that
    // `<method>.toString()` returns the native form. Failing this test means
    // a probe like HTMLCanvasElement.prototype.toDataURL.toString() leaks
    // the patch source — the strongest possible detection signal.
    const requiredDisguises = [
      "_disguise(WebGLRenderingContext.prototype.getParameter",
      "_disguise(WebGL2RenderingContext.prototype.getParameter",
      "_disguise(Performance.prototype.getEntries",
      "_disguise(Performance.prototype.getEntriesByType",
      "_disguise(Performance.prototype.getEntriesByName",
    ];
    for (const needle of requiredDisguises) {
      expect(code).toContain(needle);
    }
    // Canvas wraps are only emitted when canvasNoise > 0; verify they ARE
    // disguised in that case.
    const codeWithNoise = generateStealthJs({ canvasNoise: 0.01 });
    expect(codeWithNoise).toContain("_disguise(HTMLCanvasElement.prototype.toDataURL");
    expect(codeWithNoise).toContain("_disguise(HTMLCanvasElement.prototype.toBlob");
  });

  it('disguises iframe contentWindow getter and outer dim getters (Tier A.1)', () => {
    const code = generateStealthJs();
    expect(code).toMatch(/_disguise\(\s*_contentWindowGetter\s*,\s*'get contentWindow'\s*\)/);
    expect(code).toMatch(/_disguise\(\s*_outerWGetter\s*,\s*'get outerWidth'\s*\)/);
    expect(code).toMatch(/_disguise\(\s*_outerHGetter\s*,\s*'get outerHeight'\s*\)/);
  });

  it('defines plugins/deviceMemory/hardwareConcurrency/connection/getBattery on Navigator.prototype (Tier A.2)', () => {
    const code = generateStealthJs();
    const forbidden = [
      /Object\.defineProperty\(\s*navigator\s*,\s*['"]plugins['"]/,
      /Object\.defineProperty\(\s*navigator\s*,\s*['"]deviceMemory['"]/,
      /Object\.defineProperty\(\s*navigator\s*,\s*['"]hardwareConcurrency['"]/,
      /Object\.defineProperty\(\s*navigator\s*,\s*['"]connection['"]/,
      /Object\.defineProperty\(\s*navigator\s*,\s*['"]getBattery['"]/,
    ];
    for (const re of forbidden) {
      expect(code).not.toMatch(re);
    }
    expect(code).toMatch(/_drNavProto\s*,\s*['"]plugins['"]/);
    expect(code).toMatch(/_drNavProto\s*,\s*['"]deviceMemory['"]/);
    expect(code).toMatch(/_drNavProto\s*,\s*['"]hardwareConcurrency['"]/);
    expect(code).toMatch(/_drNavProto\s*,\s*['"]connection['"]/);
    expect(code).toMatch(/_drNavProto\s*,\s*['"]getBattery['"]/);
  });

  it('navigator.languages returns a fresh array per access (Tier A.3)', () => {
    const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only' });
    const code = generateStealthJs();
    dom.window.eval(code);
    const a = dom.window.navigator.languages;
    const b = dom.window.navigator.languages;
    expect(a).not.toBe(b);
    expect([...a]).toEqual([...b]);
  });

  it('PerformanceObserver constructor identity holds (Tier A.4)', () => {
    // Code-string assertion: must use ES class extends so .constructor identity
    // and instanceof both hold (Audit finding A.4 / R).
    const code = generateStealthJs();
    expect(code).toMatch(/class\s+_PatchedObserver\s+extends\s+_OrigObserver/);
    // Entry-list branding: _wrapList must produce an object inheriting from
    // PerformanceObserverEntryList.prototype (Audit finding R).
    expect(code).toContain('_wrapList');
    expect(code).toContain('PerformanceObserverEntryList');
    // Runtime assertion (skipped when JSDOM lacks PerformanceObserver).
    const dom = new JSDOM('<!doctype html><html></html>', { runScripts: 'outside-only' });
    if (typeof dom.window.PerformanceObserver === 'undefined') return;
    dom.window.eval(code);
    const obs = new dom.window.PerformanceObserver(() => {});
    expect(obs.constructor).toBe(dom.window.PerformanceObserver);
    expect(obs instanceof dom.window.PerformanceObserver).toBe(true);
  });

  it('chrome.csi() returns stable startE and chrome.loadTimes() ships realistic fields (Tier A.6)', () => {
    const dom = new JSDOM('<!doctype html><html></html>', { runScripts: 'outside-only' });
    dom.window.eval(generateStealthJs());
    const csi1 = dom.window.chrome.csi();
    const csi2 = dom.window.chrome.csi();
    expect(csi1.startE).toBe(csi2.startE);
    expect(csi1.onloadT).toBe(csi2.onloadT);
    expect(csi1.startE).toBeLessThanOrEqual(csi1.onloadT);

    const lt = dom.window.chrome.loadTimes();
    // Real Chrome shape: 13 fields incl. connectionInfo and wasNpnNegotiated.
    expect(lt).toHaveProperty('requestTime');
    expect(lt).toHaveProperty('startLoadTime');
    expect(lt).toHaveProperty('commitLoadTime');
    expect(lt).toHaveProperty('finishDocumentLoadTime');
    expect(lt).toHaveProperty('finishLoadTime');
    expect(lt).toHaveProperty('firstPaintTime');
    expect(lt).toHaveProperty('firstPaintAfterLoadTime');
    expect(lt).toHaveProperty('navigationType');
    expect(lt).toHaveProperty('wasFetchedViaSpdy');
    expect(lt).toHaveProperty('wasNpnNegotiated');
    expect(lt).toHaveProperty('npnNegotiatedProtocol');
    expect(lt).toHaveProperty('wasAlternateProtocolAvailable');
    expect(lt).toHaveProperty('connectionInfo');
    expect(typeof lt.connectionInfo).toBe('string');
  });

  it('Canvas toDataURL passes through unchanged when canvasNoise=0 (Tier A.5)', () => {
    // Default fingerprint has canvasNoise: 0, which means the noise loop
    // multiplies by zero (no actual mutation), but the old wrap still applied.
    // This would make the WeakMap cache return stale results on repeat calls.
    // Probe: draw → snapshot → repaint → snapshot. Real Chrome: different.
    // With pass-through short-circuit: same behavior as real Chrome.
    const code = generateStealthJs(); // default canvasNoise = 0
    // First: string-content check for the new no-emit-when-zero design.
    // When canvasNoise=0 the canvas wrap is not emitted at all.
    expect(code).not.toContain('HTMLCanvasElement.prototype.toDataURL = _toDataURL');
    expect(code).not.toContain('_noiseCache');
    // Second: runtime check (if JSDOM canvas is functional).
    const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only' });
    dom.window.eval(code);
    const c = dom.window.document.createElement('canvas');
    c.width = 4;
    c.height = 4;
    const ctx = c.getContext('2d');
    if (!ctx) return; // JSDOM may return null for canvas context
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 4, 4);
    const a = c.toDataURL();
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, 4, 4);
    const b = c.toDataURL();
    expect(a).not.toBe(b); // real Chrome: different. pass-through: different.
  });

  it('PluginArray and Plugin instance own-properties limited to indices (Tier B.8)', () => {
    const dom = new JSDOM('<!doctype html><html></html>', { runScripts: 'outside-only' });
    dom.window.eval(generateStealthJs());
    const plugins = dom.window.navigator.plugins;
    if (!plugins || plugins.length === 0) return; // jsdom may not expose
    // Methods on the prototype, not own:
    expect(Object.getOwnPropertyDescriptor(plugins, 'item')).toBeUndefined();
    expect(Object.getOwnPropertyDescriptor(plugins, 'namedItem')).toBeUndefined();
    expect(Object.getOwnPropertyDescriptor(plugins, 'refresh')).toBeUndefined();
    // Methods still callable via prototype lookup:
    expect(typeof plugins.item).toBe('function');
    expect(typeof plugins.namedItem).toBe('function');
    expect(typeof plugins.refresh).toBe('function');
    // Own names limited to indices (and length):
    const ownNames = Object.getOwnPropertyNames(plugins);
    expect(ownNames.every(n => /^\d+$/.test(n) || n === 'length')).toBe(true);
  });

  it('PluginArray Symbol.iterator is disguised as values (Tier B.8 follow-up)', () => {
    const code = generateStealthJs();
    expect(code).toMatch(/_disguise\(\s*_pluginIterator\s*,\s*'values'\s*\)/);
  });

  it('getBattery() returns a BatteryManager-branded EventTarget (Tier A.7)', async () => {
    const dom = new JSDOM('<!doctype html><html></html>', { runScripts: 'outside-only' });
    // JSDOM lacks BatteryManager — define a stub before eval to mirror real Chrome:
    dom.window.eval('globalThis.BatteryManager = function BatteryManager(){}; Object.setPrototypeOf(BatteryManager.prototype, EventTarget.prototype);');
    dom.window.eval(generateStealthJs());
    const b = await (dom.window.navigator as any).getBattery();
    expect(b instanceof dom.window.BatteryManager).toBe(true);
    // event dispatch fires real listeners
    let fired = false;
    b.addEventListener('chargingchange', () => { fired = true; });
    b.dispatchEvent(new dom.window.Event('chargingchange'));
    expect(fired).toBe(true);
  });

  it('Function.prototype.toString has no own caller/arguments descriptors (Tier B.9)', () => {
    const dom = new JSDOM('<!doctype html><html></html>', { runScripts: 'outside-only' });
    dom.window.eval(generateStealthJs());
    const fn = dom.window.Function.prototype.toString;
    expect(Object.prototype.hasOwnProperty.call(fn, 'caller')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(fn, 'arguments')).toBe(false);
  });

  it('outerWidth/outerHeight patch fires unconditionally (Tier B.10)', () => {
    const code = generateStealthJs();
    expect(code).not.toMatch(/if\s*\(\s*wd\s*>\s*100\s*\|\|\s*hd\s*>\s*200\s*\)/);
    expect(code).toContain("Object.defineProperty(_hostW, 'outerWidth'");
    expect(code).toContain("Object.defineProperty(_hostH, 'outerHeight'");
  });

  it('navigator.connection has no own field descriptors (Tier B.11)', () => {
    const dom = new JSDOM('<!doctype html><html></html>', { runScripts: 'outside-only' });
    // JSDOM lacks NetworkInformation; stub it to mirror real Chrome:
    dom.window.eval('globalThis.NetworkInformation = function NetworkInformation(){}; Object.setPrototypeOf(NetworkInformation.prototype, EventTarget.prototype);');
    dom.window.eval(generateStealthJs());
    const conn = (dom.window.navigator as any).connection;
    for (const f of ['effectiveType', 'downlink', 'rtt', 'saveData']) {
      expect(Object.getOwnPropertyDescriptor(conn, f)).toBeUndefined();
      expect(conn[f]).toBeDefined(); // still readable via prototype
    }
  });

  it('performance filter does not match the bare substring "cdp" (Tier C.12)', () => {
    const code = generateStealthJs();
    // The list of suspicious patterns must not include the lone token 'cdp'.
    expect(code).not.toMatch(/_suspiciousPatterns\s*=\s*\[[^\]]*['"]cdp['"]/);
    // It should still catch the qualified ones:
    expect(code).toContain("'__puppeteer'");
    expect(code).toContain("'__playwright'");
    expect(code).toContain("'pptr:'");
  });

  it('iframe contentWindow getter short-circuits cross-origin frames (Tier C.13)', () => {
    const code = generateStealthJs();
    // The getter body must check origin accessibility BEFORE attempting any
    // property writes on w. Canonical shape:
    // try { void w.location.href; } catch (...) { return w; }
    expect(code).toMatch(/try\s*\{\s*void\s+w\.location\.href;?\s*\}\s*catch[^{]*\{\s*return\s+w/);
  });

  it('IIFE skips re-application via a sentinel (Tier C.14)', () => {
    const code = generateStealthJs();
    expect(code).toContain('__opencli_stealth_v1');
    expect(code).toMatch(/if\s*\(\s*globalThis\.__opencli_stealth_v1\s*\)\s*return/);
    expect(code).toMatch(/Object\.defineProperty\(\s*globalThis\s*,\s*['"]__opencli_stealth_v1['"][^)]*enumerable:\s*false/);
  });

  it('globals prefix list contains only entries with known emitters (Tier C.15)', () => {
    const code = generateStealthJs();
    // __dFns is emitted by src/interceptor.ts (DISGUISE_FN helper).
    // Verify it remains in the scrubber's prefix list.
    expect(code).toContain("'__dFns'");
  });

  it('chrome.runtime methods have correct .length and lastError is undefined (Tier B.16)', () => {
    const dom = new JSDOM('<!doctype html><html></html>', { runScripts: 'outside-only' });
    dom.window.eval(generateStealthJs());
    const r = dom.window.chrome.runtime;
    expect(r.sendMessage.length).toBe(1);
    expect(r.connect.length).toBe(1);
    expect(r.getURL.length).toBe(1);
    expect(r.lastError).toBeUndefined();
    // chrome.runtime should not be a plain Object literal:
    expect(Object.getPrototypeOf(r)).not.toBe(dom.window.Object.prototype);
  });

  it('battery has no own field descriptors (Tier A.7 follow-up)', async () => {
    const dom = new JSDOM('<!doctype html><html></html>', { runScripts: 'outside-only' });
    dom.window.eval('globalThis.BatteryManager = function BatteryManager(){}; Object.setPrototypeOf(BatteryManager.prototype, EventTarget.prototype);');
    dom.window.eval(generateStealthJs());
    const b = await (dom.window.navigator as any).getBattery();
    for (const f of ['charging', 'level', 'chargingTime', 'dischargingTime']) {
      expect(Object.getOwnPropertyDescriptor(b, f)).toBeUndefined();
      expect(b[f]).toBeDefined();
    }
  });

  it('chrome.csi() and chrome.loadTimes() return frozen objects (Tier A.6 follow-up)', () => {
    const dom = new JSDOM('<!doctype html><html></html>', { runScripts: 'outside-only' });
    dom.window.eval(generateStealthJs());
    expect(Object.isFrozen(dom.window.chrome.csi())).toBe(true);
    expect(Object.isFrozen(dom.window.chrome.loadTimes())).toBe(true);
  });
});
