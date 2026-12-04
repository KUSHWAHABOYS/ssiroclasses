// Clean Bilingual AI Chat Panel (Dark & White themes)
import { store } from '../state/store';
import { aiRouter, AIRunResult } from '../ai/aiRouter';
import { keyVault } from '../ai/keyVault';
import { quotaManager, FriendlyErrorResult } from '../ai/quotaManager';

export type AIChatTheme = 'dark' | 'light';

interface ChatHistoryItem {
  role: 'user' | 'assistant';
  text: string;
}

const THEME_STORAGE_KEY = 'ssiro_ai_chat_theme';

export class GeminiPanel {
  private panelEl!: HTMLElement;
  private messagesContainer!: HTMLElement;
  private inputEl!: HTMLInputElement;
  private history: ChatHistoryItem[] = [];
  private isProcessing = false;
  private theme: AIChatTheme = 'dark';

  init(): void {
    this.panelEl = document.getElementById('geminiPanel') as HTMLElement;
    this.loadTheme();
    this.render();
    this.applyTheme();
    this.bindEvents();
  }

  private loadTheme(): void {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') {
        this.theme = saved;
      }
    } catch {}
  }

  private saveTheme(): void {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, this.theme);
    } catch {}
  }

  private applyTheme(): void {
    if (!this.panelEl) return;
    this.panelEl.classList.remove('ai-theme-dark', 'ai-theme-light');
    this.panelEl.classList.add(this.theme === 'light' ? 'ai-theme-light' : 'ai-theme-dark');
    const toggleBtn = this.panelEl.querySelector('#btnAiThemeToggle') as HTMLButtonElement | null;
    if (toggleBtn) {
      toggleBtn.textContent = this.theme === 'light' ? '🌙 Dark' : '☀️ White';
      toggleBtn.title = this.theme === 'light' ? 'Switch to Dark background' : 'Switch to White background';
    }
  }

  private render(): void {
    this.panelEl.innerHTML = `
      <div class="gemini-header" style="padding:12px 14px; display:flex; align-items:center; justify-content:space-between; gap:8px;">
        <div style="display:flex; align-items:center; gap:8px;">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
            <path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3L12 3z"/>
          </svg>
          <span style="font-weight:700; font-size:15px;">AI Assistant</span>
        </div>

        <div style="display:flex; align-items:center; gap:6px;">
          <button class="header-btn" id="btnAiThemeToggle" style="padding:4px 10px; font-size:12px; font-weight:600; border-radius:6px; cursor:pointer;">☀️ White</button>
          <button class="header-btn" id="btnAiClearChat" title="Clear chat" style="padding:4px 9px; font-size:12px; border-radius:6px; cursor:pointer;">Clear</button>
          <button class="media-win-btn" id="btnGeminiClose" title="Close" style="font-size:16px; width:28px; height:28px; display:flex; align-items:center; justify-content:center; border-radius:6px; cursor:pointer;">✕</button>
        </div>
      </div>

      <div class="gemini-messages" id="geminiMessages" style="flex:1; overflow-y:auto; overflow-x:hidden; padding:14px; display:flex; flex-direction:column; gap:10px;">
        <div class="chat-bubble model" style="overflow-wrap:anywhere; word-break:break-word; padding:10px 14px; border-radius:12px; font-size:14px; line-height:1.55;">
          नमस्ते! आप मुझसे हिंदी या अंग्रेज़ी में कोई भी प्रश्न पूछ सकते हैं।<br/>
          <span style="opacity:0.75; font-size:12.5px;">Ask me any question in Hindi or English.</span>
        </div>
      </div>

      <div class="gemini-input-row" style="padding:10px 12px; display:flex; gap:8px;">
        <input type="text" class="gemini-input" id="geminiChatInput" placeholder="यहाँ अपना प्रश्न लिखें (Ask in Hindi or English)..." style="flex:1; padding:10px 12px; border-radius:8px; font-size:14px; outline:none;" />
        <button class="header-btn" id="btnGeminiSend" style="background: #f59e0b; color: #000; font-weight: 700; padding:0 16px; border-radius:8px; border:none; cursor:pointer;">Send</button>
      </div>
    `;

    this.messagesContainer = this.panelEl.querySelector('#geminiMessages') as HTMLElement;
    this.inputEl = this.panelEl.querySelector('#geminiChatInput') as HTMLInputElement;
  }

  private bindEvents(): void {
    this.panelEl.querySelector('#btnGeminiClose')?.addEventListener('click', () => this.close());

    this.panelEl.querySelector('#btnAiThemeToggle')?.addEventListener('click', () => {
      this.theme = this.theme === 'dark' ? 'light' : 'dark';
      this.applyTheme();
      this.saveTheme();
    });

    this.panelEl.querySelector('#btnAiClearChat')?.addEventListener('click', () => {
      this.history = [];
      this.messagesContainer.innerHTML = `
        <div class="chat-bubble model" style="overflow-wrap:anywhere; word-break:break-word; padding:10px 14px; border-radius:12px; font-size:14px; line-height:1.55;">
          नमस्ते! आप मुझसे हिंदी या अंग्रेज़ी में कोई भी प्रश्न पूछ सकते हैं।<br/>
          <span style="opacity:0.75; font-size:12.5px;">Ask me any question in Hindi or English.</span>
        </div>
      `;
    });

    this.panelEl.querySelector('#btnGeminiSend')?.addEventListener('click', () => this.sendMessage());
    this.inputEl?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        this.sendMessage();
      }
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && store.getState().isGeminiOpen) {
        this.close();
      }
    });

    window.addEventListener('toggle-gemini', () => this.toggle());
  }

  open(): void {
    this.panelEl.classList.remove('hidden');
    store.setState({ isGeminiOpen: true });
    this.applyTheme();
    window.setTimeout(() => this.inputEl?.focus(), 60);
  }

  close(): void {
    aiRouter.cancelCurrent();
    this.panelEl.classList.add('hidden');
    store.setState({ isGeminiOpen: false });
  }

  toggle(): void {
    if (store.getState().isGeminiOpen) {
      this.close();
    } else {
      this.open();
    }
  }

  private async sendMessage(): Promise<void> {
    const text = this.inputEl.value.trim();
    if (!text || this.isProcessing) return;

    if (!keyVault.hasAnyKey()) {
      const errBubble = this.appendMessage('assistant', '');
      this.updateBubbleWithError(errBubble, {
        friendly: {
          friendlyHindi: 'कृपया सेटिंग्स में अपनी API Key दर्ज करें।',
          friendlyEnglish: 'Please configure your API Key in Settings.'
        }
      });
      return;
    }

    this.appendMessage('user', text);
    this.history.push({ role: 'user', text });
    this.inputEl.value = '';

    this.isProcessing = true;
    const sendBtn = this.panelEl.querySelector('#btnGeminiSend') as HTMLButtonElement | null;
    if (sendBtn) sendBtn.disabled = true;

    const thinkingBubble = this.appendMessage('assistant', 'सोच रहा हूँ... (Thinking...)');

    try {
      const recent = this.history.slice(-6).map((item) => ({
        role: item.role,
        content: item.text
      }));

      const messagesWithBilingualPrompt = [
        {
          role: 'system' as const,
          content:
            'You are a clear, helpful AI assistant for a teacher. Reply in Hindi or English matching the user question (or provide clear Hindi + English explanation when helpful). Keep the formatting neat and easy to read.'
        },
        ...recent
      ];

      const result = await aiRouter.run('chat', { messages: messagesWithBilingualPrompt }, { skipCache: false });
      this.updateBubbleWithResult(thinkingBubble, result);
      this.history.push({ role: 'assistant', text: result.text });
    } catch (err: any) {
      this.updateBubbleWithError(thinkingBubble, err);
    } finally {
      this.isProcessing = false;
      if (sendBtn) sendBtn.disabled = false;
    }
  }

  private appendMessage(role: 'user' | 'assistant', text: string): HTMLElement {
    const bubble = document.createElement('div');
    bubble.className = `chat-bubble ${role === 'assistant' ? 'model' : 'user'}`;
    bubble.style.cssText =
      'overflow-wrap:anywhere; word-break:break-word; padding:10px 14px; border-radius:12px; font-size:14px; line-height:1.55; max-width:92%;' +
      (role === 'user' ? ' align-self:flex-end;' : ' align-self:flex-start;');
    bubble.textContent = text;
    this.messagesContainer.appendChild(bubble);
    this.messagesContainer.scrollTop = this.messagesContainer.scrollHeight;
    return bubble;
  }

  private updateBubbleWithResult(bubble: HTMLElement, result: AIRunResult): void {
    bubble.innerHTML = this.renderMarkdown(result.text);
    this.messagesContainer.scrollTop = this.messagesContainer.scrollHeight;
  }

  private updateBubbleWithError(bubble: HTMLElement, error: any): void {
    bubble.innerHTML = '';
    const friendly: FriendlyErrorResult = error.friendly || quotaManager.formatFriendlyError(error);

    const card = document.createElement('div');
    card.style.cssText = 'display:flex; flex-direction:column; gap:6px;';

    const msgEl = document.createElement('div');
    msgEl.style.fontSize = '13px';
    msgEl.textContent = friendly.friendlyHindi || friendly.friendlyEnglish;
    card.appendChild(msgEl);

    const lowerErr = `${friendly.friendlyEnglish} ${friendly.technicalDetails || ''}`.toLowerCase();
    if (lowerErr.includes('key') || lowerErr.includes('401') || lowerErr.includes('403') || lowerErr.includes('provider')) {
      const btnSettings = document.createElement('button');
      btnSettings.className = 'header-btn';
      btnSettings.style.cssText =
        'align-self:flex-start; background:#f59e0b; color:#000; font-weight:700; padding:6px 12px; border-radius:6px; font-size:12px; border:none; cursor:pointer;';
      btnSettings.textContent = '⚙️ सेटिंग्स में API Key जांचें';
      btnSettings.onclick = () => {
        window.dispatchEvent(new CustomEvent('toggle-settings', { detail: { tab: 'tab-gemini' } }));
      };
      card.appendChild(btnSettings);
    }

    bubble.appendChild(card);
    this.messagesContainer.scrollTop = this.messagesContainer.scrollHeight;
  }

  private renderMarkdown(md: string): string {
    let html = md
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/`([^`]+)`/g, '<code style="background:rgba(128,128,128,0.18); padding:1px 5px; border-radius:4px;">$1</code>');
    html = html.replace(/\n/g, '<br/>');
    return html;
  }
}

export const geminiPanel = new GeminiPanel();
