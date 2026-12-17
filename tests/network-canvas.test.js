import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { particleCount, startNetworkCanvas } from '../assets/network-canvas.js';

describe('network canvas', () => {
  it('sizes the particle field from the viewport area', () => {
    expect(particleCount(320, 480)).toBe(42);
    expect(particleCount(1920, 1080)).toBeGreaterThan(42);
    expect(particleCount(1920, 1080)).toBeLessThanOrEqual(110);
    expect(particleCount(100000, 100000)).toBe(110);
    expect(particleCount(0, 0)).toBe(42);
  });

  it('returns a no-op stop function when there is no canvas to draw on', () => {
    const stop = startNetworkCanvas(null);

    expect(typeof stop).toBe('function');
    expect(() => stop()).not.toThrow();
    expect(() => startNetworkCanvas({})()).not.toThrow();
  });

  it('is the single particle-field implementation used by the homepage', () => {
    const homepage = readFileSync('index.html', 'utf8');

    expect(homepage).toContain('network-canvas.js');
    expect(homepage).toContain('startNetworkCanvas');
    expect(homepage).not.toContain('function drawNetwork');
  });
});
