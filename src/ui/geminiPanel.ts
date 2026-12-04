// Clean Bilingual AI Chat Panel with PDF/Slide Reader, Random Quiz & Summary Toggles, and Dark/White Themes
import { store } from '../state/store';
import { aiRouter, AIRunResult } from '../ai/aiRouter';
import { keyVault } from '../ai/keyVault';
import { quotaManager, FriendlyErrorResult } from '../ai/quotaManager';
import { extractDeckContext } from '../ai/pdfReader';

export type AIChatTheme = 'dark' | 'light';

interface ChatHistoryItem {
  role: 'user' | 'assistant';
  text: string;
}

interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation?: string;
}

const THEME_STORAGE_KEY = 'ssiro_ai_chat_theme';

export class GeminiPanel {
  private panelEl!: HTMLElement;
  private messagesContainer!: HTMLElement;
  private inputEl!: HTMLInputElement;
  private history: ChatHistoryItem[] = [];
  private isProcessing = false;
  private theme: AIChatTheme = 'dark';
  private usePdfContext = true;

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

      <!-- Neat Teaching Toggles -->
      <div class="ai-teach-bar">
        <button class="ai-teach-btn ${this.usePdfContext ? 'active' : ''}" id="btnTogglePdfContext" title="जब ऑन हो, तो AI आपका खुला हुआ PDF/स्लाइड पढ़कर जवाब देगा">
          📄 PDF Context: ${this.usePdfContext ? 'ON' : 'OFF'}
        </button>
        <button class="ai-teach-btn" id="btnAiRandomQuiz" title="खुले हुए PDF से रैंडम 5 क्विज़ प्रश्न और उत्तर बनाएँ">
          🎲 Random 5 Quiz
        </button>
        <button class="ai-teach-btn" id="btnAiSummary" title="वर्तमान स्लाइड / PDF का सारांश (Summary)">
          📝 Summary
        </button>
        <button class="ai-teach-btn" id="btnAiKeyPoints" title="मुख्य बिंदु और परीक्षा उपयोगी प्रश्नोत्तर">
          🔑 Key Points
        </button>
      </div>

      <div class="gemini-messages" id="geminiMessages" style="flex:1; overflow-y:auto; overflow-x:hidden; padding:14px; display:flex; flex-direction:column; gap:10px;">
        <div class="chat-bubble model" style="overflow-wrap:anywhere; word-break:break-word; padding:10px 14px; border-radius:12px; font-size:14px; line-height:1.55;">
          नमस्ते! आप मुझसे हिंदी या अंग्रेज़ी में कोई भी प्रश्न पूछ सकते हैं। ऊपर के बटनों से आप अपने खुले हुए <strong>PDF से 5 Random Quiz, Summary या Key Points</strong> भी तुरंत बना सकते हैं।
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

    const pdfToggleBtn = this.panelEl.querySelector('#btnTogglePdfContext') as HTMLButtonElement | null;
    pdfToggleBtn?.addEventListener('click', () => {
      this.usePdfContext = !this.usePdfContext;
      pdfToggleBtn.classList.toggle('active', this.usePdfContext);
      pdfToggleBtn.textContent = `📄 PDF Context: ${this.usePdfContext ? 'ON' : 'OFF'}`;
    });

    this.panelEl.querySelector('#btnAiRandomQuiz')?.addEventListener('click', () => this.generateRandomQuiz());
    this.panelEl.querySelector('#btnAiSummary')?.addEventListener('click', () => this.generateTeachingAnalysis('summary'));
    this.panelEl.querySelector('#btnAiKeyPoints')?.addEventListener('click', () => this.generateTeachingAnalysis('keypoints'));

