import type { Profile } from '../identity/profile.js';
import { webdriverPatch } from './modules/webdriver.js';
import { descriptorRelocationPatch } from './modules/descriptor-relocation.js';
import { identityStabilityPatch } from './modules/identity-stability.js';
import { chromeStubPatch } from './modules/chrome-stub.js';
import { frameworkCleanupPatch } from './modules/framework-cleanup.js';
import { consoleRewrapPatch } from './modules/console-rewrap.js';
import { windowDimsPatch } from './modules/window-dims.js';
import { iframePropagationPatch } from './modules/iframe-propagation.js';
import { permissionsMaskPatch } from './modules/permissions-mask.js';

/**
 * Module ordering and dependencies.
 *
 * The order in this list is the emission order. Most modules are independent,
 * but two have implicit runtime dependencies on predecessors:
 *
 * - `iframe-propagation` reads `Object.getOwnPropertyDescriptor(globalThis,
 *   'outerWidth')` installed by `window-dims`. Excluding `window-dims`
 *   without also excluding `iframe-propagation` silently skips outer-dim
 *   propagation in nested frames.
 *
 * - `iframe-propagation` reads `globalThis.chrome` installed by
 *   `chrome-stub`. Excluding `chrome-stub` without also excluding
 *   `iframe-propagation` silently skips chrome propagation in nested frames.
 *
 * Both degradations are non-fatal but reduce stealth quality. If you exclude
 * `window-dims` or `chrome-stub`, also exclude `iframe-propagation`.
 */
export const ANTI_DETECTION_MODULES = [
  'webdriver',
  'descriptor-relocation',
  'identity-stability',
  'chrome-stub',
  'framework-cleanup',
  'console-rewrap',
  'window-dims',
  'iframe-propagation',
  'permissions-mask',
] as const;

export type AntiDetectionModuleName = typeof ANTI_DETECTION_MODULES[number];

const REGISTRY: Record<AntiDetectionModuleName, (p: Profile) => string> = {
  'webdriver': webdriverPatch,
  'descriptor-relocation': descriptorRelocationPatch,
  'identity-stability': identityStabilityPatch,
  'chrome-stub': chromeStubPatch,
  'framework-cleanup': frameworkCleanupPatch,
  'console-rewrap': consoleRewrapPatch,
  'window-dims': windowDimsPatch,
  'iframe-propagation': iframePropagationPatch,
  'permissions-mask': permissionsMaskPatch,
};

export interface ComposeOptions {
  /** Modules to skip. Default: none. */
  exclude?: AntiDetectionModuleName[];
}

/**
 * Compose the anti-detection JS body for a given profile. Returns the body
 * only — the caller is responsible for wrapping it in an IIFE that includes
 * `buildMachineryJs()` first. The façade in stealth.ts handles that wiring.
 */
export function composeAntiDetectionJs(profile: Profile, opts: ComposeOptions = {}): string {
  const exclude = new Set<AntiDetectionModuleName>(opts.exclude ?? []);
  return ANTI_DETECTION_MODULES
    .filter(name => !exclude.has(name))
    .map(name => REGISTRY[name](profile))
    .join('\n');
}
