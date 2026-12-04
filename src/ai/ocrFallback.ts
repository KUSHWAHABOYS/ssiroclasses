// AI Handwriting OCR with Hindi/English Auto-Correction & Local Tesseract + Text-AI Fallback
import { aiRouter } from './aiRouter';
import { keyVault } from './keyVault';

export const AUTO_CORRECT_OCR_PROMPT =
  'Read the handwritten word or short phrase in this image. Auto-correct any minor spelling mistakes or Devanagari matra/shirorekha errors so it forms valid, accurate Hindi or English word(s). Preserve the original language (Devanagari for Hindi, Latin for English). Return ONLY the final corrected text, no quotes or explanation.';

let tesseractLoadPromise: Promise<any> | null = null;
let cachedWorker: any = null;

async function getTesseractWorker(): Promise<any> {
  if (cachedWorker) return cachedWorker;

  if (!tesseractLoadPromise) {
    tesseractLoadPromise = new Promise((resolve, reject) => {
      if ((window as any).Tesseract) {
        resolve((window as any).Tesseract);
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
      script.async = true;
      script.onload = () => resolve((window as any).Tesseract);
      script.onerror = () => reject(new Error('Failed to load Tesseract OCR'));
      document.head.appendChild(script);
    });
  }

  const Tesseract = await tesseractLoadPromise;
  if (!Tesseract || typeof Tesseract.createWorker !== 'function') {
    throw new Error('Tesseract OCR unavailable');
  }

  // Load English + Hindi (Devanagari) traineddata
  cachedWorker = await Tesseract.createWorker(['eng', 'hin']);
  return cachedWorker;
}

/**
 * Runs local in-browser OCR (eng+hin) and refines/auto-corrects spelling via fast Text AI (e.g. Groq Llama 3.3).
 */
export async function runLocalOcrWithAiAutoCorrect(base64Png: string): Promise<string> {
  const worker = await getTesseractWorker();
  const dataUrl = base64Png.startsWith('data:') ? base64Png : `data:image/png;base64,${base64Png}`;

  const ocrRes = await worker.recognize(dataUrl);
  const rawText = (ocrRes?.data?.text || '').replace(/\s+/g, ' ').trim();
  if (!rawText) {
    throw new Error('हस्तलेखन स्पष्ट नहीं पढ़ा जा सका (No text detected in handwriting)');
  }

  if (!keyVault.hasAnyKey()) {
    return rawText;
  }

  try {
    const fixPrompt = `You are a Hindi & English spelling auto-corrector for a teacher's smart board.
Fix any OCR noise, broken characters, or minor spelling/matra errors in this handwritten text so it forms clean, accurate Hindi (Devanagari) or English words.
Preserve the original language and meaning. Return ONLY the corrected text, nothing else.

Raw OCR text: "${rawText}"`;

    const fixed = await aiRouter.run('text-fix', {
      messages: [{ role: 'user', content: fixPrompt }],
      temperature: 0.0,
      maxTokens: 80
    });
    return fixed.text.trim() || rawText;
  } catch {
    return rawText;
  }
}

export function isNoVisionOrModelMissingError(err: any): boolean {
  const msg = `${err?.message || ''} ${err?.friendly?.technicalDetails || ''} ${err?.rawError?.message || ''}`.toLowerCase();
  return (
    err?.code === 'no_vision' ||
    err?.code === 'model_not_found' ||
    msg.includes('विज़न-सक्षम') ||
    msg.includes('no vision') ||
    msg.includes('does not exist') ||
    msg.includes('not found') ||
    msg.includes('decommission') ||
    msg.includes('not supported')
  );
}
