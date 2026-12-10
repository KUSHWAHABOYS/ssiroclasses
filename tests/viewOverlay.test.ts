import { describe, it, expect } from 'vitest';
import { countryAtPoint, countryBounds, fitView, makeViewProjection, MAP_HOME } from '../src/board/templates';

describe('map zoom helpers', () => {
  it('finds countries by point', () => {
    expect(countryAtPoint(78, 22)).toBe('India');
    expect(countryAtPoint(84, 28.3)).toBe('Nepal');
    expect(countryAtPoint(70, 10)).toBeNull();
  });
  it('fits a country with higher zoom than home', () => {
    const b = countryBounds('Nepal')!;
    const v = fitView(1600, 900, b);
    expect(v.k).toBeGreaterThan(3);
    expect(v.cx).toBeGreaterThan(80);
    expect(v.cx).toBeLessThan(88);
  });
  it('projection round-trips', () => {
    const p = makeViewProjection(1600, 900, { ...MAP_HOME, k: 4 });
    expect(p.lon(p.x(77.1))).toBeCloseTo(77.1, 6);
    expect(p.lat(p.y(28.6))).toBeCloseTo(28.6, 6);
  });
});
