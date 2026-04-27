/**
 * Stealth anti-detection module.
 *
 * Generates JS code that patches browser globals to hide automation
 * fingerprints. Injected before page scripts run (via Page.addScriptToEvaluate
 * OnNewDocument or evaluate) so that websites cannot detect CDP / extension-
 * based control.
 *
 * Composed from independent patches under ./stealth/patches:
 *   prototype     — must run first; sets up Function.prototype.toString
 *                   disguise + temporary globalThis._$dg helper, patches
 *                   navigator.webdriver and rewraps console methods
 *   navigator     — plugins / languages / permissions.query / deviceMemory
 *                   / hardwareConcurrency / connection / getBattery
 *   chrome-object — full chrome.runtime stub (~15 properties)
 *   globals       — strip ChromeDriver / Playwright / Puppeteer / Selenium
 *                   artifacts from window and document
 *   environment   — Canvas noise / WebGL vendor+renderer / PerformanceObserver
 *                   filter / Performance.getEntries filter / window dimensions
 *   iframe        — propagate chrome / webdriver / toString / outer*
 *                   into nested HTMLIFrameElement contentWindow
 *   errors        — strip CDP-injected source URLs from Error.stack
 *
 * Behaviour change vs. pre-1.7.x stealth.ts:
 *   The previous monolithic patch wrapped `window.eval` and `window.Function`
 *   to strip `debugger;` from dynamic code. That wrap is itself a strong
 *   detection signal under VM-based WAFs (Ruishu 6, Akamai Bot Manager) which
 *   probe identity and toString of those globals. We removed it. For static
 *   `debugger;` in parsed scripts, neutralise at the CDP layer via
 *   `Debugger.setBreakpointsActive: false` instead of touching JS globals —
 *   that runs at the protocol level and is invisible to page JS. Wiring this
 *   into cdp.ts is a follow-up.
 */
import { prototypePatchJs } from './stealth/patches/prototype.js';
import { navigatorPatchJs } from './stealth/patches/navigator.js';
import { chromeObjectPatchJs } from './stealth/patches/chrome-object.js';
import { globalsPatchJs } from './stealth/patches/globals.js';
import { environmentPatchJs } from './stealth/patches/environment.js';
import { iframePatchJs } from './stealth/patches/iframe.js';
import { errorsPatchJs } from './stealth/patches/errors.js';

/**
 * Per-instance fingerprint for the patches that depend on it. All fields
 * optional; missing values fall back to plausible defaults that keep the
 * patch deterministic so the cache stays warm.
 */
export interface StealthFingerprint {
  /** chrome.runtime.getPlatformInfo() OS mapping. Default 'Linux x86_64'. */
  platform?: 'Win32' | 'MacIntel' | 'Linux x86_64' | string;
  /** navigator.deviceMemory. Default 8. */
  deviceMemory?: number;
  /** navigator.hardwareConcurrency. Default 8. */
  hardwareConcurrency?: number;
  /** Canvas pixel noise magnitude (typically 0 to 0.02). Default 0. */
  canvasNoise?: number;
  /** WebGL UNMASKED_VENDOR override. Default Chrome on Linux. */
  webglVendor?: string;
  /** WebGL UNMASKED_RENDERER override. Default Chrome on Linux. */
  webglRenderer?: string;
}

const DEFAULT_FP: Required<StealthFingerprint> = {
  platform: 'Linux x86_64',
  deviceMemory: 8,
  hardwareConcurrency: 8,
  canvasNoise: 0,
  webglVendor: 'Google Inc.',
  webglRenderer: 'ANGLE (Intel, Intel(R) UHD Graphics 630, OpenGL 4.5)',
};

const _cache = new Map<string, string>();

/**
 * Return a self-contained JS string that, when evaluated in a page context,
 * applies all stealth patches. Safe to call multiple times — each patch has
 * its own re-entry guard.
 *
 * The result is cached per fingerprint so callers can hot-loop without
 * paying the composition cost.
 */
export function generateStealthJs(fp?: StealthFingerprint): string {
  const merged: Required<StealthFingerprint> = { ...DEFAULT_FP, ...(fp ?? {}) };
  const key = `${merged.platform}|${merged.deviceMemory}|${merged.hardwareConcurrency}|${merged.canvasNoise}|${merged.webglVendor}|${merged.webglRenderer}`;
  const cached = _cache.get(key);
  if (cached !== undefined) return cached;

  const script = [
    '// OpenCLI stealth — composed patches, injected before page scripts',
    prototypePatchJs(),
    navigatorPatchJs({
      deviceMemory: merged.deviceMemory,
      hardwareConcurrency: merged.hardwareConcurrency,
    }),
    chromeObjectPatchJs({ platform: merged.platform }),
    globalsPatchJs(),
    environmentPatchJs({
      canvasNoise: merged.canvasNoise,
      webglVendor: merged.webglVendor,
      webglRenderer: merged.webglRenderer,
    }),
    iframePatchJs(),
    errorsPatchJs(),
    'try { delete globalThis._$dg; } catch {}',
  ].join('\n');

  _cache.set(key, script);
  return script;
}

/** Test-only: clear the composed-script cache. */
export function _clearStealthCache(): void {
  _cache.clear();
}
