import { store, DeckPage } from '../state/store';
import { layerManager } from '../core/layers';
import { slideRenderer } from '../presenter/renderer';

export interface ExtractedDeckContext {
  text: string;
  pagesUsed: number[];
  totalPages: number;
  deckName: string;
  isImageFallback: boolean;
  imageBase64?: string;
}

/**
 * Extracts clean text from a single pdf.js DeckPage
 */
async function extractTextFromPage(page: DeckPage): Promise<string> {
  if (!page) return '';
  if (page.sourceType === 'pdf' && page.renderData && typeof page.renderData.getTextContent === 'function') {
    try {
      const content = await page.renderData.getTextContent();
      const strings = (content?.items || [])
        .map((item: any) => (typeof item?.str === 'string' ? item.str : ''))
        .filter((s: string) => s.trim().length > 0);
      return strings.join(' ').replace(/\s+/g, ' ').trim();
    } catch {
      return '';
    }
  }
  return '';
}

/**
 * Fallback: captures current rendered slide (and board annotations if in board mode) as downscaled JPEG
 */
export function captureCurrentSlideJpeg(): string {
  const slideCanvas = layerManager.slideCanvas;
  const maxSide = 1024;
  let w = slideCanvas.width || 1280;
  let h = slideCanvas.height || 720;

  if (w > maxSide || h > maxSide) {
    if (w >= h) {
      h = Math.round((h * maxSide) / w);
      w = maxSide;
    } else {
      w = Math.round((w * maxSide) / h);
      h = maxSide;
    }
  }

  const offscreen = document.createElement('canvas');
  offscreen.width = w;
  offscreen.height = h;
  const ctx = offscreen.getContext('2d');
  if (ctx) {
    ctx.drawImage(slideCanvas, 0, 0, w, h);
    if (layerManager.annotationCanvas) {
      ctx.drawImage(layerManager.annotationCanvas, 0, 0, w, h);
    }
  }

  const dataUrl = offscreen.toDataURL('image/jpeg', 0.8);
  return dataUrl.replace(/^data:image\/jpeg;base64,/, '');
}

/**
 * Extracts text from current slide, random pages, or sampled whole PDF.
 * Automatically falls back to slide image if PDF is scanned / image-based.
 */
export async function extractDeckContext(
  mode: 'current' | 'random' | 'all' = 'current'
): Promise<ExtractedDeckContext | null> {
  const state = store.getState();
  const deck = state.currentDeck;

  if (!deck || !deck.pages || deck.pages.length === 0) {
    if (state.appState === 'board') {
      return {
        text: '',
        pagesUsed: [1],
        totalPages: 1,
        deckName: 'Blackboard',
        isImageFallback: true,
        imageBase64: captureCurrentSlideJpeg()
      };
    }
    return null;
  }

  const totalPages = deck.pages.length;
  const currentIdx = Math.max(0, Math.min(totalPages - 1, (state.currentPage || 1) - 1));

  let selectedIndices: number[] = [];
  if (mode === 'current') {
    selectedIndices = [currentIdx];
  } else if (mode === 'random') {
    // Pick up to 4 random unique pages (always include variety across the PDF)
    const allIndices = Array.from({ length: totalPages }, (_, i) => i);
    for (let i = allIndices.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [allIndices[i], allIndices[j]] = [allIndices[j], allIndices[i]];
    }
    selectedIndices = allIndices.slice(0, Math.min(4, totalPages)).sort((a, b) => a - b);
  } else {
    // Sample up to 8 evenly spaced pages (including current page)
    if (totalPages <= 8) {
      selectedIndices = Array.from({ length: totalPages }, (_, i) => i);
    } else {
      const step = (totalPages - 1) / 7;
      const set = new Set<number>([currentIdx]);
      for (let k = 0; k < 8; k++) {
        set.add(Math.round(k * step));
      }
      selectedIndices = Array.from(set).sort((a, b) => a - b);
    }
  }

  const parts: string[] = [];
  const pagesUsed: number[] = [];
  const maxChars = 4200;

  for (const idx of selectedIndices) {
    const page = deck.pages[idx];
    const pageText = await extractTextFromPage(page);
    if (pageText.length > 20) {
      pagesUsed.push(page.pageNumber);
      parts.push(`[Page ${page.pageNumber}]: ${pageText}`);
    }
    if (parts.join('\n').length >= maxChars) break;
  }

  const combinedText = parts.join('\n\n').slice(0, maxChars).trim();

  // If no text was extracted (e.g. scanned PDF or image deck), fall back to current slide image
  if (combinedText.length < 30) {
    return {
      text: '',
      pagesUsed: [state.currentPage || 1],
      totalPages,
      deckName: deck.name,
      isImageFallback: true,
      imageBase64: captureCurrentSlideJpeg()
    };
  }

  return {
    text: combinedText,
    pagesUsed,
    totalPages,
    deckName: deck.name,
    isImageFallback: false
  };
}

/**
 * Extracts PDF text items that fall inside a selected screen rectangle on the current slide.
 * Enables instant Text-First translation on any text-based AI model (e.g. Groq Llama 3.3 / 3.1) without needing Vision.
 */
export async function extractRegionTextFromCurrentSlide(rect: {
  x: number;
  y: number;
  width: number;
  height: number;
}): Promise<string> {
  const state = store.getState();
  const deck = state.currentDeck;
  if (!deck || !deck.pages || deck.pages.length === 0) return '';

  const currentIdx = Math.max(0, Math.min(deck.pages.length - 1, (state.currentPage || 1) - 1));
  const page = deck.pages[currentIdx];
  if (!page || page.sourceType !== 'pdf' || !page.renderData || typeof page.renderData.getTextContent !== 'function') {
    return '';
  }

  try {
    const metrics = slideRenderer.getCurrentMetrics();
    const scaleX = metrics.destWidth / (page.width || 1);
    const scaleY = metrics.destHeight / (page.height || 1);
    const pad = 18;
    const minX = rect.x - pad;
    const maxX = rect.x + rect.width + pad;
    const minY = rect.y - pad;
    const maxY = rect.y + rect.height + pad;

    const content = await page.renderData.getTextContent();
    const matched: string[] = [];

    for (const item of content?.items || []) {
      const str = typeof item?.str === 'string' ? item.str : '';
      if (!str.trim() || !Array.isArray(item.transform)) continue;

      const pdfX = item.transform[4];
      const pdfY = item.transform[5];
      const itemW = (item.width || 0) * scaleX;

      const screenX = metrics.destX + pdfX * scaleX;
      const screenY = metrics.destY + (page.height - pdfY) * scaleY;

      const overlapsX = screenX + Math.max(10, itemW) >= minX && screenX <= maxX;
      const overlapsY = screenY >= minY && screenY <= maxY;

      if (overlapsX && overlapsY) {
        matched.push(str);
      }
    }

    return matched.join(' ').replace(/\s+/g, ' ').trim();
  } catch {
    return '';
  }
}
