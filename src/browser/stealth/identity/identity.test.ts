import { describe, it, expect } from 'vitest';
import { DEFAULT_PROFILE, type Profile } from './profile.js';
import { CHROME_LINUX } from './presets.js';

describe('Profile', () => {
  it('DEFAULT_PROFILE has every field populated with plausible Chrome-on-Linux values', () => {
    expect(DEFAULT_PROFILE.platform).toBe('Linux x86_64');
    expect(DEFAULT_PROFILE.deviceMemory).toBe(8);
    expect(DEFAULT_PROFILE.hardwareConcurrency).toBe(8);
    expect(DEFAULT_PROFILE.canvasNoise).toBe(0);
    expect(DEFAULT_PROFILE.webglVendor).toBe('Google Inc.');
    expect(DEFAULT_PROFILE.webglRenderer).toContain('Intel');
  });

  it('CHROME_LINUX matches DEFAULT_PROFILE (this is the canonical preset)', () => {
    expect(CHROME_LINUX).toEqual(DEFAULT_PROFILE);
  });

  it('Profile shape is structural (TypeScript-level only — verify by spreading)', () => {
    const p: Profile = { ...DEFAULT_PROFILE };
    expect(p.platform).toBeDefined();
  });
});
