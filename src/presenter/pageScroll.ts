// READING: scroll a page that is larger than the screen (up/down and left/right).
// Driven by the mouse wheel, the move tool, two-finger drag and (Select tool) one-finger drag.
// No on-screen buttons. Ink moves together with the page.
import { store } from '../state/store';
import { slideRenderer } from './renderer';
import { annotationStore } from '../draw/annotationStore';
import { zoomController } from '../zoom/zoomController';

class PageScrollController {
  private pendingX = 0;
  private pendingY = 0;
  private raf = 0;
  private inertiaRaf = 0;
  private memory = new Map<number, { x: number; y: number }>();
  /** Horizontal distance actually scrolled during the current touch gesture (suppresses page-swipe). */
  private gestureScrolledX = 0;

  init(): void {
    // Resize / fit-mode clamps move the page: keep ink attached to it.
    slideRenderer.onScrollShift((dx, dy) => annotationStore.translateAll(dx, dy));
  }

  /** Page scroll applies only to an open deck at normal (1x) zoom. */
  isActive(): boolean {
    const st = store.getState();
    return st.appState === 'deck' && !st.isBoardMode && zoomController.getScale() <= 1.001;
  }

  info() {
    return slideRenderer.getScrollInfo();
  }

  hasOverflow(): boolean {
    const i = slideRenderer.getScrollInfo();
    return i.canX || i.canY;
  }

  /** Queue a scroll by (dx, dy) CSS px (positive = page content moves right/down). */
  scrollBy(dx: number, dy: number): boolean {
    if (!this.isActive()) return false;
    cancelAnimationFrame(this.inertiaRaf);
    this.pendingX += dx;
    this.pendingY += dy;
    if (!this.raf) this.raf = requestAnimationFrame(() => this.flush());
    return true;
  }

  private flush(): void {
    this.raf = 0;
    const dx = this.pendingX;
    const dy = this.pendingY;
    this.pendingX = 0;
    this.pendingY = 0;
    if (!dx && !dy) return;
    const moved = slideRenderer.scrollBy(dx, dy);
    this.gestureScrolledX += Math.abs(moved.dx);
    if (moved.dx || moved.dy) annotationStore.translateAll(moved.dx, moved.dy);
  }

  /** Smooth glide after a flick. vx/vy in px per frame. */
  glide(vx: number, vy: number): void {
    if (!this.isActive()) return;
    cancelAnimationFrame(this.inertiaRaf);
    const step = () => {
      vx *= 0.92;
      vy *= 0.92;
      if (Math.hypot(vx, vy) < 0.4) return;
      const moved = slideRenderer.scrollBy(vx, vy);
      if (moved.dx || moved.dy) annotationStore.translateAll(moved.dx, moved.dy);
      else return;
      this.inertiaRaf = requestAnimationFrame(step);
    };
    this.inertiaRaf = requestAnimationFrame(step);
  }

  beginGesture(): void {
    this.gestureScrolledX = 0;
  }

  /** True if the current gesture already scrolled sideways (so it must not flip the page). */
  gestureScrolledSideways(): boolean {
    return this.gestureScrolledX > 12;
  }

  /** Before a page change: remember where we were (when ink is kept per slide) and start the next page at its top. */
  onPageChange(oldPage: number, newPage: number): void {
    cancelAnimationFrame(this.inertiaRaf);
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.pendingX = this.pendingY = 0;
    const keep = store.getState().settings.keepAnnotationsPerSlide;
    if (keep) this.memory.set(oldPage, slideRenderer.getScrollOffset());
    const saved = keep ? this.memory.get(newPage) : undefined;
    slideRenderer.anchorNextRender(saved || 'top');
  }

  /** New deck opened: forget remembered offsets, start at top. */
  reset(): void {
    this.memory.clear();
    slideRenderer.anchorNextRender('top');
  }
}

export const pageScroll = new PageScrollController();
