import { describe, it, expect } from 'vitest';
import { JSDOM } from 'jsdom';
import { composeAntiDetectionJs, ANTI_DETECTION_MODULES } from './compose.js';
import { DEFAULT_PROFILE } from '../identity/profile.js';
import { buildMachineryJs } from '../shared/machinery.js';

describe('composeAntiDetectionJs', () => {
  it('returns a JS body string when called with the default profile', () => {
    const code = composeAntiDetectionJs(DEFAULT_PROFILE);
    expect(typeof code).toBe('string');
    expect(code.length).toBeGreaterThan(0);
  });

  it('exposes a stable list of module names so callers can filter', () => {
    expect(Array.isArray(ANTI_DETECTION_MODULES)).toBe(true);
    expect(ANTI_DETECTION_MODULES).toContain('webdriver');
    expect(ANTI_DETECTION_MODULES).toContain('descriptor-relocation');
    expect(ANTI_DETECTION_MODULES).toContain('identity-stability');
    expect(ANTI_DETECTION_MODULES).toContain('chrome-stub');
    expect(ANTI_DETECTION_MODULES).toContain('framework-cleanup');
    expect(ANTI_DETECTION_MODULES).toContain('console-rewrap');
    expect(ANTI_DETECTION_MODULES).toContain('window-dims');
    expect(ANTI_DETECTION_MODULES).toContain('iframe-propagation');
    expect(ANTI_DETECTION_MODULES).toContain('permissions-mask');
  });

  it('module filter excludes named modules from the output', () => {
    const full = composeAntiDetectionJs(DEFAULT_PROFILE);
    const noFraudCleanup = composeAntiDetectionJs(DEFAULT_PROFILE, { exclude: ['framework-cleanup'] });
    expect(full.length).toBeGreaterThan(noFraudCleanup.length);
    // '__phantomas' is unique to framework-cleanup; '__playwright' also appears in identity-stability
    expect(noFraudCleanup).not.toContain("'__phantomas'");
  });

  it('composed JS evaluates without error in JSDOM', () => {
    const dom = new JSDOM('<!doctype html><html></html>', { runScripts: 'outside-only' });
    // JSDOM doesn't expose navigator.webdriver, so pre-seed a configurable getter
    // returning true to give the webdriver patch something to overwrite.
    dom.window.eval(`
      Object.defineProperty(Object.getPrototypeOf(navigator), 'webdriver', {
        get: function() { return true; },
        configurable: true, enumerable: true,
      });
    `);
    const wrapper = `(() => { ${buildMachineryJs()} ${composeAntiDetectionJs(DEFAULT_PROFILE)} })();`;
    expect(() => dom.window.eval(wrapper)).not.toThrow();
    expect(dom.window.navigator.webdriver).toBe(false);
  });
});
