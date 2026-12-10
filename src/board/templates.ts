// Teaching templates drawn on the board background: Timeline (काल-रेखा) and South-Asia/India map.
// Pure canvas drawing, no network. Ink is drawn above by the normal annotation layer.
import { MAP_COUNTRIES, MAP_RIVERS } from './data/southAsiaMap';

export type TemplateKind = 'timeline' | 'indiamap';

export interface TemplateOptions {
  timelineScale: number; // index in TIMELINE_SCALES
  showSites: boolean;
}

export const DEFAULT_TEMPLATE_OPTIONS: TemplateOptions = { timelineScale: 1, showSites: true };

// Neutral scales only: no era names or dates are asserted, the teacher writes those.
export const TIMELINE_SCALES = [
  { labelHi: '10000 ई.पू. – 2000 ई.', start: -10000, end: 2000 },
  { labelHi: '5000 ई.पू. – 1000 ई.', start: -5000, end: 1000 },
  { labelHi: '3500 ई.पू. – 500 ई.पू.', start: -3500, end: -500 },
  { labelHi: '1000 ई.पू. – 1000 ई.', start: -1000, end: 1000 },
  { labelHi: '600 ई.पू. – 600 ई.', start: -600, end: 600 },
  { labelHi: '500 ई. – 2000 ई.', start: 500, end: 2000 }
] as const;

const FONT = '"Plus Jakarta Sans","Noto Sans Devanagari","Nirmala UI","Mangal",sans-serif';

export function niceStep(range: number, targetTicks = 12): number {
  const candidates = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000];
  for (const c of candidates) {
    if (range / c <= targetTicks) return c;
  }
  return 5000;
}

export function formatYear(y: number): string {
  if (y === 0) return '0';
  return y < 0 ? `${Math.abs(y)} ई.पू.` : `${y} ई.`;
}

export function timelineTicks(start: number, end: number): { year: number; major: boolean }[] {
  const major = niceStep(end - start);
  const minor = Math.max(1, major / 5);
  const out: { year: number; major: boolean }[] = [];
  const first = Math.ceil(start / minor) * minor;
  for (let y = first; y <= end; y += minor) {
    out.push({ year: Math.round(y), major: Math.abs(y % major) < 1e-9 });
  }
  return out;
}

export function drawTimeline(ctx: CanvasRenderingContext2D, w: number, h: number, opts: TemplateOptions): void {
  const sc = TIMELINE_SCALES[Math.max(0, Math.min(opts.timelineScale, TIMELINE_SCALES.length - 1))];
  const fs = Math.max(12, Math.round(h / 55));
  const left = w * 0.06;
  const right = w * 0.94;
  const y0 = h * 0.5;
  const xOf = (yr: number) => left + ((yr - sc.start) / (sc.end - sc.start)) * (right - left);

  ctx.save();
  // faint guide lanes above and below the axis so the teacher can write events
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.setLineDash([6, 8]);
  ctx.lineWidth = 1;
  for (const dy of [-0.3, -0.15, 0.15, 0.3]) {
    ctx.beginPath();
    ctx.moveTo(left, y0 + h * dy);
    ctx.lineTo(right, y0 + h * dy);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // main axis with arrow head
  ctx.strokeStyle = '#e9c258';
  ctx.fillStyle = '#e9c258';
  ctx.lineWidth = Math.max(2, h / 360);
  ctx.beginPath();
  ctx.moveTo(left - 10, y0);
  ctx.lineTo(right + 14, y0);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(right + 24, y0);
  ctx.lineTo(right + 8, y0 - 7);
  ctx.lineTo(right + 8, y0 + 7);
  ctx.closePath();
  ctx.fill();

  // ticks and labels
  ctx.font = `600 ${fs}px ${FONT}`;
  ctx.textAlign = 'center';
  for (const t of timelineTicks(sc.start, sc.end)) {
    const x = xOf(t.year);
    const len = t.major ? h * 0.022 : h * 0.011;
    ctx.strokeStyle = t.major ? '#e9c258' : 'rgba(233,194,88,0.55)';
    ctx.lineWidth = t.major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x, y0 - len);
    ctx.lineTo(x, y0 + len);
    ctx.stroke();
    if (t.major) {
      ctx.fillStyle = '#f4e8c8';
      ctx.fillText(formatYear(t.year), x, y0 + len + fs * 1.4);
    }
  }

  // the BCE / CE boundary, only when it falls inside the scale
  if (sc.start < 0 && sc.end > 0) {
    const x = xOf(0);
    ctx.strokeStyle = 'rgba(244,114,94,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y0 - h * 0.09);
    ctx.lineTo(x, y0 + h * 0.09);
    ctx.stroke();
    ctx.fillStyle = '#fca5a5';
    ctx.fillText('◄ ई.पू.   |   ई. ►', x, y0 - h * 0.1);
  }

  // title centred (the floating toolbar usually sits top-left)
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.font = `600 ${Math.round(fs * 1.1)}px ${FONT}`;
  ctx.fillText(`काल-रेखा  •  ${sc.labelHi}`, (left + right) / 2, h * 0.12);
  ctx.restore();
}

