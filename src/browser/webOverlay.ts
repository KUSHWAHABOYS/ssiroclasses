import { store } from '../state/store';
import { aiRouter } from '../ai/aiRouter';
import { keyVault } from '../ai/keyVault';

interface WikiSearchResult {
  title: string;
  snippet: string;
  lang: 'hi' | 'en';
  url: string;
}

export class WebOverlay {
  private overlayEl!: HTMLElement;
  private inputUrl!: HTMLInputElement;
  private frameEl!: HTMLIFrameElement;
  private fallbackEl!: HTMLElement;
  private searchResultsEl!: HTMLElement;
  private timeoutTimer: number = 0;

  init(): void {
    this.overlayEl = document.getElementById('webOverlay') as HTMLElement;
    this.render();
    this.bindEvents();
  }

  private render(): void {
    const isElectron =
      typeof window !== 'undefined' &&
      (!!(window as any).electron ||
        !!(window as any).process?.versions?.electron ||
        navigator.userAgent.toLowerCase().includes('electron'));

    this.overlayEl.innerHTML = `
      <div class="web-overlay-bar">
        <input type="text" class="web-overlay-input" id="webUrlInput" placeholder="किसी भी विषय को खोजें या URL लिखें (Search any topic or enter URL)..." value="" />
        <button class="header-btn" id="btnWebGo" style="background: var(--primary-accent); color: #000; font-weight: 700; padding: 0 16px;">🔍 Search</button>
        <button class="header-btn" id="btnOpenNewWindow" title="Open in Google (New Tab)" style="background: rgba(255,255,255,0.1); font-size:12px; margin-left:auto;">
          ⛶ Google Tab
        </button>
        <button class="web-overlay-close" id="btnWebClose" title="Close Search (Return to Slide)">✕</button>
      </div>
      <div class="web-frame-container" id="webFrameContainer" style="position:relative; width:100%; height:calc(100% - 56px); overflow:hidden;">
        ${
          isElectron
            ? `<webview id="webIframe" class="web-frame hidden" src="about:blank" style="width:100%;height:100%;border:none;"></webview>`
            : `<iframe id="webIframe" class="web-frame hidden" src="about:blank" sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals" style="width:100%;height:100%;border:none;"></iframe>`
        }
        <div id="webSearchResults" style="width:100%; height:100%; overflow-y:auto; padding:24px 32px; box-sizing:border-box; background:#0b1120; color:#f1f5f9; font-family:system-ui, -apple-system, sans-serif;">
        </div>
        <div id="webFallbackCard" class="web-fallback-card hidden">
          <h3>This website cannot be displayed directly inside this frame</h3>
          <p>External websites restrict iframe embedding for security. Open it directly in a new browser tab.</p>
          <button class="header-btn" id="btnCardOpenNewWindow" style="background: var(--primary-accent); color: #000; font-weight: 700; margin-top: 12px;">
            Open in New Tab
          </button>
        </div>
      </div>
    `;

    this.inputUrl = this.overlayEl.querySelector('#webUrlInput') as HTMLInputElement;
    this.frameEl = this.overlayEl.querySelector('#webIframe') as any;
    this.fallbackEl = this.overlayEl.querySelector('#webFallbackCard') as HTMLElement;
    this.searchResultsEl = this.overlayEl.querySelector('#webSearchResults') as HTMLElement;
    this.renderSearchHome();
  }

  private renderSearchHome(): void {
    this.frameEl.classList.add('hidden');
    this.fallbackEl.classList.add('hidden');
    this.searchResultsEl.classList.remove('hidden');

    this.searchResultsEl.innerHTML = `
      <div style="max-width:680px; margin:6vh auto 0 auto; text-align:center;">
        <div style="font-size:44px; font-weight:800; letter-spacing:-1px; margin-bottom:18px; user-select:none;">
          <span style="color:#4285F4;">G</span><span style="color:#EA4335;">o</span><span style="color:#FBBC05;">o</span><span style="color:#4285F4;">g</span><span style="color:#34A853;">l</span><span style="color:#EA4335;">e</span>
          <span style="font-size:16px; font-weight:600; color:#94a3b8; display:block; margin-top:4px;">Smart Classroom Live Search</span>
        </div>
        <div style="display:flex; gap:10px; background:#1e293b; padding:8px 12px; border-radius:9999px; border:1px solid rgba(255,255,255,0.16); box-shadow:0 8px 24px rgba(0,0,0,0.35);">
          <input type="text" id="centerGoogleSearchInput" placeholder="यहाँ कुछ भी लिखकर खोजें (Search anything live)..." style="flex:1; background:transparent; border:none; outline:none; color:#f8fafc; font-size:16px; padding:6px 10px;" />
          <button id="btnCenterGoogleSearch" class="header-btn" style="background:#f59e0b; color:#000; font-weight:700; padding:8px 20px; border-radius:9999px; border:none; cursor:pointer; font-size:14px;">🔍 Search</button>
        </div>
        <div style="margin-top:16px; display:flex; justify-content:center; gap:10px; flex-wrap:wrap;">
          <button id="btnDirectGoogleTab" class="header-btn" style="background:rgba(255,255,255,0.08); color:#cbd5e1; padding:7px 14px; border-radius:8px; font-size:12.5px; cursor:pointer;">
            🌐 Google.com पर जाएँ (New Tab)
          </button>
        </div>
        <p style="margin-top:16px; font-size:12.5px; color:#64748b; line-height:1.5;">
          टिप: यहीं बॉक्स में कोई भी विषय लिखकर Search दबाएँ — तुरंत इसी स्क्रीन पर AI सारांश और Wikipedia परिणाम लाइव खुलेंगे।
        </p>
      </div>
    `;

    const centerInput = this.searchResultsEl.querySelector('#centerGoogleSearchInput') as HTMLInputElement | null;
    const centerBtn = this.searchResultsEl.querySelector('#btnCenterGoogleSearch') as HTMLButtonElement | null;
    const directTabBtn = this.searchResultsEl.querySelector('#btnDirectGoogleTab') as HTMLButtonElement | null;

    const triggerCenterSearch = () => {
      const q = centerInput?.value.trim() || '';
      if (!q) return;
      this.inputUrl.value = q;
      this.navigate();
    };

    centerBtn?.addEventListener('click', triggerCenterSearch);
    centerInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') triggerCenterSearch();
    });
    directTabBtn?.addEventListener('click', () => {
      window.open('https://www.google.com', '_blank');
    });
    window.setTimeout(() => centerInput?.focus(), 40);
  }

  private bindEvents(): void {
    const btnClose = this.overlayEl.querySelector('#btnWebClose');
    btnClose?.addEventListener('click', () => {
      this.close();
    });

    const btnGo = this.overlayEl.querySelector('#btnWebGo');
    btnGo?.addEventListener('click', () => {
      this.navigate();
    });

    this.inputUrl?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        this.navigate();
      }
    });

    const btnNewWin = this.overlayEl.querySelector('#btnOpenNewWindow');
    btnNewWin?.addEventListener('click', () => {
      const url = this.getNormalizedUrl(this.inputUrl.value || 'https://www.google.com');
      window.open(url, '_blank');
    });

    const btnCardNewWin = this.overlayEl.querySelector('#btnCardOpenNewWindow');
    btnCardNewWin?.addEventListener('click', () => {
      const url = this.getNormalizedUrl(this.inputUrl.value || 'https://www.google.com');
      window.open(url, '_blank');
    });

    window.addEventListener('toggle-web-overlay', () => {
      this.toggle();
    });
  }

  private isLikelyUrl(raw: string): boolean {
    if (/^https?:\/\//i.test(raw)) return true;
    if (!raw.includes(' ') && /^[a-zA-Z0-9-]+\.[a-zA-Z]{2,}(\/.*)?$/.test(raw)) return true;
    return false;
  }

  private navigate(): void {
    const raw = this.inputUrl.value.trim();
    if (!raw || raw.toLowerCase() === 'google' || raw.toLowerCase() === 'google.com' || raw.toLowerCase() === 'https://www.google.com' || raw.toLowerCase() === 'www.google.com') {
      this.renderSearchHome();
      return;
    }

    if (this.isLikelyUrl(raw)) {
      const target = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
      this.openUrlInFrame(target);
    } else {
      this.performSmartSearch(raw);
    }
  }

  private openUrlInFrame(target: string): void {
    this.searchResultsEl.classList.add('hidden');
    this.fallbackEl.classList.add('hidden');

    const isLocalhost =
      window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

    if (target.includes('wikipedia.org')) {
      this.frameEl.classList.remove('hidden');
      this.frameEl.src = target;
      return;
    }

    if (isLocalhost) {
      this.frameEl.classList.remove('hidden');
      this.frameEl.src = `/api/proxy?url=${encodeURIComponent(target)}`;
    } else {
      // Static hosting (GitHub Pages): external sites generally block iframes, offer direct New Tab
      this.frameEl.classList.add('hidden');
      this.fallbackEl.classList.remove('hidden');
    }
  }

  private async performSmartSearch(query: string): Promise<void> {
    this.frameEl.classList.add('hidden');
    this.fallbackEl.classList.add('hidden');
    this.searchResultsEl.classList.remove('hidden');

    const googleUrl = `https://www.google.com/search?q=${encodeURIComponent(query)}`;
    const hasAi = keyVault.hasAnyKey();

