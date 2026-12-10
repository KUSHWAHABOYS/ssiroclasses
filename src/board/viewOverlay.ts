// Interactive Timeline / Map overlay shown ON TOP of the running presentation.
// The slide behind is blurred + dimmed; the timeline can be panned/zoomed and carries draggable
// note cards; the map can be panned/zoomed (wheel, drag, pinch), a tapped country is zoomed to and
// highlighted, and a dragged rectangle zooms to exactly that area. No network, nothing persisted.
import { formatYear, niceStep, TIMELINE_SCALES, drawIndiaMap, MAP_HOME, fitView, countryBounds, countryAtPoint, makeViewProjection, type MapView } from './templates';
import { MAP_COUNTRIES } from './data/southAsiaMap';
import { store, type ActiveTool, type ShapeType } from '../state/store';
import { annotationStore } from '../draw/annotationStore';

export type OverlayKind = 'timeline' | 'indiamap';

interface TlView { c: number; ypp: number; oy: number; } // centre year, years per css px, vertical offset
interface Card { id: number; year: number; dy: number; text: string; }

const FONT = '"Plus Jakarta Sans","Noto Sans Devanagari","Nirmala UI","Mangal",sans-serif';
const YPP_MIN = 0.02;
const YPP_MAX = 60;

export class ViewOverlay {
  private root: HTMLDivElement | null = null;
  private ui!: HTMLDivElement;
  private toolsEl!: HTMLDivElement;
  private mode: 'hand' | 'draw' = 'hand';
  private baseInk = 0;
  private prevTool: ActiveTool | null = null;
  private canvas!: HTMLCanvasElement;
  private cardsEl!: HTMLDivElement;
  private titleEl!: HTMLDivElement;
  private kind: OverlayKind = 'timeline';
  private w = 0;
  private h = 0;
  private dpr = 1;
  private raf = 0;
  private dirty = true;

  private tl: TlView = { c: 0, ypp: 1, oy: 0 };
  private tlTarget: TlView | null = null;
  private cards: Card[] = []; // kept for the session so notes survive closing/reopening
  private nextId = 1;
  private scaleIdx = 1;

  private mv: MapView = { ...MAP_HOME };
  private mvTarget: MapView | null = null;
  private highlight: string | null = null;
  private showSites = true;
  private selectMode = false;
  private selRect: { x0: number; y0: number; x1: number; y1: number } | null = null;

  private pointers = new Map<number, { x: number; y: number }>();
  private downAt: { x: number; y: number } | null = null;
  private moved = 0;
  private pinch: { d: number } | null = null;

  isOpen(): boolean { return !!this.root && !this.root.classList.contains('hidden'); }

  open(kind: OverlayKind): void {
    if (!this.root) this.build();
    this.kind = kind;
    this.root!.classList.remove('hidden');
    this.ui.classList.remove('hidden');
    this.root!.dataset.kind = kind;
    this.root!.classList.toggle('vo-map', kind === 'indiamap');
    this.ui.classList.toggle('vo-map', kind === 'indiamap');
    this.baseInk = annotationStore.getStrokes().length;
    this.prevTool = store.getState().activeTool;
    this.setMode('hand');
    this.renderTools();
    this.renderBar();
    this.resize();
    if (kind === 'timeline') this.resetTimeline(false);
    else { this.mv = { ...MAP_HOME }; this.mvTarget = null; this.highlight = null; this.selectMode = false; }
    this.syncCards();
    this.markDirty();
    window.addEventListener('keydown', this.onKey, true);
    window.addEventListener('resize', this.onResize);
  }

  close(): void {
    if (!this.root) return;
    // ink drawn on top of the overlay would otherwise stay on the slide: remove it again
    let guard = 0;
    while (annotationStore.getStrokes().length > this.baseInk && guard++ < 500) { if (!annotationStore.undo()) break; }
    document.body.classList.remove('vo-hand', 'vo-draw');
    if (this.prevTool) store.setState({ activeTool: this.prevTool });
    this.root.classList.add('hidden');
    this.ui.classList.add('hidden');
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    window.removeEventListener('keydown', this.onKey, true);
    window.removeEventListener('resize', this.onResize);
  }

