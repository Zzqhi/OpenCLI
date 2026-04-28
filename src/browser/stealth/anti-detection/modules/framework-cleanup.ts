import type { ModulePatch } from '../../shared/types.js';

/**
 * Strip ChromeDriver / Playwright / Puppeteer / Selenium / Nightmare /
 * Phantomas artifacts plus our own internal prefixes. Exempts the
 * idempotency sentinel.
 *
 * Emitters of the kept prefixes:
 * - __opencli  : Task 14's sentinel (__opencli_stealth_v1)
 * - __dFns     : src/interceptor.ts (DISGUISE_FN's patched functions map)
 */
export const frameworkCleanupPatch: ModulePatch = () => `
    {
      const prefixes = [
        '__opencli', '__dFns', 'cdc_', '__cdc_', '$cdc_', '$chrome_',
        '__playwright', '__puppeteer', '__webdriver', '__selenium',
        '__nightmare', '__phantomas',
      ];
      try {
        for (const prop of Object.getOwnPropertyNames(globalThis)) {
          if (prop === '__opencli_stealth_v1') continue;
          if (prefixes.some(p => prop.startsWith(p))) {
            try { delete globalThis[prop]; } catch {}
          }
        }
      } catch {}
      try {
        if (typeof document !== 'undefined') {
          for (const prop of Object.getOwnPropertyNames(document)) {
            if (prop.startsWith('$cdc_') || prop.startsWith('$chrome_')) {
              try { delete document[prop]; } catch {}
            }
          }
        }
      } catch {}
    }
  `;
