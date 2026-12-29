/** Gestionnaire d'effets sonores Web Audio API (sans musique de fond). */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly pending = new Map<string, Promise<boolean>>();
  private enabled: boolean;

  constructor(enabled: boolean) {
    this.enabled = enabled;
  }

  private getContext(): AudioContext | null {
    if (this.ctx) {
      return this.ctx;
    }
    if (typeof AudioContext === 'undefined') {
      return null;
    }
    this.ctx = new AudioContext();
    return this.ctx;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  preload(src: string): Promise<boolean> {
    if (this.buffers.has(src)) {
      return Promise.resolve(true);
    }
    const existing = this.pending.get(src);
    if (existing) {
      return existing;
    }

    const promise = (async (): Promise<boolean> => {
      const ctx = this.getContext();
      if (!ctx) {
        return false;
      }
      try {
        const response = await fetch(src);
        if (!response.ok) {
          console.warn(`Impossible de charger le son [${src}] : HTTP ${response.status}`);
          return false;
        }
        const arrayBuffer = await response.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arrayBuffer);
        this.buffers.set(src, decoded);
        return true;
      } catch (err) {
        console.warn(`Impossible de décoder le son [${src}]`, err);
        return false;
      } finally {
        this.pending.delete(src);
      }
    })();

    this.pending.set(src, promise);
    return promise;
  }

  play(src: string): void {
    if (!this.enabled) {
      return;
    }
    const ctx = this.getContext();
    const buffer = this.buffers.get(src);
    if (!ctx || !buffer) {
      return;
    }
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
  }
}
