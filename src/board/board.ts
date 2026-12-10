import { BoardThemeId, store } from '../state/store';
import { BOARD_THEMES, BoardThemeDef } from './themes';
import { drawTemplate, renderTemplateCanvas, TIMELINE_SCALES, DEFAULT_TEMPLATE_OPTIONS, TemplateOptions } from './templates';
import { layerManager } from '../core/layers';
import { annotationStore, Stroke } from '../draw/annotationStore';
import { slideRenderer } from '../presenter/renderer';
// WELCOME-FIX: import welcomeScreen for state transitions
import { welcomeScreen } from '../ui/welcomeScreen';

export class BlackboardStudio {
  private dockEl!: HTMLElement;
  private currentTheme: BoardThemeDef = BOARD_THEMES.slate;
  private boardPages: Stroke[][] = [[]];
  private currentPageIndex: number = 0;
  private tplOptions: TemplateOptions = { ...DEFAULT_TEMPLATE_OPTIONS };

  init(): void {
    this.dockEl = document.getElementById('boardDock') as HTMLElement;
    this.renderDock();
    this.bindEvents();
    this.bindStore();
  }

  private renderDock(): void {
    this.dockEl.innerHTML = `
      <div class="board-dock-left" id="boardDockLeft">
        <div class="theme-selector" id="themeSelector">
          ${Object.values(BOARD_THEMES)
            .map(
              (th) => `
            <div class="theme-pill ${th.id === 'slate' ? 'active' : ''}" 
                 style="background-color: ${th.bgColor};" 
                 data-theme="${th.id}" 
                 title="${th.name}">${th.icon ? `<span class="theme-pill-icon">${th.icon}</span>` : ''}
            </div>
          `
            )
            .join('')}
        </div>
        <!-- Template controls: shown only for Timeline / Map boards -->
        <div class="board-tpl-controls" id="boardTplControls">
          <button class="board-tpl-btn hidden" id="btnTplScale" type="button" title="काल-रेखा का पैमाना बदलें"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:4px"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg><span id="tplScaleLabel"></span></button>
          <button class="board-tpl-btn hidden" id="btnTplSites" type="button" title="ऐतिहासिक/पुरातात्विक स्थल दिखाएँ या छिपाएँ"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:4px"><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>स्थल</button>
          <button class="board-tpl-btn hidden" id="btnTplToDeck" type="button" title="इसे चल रहे डेक में अगली स्लाइड बनाकर जोड़ें"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:4px"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>डेक में स्लाइड</button>
        </div>
      </div>

      <div class="board-dock-right" id="boardDockRight">
        <!-- Multi-Page Blackboard Navigation -->
        <div class="board-page-controls" id="boardPageControls">
          <button class="board-page-btn" id="btnBoardPrevPage" type="button" title="Previous Page (◀)">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="15 18 9 12 15 6"/></svg>
          </button>
          <span class="board-page-indicator" id="boardPageIndicator">1 / 1</span>
          <button class="board-page-btn" id="btnBoardNextPage" type="button" title="Next Page (▶)">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 18 15 12 9 6"/></svg>
          </button>
          <button class="board-page-btn btn-board-add" id="btnBoardAddPage" type="button" title="Add New Page (+)">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          </button>
        </div>

        <div class="board-dock-sep"></div>

        <button class="board-close-btn" id="btnBoardClose" type="button" title="Close Blackboard (Return to Slide)">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
    `;
  }

