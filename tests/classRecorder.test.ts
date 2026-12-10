import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ClassRecorder, recorderSupport, recordingFileName, pickMimeType } from '../src/tools/classRecorder';

class FakeTrack {
  listeners: Record<string, Array<() => void>> = {};
  stopped = false;
  addEventListener(n: string, f: () => void) { (this.listeners[n] ||= []).push(f); }
  stop() { this.stopped = true; }
}
class FakeStream {
  constructor(public v: FakeTrack[] = [], public a: FakeTrack[] = []) {}
  getTracks() { return [...this.v, ...this.a]; }
  getVideoTracks() { return this.v; }
  getAudioTracks() { return this.a; }
}
class FakeRecorder {
  static isTypeSupported = (t: string) => t.startsWith('video/webm');
  mimeType = 'video/webm';
  ondataavailable: ((e: any) => void) | null = null;
  onstop: (() => void) | null = null;
  state = 'inactive';
  constructor(public stream: any, public opts?: any) {}
  start() { this.state = 'recording'; }
  stop() {
    this.ondataavailable?.({ data: new Blob(['abc'], { type: 'video/webm' }) });
    this.state = 'inactive';
    this.onstop?.();
  }
}

describe('ClassRecorder (local screen recorder)', () => {
  let displayTrack: FakeTrack;
  beforeEach(() => {
    displayTrack = new FakeTrack();
    (globalThis as any).MediaRecorder = FakeRecorder;
    (globalThis as any).MediaStream = FakeStream;
    (globalThis as any).AudioContext = class {
      createMediaStreamDestination() { return { stream: new FakeStream([], [new FakeTrack()]) }; }
      createMediaStreamSource() { return { connect() {} }; }
      close() { return Promise.resolve(); }
    };
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getDisplayMedia: vi.fn(async () => new FakeStream([displayTrack], [])),
        getUserMedia: vi.fn(async () => new FakeStream([], [new FakeTrack()]))
      }
    });
  });

  it('reports support when APIs exist and not when they are missing', () => {
    expect(recorderSupport().supported).toBe(true);
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined });
    expect(recorderSupport().supported).toBe(false);
  });

  it('records, stops, returns a webm blob and releases every track', async () => {
    const rec = new ClassRecorder();
    await rec.start(true);
    expect(rec.state).toBe('recording');
    const blob = await rec.stop();
    expect(blob).toBeInstanceOf(Blob);
    expect(blob!.size).toBeGreaterThan(0);
    expect(rec.state).toBe('idle');
    expect(displayTrack.stopped).toBe(true);
  });

  it('still records screen when the microphone is denied', async () => {
    (navigator.mediaDevices.getUserMedia as any).mockRejectedValueOnce(new Error('denied'));
    const rec = new ClassRecorder();
    await rec.start(true);
    expect(rec.state).toBe('recording');
    await rec.stop();
  });

  it('auto-saves when the teacher stops sharing from the browser bar', async () => {
    const rec = new ClassRecorder();
    const done = new Promise<Blob | null>((res) => (rec.onAutoStop = res));
    await rec.start(false);
    displayTrack.listeners['ended'][0]();
    expect((await done)!.size).toBeGreaterThan(0);
    expect(rec.state).toBe('idle');
  });

  it('builds a safe file name and picks a webm mime', () => {
    expect(recordingFileName(new Date(2026, 11, 10, 9, 5))).toBe('SmartStudio_Class_2026-12-10_09-05.webm');
    expect(pickMimeType()).toContain('video/webm');
  });
});
