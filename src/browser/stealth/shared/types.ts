import type { Profile } from '../identity/profile.js';

/**
 * A module-patch is a function that returns a JS body string. It assumes the
 * names in MACHINERY_LOCALS are in the surrounding closure (provided by
 * `buildMachineryJs()`). Modules MUST NOT introduce globals.
 */
export type ModulePatch = (profile: Profile) => string;

export type { Profile };
