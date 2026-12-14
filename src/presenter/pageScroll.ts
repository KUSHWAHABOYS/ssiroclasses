// READING: scroll a page that is larger than the screen (up/down and left/right).
// Driven by the mouse wheel, the move tool, two-finger drag and (Select tool) one-finger drag.
// No on-screen buttons. Ink moves together with the page.
import { store } from '../state/store';
import { slideRenderer } from './renderer';
import { annotationStore } from '../draw/annotationStore';
import { zoomController } from '../zoom/zoomController';
import { navigationController } from './navigation';

class PageScrollController {
  private pendingX = 0;
  private pendingY = 0;
  private raf = 0;
  private inertiaRaf = 0;
  private memory = new Map<number, { x: number; y: number }>();
  /** Horizontal distance actually scrolled during the current touch gesture (suppresses page-swipe). */
  private gestureScrolledX = 0;
  // Mouse wheel: smooth scroll towards a target, and page change at the page ends
  private wheelTargetX = 0;
  private wheelTargetY = 0;
  private wheelRaf = 0;
  private lastWheelAt = 0;
  private burstStartedAtEdge = false;
  private wheelCooldownUntil = 0;
  private nextAnchor: 'top' | 'bottom' = 'top';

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

  /**
   * Mouse wheel. dx/dy = wheel delta in px (positive = towards the end of the page).
   * Scrolls smoothly; when the page cannot move further, a fresh wheel turn goes to the next / previous page.
   */
  wheel(dx: number, dy: number): void {
    const st = store.getState();
    if (st.appState !== 'deck' || st.isBoardMode) return;
    const now = performance.now();
    const newBurst = now - this.lastWheelAt > 320;
    this.lastWheelAt = now;
    if (now < this.wheelCooldownUntil) return;

    const vertical = Math.abs(dy) >= Math.abs(dx);
    const info = slideRenderer.getScrollInfo();
    const animating = this.wheelRaf !== 0;
    const atEnd = vertical
      ? dy > 0 ? !info.canY || info.atBottom : !info.canY || info.atTop
      : false;
    if (newBurst) this.burstStartedAtEdge = atEnd && !animating;

    if (vertical && atEnd && !animating) {
      // Only a new wheel turn that starts at the end changes the page (never the tail of a fast scroll).
      if (!this.burstStartedAtEdge) return;
      const cur = st.currentPage;
      if (dy > 0 && cur < st.totalPages) {
        this.wheelCooldownUntil = now + 450;
        this.nextAnchor = 'top';
        navigationController.nextPage();
      } else if (dy < 0 && cur > 1) {
        this.wheelCooldownUntil = now + 450;
        this.nextAnchor = 'bottom';
        navigationController.prevPage();
      }
      return;
    }

    if (!this.isActive()) return;
    cancelAnimationFrame(this.inertiaRaf);
    this.wheelTargetX += -dx;
    this.wheelTargetY += -dy;
    if (!this.wheelRaf) {
      const step = () => {
        const mx = Math.abs(this.wheelTargetX) < 1 ? this.wheelTargetX : this.wheelTargetX * 0.3;
        const my = Math.abs(this.wheelTargetY) < 1 ? this.wheelTargetY : this.wheelTargetY * 0.3;
        this.wheelTargetX -= mx;
        this.wheelTargetY -= my;
        const moved = slideRenderer.scrollBy(mx, my);
        if (moved.dx || moved.dy) annotationStore.translateAll(moved.dx, moved.dy);
        // stop when done, or when the page edge swallowed the rest
        if ((Math.abs(this.wheelTargetX) < 0.5 && Math.abs(this.wheelTargetY) < 0.5) || (!moved.dx && !moved.dy)) {
          this.wheelTargetX = this.wheelTargetY = 0;
          this.wheelRaf = 0;
          return;
        }
        this.wheelRaf = requestAnimationFrame(step);
      };
      this.wheelRaf = requestAnimationFrame(step);
    }
  }

  private stopWheel(): void {
    cancelAnimationFrame(this.wheelRaf);
    this.wheelRaf = 0;
    this.wheelTargetX = this.wheelTargetY = 0;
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
    this.stopWheel();
    const anchor = this.nextAnchor;
    this.nextAnchor = 'top';
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.pendingX = this.pendingY = 0;
    const keep = store.getState().settings.keepAnnotationsPerSlide;
    if (keep) this.memory.set(oldPage, slideRenderer.getScrollOffset());
    const saved = keep ? this.memory.get(newPage) : undefined;
    slideRenderer.anchorNextRender(saved || anchor);
  }

  /** New deck opened: forget remembered offsets, start at top. */
  reset(): void {
    this.memory.clear();
    slideRenderer.anchorNextRender('top');
  }
}

export const pageScroll = new PageScrollController();
