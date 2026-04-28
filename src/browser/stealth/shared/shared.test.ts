import { describe, it, expect } from 'vitest';
import { JSDOM } from 'jsdom';
import { buildMachineryJs, MACHINERY_LOCALS } from './machinery.js';

describe('buildMachineryJs', () => {
  it('emits a JS body that defines _origToString, _disguised, _disguise, and the sentinel', () => {
    const code = buildMachineryJs();
    for (const name of MACHINERY_LOCALS) {
      expect(code).toContain(name);
    }
    expect(code).toContain('__opencli_stealth_v1');
  });

  it('idempotency sentinel short-circuits subsequent runs (same IIFE path)', () => {
    const dom = new JSDOM('<!doctype html><html></html>', { runScripts: 'outside-only' });
    const wrapper = `(() => { ${buildMachineryJs()} })();`;
    dom.window.eval(wrapper);
    // Re-run should silently return without re-defining anything.
    expect(() => dom.window.eval(wrapper)).not.toThrow();
    // Sentinel exists on globalThis, non-enumerable.
    const desc = Object.getOwnPropertyDescriptor(dom.window, '__opencli_stealth_v1');
    expect(desc).toBeDefined();
    expect(desc!.enumerable).toBe(false);
  });

  it('Function.prototype.toString is disguised after machinery runs', () => {
    const dom = new JSDOM('<!doctype html><html></html>', { runScripts: 'outside-only' });
    dom.window.eval(`(() => { ${buildMachineryJs()} })();`);
    const fn = dom.window.Function.prototype.toString;
    expect(Object.prototype.hasOwnProperty.call(fn, 'caller')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(fn, 'arguments')).toBe(false);
  });
});
