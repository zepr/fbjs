export type RouteId = 'about' | 'solo' | 'local' | 'multi';

const VALID_ROUTES: readonly RouteId[] = ['about', 'solo', 'local', 'multi'];

export function parseRoute(hash: string): RouteId {
  const cleaned = hash.replace(/^#\/?/, '').toLowerCase();
  if (VALID_ROUTES.includes(cleaned as RouteId)) {
    return cleaned as RouteId;
  }
  return 'about';
}

export class ToastManager {
  private readonly container: HTMLDivElement;

  constructor(parent: HTMLElement) {
    this.container = document.createElement('div');
    this.container.className = 'toast-container';
    parent.appendChild(this.container);
  }

  show(message: string, durationMs = 3500): void {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    this.container.appendChild(toast);

    requestAnimationFrame(() => {
      toast.classList.add('visible');
    });

    window.setTimeout(() => {
      toast.classList.remove('visible');
      window.setTimeout(() => {
        toast.remove();
      }, 300);
    }, durationMs);
  }
}

export interface SoundStateController {
  isEnabled(): boolean;
  toggle(): boolean;
  onChange(listener: (enabled: boolean) => void): void;
}

export function createSoundController(): SoundStateController {
  let enabled = sessionStorage.getItem('sound') === 'true';
  const listeners = new Set<(val: boolean) => void>();

  return {
    isEnabled(): boolean {
      return enabled;
    },
    toggle(): boolean {
      enabled = !enabled;
      sessionStorage.setItem('sound', String(enabled));
      for (const listener of listeners) {
        listener(enabled);
      }
      return enabled;
    },
    onChange(listener: (val: boolean) => void): void {
      listeners.add(listener);
    },
  };
}
