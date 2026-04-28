import type { Profile } from '../identity/profile.js';
import { canvasNoisePatch } from './modules/canvas-noise.js';
import { webglVendorPatch } from './modules/webgl-vendor.js';

export const ANTI_FINGERPRINT_MODULES = [
  'canvas-noise',
  'webgl-vendor',
] as const;

export type AntiFingerprintModuleName = typeof ANTI_FINGERPRINT_MODULES[number];

const REGISTRY: Record<AntiFingerprintModuleName, (p: Profile) => string> = {
  'canvas-noise': canvasNoisePatch,
  'webgl-vendor': webglVendorPatch,
};

export interface ComposeOptions {
  /** Modules to skip. Default: none. */
  exclude?: AntiFingerprintModuleName[];
}

/**
 * Compose the anti-fingerprint JS body for a given profile. Returns the body
 * only — the caller is responsible for wrapping it in an IIFE that includes
 * `buildMachineryJs()` first. The façade in stealth.ts handles that wiring.
 */
export function composeAntiFingerprintJs(profile: Profile, opts: ComposeOptions = {}): string {
  const exclude = new Set<AntiFingerprintModuleName>(opts.exclude ?? []);
  return ANTI_FINGERPRINT_MODULES
    .filter(name => !exclude.has(name))
    .map(name => REGISTRY[name](profile))
    .join('\n');
}