  toggle(kind: OverlayKind): void {
    if (this.isOpen() && this.kind === kind) this.close();
    else this.open(kind);
  }

  // ---- DOM ------------------------------------------------------------------------------------
  private build(): void {
    const r = document.createElement('div');
    r.id = 'viewOverlay';
    r.className = 'view-overlay hidden';
    r.innerHTML = `
      <div class="vo-panel">
        <canvas class="vo-canvas"></canvas>
        <div class="vo-cards"></div>
      </div>`;
    // inside #zoomRoot (same stacking context as the slide/ink canvases) so z-order works: slide 10 < overlay 20 < ink 30
    (document.getElementById('zoomRoot') ?? document.body).appendChild(r);
    // controls live in their own layer ABOVE the ink canvas so they stay clickable while drawing
    const ui = document.createElement('div');
    ui.id = 'viewOverlayUi';
    ui.className = 'vo-ui hidden';
    ui.innerHTML = `
      <div class="vo-title"></div>
      <button class="vo-close" type="button" title="बंद करें (Esc)">✕</button>
      <div class="vo-tools studio-master-dock"></div>`;
    (document.getElementById('stage') ?? document.body).appendChild(ui);
    this.ui = ui;
    this.root = r;
    this.canvas = r.querySelector('.vo-canvas') as HTMLCanvasElement;
    this.cardsEl = r.querySelector('.vo-cards') as HTMLDivElement;
    this.titleEl = ui.querySelector('.vo-title') as HTMLDivElement;
    this.toolsEl = ui.querySelector('.vo-tools') as HTMLDivElement;
    ui.querySelector('.vo-close')!.addEventListener('click', () => this.close());
    this.canvas.addEventListener('pointerdown', this.onDown);
    this.canvas.addEventListener('pointermove', this.onMove);
    this.canvas.addEventListener('pointerup', this.onUp);
    this.canvas.addEventListener('pointercancel', this.onUp);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    this.canvas.addEventListener('dblclick', () => (this.kind === 'timeline' ? this.resetTimeline(true) : this.mapHome()));
  }

  /** Kept for call-sites: the whole control strip is one dock, rebuilt by renderTools(). */
  private renderBar(): void { this.renderTools(); }

  private act(a: string): void {
    const cx = this.w / 2, cy = this.h / 2;
    if (a === 'zin') this.zoomAt(cx, cy, 1.6, true);
    else if (a === 'zout') this.zoomAt(cx, cy, 1 / 1.6, true);
    else if (a === 'home') (this.kind === 'timeline' ? this.resetTimeline(true) : this.mapHome());
    else if (a === 'scale') { this.scaleIdx = (this.scaleIdx + 1) % TIMELINE_SCALES.length; this.resetTimeline(true); this.renderTools(); }
    else if (a === 'card') this.addCard();
    else if (a === 'sites') { this.showSites = !this.showSites; this.renderBar(); this.markDirty(); }
    else if (a === 'select') { this.selectMode = !this.selectMode; this.renderBar(); }
  }

  // ---- drawing tools (compact set that drives the app's own ink engine) ----------------------
  private setMode(m: 'hand' | 'draw'): void {
    this.mode = m;
    document.body.classList.toggle('vo-hand', m === 'hand');
    document.body.classList.toggle('vo-draw', m === 'draw');
    if (this.root) this.root.classList.toggle('vo-ink', m === 'draw');
  }

