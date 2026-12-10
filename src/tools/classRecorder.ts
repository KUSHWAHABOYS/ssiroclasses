// Class Recorder: records the screen/tab + microphone to a local .webm file.
// 100% on-device (MediaRecorder). Nothing is uploaded anywhere. Free, no server.

export type RecorderState = 'idle' | 'recording';

export interface RecorderSupport {
  supported: boolean;
  reason?: string;
}

export function recorderSupport(): RecorderSupport {
  const md = (typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined) as MediaDevices | undefined;
  if (!md || typeof md.getDisplayMedia !== 'function') {
    return { supported: false, reason: 'इस डिवाइस/ब्राउज़र में स्क्रीन रिकॉर्डिंग उपलब्ध नहीं है (PC Chrome/Edge में चलेगी)।' };
  }
  if (typeof MediaRecorder === 'undefined') {
    return { supported: false, reason: 'MediaRecorder उपलब्ध नहीं है।' };
  }
  return { supported: true };
}

export function pickMimeType(): string {
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm'
  ];
  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c)) return c;
    } catch {
      /* ignore */
    }
  }
  return '';
}

export function recordingFileName(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `SmartStudio_Class_${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}.webm`;
}

export class ClassRecorder {
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private streams: MediaStream[] = [];
  private audioCtx: AudioContext | null = null;
  private startedAt = 0;
  private _state: RecorderState = 'idle';
  onStateChange: ((s: RecorderState) => void) | null = null;

  get state(): RecorderState {
    return this._state;
  }

  get elapsedSeconds(): number {
    return this._state === 'recording' ? Math.floor((Date.now() - this.startedAt) / 1000) : 0;
  }

  private setState(s: RecorderState): void {
    this._state = s;
    this.onStateChange?.(s);
  }

  /** Must be called from a user click (browser requirement). */
  async start(withMic: boolean): Promise<void> {
    if (this._state === 'recording') return;
    const support = recorderSupport();
    if (!support.supported) throw new Error(support.reason);

    const screen = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: 30 },
      audio: true // tab/system audio when the user ticks "share audio"
    });
    this.streams.push(screen);

    const tracks: MediaStreamTrack[] = [...screen.getVideoTracks()];
    const audioSources: MediaStream[] = [];
    if (screen.getAudioTracks().length) audioSources.push(new MediaStream(screen.getAudioTracks()));

    if (withMic) {
      try {
        const mic = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
          video: false
        });
        this.streams.push(mic);
        audioSources.push(mic);
      } catch {
        // continue without mic; teacher still gets screen recording
      }
    }

    if (audioSources.length) {
      const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
      this.audioCtx = new Ctx();
      const dest = this.audioCtx!.createMediaStreamDestination();
      audioSources.forEach((s) => this.audioCtx!.createMediaStreamSource(s).connect(dest));
      tracks.push(...dest.stream.getAudioTracks());
    }

    const out = new MediaStream(tracks);
    const mimeType = pickMimeType();
    this.chunks = [];
    this.recorder = new MediaRecorder(out, mimeType ? { mimeType, videoBitsPerSecond: 6_000_000 } : undefined);
    this.recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) this.chunks.push(e.data);
    };
    // If the teacher stops sharing from the browser bar, finish cleanly.
    screen.getVideoTracks()[0]?.addEventListener('ended', () => {
      if (this._state === 'recording') void this.stop().then((b) => this.onAutoStop?.(b));
    });
    this.recorder.start(1000);
    this.startedAt = Date.now();
    this.setState('recording');
  }

  onAutoStop: ((blob: Blob | null) => void) | null = null;

  /** Stops and returns the finished recording (or null if nothing was captured). */
  stop(): Promise<Blob | null> {
    return new Promise((resolve) => {
      const rec = this.recorder;
      if (!rec || this._state !== 'recording') {
        resolve(null);
        return;
      }
      rec.onstop = () => {
        const blob = this.chunks.length ? new Blob(this.chunks, { type: rec.mimeType || 'video/webm' }) : null;
        this.cleanup();
        this.setState('idle');
        resolve(blob);
      };
      try {
        rec.stop();
      } catch {
        this.cleanup();
        this.setState('idle');
        resolve(null);
      }
    });
  }

  private cleanup(): void {
    this.streams.forEach((s) => s.getTracks().forEach((t) => t.stop()));
    this.streams = [];
    try {
      void this.audioCtx?.close();
    } catch {
      /* ignore */
    }
    this.audioCtx = null;
    this.recorder = null;
    this.chunks = [];
  }
}

export function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const classRecorder = new ClassRecorder();