    this.panelEl.querySelector('#btnAiClearChat')?.addEventListener('click', () => {
      this.history = [];
      this.messagesContainer.innerHTML = `
        <div class="chat-bubble model" style="overflow-wrap:anywhere; word-break:break-word; padding:10px 14px; border-radius:12px; font-size:14px; line-height:1.55;">
          नमस्ते! आप मुझसे हिंदी या अंग्रेज़ी में कोई भी प्रश्न पूछ सकते हैं। ऊपर के बटनों से आप अपने खुले हुए <strong>PDF से 5 Random Quiz, Summary या Key Points</strong> भी तुरंत बना सकते हैं।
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

  private ensureKeyOrShowError(): boolean {
    if (!keyVault.hasAnyKey()) {
      const errBubble = this.appendMessage('assistant', '');
      this.updateBubbleWithError(errBubble, {
        friendly: {
          friendlyHindi: 'कृपया सेटिंग्स में अपनी API Key दर्ज करें।',
          friendlyEnglish: 'Please configure your API Key in Settings.'
        }
      });
      return false;
    }
    return true;
  }

  private async sendMessage(): Promise<void> {
    const text = this.inputEl.value.trim();
    if (!text || this.isProcessing) return;
    if (!this.ensureKeyOrShowError()) return;

    this.appendMessage('user', text);
    this.history.push({ role: 'user', text });
    this.inputEl.value = '';

    this.isProcessing = true;
    const sendBtn = this.panelEl.querySelector('#btnGeminiSend') as HTMLButtonElement | null;
    if (sendBtn) sendBtn.disabled = true;

    const thinkingBubble = this.appendMessage('assistant', 'सोच रहा हूँ... (Thinking...)');

    try {
      let pdfContextNote = '';
      let imagePayload: { imageBase64: string } | null = null;

      if (this.usePdfContext) {
        // Detect if user asks about whole PDF / quiz / pages vs current slide
        const lower = text.toLowerCase();
        const wantsWholePdf =
          lower.includes('pdf') ||
          lower.includes('quiz') ||
          lower.includes('क्विज़') ||
          lower.includes('सवाल') ||
          lower.includes('प्रश्न') ||
          lower.includes('summary') ||
          lower.includes('सारांश');

        const ctx = await extractDeckContext(wantsWholePdf ? 'all' : 'current');
        if (ctx) {
          if (ctx.isImageFallback && ctx.imageBase64) {
            imagePayload = { imageBase64: ctx.imageBase64 };
          } else if (ctx.text) {
            pdfContextNote = `\n\n[Open PDF/Slide Content (${ctx.deckName}, Pages: ${ctx.pagesUsed.join(', ')} of ${ctx.totalPages})]:\n${ctx.text}`;
          }
        }
      }

      const systemContent =
        'You are a clear, helpful AI teaching assistant. Reply in Hindi or English matching the user question (or provide clear Hindi + English explanation when helpful). If PDF/Slide content is provided, base your answer strictly on it.' +
        pdfContextNote;

      let result: AIRunResult;
      if (imagePayload) {
        result = await aiRouter.run('slide-explain', {
          image: imagePayload.imageBase64,
          mimeType: 'image/jpeg',
          prompt: `${systemContent}\n\nTeacher's Question: ${text}`
        });
      } else {
        const recent = this.history.slice(-6).map((item) => ({
          role: item.role,
          content: item.text
        }));
        result = await aiRouter.run(
          'chat',
          {
            messages: [{ role: 'system', content: systemContent }, ...recent]
          },
          { skipCache: this.usePdfContext && pdfContextNote.length > 0 }
        );
      }

      this.updateBubbleWithResult(thinkingBubble, result);
      this.history.push({ role: 'assistant', text: result.text });
    } catch (err: any) {
      this.updateBubbleWithError(thinkingBubble, err);
    } finally {
      this.isProcessing = false;
      if (sendBtn) sendBtn.disabled = false;
    }
  }

  private async generateRandomQuiz(): Promise<void> {
    if (this.isProcessing) return;
    if (!this.ensureKeyOrShowError()) return;

    const ctx = await extractDeckContext('random');
    if (!ctx) {
      this.appendMessage(
        'assistant',
        'कृपया पहले कोई PDF या स्लाइड खोलें, फिर "🎲 Random 5 Quiz" दबाएँ।'
      );
      return;
    }

    this.appendMessage('user', `🎲 Random 5 Quiz (${ctx.deckName} — Page ${ctx.pagesUsed.join(', ')})`);
    this.isProcessing = true;
    const thinkingBubble = this.appendMessage('assistant', 'PDF पढ़कर 5 प्रश्न तैयार किए जा रहे हैं...');

    const quizPrompt = `You are a master educator. Based ONLY on the following study material, generate exactly 5 high-quality multiple-choice quiz questions (MCQs) in clear Hindi (with key English terms in parentheses if helpful).

Return ONLY a valid JSON array of 5 objects with this exact schema:
[
  {
    "question": "string",
    "options": ["Option A", "Option B", "Option C", "Option D"],
    "correctIndex": 0,
    "explanation": "Brief 1-sentence Hindi explanation"
  }
]`;

    try {
      let result: AIRunResult;
      if (ctx.isImageFallback && ctx.imageBase64) {
        result = await aiRouter.run('slide-explain', {
          image: ctx.imageBase64,
          mimeType: 'image/jpeg',
          prompt: quizPrompt,
          maxTokens: 1400
        });
      } else {
        result = await aiRouter.run(
          'chat',
          {
            messages: [
              { role: 'system', content: quizPrompt },
              { role: 'user', content: `Study Material:\n${ctx.text}` }
            ],
            maxTokens: 1400,
            temperature: 0.4
          },
          { skipCache: true }
        );
      }

      const parsedQuiz = this.parseQuizJson(result.text);
      if (parsedQuiz && parsedQuiz.length > 0) {
        this.renderInteractiveQuiz(thinkingBubble, parsedQuiz, ctx.pagesUsed);
      } else {
        this.updateBubbleWithResult(thinkingBubble, result);
      }
    } catch (err: any) {
      this.updateBubbleWithError(thinkingBubble, err);
    } finally {
      this.isProcessing = false;
    }
  }

  private async generateTeachingAnalysis(type: 'summary' | 'keypoints'): Promise<void> {
    if (this.isProcessing) return;
    if (!this.ensureKeyOrShowError()) return;

    const ctx = await extractDeckContext(type === 'summary' ? 'current' : 'all');
    if (!ctx) {
      this.appendMessage('assistant', 'कृपया पहले कोई PDF या स्लाइड खोलें।');
      return;
    }

    const label = type === 'summary' ? '📝 स्लाइड/PDF सारांश (Summary)' : '🔑 मुख्य बिंदु व प्रश्नोत्तर (Key Points)';
    this.appendMessage('user', `${label} — Page ${ctx.pagesUsed.join(', ')}`);
    this.isProcessing = true;
    const thinkingBubble = this.appendMessage('assistant', 'तैयार हो रहा है...');

    const prompt =
      type === 'summary'
        ? 'Provide a crisp, structured teaching summary in clear Hindi (with important English terms in parentheses) of the following slide/PDF content.'
        : 'Extract 5–7 key exam-oriented points and 3 short important Q&As in clear Hindi (with English keywords) from the following study material.';

    try {
      let result: AIRunResult;
      if (ctx.isImageFallback && ctx.imageBase64) {
        result = await aiRouter.run('slide-explain', {
          image: ctx.imageBase64,
          mimeType: 'image/jpeg',
          prompt,
          maxTokens: 1100
        });
      } else {
        result = await aiRouter.run(
          'chat',
          {
            messages: [
              { role: 'system', content: prompt },
              { role: 'user', content: ctx.text }
            ],
            maxTokens: 1100,
            temperature: 0.3
          },
          { skipCache: true }
        );
      }
      this.updateBubbleWithResult(thinkingBubble, result);
    } catch (err: any) {
      this.updateBubbleWithError(thinkingBubble, err);
    } finally {
      this.isProcessing = false;
    }
  }

  private parseQuizJson(raw: string): QuizQuestion[] | null {
    try {
      let cleaned = raw.trim();
      if (cleaned.startsWith('```')) {
        cleaned = cleaned.replace(/^```[a-zA-Z]*\s*/, '').replace(/\s*```$/, '').trim();
      }
      const firstBracket = cleaned.indexOf('[');
      const lastBracket = cleaned.lastIndexOf(']');
      if (firstBracket !== -1 && lastBracket > firstBracket) {
        cleaned = cleaned.slice(firstBracket, lastBracket + 1);
      }
      const arr = JSON.parse(cleaned);
      if (Array.isArray(arr)) {
        return arr.filter(
          (q) => q && typeof q.question === 'string' && Array.isArray(q.options) && q.options.length >= 2
        );
      }
    } catch {}
    return null;
  }

  private renderInteractiveQuiz(bubble: HTMLElement, questions: QuizQuestion[], pagesUsed: number[]): void {
    const labels = ['A', 'B', 'C', 'D'];
    bubble.innerHTML = `
      <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:6px;">
        <strong style="font-size:13.5px;">🎯 Random Quiz (Page ${pagesUsed.join(', ')})</strong>
        <button class="header-btn btn-reveal-all-quiz" style="padding:3px 9px; font-size:11px; border-radius:6px; cursor:pointer;">👁️ सभी उत्तर देखें</button>
      </div>
    `;

    questions.forEach((q, idx) => {
      const qDiv = document.createElement('div');
      qDiv.className = 'ai-quiz-item';

      const qTitle = document.createElement('div');
      qTitle.style.cssText = 'font-weight:700; font-size:13.5px; margin-bottom:6px;';
      qTitle.textContent = `${idx + 1}. ${q.question}`;
      qDiv.appendChild(qTitle);

      const optEls: HTMLElement[] = [];
      q.options.forEach((opt, oIdx) => {
        const optEl = document.createElement('div');
        optEl.className = 'ai-quiz-opt';
        optEl.textContent = `${labels[oIdx] || oIdx + 1}) ${opt}`;
        qDiv.appendChild(optEl);
        optEls.push(optEl);
      });

      const ansBox = document.createElement('div');
      ansBox.style.cssText = 'display:none; margin-top:6px; font-size:12px; color:#22c55e; font-weight:600;';
      ansBox.textContent = `✓ सही उत्तर: ${labels[q.correctIndex] || 'A'}${q.explanation ? ` — ${q.explanation}` : ''}`;
      qDiv.appendChild(ansBox);

      const toggleBtn = document.createElement('button');
      toggleBtn.className = 'header-btn btn-reveal-one';
      toggleBtn.style.cssText = 'margin-top:6px; padding:3px 8px; font-size:11px; border-radius:5px; cursor:pointer;';
      toggleBtn.textContent = '👁️ उत्तर देखें';
      toggleBtn.onclick = () => {
        const shown = ansBox.style.display !== 'none';
        ansBox.style.display = shown ? 'none' : 'block';
        optEls.forEach((el, i) => el.classList.toggle('is-correct', !shown && i === q.correctIndex));
        toggleBtn.textContent = shown ? '👁️ उत्तर देखें' : '🙈 छिपाएँ';
      };
      qDiv.appendChild(toggleBtn);

      bubble.appendChild(qDiv);
    });

    const revealAllBtn = bubble.querySelector('.btn-reveal-all-quiz') as HTMLButtonElement | null;
    let allShown = false;
    revealAllBtn?.addEventListener('click', () => {
      allShown = !allShown;
      bubble.querySelectorAll<HTMLButtonElement>('.btn-reveal-one').forEach((b) => {
        const isCurrentlyHidden = b.textContent?.includes('देखें');
        if (allShown && isCurrentlyHidden) b.click();
        if (!allShown && !isCurrentlyHidden) b.click();
      });
      revealAllBtn.textContent = allShown ? '🙈 सभी छिपाएँ' : '👁️ सभी उत्तर देखें';
    });

    this.messagesContainer.scrollTop = this.messagesContainer.scrollHeight;
  }

  private appendMessage(role: 'user' | 'assistant', text: string): HTMLElement {
    const bubble = document.createElement('div');
    bubble.className = `chat-bubble ${role === 'assistant' ? 'model' : 'user'}`;
    bubble.style.cssText =
      'overflow-wrap:anywhere; word-break:break-word; padding:10px 14px; border-radius:12px; font-size:14px; line-height:1.55; max-width:94%;' +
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