  private bindEvents(): void {
    // Theme switching
    const themePills = this.dockEl.querySelectorAll<HTMLElement>('.theme-pill');
    themePills.forEach((pill) => {
      pill.addEventListener('click', () => {
        const tid = pill.getAttribute('data-theme') as BoardThemeId;
        this.setTheme(tid);
        themePills.forEach((p) => p.classList.remove('active'));
        pill.classList.add('active');
      });
    });

    // Template controls (timeline scale / map sites / insert into deck)
    document.getElementById('btnTplScale')?.addEventListener('click', () => {
      this.tplOptions.timelineScale = (this.tplOptions.timelineScale + 1) % TIMELINE_SCALES.length;
      this.renderBoardSurface();
      this.updateTemplateControls();
    });
    document.getElementById('btnTplSites')?.addEventListener('click', () => {
      this.tplOptions.showSites = !this.tplOptions.showSites;
      this.renderBoardSurface();
      this.updateTemplateControls();
    });
    document.getElementById('btnTplToDeck')?.addEventListener('click', () => {
      void this.insertTemplateAsSlide();
    });

    // Multi-page navigation
    document.getElementById('btnBoardPrevPage')?.addEventListener('click', () => {
      this.prevPage();
    });

    document.getElementById('btnBoardNextPage')?.addEventListener('click', () => {
      this.nextPage();
    });

    document.getElementById('btnBoardAddPage')?.addEventListener('click', () => {
      this.addPage();
    });

    // Close button
    document.getElementById('btnBoardClose')?.addEventListener('click', () => {
      this.closeBoard();
    });

    // Header toggle button
    document.getElementById('btnBoardHeader')?.addEventListener('click', () => {
      this.toggleBoard();
    });

    // Custom event
    window.addEventListener('toggle-board', () => {
      this.toggleBoard();
    });
  }

  addPage(): void {
    this.boardPages[this.currentPageIndex] = annotationStore.getStrokes();
    this.boardPages.push([]);
    this.currentPageIndex = this.boardPages.length - 1;
    annotationStore.setBoardStrokes([]);
    this.updatePageIndicator();
  }

  prevPage(): void {
    if (this.currentPageIndex > 0) {
      this.boardPages[this.currentPageIndex] = annotationStore.getStrokes();
      this.currentPageIndex--;
      annotationStore.setBoardStrokes(this.boardPages[this.currentPageIndex] || []);
      this.updatePageIndicator();
    }
  }

  nextPage(): void {
    if (this.currentPageIndex < this.boardPages.length - 1) {
      this.boardPages[this.currentPageIndex] = annotationStore.getStrokes();
      this.currentPageIndex++;
      annotationStore.setBoardStrokes(this.boardPages[this.currentPageIndex] || []);
      this.updatePageIndicator();
    }
  }

  private updatePageIndicator(): void {
    const ind = document.getElementById('boardPageIndicator');
    if (ind) {
      ind.textContent = `${this.currentPageIndex + 1} / ${this.boardPages.length}`;
    }
  }

  private updateTemplateControls(): void {
    const th = this.currentTheme;
    const hasDeck = !!store.getState().currentDeck;
    const scaleBtn = document.getElementById('btnTplScale');
    const sitesBtn = document.getElementById('btnTplSites');
    const deckBtn = document.getElementById('btnTplToDeck');
    scaleBtn?.classList.toggle('hidden', th.template !== 'timeline');
    sitesBtn?.classList.toggle('hidden', th.template !== 'indiamap');
    deckBtn?.classList.toggle('hidden', !th.template || !hasDeck);
    const label = document.getElementById('tplScaleLabel');
    if (label) label.textContent = TIMELINE_SCALES[this.tplOptions.timelineScale].labelHi;
    if (sitesBtn) sitesBtn.classList.toggle('tpl-off', !this.tplOptions.showSites);
  }

  /** Adds the current Timeline/Map as a real slide right after the current slide of the open deck. */
  async insertTemplateAsSlide(): Promise<void> {
    const state = store.getState();
    const deck = state.currentDeck;
    const th = this.currentTheme;
    if (!deck || !th.template) return;

    const canvas = renderTemplateCanvas(th.template, th.bgColor, this.tplOptions);
    const insertAt = state.currentPage; // index just after the current slide
    deck.pages.splice(insertAt, 0, {
      pageNumber: 0,
      width: canvas.width,
      height: canvas.height,
      title: th.template === 'timeline' ? 'काल-रेखा' : 'नक्शा',
      sourceType: 'canvas',
      renderData: canvas
    });
    deck.pages.forEach((p, i) => (p.pageNumber = i + 1));
    deck.totalPages = deck.pages.length;
    slideRenderer.clearCache();
    store.setState({ currentDeck: { ...deck, pages: deck.pages }, totalPages: deck.totalPages });

    this.closeBoard(true);
    const { navigationController } = await import('../presenter/navigation');
    await navigationController.goToPage(insertAt + 1, 'jump');
    window.dispatchEvent(
      new CustomEvent('app-toast', { detail: { message: `✅ स्लाइड ${insertAt + 1} जुड़ गई (इस सत्र के लिए)` } })
    );
  }