    this.searchResultsEl.innerHTML = `
      <div style="max-width:860px; margin:0 auto;">
        <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px; margin-bottom:16px;">
          <h3 style="margin:0; font-size:18px; color:#f8fafc;">🔍 "${this.escapeHtml(query)}" के परिणाम</h3>
          <a href="${googleUrl}" target="_blank" rel="noopener noreferrer" style="background:rgba(59,130,246,0.2); color:#60a5fa; border:1px solid rgba(59,130,246,0.4); padding:6px 12px; border-radius:8px; text-decoration:none; font-size:13px; font-weight:600;">
            Google पर खोलें ↗
          </a>
        </div>

        ${
          hasAi
            ? `<div id="webAiSummaryBox" style="background:linear-gradient(135deg, rgba(245,158,11,0.12), rgba(59,130,246,0.08)); border:1px solid rgba(245,158,11,0.35); border-radius:12px; padding:16px; margin-bottom:20px;">
                <div style="font-size:13px; font-weight:700; color:#fbbf24; margin-bottom:6px;">✨ AI Instant Summary</div>
                <div id="webAiSummaryContent" style="font-size:14.5px; line-height:1.6; color:#e2e8f0;">AI उत्तर तैयार हो रहा है...</div>
              </div>`
            : ''
        }

        <div id="webWikiResultsList" style="display:flex; flex-direction:column; gap:12px;">
          <div style="color:#94a3b8; font-size:14px;">Wikipedia (हिंदी व अंग्रेज़ी) से खोजा जा रहा है...</div>
        </div>
      </div>
    `;

