import { describe, it, expect } from 'vitest';
import { niceStep, formatYear, timelineTicks, makeProjection, HISTORY_SITES, TIMELINE_SCALES } from '../src/board/templates';
import { MAP_COUNTRIES, MAP_RIVERS } from '../src/board/data/southAsiaMap';
import { BOARD_THEMES } from '../src/board/themes';

describe('Timeline template', () => {
  it('formats years in Hindi BCE/CE', () => {
    expect(formatYear(-2500)).toBe('2500 ई.पू.');
    expect(formatYear(300)).toBe('300 ई.');
    expect(formatYear(0)).toBe('0');
  });
  it('picks a readable number of major ticks for every preset scale', () => {
    for (const sc of TIMELINE_SCALES) {
      const ticks = timelineTicks(sc.start, sc.end);
      const major = ticks.filter((t) => t.major).length;
      expect(major).toBeGreaterThanOrEqual(4);
      expect(major).toBeLessThanOrEqual(16);
      expect(ticks.every((t) => t.year >= sc.start && t.year <= sc.end)).toBe(true);
    }
  });
  it('niceStep scales with range', () => {
    expect(niceStep(100)).toBeLessThan(niceStep(10000));
  });
  it('asserts no era names or dates (teacher writes those)', () => {
    const src = JSON.stringify(TIMELINE_SCALES);
    expect(src).not.toMatch(/वैदिक|मौर्य|गुप्त|हड़प्पा/);
  });
});

describe('Map template', () => {
  const proj = makeProjection(1920, 1080);
  it('has South Asia data with India and the main rivers', () => {
    expect(MAP_COUNTRIES.some((c) => c.india && c.polys.length > 5)).toBe(true);
    expect(MAP_COUNTRIES.find((c) => c.name === 'Pakistan')).toBeTruthy();
    const names = MAP_RIVERS.map((r) => r.hi);
    for (const n of ['गंगा', 'सिंधु', 'यमुना', 'ब्रह्मपुत्र', 'नर्मदा', 'गोदावरी']) expect(names).toContain(n);
  });
  it('projects north above south and west left of east', () => {
    expect(proj.y(30)).toBeLessThan(proj.y(10));
    expect(proj.x(70)).toBeLessThan(proj.x(90));
  });
  it('every history site falls inside the visible map', () => {
    expect(HISTORY_SITES.length).toBeGreaterThanOrEqual(30);
    for (const s of HISTORY_SITES) {
      const x = proj.x(s.lon);
      const y = proj.y(s.lat);
      expect(x).toBeGreaterThan(proj.box.x);
      expect(x).toBeLessThan(proj.box.x + proj.box.w);
      expect(y).toBeGreaterThan(proj.box.y);
      expect(y).toBeLessThan(proj.box.y + proj.box.h);
    }
  });
  it('registers both templates as board themes', () => {
    expect(BOARD_THEMES.timeline.template).toBe('timeline');
    expect(BOARD_THEMES.indiamap.template).toBe('indiamap');
  });
});
