/**
 * Stealth anti-detection + anti-fingerprint composer (façade).
 *
 * Public surface preserved 1:1 vs. legacy versions: callers continue to
 * import `generateStealthJs` and pass a `StealthFingerprint` shape. Internally
 * we route through the new typed Profile + two composers (anti-detection
 * and anti-fingerprint), still emitting one outer IIFE per call.
 *
 * For new code, prefer importing `composeAntiDetectionJs` /
 * `composeAntiFingerprintJs` directly — they offer module filtering.
 */
import { buildMachineryJs } from './stealth/shared/machinery.js';
import { composeAntiDetectionJs } from './stealth/anti-detection/compose.js';
import { composeAntiFingerprintJs } from './stealth/anti-fingerprint/compose.js';
import { DEFAULT_PROFILE, type Profile } from './stealth/identity/profile.js';

/** Legacy fingerprint shape — preserved 1:1 for backward compatibility. */
export type StealthFingerprint = Partial<Profile>;

const _cache = new Map<string, string>();

/**
 * Return a self-contained JS string that, when evaluated in a page context,
 * applies all stealth patches. Cached per fingerprint.
 */
export function generateStealthJs(fp?: StealthFingerprint): string {
  const merged: Profile = { ...DEFAULT_PROFILE, ...(fp ?? {}) };
  const key = `${merged.platform}|${merged.deviceMemory}|${merged.hardwareConcurrency}|${merged.canvasNoise}|${merged.webglVendor}|${merged.webglRenderer}`;
  const cached = _cache.get(key);
  if (cached !== undefined) return cached;

  const script = `
    (() => {
      ${buildMachineryJs()}
      ${composeAntiDetectionJs(merged)}
      ${composeAntiFingerprintJs(merged)}
    })();
  `;

  _cache.set(key, script);
  return script;
}

/** Test-only: clear the composed-script cache. */
export function _clearStealthCache(): void {
  _cache.clear();
}

// Re-export the new public names for callers ready to migrate.
export { composeAntiDetectionJs, composeAntiFingerprintJs, DEFAULT_PROFILE };
export type { Profile };
