import { describe, it, expect } from 'vitest';
import { JSDOM } from 'jsdom';
import { generateStealthJs, _clearStealthCache } from '../stealth.js';

describe('generateStealthJs façade', () => {
  it('returns a non-empty cached string', () => {
    _clearStealthCache();
    const a = generateStealthJs();
    const b = generateStealthJs();
    expect(typeof a).toBe('string');
    expect(a).toBe(b); // cache hit
    expect(a.length).toBeGreaterThan(0);
  });

  it('emits one outer IIFE', () => {
    const code = generateStealthJs();
    expect(code).toMatch(/^\s*\(\(\)\s*=>\s*\{/);
    expect(code.trimEnd()).toMatch(/\}\s*\)\(\)\s*;\s*$/);
  });

  it('every patch evaluates cleanly in JSDOM with no thrown errors', () => {
    const dom = new JSDOM('<!doctype html><html></html>', { runScripts: 'outside-only' });
    // JSDOM doesn't expose navigator.webdriver, so pre-seed a configurable getter
    // returning true to give the webdriver patch something to overwrite.
    dom.window.eval(`Object.defineProperty(Object.getPrototypeOf(navigator), 'webdriver', { get: () => true, configurable: true });`);
    expect(() => dom.window.eval(generateStealthJs())).not.toThrow();
    expect(dom.window.navigator.webdriver).toBe(false);
    expect(dom.window.chrome).toBeDefined();
  });

  it('different profiles produce different cached scripts', () => {
    _clearStealthCache();
    const a = generateStealthJs({ deviceMemory: 4 });
    const b = generateStealthJs({ deviceMemory: 16 });
    expect(a).not.toBe(b);
  });
});
