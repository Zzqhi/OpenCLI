/**
 * Strip automation framework artifacts from window and document.
 *
 * Covers ChromeDriver (cdc_, __cdc_, $cdc_, $chrome_), Playwright, Puppeteer,
 * Selenium, Nightmare, Phantomas, plus our own internal prefixes that should
 * not leak into page context.
 */
export function globalsPatchJs(): string {
  return `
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
}
