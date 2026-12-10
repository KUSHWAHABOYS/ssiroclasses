import { BoardThemeId } from '../state/store';

export interface BoardThemeDef {
  id: BoardThemeId;
  name: string;
  nameHi: string;
  bgColor: string;
  isChroma: boolean;
  grid?: { size: number; alpha: number; color: string };
  texture?: 'chalk' | 'none';
  template?: 'timeline' | 'indiamap';
  icon?: string;
  safePalette: string[];
}

export const BOARD_THEMES: Record<BoardThemeId, BoardThemeDef> = {
  slate: {
    id: 'slate',
    name: 'Classic Slate',
    nameHi: 'क्लासिक स्लेट',
    bgColor: '#111111',
    isChroma: false,
    texture: 'none',
    safePalette: ['#f59e0b', '#ffffff', '#38bdf8', '#10b981', '#ef4444', '#a855f7']
  },
  chalkboard: {
    id: 'chalkboard',
    name: 'Green Chalkboard',
    nameHi: 'हरा चाकबोर्ड',
    bgColor: '#2F4F3F',
    isChroma: false,
    texture: 'chalk',
    safePalette: ['#ffffff', '#fde047', '#fed7aa', '#f43f5e', '#38bdf8', '#d8b4fe']
  },
  chroma: {
    id: 'chroma',
    name: 'Pure Chroma Green',
    nameHi: 'स्टूडियो क्रोमा ग्रीन (#00FF00)',
    bgColor: '#00FF00', // Exact flat color per B8
    isChroma: true,
    texture: 'none',
    // Chroma-safe colours: white, yellow, red, magenta, cyan, black (green removed!)
    safePalette: ['#ffffff', '#fde047', '#ef4444', '#f43f5e', '#06b6d4', '#000000']
  },
  navy: {
    id: 'navy',
    name: 'Navy Blue',
    nameHi: 'नेवी ब्लू',
    bgColor: '#0B1F3A',
    isChroma: false,
    texture: 'none',
    safePalette: ['#ffffff', '#f59e0b', '#38bdf8', '#34d399', '#f87171', '#e879f9']
  },
  maths: {
    id: 'maths',
    name: 'Maths Grid',
    nameHi: 'गणित ग्रिड (40px)',
    bgColor: '#131823',
    isChroma: false,
    grid: { size: 40, alpha: 0.12, color: '#ffffff' },
    texture: 'none',
    safePalette: ['#f59e0b', '#ffffff', '#38bdf8', '#10b981', '#ef4444', '#a855f7']
  },
  timeline: {
    id: 'timeline',
    name: 'Timeline (काल-रेखा)',
    nameHi: 'काल-रेखा',
    bgColor: '#0f1626',
    isChroma: false,
    texture: 'none',
    template: 'timeline',
    icon: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="#e2e8f0" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="2" y1="12" x2="22" y2="12"/><line x1="6" y1="8" x2="6" y2="16"/><line x1="12" y1="6" x2="12" y2="18"/><line x1="18" y1="8" x2="18" y2="16"/></svg>',
    safePalette: ['#f59e0b', '#ffffff', '#38bdf8', '#10b981', '#ef4444', '#a855f7']
  },
  indiamap: {
    id: 'indiamap',
    name: 'South Asia Map (नक्शा)',
    nameHi: 'भारत / दक्षिण एशिया नक्शा',
    bgColor: '#0a1524',
    isChroma: false,
    texture: 'none',
    template: 'indiamap',
    icon: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="#e2e8f0" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/></svg>',
    safePalette: ['#f59e0b', '#ffffff', '#38bdf8', '#10b981', '#ef4444', '#a855f7']
  }
};
