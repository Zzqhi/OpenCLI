import { describe, it, expect, beforeEach } from 'vitest';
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
    expect(a).toContain('value: 4');
    expect(b).toContain('value: 16');
  });

  // ── prototype patch ─────────────────────────────────────────────
  it('patches navigator.webdriver via prototype patch', () => {
    const code = generateStealthJs();
    expect(code).toContain("navigator, 'webdriver'");
    expect(code).toContain('() => false');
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

  it('exposes globalThis._$dg helper to subsequent patches', () => {
    const code = generateStealthJs();
    expect(code).toContain("'_$dg'");
    expect(code).toContain('delete globalThis._$dg');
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

  it('wraps Permissions.prototype.query universally', () => {
    const code = generateStealthJs();
    expect(code).toContain('Permissions');
    expect(code).toContain('Permissions.prototype.query');
  });

  it('pins deviceMemory and hardwareConcurrency', () => {
    const code = generateStealthJs({ deviceMemory: 16, hardwareConcurrency: 12 });
    expect(code).toContain("'deviceMemory'");
    expect(code).toContain("'hardwareConcurrency'");
    expect(code).toContain('value: 16');
    expect(code).toContain('value: 12');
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
    expect(code).toContain('lastError');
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

  // ── errors patch ────────────────────────────────────────────────
  it('filters CDP-injected source URLs from Error.stack', () => {
    const code = generateStealthJs();
    expect(code).toContain('Error.prototype');
    expect(code).toContain('puppeteer_evaluation_script');
    expect(code).toContain("'pptr:'");
    expect(code).toContain("'debugger://'");
  });
});