// ---- Map ----------------------------------------------------------------------------------------

export interface HistorySite {
  hi: string;
  lat: number;
  lon: number;
}

// Approximate coordinates (accurate to a few km, fine for a classroom wall map).
export const HISTORY_SITES: HistorySite[] = [
  { hi: 'हड़प्पा', lat: 30.63, lon: 72.86 },
  { hi: 'मोहनजोदड़ो', lat: 27.33, lon: 68.14 },
  { hi: 'मेहरगढ़', lat: 29.38, lon: 67.62 },
  { hi: 'धौलावीरा', lat: 23.89, lon: 70.21 },
  { hi: 'लोथल', lat: 22.52, lon: 72.25 },
  { hi: 'कालीबंगा', lat: 29.47, lon: 74.13 },
  { hi: 'राखीगढ़ी', lat: 29.29, lon: 76.12 },
  { hi: 'द्वारका', lat: 22.24, lon: 68.97 },
  { hi: 'भीमबेटका', lat: 22.94, lon: 77.61 },
  { hi: 'हस्तिनापुर', lat: 29.17, lon: 78.02 },
  { hi: 'कुरुक्षेत्र', lat: 29.97, lon: 76.88 },
  { hi: 'मथुरा', lat: 27.49, lon: 77.67 },
  { hi: 'अयोध्या', lat: 26.79, lon: 82.2 },
  { hi: 'काशी/सारनाथ', lat: 25.38, lon: 83.02 },
  { hi: 'कौशांबी', lat: 25.34, lon: 81.39 },
  { hi: 'पाटलिपुत्र', lat: 25.6, lon: 85.17 },
  { hi: 'राजगीर', lat: 25.03, lon: 85.42 },
  { hi: 'नालंदा', lat: 25.14, lon: 85.44 },
  { hi: 'वैशाली', lat: 25.99, lon: 85.13 },
  { hi: 'बोधगया', lat: 24.7, lon: 84.99 },
  { hi: 'कुशीनगर', lat: 26.74, lon: 83.89 },
  { hi: 'लुंबिनी', lat: 27.48, lon: 83.28 },
  { hi: 'साँची', lat: 23.48, lon: 77.74 },
  { hi: 'उज्जैन', lat: 23.18, lon: 75.78 },
  { hi: 'तक्षशिला', lat: 33.75, lon: 72.83 },
  { hi: 'जूनागढ़ (गिरनार)', lat: 21.52, lon: 70.46 },
  { hi: 'अजंता', lat: 20.55, lon: 75.7 },
  { hi: 'एलोरा', lat: 20.03, lon: 75.18 },
  { hi: 'खजुराहो', lat: 24.83, lon: 79.92 },
  { hi: 'शिशुपालगढ़', lat: 20.25, lon: 85.83 },
  { hi: 'कोणार्क', lat: 19.89, lon: 86.09 },
  { hi: 'नागार्जुनकोंडा', lat: 16.52, lon: 79.23 },
  { hi: 'अमरावती', lat: 16.57, lon: 80.36 },
  { hi: 'हम्पी', lat: 15.34, lon: 76.46 },
  { hi: 'कांचीपुरम', lat: 12.83, lon: 79.7 },
  { hi: 'महाबलीपुरम', lat: 12.62, lon: 80.2 },
  { hi: 'अरिकामेडु', lat: 11.91, lon: 79.81 },
  { hi: 'कीलड़ी', lat: 9.87, lon: 78.18 },
  { hi: 'आदिचनल्लूर', lat: 8.63, lon: 77.91 }
];