  private pickTool(id: string): void {
    if (id === 'hand') { this.setMode('hand'); this.renderTools(); return; }
    if (id === 'undo') { annotationStore.undo(); return; }
    if (id === 'clear') { annotationStore.clearAll(); return; }
    if (id.startsWith('color:')) { store.setState({ activeColor: id.slice(6) }); this.renderTools(); return; }
    this.setMode('draw');
    const map: Record<string, { tool: ActiveTool; shape?: ShapeType }> = {
      pen: { tool: 'pen' }, marker: { tool: 'highlighter' }, line: { tool: 'shape', shape: 'line' },
      arrow: { tool: 'arrow' }, eraser: { tool: 'eraser' }
    };
    const m = map[id];
    if (m) store.setState(m.shape ? { activeTool: m.tool, activeShape: m.shape } : { activeTool: m.tool });
    this.renderTools();
  }

  private renderTools(): void {
    const st = store.getState();
    const cur = this.mode === 'hand' ? 'hand'
      : st.activeTool === 'pen' ? 'pen' : st.activeTool === 'highlighter' ? 'marker'
      : st.activeTool === 'arrow' ? 'arrow' : st.activeTool === 'eraser' ? 'eraser'
      : st.activeTool === 'shape' && st.activeShape === 'line' ? 'line' : '';
    const svg = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
    // [id, label, tooltip, icon, kind]  kind: tool = ink/hand tool, act = overlay action
    type Item = [string, string, string, string, 'tool' | 'act'];
    const ink: Item[] = [
      ['hand', 'हाथ', 'नक्शा/काल-रेखा खिसकाएँ और ज़ूम करें', svg('<path d="M18 11V6a2 2 0 0 0-4 0v1M14 10V4a2 2 0 0 0-4 0v6M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 0 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-5.9-2.4L3.4 16a2 2 0 0 1 3.2-2.4L8 15"/>'), 'tool'],
      ['pen', 'पेन', 'पेन (हाथ से कर्व/लिखावट)', svg('<path d="M17 3a2.8 2.8 0 0 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>'), 'tool'],
      ['marker', 'मार्कर', 'हाइलाइटर', svg('<path d="m9 11-6 6v3h9l3-3"/><path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"/>'), 'tool'],
      ['line', 'रेखा', 'सीधी रेखा', svg('<line x1="5" y1="19" x2="19" y2="5"/>'), 'tool'],
      ['arrow', 'तीर', 'तीर', svg('<line x1="5" y1="19" x2="19" y2="5"/><polyline points="9 5 19 5 19 15"/>'), 'tool'],
      ['eraser', 'रबर', 'रबर', svg('<path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/>'), 'tool'],
      ['undo', 'पूर्ववत', 'पूर्ववत (Undo)', svg('<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>'), 'tool'],
      ['clear', 'मिटाएँ', 'सारी लिखावट मिटाएँ', svg('<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>'), 'tool']
    ];
    const zoom: Item[] = [
      ['zin', 'बड़ा', 'ज़ूम इन', svg('<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/>'), 'act'],
      ['zout', 'छोटा', 'ज़ूम आउट', svg('<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="8" y1="11" x2="14" y2="11"/>'), 'act']
    ];
    const home: Item = ['home', this.kind === 'timeline' ? 'रीसेट' : 'पूरा', this.kind === 'timeline' ? 'पूरा पैमाना' : 'पूरा नक्शा', svg('<path d="M3 11.5 12 4l9 7.5"/><path d="M5 10v10h14V10"/>'), 'act'];
    const extra: Item[] = this.kind === 'timeline'
      ? [['scale', 'पैमाना', 'पैमाना बदलें: ' + TIMELINE_SCALES[this.scaleIdx].labelHi, svg('<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/>'), 'act'],
         ['card', 'कार्ड', 'नोट कार्ड जोड़ें (खिसकाने योग्य)', svg('<path d="M15 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="15 3 15 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/>'), 'act'],
         home]
      : [['select', 'क्षेत्र', 'खींचकर क्षेत्र चुनें, वही ज़ूम होगा', svg('<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/>'), 'act'],
         ['sites', 'स्थल', 'स्थल दिखाएँ/छिपाएँ', svg('<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>'), 'act'],
         home];
    const isOn = (id: string): boolean => id === cur || (id === 'select' && this.selectMode) || (id === 'sites' && this.showSites);
    const mk = (it: Item): string =>
      `<button type="button" class="dock-btn${isOn(it[0]) && it[0] !== 'sites' ? ' active' : ''}${it[0] === 'sites' && this.showSites ? ' vo-on' : ''}" data-${it[4]}="${it[0]}" title="${it[2]}">${it[3]}<span class="dock-label">${it[1]}</span></button>`;
    const colors = ['#ef4444', '#facc15', '#22c55e', '#38bdf8', '#ffffff'];
    this.toolsEl.innerHTML =
      ink.map(mk).join('') +
      '<span class="island-sep"></span>' +
      colors.map((c) => `<button type="button" class="vo-color${st.activeColor.toLowerCase() === c ? ' active' : ''}" data-tool="color:${c}" style="background:${c}" title="रंग"></button>`).join('') +
      '<span class="island-sep"></span>' +
      zoom.map(mk).join('') +
      extra.map(mk).join('');
    this.toolsEl.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((b) => b.addEventListener('click', () => this.pickTool(b.dataset.tool!)));
    this.toolsEl.querySelectorAll<HTMLButtonElement>('[data-act]').forEach((b) => b.addEventListener('click', () => this.act(b.dataset.act!)));
  }

