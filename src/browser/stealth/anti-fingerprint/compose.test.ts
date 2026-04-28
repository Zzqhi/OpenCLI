import { describe, it, expect } from 'vitest';
import { composeAntiFingerprintJs, ANTI_FINGERPRINT_MODULES } from './compose.js';
import { DEFAULT_PROFILE } from '../identity/profile.js';

describe('composeAntiFingerprintJs', () => {
  it('returns a JS body string when called with the default profile', () => {
    const code = composeAntiFingerprintJs(DEFAULT_PROFILE);
    expect(typeof code).toBe('string');
  });

  it('emits an empty canvas-noise body when canvasNoise=0 (default)', () => {
    const code = composeAntiFingerprintJs(DEFAULT_PROFILE);
    expect(code).not.toContain('HTMLCanvasElement.prototype.toDataURL');
  });

  it('emits the canvas-noise body when canvasNoise > 0', () => {
    const code = composeAntiFingerprintJs({ ...DEFAULT_PROFILE, canvasNoise: 0.005 });
    expect(code).toContain('HTMLCanvasElement.prototype.toDataURL');
    expect(code).toContain('0.005');
  });

  it('always emits the WebGL vendor override', () => {
    const code = composeAntiFingerprintJs(DEFAULT_PROFILE);
    expect(code).toContain('UNMASKED_VENDOR');
    expect(code).toContain('UNMASKED_RENDERER');
  });

  it('exposes a stable module list', () => {
    expect(ANTI_FINGERPRINT_MODULES).toContain('canvas-noise');
    expect(ANTI_FINGERPRINT_MODULES).toContain('webgl-vendor');
  });
});
