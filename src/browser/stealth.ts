/**
 * Stealth anti-detection module.
 *
 * Generates JS code that patches browser globals to hide automation
 * fingerprints. The composer wraps every patch in a SINGLE outer IIFE so
 * `_disguise` and the `_disguised` WeakMap live in closure scope and
 * never touch globalThis. The outer IIFE also self-disguises the
 * `Function.prototype.toString` replacement so its own toString output
 * matches real Chrome.
 *
 * Patches (under ./stealth/patches) emit inline bodies, not their own IIFEs:
 *   prototype     — console method re-wrap (CDP Runtime.enable replaces them)
 *   navigator     — webdriver / plugins / languages / permissions /
 *                   deviceMemory / hardwareConcurrency / connection /
 *                   getBattery
 *   chrome-object — full chrome.runtime stub (~15 properties, all disguised)
 *   globals       — strip ChromeDriver / Playwright / Puppeteer / Selenium /
 *                   Nightmare / Phantomas / opencli artifacts
 *   environment   — Canvas noise / WebGL vendor+renderer
 *   window-dims   — fold outerWidth/Height into inner with stable +74 offset
 *   iframe        — propagate chrome / webdriver / toString / outer*
 *                   into nested HTMLIFrameElement contentWindow
 *
 * NOT included: Error.stack URL filtering. The previous errors patch
 * defined a getter on Error.prototype, which leaks an own-descriptor that
 * real Chrome never has. Worse, its `if (_origDescriptor.get)` guard
 * meant the filter never actually fired in real Chrome (V8 sets `stack`
 * lazily on Error instances, not on the prototype). CDP source-URL
 * leaks should be addressed at the injection site by attaching a
 * neutral `//# sourceURL=` hint, not via prototype hooks. (Follow-up.)
 *
 * Behaviour change vs. pre-1.7.x stealth.ts: the previous monolithic patch
 * wrapped `window.eval` and `window.Function` to strip `debugger;` from
 * dynamic code. That wrap is itself a strong detection signal under
 * VM-based WAFs (Ruishu 6, Akamai Bot Manager) which probe identity and
 * toString of those globals. Static `debugger;` should be neutralised at
 * the CDP layer via `Debugger.setBreakpointsActive: false` instead.
 */
import { buildMachineryJs } from './stealth/shared/machinery.js';
import { consoleRewrapPatch } from './stealth/anti-detection/modules/console-rewrap.js';
import { webdriverPatch } from './stealth/anti-detection/modules/webdriver.js';
import { descriptorRelocationPatch } from './stealth/anti-detection/modules/descriptor-relocation.js';
import { permissionsMaskPatch } from './stealth/anti-detection/modules/permissions-mask.js';
import { chromeStubPatch } from './stealth/anti-detection/modules/chrome-stub.js';
import { frameworkCleanupPatch } from './stealth/anti-detection/modules/framework-cleanup.js';
import { environmentPatchJs } from './stealth/patches/environment.js';
import { canvasNoisePatch } from './stealth/anti-fingerprint/modules/canvas-noise.js';
import { iframePropagationPatch } from './stealth/anti-detection/modules/iframe-propagation.js';
import { identityStabilityPatch } from './stealth/anti-detection/modules/identity-stability.js';
import { windowDimsPatch } from './stealth/anti-detection/modules/window-dims.js';

/**
 * Per-instance fingerprint. All fields optional; missing values fall back
 * to plausible defaults that keep the patch deterministic so the cache
 * stays warm.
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
 * applies all stealth patches. Cached per fingerprint.
 */
export function generateStealthJs(fp?: StealthFingerprint): string {
  const merged: Required<StealthFingerprint> = { ...DEFAULT_FP, ...(fp ?? {}) };
  const key = `${merged.platform}|${merged.deviceMemory}|${merged.hardwareConcurrency}|${merged.canvasNoise}|${merged.webglVendor}|${merged.webglRenderer}`;
  const cached = _cache.get(key);
  if (cached !== undefined) return cached;

  // Single composed IIFE. _origToString, _disguised, _disguise are closure
  // locals — never written to globalThis — so a probe like
  // `Object.getOwnPropertyDescriptor(globalThis, '_$dg')` always sees
  // undefined.
  //
  // The toString replacement (_toStringPatch) is itself entered into
  // _disguised before installation so calling
  // `Function.prototype.toString.toString()` returns
  // `"function toString() { [native code] }"` like real Chrome.
  const script = `
    (() => {
      ${buildMachineryJs()}
      ${consoleRewrapPatch(merged)}
      ${webdriverPatch(merged)}
      ${descriptorRelocationPatch(merged)}
      ${permissionsMaskPatch(merged)}
      ${identityStabilityPatch(merged)}
      ${chromeStubPatch(merged)}
      ${frameworkCleanupPatch(merged)}
      ${canvasNoisePatch(merged)}
      ${environmentPatchJs({
        webglVendor: merged.webglVendor,
        webglRenderer: merged.webglRenderer,
      })}
      ${windowDimsPatch(merged)}
      ${iframePropagationPatch(merged)}
    })();
  `;

  _cache.set(key, script);
  return script;
}

/** Test-only: clear the composed-script cache. */
export function _clearStealthCache(): void {
  _cache.clear();
}