  toggleBoard(): void {
    if (store.getState().isBoardMode) {
      this.closeBoard();
    } else {
      this.openBoard();
    }
  }

  openBoard(): void {
    annotationStore.switchToBoard();
    store.setState({ isBoardMode: true, appState: 'board' });
    this.dockEl.classList.remove('hidden');
    this.renderBoardSurface();
    this.updatePageIndicator();
    this.updateTemplateControls();
  }

  closeBoard(skipSlideRender = false): void {
    // Save current board page strokes
    this.boardPages[this.currentPageIndex] = annotationStore.getStrokes();

    annotationStore.switchToDeck();
    this.dockEl.classList.add('hidden');

    const state = store.getState();
    const nextState = state.currentDeck ? 'deck' : 'welcome';
    store.setState({ isBoardMode: false, appState: nextState });

    if (nextState === 'deck' && state.currentDeck) {
      if (skipSlideRender) return; // caller will paint the target slide itself (avoids a stale async paint)
      const page = state.currentDeck.pages[state.currentPage - 1];
      if (page) {
        slideRenderer.renderSlide(page);
      }
    } else {
      // Clear canvas and show persistent welcome screen
      layerManager.slideCtx.clearRect(0, 0, layerManager.slideCanvas.width, layerManager.slideCanvas.height);
      welcomeScreen.show();
    }
  }

  setTheme(themeId: BoardThemeId): void {
    this.currentTheme = BOARD_THEMES[themeId] || BOARD_THEMES.slate;
    store.setState({ boardTheme: themeId });
    // Keep user's active color intact; for chroma key only, avoid matching green background
    if (this.currentTheme.isChroma) {
      const activeColor = store.getState().activeColor;
      if (activeColor === '#22c55e' || activeColor === '#10b981' || activeColor === '#00ff00') {
        store.setState({ activeColor: '#f59e0b' });
      }
    }
    this.renderBoardSurface();
    this.updateTemplateControls();
  }

  renderBoardSurface(): void {
    if (!store.getState().isBoardMode) return;

    const ctx = layerManager.slideCtx;
    const dims = layerManager.getDimensions();
    const th = this.currentTheme;

    ctx.save();
    // Fill exact 100% viewport with theme color
    ctx.fillStyle = th.bgColor;
    ctx.fillRect(0, 0, dims.width, dims.height);

    // Subtle texture for chalkboard
    if (th.texture === 'chalk') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.02)';
      for (let i = 0; i < 400; i++) {
        const x = Math.random() * dims.width;
        const y = Math.random() * dims.height;
        const r = Math.random() * 2;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Maths Grid (40px grid drawn at 1px, 12% alpha per B8)
    if (th.grid) {
      ctx.strokeStyle = `rgba(255, 255, 255, ${th.grid.alpha})`;
      ctx.lineWidth = 1;
      for (let x = 0; x < dims.width; x += th.grid.size) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, dims.height);
        ctx.stroke();
      }
      for (let y = 0; y < dims.height; y += th.grid.size) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(dims.width, y);
        ctx.stroke();
      }
    }

    // Timeline / India map template
    if (th.template) {
      drawTemplate(th.template, ctx, dims.width, dims.height, this.tplOptions);
    }

    ctx.restore();
  }

  private bindStore(): void {
    store.subscribe((state, prev) => {
      if (state.isBoardMode && !prev.isBoardMode) {
        this.renderBoardSurface();
      }
    });

    layerManager.onResize(() => {
      if (store.getState().isBoardMode) {
        this.renderBoardSurface();
      }
    });
  }
}

export const blackboardStudio = new BlackboardStudio();