// visible window of the map (lon/lat degrees): whole of South Asia incl. the Indus basin
const VIEW = { lon0: 60, lon1: 98.5, lat0: 5, lat1: 38 };
const LAT_SCALE = Math.cos((21.5 * Math.PI) / 180); // simple equirectangular, good enough regionally

export interface MapProjection {
  x: (lon: number) => number;
  y: (lat: number) => number;
  box: { x: number; y: number; w: number; h: number };
}

export function makeProjection(w: number, h: number): MapProjection {
  const spanX = (VIEW.lon1 - VIEW.lon0) * LAT_SCALE;
  const spanY = VIEW.lat1 - VIEW.lat0;
  const margin = h * 0.03;
  const s = Math.min((w - 2 * margin) / spanX, (h - 2 * margin) / spanY);
  const mw = spanX * s;
  const mh = spanY * s;
  const ox = (w - mw) / 2;
  const oy = (h - mh) / 2;
  return {
    x: (lon) => ox + (lon - VIEW.lon0) * LAT_SCALE * s,
    y: (lat) => oy + (VIEW.lat1 - lat) * s,
    box: { x: ox, y: oy, w: mw, h: mh }
  };
}

function tracePath(ctx: CanvasRenderingContext2D, flat: number[], proj: MapProjection, close: boolean): void {
  for (let i = 0; i < flat.length; i += 2) {
    const px = proj.x(flat[i]);
    const py = proj.y(flat[i + 1]);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  if (close) ctx.closePath();
}

export function drawIndiaMap(ctx: CanvasRenderingContext2D, w: number, h: number, opts: TemplateOptions): void {
  const proj = makeProjection(w, h);
  const fs = Math.max(11, Math.round(h / 62));

  ctx.save();
  // clip to the map window and paint the sea
  ctx.beginPath();
  ctx.rect(proj.box.x, proj.box.y, proj.box.w, proj.box.h);
  ctx.clip();
  ctx.fillStyle = '#0c1d30';
  ctx.fillRect(proj.box.x, proj.box.y, proj.box.w, proj.box.h);

  // graticule every 5 degrees
  ctx.strokeStyle = 'rgba(255,255,255,0.05)';
  ctx.lineWidth = 1;
  for (let lon = 60; lon <= 98; lon += 5) {
    ctx.beginPath();
    ctx.moveTo(proj.x(lon), proj.box.y);
    ctx.lineTo(proj.x(lon), proj.box.y + proj.box.h);
    ctx.stroke();
  }
  for (let lat = 5; lat <= 38; lat += 5) {
    ctx.beginPath();
    ctx.moveTo(proj.box.x, proj.y(lat));
    ctx.lineTo(proj.box.x + proj.box.w, proj.y(lat));
    ctx.stroke();
  }

  // land: neighbours first, India on top
  const ordered = [...MAP_COUNTRIES].sort((a, b) => Number(a.india) - Number(b.india));
  for (const c of ordered) {
    ctx.beginPath();
    for (const poly of c.polys) tracePath(ctx, poly, proj, true);
    ctx.fillStyle = c.india ? '#3b3017' : '#18283b';
    ctx.fill();
    ctx.strokeStyle = c.india ? '#e9c258' : '#3b516b';
    ctx.lineWidth = c.india ? Math.max(1.6, h / 450) : 1;
    ctx.stroke();
  }

  // rivers
  ctx.strokeStyle = '#4aa3df';
  ctx.lineWidth = Math.max(1.4, h / 520);
  ctx.lineJoin = 'round';
  for (const r of MAP_RIVERS) {
    for (const line of r.lines) {
      ctx.beginPath();
      tracePath(ctx, line, proj, false);
      ctx.stroke();
    }
  }

  // labels (halo so text is readable over lines)
  const label = (text: string, x: number, y: number, color: string, size = fs, bold = false) => {
    ctx.font = `${bold ? 700 : 500} ${size}px ${FONT}`;
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(8,14,24,0.85)';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  };
  ctx.textAlign = 'center';
  const countryAt: Record<string, [number, number]> = {
    India: [74.2, 17.6],
    Pakistan: [70.3, 32.2],
    Afghanistan: [66.5, 34],
    Nepal: [84, 28.6],
    Bangladesh: [90, 24.2],
    'Sri Lanka': [80.7, 7.6],
    Myanmar: [96.2, 21.5],
    Iran: [60.8, 30.5],
    China: [86, 35.5]
  };
  for (const c of MAP_COUNTRIES) {
    const at = countryAt[c.name];
    if (!at) continue;
    label(c.hi, proj.x(at[0]), proj.y(at[1]), c.india ? 'rgba(244,232,200,0.55)' : 'rgba(180,200,225,0.5)', c.india ? fs * 1.6 : fs, c.india);
  }
  // key river labels
  ctx.textAlign = 'left';
  const riverLabel: [string, number, number][] = [
    ['सिंधु', 70.9, 27.8],
    ['गंगा', 81.4, 25.55],
    ['यमुना', 78.6, 27.1],
    ['ब्रह्मपुत्र', 91.2, 26.4],
    ['नर्मदा', 76.3, 22.55],
    ['गोदावरी', 78.9, 18.5],
    ['कृष्णा', 77.8, 16.5],
    ['कावेरी', 77.3, 11.7],
    ['महानदी', 83.6, 21.2]
  ];
  for (const [t, lon, lat] of riverLabel) label(t, proj.x(lon), proj.y(lat), '#8fcdf5', fs * 0.9);

  // history / archaeology sites
  if (opts.showSites) {
    for (const s of HISTORY_SITES) {
      const x = proj.x(s.lon);
      const y = proj.y(s.lat);
      ctx.beginPath();
      ctx.arc(x, y, Math.max(3, h / 210), 0, Math.PI * 2);
      ctx.fillStyle = '#ff7a59';
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = '#fff';
      ctx.stroke();
      ctx.textAlign = 'left';
      label(s.hi, x + 7, y - 5, '#ffe4d6', fs * 0.88);
    }
  }
  ctx.restore();

  // frame + title
  ctx.save();
  ctx.strokeStyle = 'rgba(233,194,88,0.35)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(proj.box.x, proj.box.y, proj.box.w, proj.box.h);
  ctx.restore();
}

export function drawTemplate(kind: TemplateKind, ctx: CanvasRenderingContext2D, w: number, h: number, opts: TemplateOptions): void {
  if (kind === 'timeline') drawTimeline(ctx, w, h, opts);
  else drawIndiaMap(ctx, w, h, opts);
}

/** Renders a finished template page (background + drawing) to a canvas, e.g. to insert as a slide. */
export function renderTemplateCanvas(kind: TemplateKind, bgColor: string, opts: TemplateOptions, w = 1920, h = 1080): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, w, h);
  drawTemplate(kind, ctx, w, h, opts);
  return c;
}
