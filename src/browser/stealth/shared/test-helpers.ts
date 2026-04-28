import { JSDOM } from 'jsdom';
import { buildMachineryJs } from './machinery.js';
import type { ModulePatch } from './types.js';
import type { Profile } from '../identity/profile.js';
import { DEFAULT_PROFILE } from '../identity/profile.js';

/**
 * Wrap a ModulePatch in an IIFE that includes the machinery prelude and
 * evaluate it in a fresh JSDOM. Returns the JSDOM window so tests can probe
 * the resulting state. Use in module unit tests to verify the patch's
 * runtime effect without booting the full stealth suite.
 */
export function evalPatchInJsdom(
  patch: ModulePatch,
  profile: Profile = DEFAULT_PROFILE,
  setup: string = '',
): InstanceType<typeof JSDOM>['window'] {
  const dom = new JSDOM('<!doctype html><html></html>', { runScripts: 'outside-only' });
  if (setup) dom.window.eval(setup);
  const code = `(() => { ${buildMachineryJs()} ${patch(profile)} })();`;
  dom.window.eval(code);
  return dom.window;
}
