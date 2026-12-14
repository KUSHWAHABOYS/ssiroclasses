// READING: book-style page turn animation + synthesized paper sound (no audio files, works offline).
import { store } from '../state/store';
import { layerManager } from '../core/layers';

const TURN_MS = 620;

class PageTurnEffect {
  private layer: HTMLElement | null = null;
  private running: Animation[] = [];
  private audio: AudioContext | null = null;
  private noise: AudioBuffer | null = null;

  /** Copy of what is on screen now (slide + ink), taken before the page changes. */
  snapshot(): HTMLCanvasElement | null {
    try {
      const s = layerManager.slideCanvas;
      if (!s || !s.width || !s.height) return null;
      const c = document.createElement('canvas');
      c.width = s.width;
      c.height = s.height;
      const ctx = c.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(s, 0, 0);
      const a = layerManager.annotationCanvas;
      if (a && a.width === s.width && a.height === s.height) ctx.drawImage(a, 0, 0);
      return c;
    } catch {
      return null;
    }
  }

  isBookMode(): boolean {
    return (store.getState().settings.pageTurnEffect || 'book') === 'book';
  }

  /** Play the turn. `oldShot` = page before, new page is already painted on the slide canvas. */
  play(direction: 'next' | 'prev' | 'jump', oldShot: HTMLCanvasElement | null): void {
    this.finish();
    if (!oldShot) return;
    const stage = layerManager.stageEl;
    if (!stage || typeof (oldShot as any).animate !== 'function') return;

    const layer = document.createElement('div');
    layer.className = 'page-turn-layer';
    layer.setAttribute('aria-hidden', 'true');
    this.layer = layer;
    const zoomRoot = document.getElementById('zoomRoot');
    if (zoomRoot && zoomRoot.parentElement === stage) zoomRoot.after(layer);
    else stage.appendChild(layer);

    const mkSheet = (shot: HTMLCanvasElement) => {
      const sheet = document.createElement('div');
      sheet.className = 'page-turn-sheet';
      shot.className = 'page-turn-shot';
      const shade = document.createElement('div');
      shade.className = 'page-turn-shade';
      sheet.append(shot, shade);
      return { sheet, shade };
    };

    const ease = 'cubic-bezier(0.33, 0.02, 0.36, 1)';
    if (direction === 'prev') {
      // Old page stays underneath; the new page swings in from the left edge, like turning back in a book.
      const under = document.createElement('div');
      under.className = 'page-turn-under';
      oldShot.className = 'page-turn-shot';
      const dim = document.createElement('div');
      dim.className = 'page-turn-cast';
      under.append(oldShot, dim);
      const newShot = this.snapshot();
      if (!newShot) {
        layer.remove();
        return;
      }
      const { sheet, shade } = mkSheet(newShot);
      layer.append(under, sheet);
      this.running = [
        sheet.animate([{ transform: 'rotateY(-100deg)' }, { transform: 'rotateY(0deg)' }], { duration: TURN_MS, easing: ease, fill: 'both' }),
        shade.animate([{ opacity: 0.75 }, { opacity: 0 }], { duration: TURN_MS, easing: ease, fill: 'both' }),
        dim.animate([{ opacity: 0 }, { opacity: 0.55, offset: 0.6 }, { opacity: 0 }], { duration: TURN_MS, fill: 'both' })
      ];
    } else {
      // Old page lifts from the right edge and turns over the spine on the left.
      const cast = document.createElement('div');
      cast.className = 'page-turn-cast';
      const { sheet, shade } = mkSheet(oldShot);
      layer.append(cast, sheet);
      this.running = [
        sheet.animate(
          [
            { transform: 'rotateY(0deg)' },
            { transform: 'rotateY(-28deg)', offset: 0.35 },
            { transform: 'rotateY(-100deg)' }
          ],
          { duration: TURN_MS, easing: ease, fill: 'both' }
        ),
        shade.animate([{ opacity: 0 }, { opacity: 0.8 }], { duration: TURN_MS, easing: ease, fill: 'both' }),
        cast.animate([{ opacity: 0.5 }, { opacity: 0 }], { duration: TURN_MS, easing: ease, fill: 'both' })
      ];
    }
    this.running[0].onfinish = () => this.finish();
  }

  /** Remove any running turn immediately (e.g. user flips again quickly). */
  finish(): void {
    for (const a of this.running) {
      try {
        a.cancel();
      } catch {}
    }
    this.running = [];
    this.layer?.remove();
    this.layer = null;
  }

  /** Soft paper "flip" sound, synthesized with Web Audio. */
  playSound(): void {
    if (store.getState().settings.pageTurnSound === false) return;
    try {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      if (!AC) return;
      if (!this.audio) this.audio = new AC();
      const ctx = this.audio;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      if (!this.noise) {
        const len = Math.floor(ctx.sampleRate * 0.6);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = buf.getChannelData(0);
        let brown = 0;
        for (let i = 0; i < len; i++) {
          const w = Math.random() * 2 - 1;
          brown = (brown + 0.02 * w) / 1.02;
          d[i] = w * 0.5 + brown * 3.2;
        }
        this.noise = buf;
      }
      const t = ctx.currentTime + 0.01;
      const dur = 0.42;

      // 1. Paper rustle: band-passed noise sweeping down while the page moves
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 300;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 0.8;
      bp.frequency.setValueAtTime(3200, t);
      bp.frequency.exponentialRampToValueAtTime(900, t + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.32, t + 0.035);
      g.gain.exponentialRampToValueAtTime(0.12, t + 0.13);
      g.gain.exponentialRampToValueAtTime(0.28, t + 0.22);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(hp).connect(bp).connect(g).connect(ctx.destination);
      src.start(t);
      src.stop(t + dur + 0.05);

      // 2. Soft landing "flap" of the page at the end
      const flap = ctx.createBufferSource();
      flap.buffer = this.noise;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1100;
      const g2 = ctx.createGain();
      const t2 = t + 0.33;
      g2.gain.setValueAtTime(0.0001, t2);
      g2.gain.exponentialRampToValueAtTime(0.38, t2 + 0.012);
      g2.gain.exponentialRampToValueAtTime(0.0001, t2 + 0.11);
      flap.connect(lp).connect(g2).connect(ctx.destination);
      flap.start(t2, 0.2);
      flap.stop(t2 + 0.14);
    } catch {
      /* sound is optional */
    }
  }
}

export const pageTurnEffect = new PageTurnEffect();