    // Fire Wikipedia search (Hindi + English) and optional AI summary in parallel
    const wikiPromise = this.fetchWikipediaResults(query);
    const aiPromise = hasAi ? this.fetchAiSearchSummary(query) : Promise.resolve();

    await Promise.allSettled([wikiPromise, aiPromise]);
  }

  private async fetchAiSearchSummary(query: string): Promise<void> {
    const contentEl = this.searchResultsEl.querySelector('#webAiSummaryContent');
    if (!contentEl) return;

    try {
      const res = await aiRouter.run(
        'quick-answer',
        `Provide a clear, accurate, concise teaching summary in Hindi (with key dates/terms in parentheses if relevant) for the topic: "${query}".`
      );
      contentEl.innerHTML = this.escapeHtml(res.text).replace(/\n/g, '<br/>');
    } catch (err: any) {
      const msg = err?.friendly?.friendlyHindi || err?.message || 'AI उत्तर प्राप्त नहीं हो सका।';
      contentEl.innerHTML = `<span style="color:#fca5a5;">${this.escapeHtml(msg)}</span>`;
    }
  }

  private async fetchWikipediaResults(query: string): Promise<void> {
    const listEl = this.searchResultsEl.querySelector('#webWikiResultsList');
    if (!listEl) return;

    try {
      const [hiRes, enRes] = await Promise.all([
        this.queryWikiLang(query, 'hi'),
        this.queryWikiLang(query, 'en')
      ]);

      const combined = [...hiRes, ...enRes];

      if (combined.length === 0) {
        listEl.innerHTML = `
          <div style="background:rgba(255,255,255,0.04); border:1px solid rgba(255,255,255,0.1); border-radius:10px; padding:18px; color:#cbd5e1;">
            कोई सीधा Wikipedia लेख नहीं मिला। ऊपर <strong>"Google पर खोलें ↗"</strong> बटन से पूरे वेब पर खोजें।
          </div>
        `;
        return;
      }

      listEl.innerHTML = combined
        .map(
          (item, idx) => `
          <div class="wiki-result-card" data-idx="${idx}" style="background:rgba(255,255,255,0.04); border:1px solid rgba(255,255,255,0.1); border-radius:10px; padding:14px 16px; transition:border-color 0.2s;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; margin-bottom:6px;">
              <span style="font-size:15.5px; font-weight:700; color:#38bdf8;">
                [${item.lang === 'hi' ? 'हिंदी' : 'EN'}] ${this.escapeHtml(item.title)}
              </span>
              <div style="display:flex; gap:8px;">
                <button class="header-btn btn-wiki-read" data-lang="${item.lang}" data-title="${this.escapeHtml(item.title)}" style="font-size:12px; padding:4px 10px; background:rgba(56,189,248,0.18); color:#38bdf8; border:1px solid rgba(56,189,248,0.35);">
                  📖 यहाँ पढ़ें
                </button>
                <a href="${item.url}" target="_blank" rel="noopener noreferrer" style="font-size:12px; padding:4px 10px; border-radius:6px; background:rgba(255,255,255,0.08); color:#cbd5e1; text-decoration:none;">
                  ↗ Tab
                </a>
              </div>
            </div>
            <div style="font-size:13.5px; color:#cbd5e1; line-height:1.5;">${item.snippet}...</div>
          </div>
        `
        )
        .join('');

      listEl.querySelectorAll<HTMLButtonElement>('.btn-wiki-read').forEach((btn) => {
        btn.addEventListener('click', () => {
          const lang = (btn.dataset.lang as 'hi' | 'en') || 'hi';
          const title = btn.dataset.title || '';
          if (title) this.loadWikiArticlePreview(title, lang, query);
        });
      });
    } catch {
      listEl.innerHTML = `<div style="color:#fca5a5;">इंटरनेट या Wikipedia खोज में त्रुटि आई। कृपया कनेक्शन जांचें।</div>`;
    }
  }

  private async queryWikiLang(query: string, lang: 'hi' | 'en'): Promise<WikiSearchResult[]> {
    try {
      const url = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&format=json&origin=*&srlimit=4&srsearch=${encodeURIComponent(
        query
      )}`;
      const res = await fetch(url);
      if (!res.ok) return [];
      const data = await res.json();
      const items = data?.query?.search || [];
      return items.map((it: any) => ({
        title: it.title,
        snippet: String(it.snippet || '').replace(/<[^>]*>/g, ''),
        lang,
        url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(it.title.replace(/ /g, '_'))}`
      }));
    } catch {
      return [];
    }
  }

  private async loadWikiArticlePreview(title: string, lang: 'hi' | 'en', originalQuery: string): Promise<void> {
    this.searchResultsEl.innerHTML = `
      <div style="max-width:860px; margin:0 auto;">
        <button class="header-btn" id="btnBackToSearchResults" style="margin-bottom:14px; background:rgba(255,255,255,0.1); color:#f8fafc;">← वापस परिणामों पर जाएँ</button>
        <div style="color:#94a3b8;">"${this.escapeHtml(title)}" लोड हो रहा है...</div>
      </div>
    `;

    this.searchResultsEl.querySelector('#btnBackToSearchResults')?.addEventListener('click', () => {
      this.performSmartSearch(originalQuery);
    });

    try {
      const url = `https://${lang}.wikipedia.org/w/api.php?action=query&prop=extracts&exintro=true&explaintext=true&format=json&origin=*&titles=${encodeURIComponent(
        title
      )}`;
      const res = await fetch(url);
      const data = await res.json();
      const pages = data?.query?.pages || {};
      const page: any = Object.values(pages)[0];
      const extract = page?.extract || 'कोई विवरण उपलब्ध नहीं है।';
      const fullUrl = `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;

      this.searchResultsEl.innerHTML = `
        <div style="max-width:860px; margin:0 auto;">
          <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px; margin-bottom:16px;">
            <button class="header-btn" id="btnBackToSearchResults" style="background:rgba(255,255,255,0.1); color:#f8fafc;">← वापस परिणामों पर</button>
            <a href="${fullUrl}" target="_blank" rel="noopener noreferrer" style="background:var(--primary-accent); color:#000; padding:6px 14px; border-radius:8px; text-decoration:none; font-size:13px; font-weight:700;">
              पूरा लेख खोलें ↗
            </a>
          </div>
          <h2 style="margin:0 0 12px 0; color:#38bdf8; font-size:22px;">${this.escapeHtml(title)}</h2>
          <div style="font-size:15.5px; line-height:1.75; color:#e2e8f0; white-space:pre-wrap; background:rgba(255,255,255,0.03); padding:20px; border-radius:12px; border:1px solid rgba(255,255,255,0.08);">
            ${this.escapeHtml(extract)}
          </div>
        </div>
      `;

      this.searchResultsEl.querySelector('#btnBackToSearchResults')?.addEventListener('click', () => {
        this.performSmartSearch(originalQuery);
      });
    } catch {
      this.searchResultsEl.innerHTML = `<div style="color:#fca5a5;">लेख लोड करने में त्रुटि हुई।</div>`;
    }
  }

  private getNormalizedUrl(raw: string): string {
    const trimmed = raw.trim();
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    if (this.isLikelyUrl(trimmed)) return `https://${trimmed}`;
    return `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`;
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  open(): void {
    store.setState({ isWebOverlayOpen: true });
    this.overlayEl.classList.remove('hidden');
    window.setTimeout(() => this.inputUrl?.focus(), 60);
  }

  close(): void {
    store.setState({ isWebOverlayOpen: false });
    this.overlayEl.classList.add('hidden');
    window.clearTimeout(this.timeoutTimer);
  }

  toggle(): void {
    if (store.getState().isWebOverlayOpen) {
      this.close();
    } else {
      this.open();
    }
  }
}

export const webOverlay = new WebOverlay();