  // ---- sizing ---------------------------------------------------------------------------------
  private onResize = (): void => { this.resize(); this.markDirty(); };

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = Math.max(100, Math.round(rect.width));
    this.h = Math.max(100, Math.round(rect.height));
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
  }

  private onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') { e.stopPropagation(); this.close(); }
  };

  // ---- timeline -------------------------------------------------------------------------------
  private resetTimeline(animate: boolean): void {
    const sc = TIMELINE_SCALES[this.scaleIdx];
    const t: TlView = { c: (sc.start + sc.end) / 2, ypp: (sc.end - sc.start) / (this.w * 0.88), oy: 0 };
    if (animate) this.tlTarget = t; else { this.tl = t; this.tlTarget = null; }
    this.markDirty();
  }

  private addCard(): void {
    const n = this.cards.length;
    const lane = [-0.22, 0.2, -0.34, 0.32][n % 4];
    const c: Card = { id: this.nextId++, year: this.tl.c + ((n % 5) - 2) * this.tl.ypp * 140, dy: lane * this.h, text: '' };
    this.cards.push(c);
    this.syncCards();
    this.markDirty();
    (this.cardsEl.querySelector(`[data-id="${c.id}"] .vo-card-text`) as HTMLElement | null)?.focus();
  }

  private syncCards(): void {
    this.cardsEl.innerHTML = '';
    const show = this.kind === 'timeline';
    for (const c of this.cards) {
      const el = document.createElement('div');
      el.className = 'vo-card';
      el.dataset.id = String(c.id);
      el.style.display = show ? '' : 'none';
      el.innerHTML = `<div class="vo-card-grip" title="खिसकाएँ">⠿</div><div class="vo-card-text" contenteditable="true" spellcheck="false" data-ph="घटना लिखें…"></div><button class="vo-card-x" type="button" title="हटाएँ">×</button>`;
      const txt = el.querySelector('.vo-card-text') as HTMLElement;
      txt.textContent = c.text;
      txt.addEventListener('input', () => (c.text = txt.textContent || ''));
      txt.addEventListener('keydown', (e) => e.stopPropagation());
      el.querySelector('.vo-card-x')!.addEventListener('click', () => {
        this.cards = this.cards.filter((x) => x !== c);
        this.syncCards();
        this.markDirty();
      });
      const grip = el.querySelector('.vo-card-grip') as HTMLElement;
      let last: { x: number; y: number } | null = null;
      grip.addEventListener('pointerdown', (e) => { last = { x: e.clientX, y: e.clientY }; grip.setPointerCapture(e.pointerId); e.preventDefault(); });
      grip.addEventListener('pointermove', (e) => {
        if (!last) return;
        c.year += (e.clientX - last.x) * this.tl.ypp;
        c.dy += e.clientY - last.y;
        last = { x: e.clientX, y: e.clientY };
        this.markDirty();
      });
      const end = (): void => { last = null; };
      grip.addEventListener('pointerup', end);
      grip.addEventListener('pointercancel', end);
      this.cardsEl.appendChild(el);
    }
  }

  private tlX(year: number): number { return this.w / 2 + (year - this.tl.c) / this.tl.ypp; }

  private drawTimeline(ctx: CanvasRenderingContext2D): void {
    const { w, h } = this;
    const fs = Math.max(13, Math.round(h / 50));
    const y0 = h * 0.52 + this.tl.oy;
    const start = this.tl.c - (w / 2) * this.tl.ypp;
    const end = this.tl.c + (w / 2) * this.tl.ypp;

    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.setLineDash([6, 8]);
    ctx.lineWidth = 1;
    for (const dy of [-0.3, -0.15, 0.15, 0.3]) { ctx.beginPath(); ctx.moveTo(0, y0 + h * dy); ctx.lineTo(w, y0 + h * dy); ctx.stroke(); }
    ctx.setLineDash([]);

    ctx.strokeStyle = '#e9c258';
    ctx.lineWidth = Math.max(3, h / 300);
    ctx.beginPath(); ctx.moveTo(0, y0); ctx.lineTo(w, y0); ctx.stroke();

    const major = niceStep(end - start, Math.max(4, Math.floor(w / 170)));
    const minor = Math.max(1, major / 5);
    ctx.font = `600 ${fs}px ${FONT}`;
    ctx.textAlign = 'center';
    for (let y = Math.ceil(start / minor) * minor; y <= end; y += minor) {
      const isMajor = Math.abs(y % major) < 1e-6;
      const x = this.tlX(y);
      const len = isMajor ? h * 0.026 : h * 0.012;
      ctx.strokeStyle = isMajor ? '#e9c258' : 'rgba(233,194,88,0.5)';
      ctx.lineWidth = isMajor ? 2 : 1;
      ctx.beginPath(); ctx.moveTo(x, y0 - len); ctx.lineTo(x, y0 + len); ctx.stroke();
      if (isMajor) { ctx.fillStyle = '#f4e8c8'; ctx.fillText(formatYear(Math.round(y)), x, y0 + len + fs * 1.4); }
    }
    if (start < 0 && end > 0) {
      const x = this.tlX(0);
      ctx.strokeStyle = 'rgba(244,114,94,0.9)'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(x, y0 - h * 0.1); ctx.lineTo(x, y0 + h * 0.1); ctx.stroke();
      ctx.fillStyle = '#fca5a5'; ctx.fillText('◄ ई.पू.   |   ई. ►', x, y0 - h * 0.11);
    }
    // connectors for the note cards
    ctx.strokeStyle = 'rgba(233,194,88,0.55)'; ctx.fillStyle = '#e9c258'; ctx.lineWidth = 1.5;
    for (const c of this.cards) {
      const x = this.tlX(c.year);
      ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y0 + c.dy); ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y0, 5, 0, Math.PI * 2); ctx.fill();
    }
    this.titleEl.textContent = `काल-रेखा  •  ${formatYear(Math.round(start))} – ${formatYear(Math.round(end))}`;
    // place card DOM
    for (const c of this.cards) {
      const el = this.cardsEl.querySelector<HTMLElement>(`[data-id="${c.id}"]`);
      if (el) el.style.transform = `translate(${this.tlX(c.year)}px, ${y0 + c.dy}px) translate(-50%, -50%)`;
    }
  }

  // ---- zoom / pan -----------------------------------------------------------------------------
  private zoomAt(px: number, py: number, f: number, animate = false): void {
    if (this.kind === 'timeline') {
      const base = this.tlTarget ?? this.tl;
      const ypp = Math.min(YPP_MAX, Math.max(YPP_MIN, base.ypp / f));
      const yearAtP = base.c + (px - this.w / 2) * base.ypp;
      const next: TlView = { c: yearAtP - (px - this.w / 2) * ypp, ypp, oy: base.oy };
      if (animate) this.tlTarget = next; else { this.tl = next; this.tlTarget = null; }
    } else {
      const base = this.mvTarget ?? this.mv;
      const k = Math.min(60, Math.max(1, base.k * f));
      const pb = makeViewProjection(this.w, this.h, base);
      const lon = pb.lon(px), lat = pb.lat(py);
      const s2 = makeViewProjection(this.w, this.h, { ...base, k });
      // keep the point under the cursor fixed
      const next: MapView = this.clampView({ k, cx: lon - (px - this.w / 2) / (Math.cos((21.5 * Math.PI) / 180) * s2.s), cy: lat + (py - this.h / 2) / s2.s });
      if (animate) this.mvTarget = next; else { this.mv = next; this.mvTarget = null; }
    }
    this.markDirty();
  }

  private clampView(v: MapView): MapView {
    return { k: v.k, cx: Math.min(102, Math.max(56, v.cx)), cy: Math.min(40, Math.max(3, v.cy)) };
  }

  private mapHome(): void { this.highlight = null; this.mvTarget = { ...MAP_HOME }; this.markDirty(); }

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const r = this.canvas.getBoundingClientRect();
    this.zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0016));
  };

  private pos(e: PointerEvent): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private onDown = (e: PointerEvent): void => {
    this.canvas.setPointerCapture(e.pointerId);
    const p = this.pos(e);
    this.pointers.set(e.pointerId, p);
    this.tlTarget = null; this.mvTarget = null;
    if (this.pointers.size === 1) {
      this.downAt = p; this.moved = 0;
      if (this.kind === 'indiamap' && this.selectMode) this.selRect = { x0: p.x, y0: p.y, x1: p.x, y1: p.y };
    } else if (this.pointers.size === 2) {
      this.selRect = null;
      const [a, b] = [...this.pointers.values()];
      this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) };
    }
  };

  private onMove = (e: PointerEvent): void => {
    const prev = this.pointers.get(e.pointerId);
    if (!prev) return;
    const p = this.pos(e);
    this.pointers.set(e.pointerId, p);
    if (this.pointers.size >= 2 && this.pinch) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (this.pinch.d > 0) this.zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / this.pinch.d);
      this.pinch.d = d;
      this.moved = 99;
      return;
    }
    const dx = p.x - prev.x, dy = p.y - prev.y;
    this.moved += Math.abs(dx) + Math.abs(dy);
    if (this.selRect) { this.selRect.x1 = p.x; this.selRect.y1 = p.y; this.markDirty(); return; }
    if (this.kind === 'timeline') {
      this.tl = { ...this.tl, c: this.tl.c - dx * this.tl.ypp, oy: Math.max(-this.h * 0.35, Math.min(this.h * 0.35, this.tl.oy + dy)) };
    } else {
      const s = makeViewProjection(this.w, this.h, this.mv).s;
      this.mv = this.clampView({ k: this.mv.k, cx: this.mv.cx - dx / (Math.cos((21.5 * Math.PI) / 180) * s), cy: this.mv.cy + dy / s });
    }
    this.markDirty();
  };

  private onUp = (e: PointerEvent): void => {
    const p = this.pos(e);
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinch = null;
    if (this.pointers.size > 0) return;
    if (this.kind === 'indiamap') {
      if (this.selRect) {
        const r = this.selRect;
        this.selRect = null;
        if (Math.abs(r.x1 - r.x0) > 24 && Math.abs(r.y1 - r.y0) > 24) {
          const pr = makeViewProjection(this.w, this.h, this.mv);
          this.highlight = null;
          this.mvTarget = this.clampView(fitView(this.w, this.h, {
            lon0: pr.lon(Math.min(r.x0, r.x1)), lon1: pr.lon(Math.max(r.x0, r.x1)),
            lat0: pr.lat(Math.max(r.y0, r.y1)), lat1: pr.lat(Math.min(r.y0, r.y1))
          }, 0.96));
        }
        this.markDirty();
      } else if (this.moved < 8 && this.downAt) {
        this.tapMap(p.x, p.y);
      }
    }
    this.downAt = null;
  };

  private tapMap(x: number, y: number): void {
    const pr = makeViewProjection(this.w, this.h, this.mv);
    const name = countryAtPoint(pr.lon(x), pr.lat(y));
    if (!name || name === this.highlight) { this.highlight = null; this.markDirty(); return; }
    this.highlight = name;
    const b = countryBounds(name);
    if (b) this.mvTarget = this.clampView(fitView(this.w, this.h, b));
    this.markDirty();
  }

  // ---- render loop ----------------------------------------------------------------------------
  private markDirty(): void {
    this.dirty = true;
    if (!this.raf && this.isOpen()) this.raf = requestAnimationFrame(this.frame);
  }

  private frame = (): void => {
    this.raf = 0;
    if (!this.isOpen()) return;
    let animating = false;
    if (this.tlTarget) {
      const t = this.tlTarget, c = this.tl;
      const ypp = Math.exp(Math.log(c.ypp) + (Math.log(t.ypp) - Math.log(c.ypp)) * 0.2);
      this.tl = { c: c.c + (t.c - c.c) * 0.2, ypp, oy: c.oy + (t.oy - c.oy) * 0.2 };
      if (Math.abs(Math.log(t.ypp / ypp)) < 0.004 && Math.abs(t.c - this.tl.c) < ypp * 0.4 && Math.abs(t.oy - this.tl.oy) < 0.5) { this.tl = t; this.tlTarget = null; } else animating = true;
    }
    if (this.mvTarget) {
      const t = this.mvTarget, c = this.mv;
      const k = Math.exp(Math.log(c.k) + (Math.log(t.k) - Math.log(c.k)) * 0.2);
      this.mv = { k, cx: c.cx + (t.cx - c.cx) * 0.2, cy: c.cy + (t.cy - c.cy) * 0.2 };
      if (Math.abs(Math.log(t.k / k)) < 0.004 && Math.abs(t.cx - this.mv.cx) < 0.01 / k && Math.abs(t.cy - this.mv.cy) < 0.01 / k) { this.mv = t; this.mvTarget = null; } else animating = true;
    }
    const ctx = this.canvas.getContext('2d')!;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);
    if (this.kind === 'timeline') this.drawTimeline(ctx);
    else this.drawMap(ctx);
    this.dirty = false;
    if (animating || this.dirty) this.raf = requestAnimationFrame(this.frame);
  };

  private drawMap(ctx: CanvasRenderingContext2D): void {
    drawIndiaMap(ctx, this.w, this.h, { timelineScale: 1, showSites: this.showSites }, { view: this.mv, highlight: this.highlight });
    if (this.selRect) {
      const r = this.selRect;
      const x = Math.min(r.x0, r.x1), y = Math.min(r.y0, r.y1), w = Math.abs(r.x1 - r.x0), h = Math.abs(r.y1 - r.y0);
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.beginPath(); ctx.rect(0, 0, this.w, this.h); ctx.rect(x, y, w, h);
      ctx.fill('evenodd');
      ctx.strokeStyle = '#ffd45e'; ctx.lineWidth = 2.5; ctx.setLineDash([8, 6]);
      ctx.strokeRect(x, y, w, h);
      ctx.restore();
    }
    const hi = this.highlight ? MAP_COUNTRIES.find((c) => c.name === this.highlight)?.hi : '';
    this.titleEl.textContent = hi ? `🔎 ${hi}` : this.selectMode ? '▭ खींचकर क्षेत्र चुनें' : 'देश पर टैप करें • ज़ूम: स्क्रॉल / पिंच';
  }
}

export const viewOverlay = new ViewOverlay();
