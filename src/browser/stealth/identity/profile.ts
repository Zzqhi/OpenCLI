/**
 * Identity profile: who this browser session is pretending to be. Values
 * flow OUT to both anti-detection and anti-fingerprint modules. Field set
 * mirrors the legacy `StealthFingerprint` interface 1:1 so the public
 * `generateStealthJs(fp)` façade can keep working unchanged.
 */
export interface Profile {
  /** chrome.runtime.getPlatformInfo() OS mapping. */
  platform: 'Win32' | 'MacIntel' | 'Linux x86_64' | string;
  /** navigator.deviceMemory. */
  deviceMemory: number;
  /** navigator.hardwareConcurrency. */
  hardwareConcurrency: number;
  /** Canvas pixel noise magnitude (0 = pass-through). */
  canvasNoise: number;
  /** WebGL UNMASKED_VENDOR override. */
  webglVendor: string;
  /** WebGL UNMASKED_RENDERER override. */
  webglRenderer: string;
}

export const DEFAULT_PROFILE: Profile = {
  platform: 'Linux x86_64',
  deviceMemory: 8,
  hardwareConcurrency: 8,
  canvasNoise: 0,
  webglVendor: 'Google Inc.',
  webglRenderer: 'ANGLE (Intel, Intel(R) UHD Graphics 630, OpenGL 4.5)',
};
