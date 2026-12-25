/**
 * Dual Audio, Voice (Web Speech API), Background Service Worker Notification,
 * and Screen Wake Lock controller for Road Buddy.
 */

class AlertEngine {
  private audioCtx: AudioContext | null = null;
  private sirenInterval: number | null = null;
  private sirenHigh = false;
  private lastVoiceByKey: Record<string, number> = {};
  private lastNotificationByKey: Record<string, number> = {};
  private wakeLockSentinel: WakeLockSentinel | null = null;

  private ensureAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      if (!this.audioCtx) {
        this.audioCtx = new Ctx();
      }
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume();
      }
      return this.audioCtx;
    } catch {
      return null;
    }
  }

  /** Call inside any user click/gesture to unlock audio & speech playback. */
  public unlock(): void {
    this.ensureAudioContext();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.getVoices();
      } catch {
        // Ignore browser restriction errors
      }
    }
  }

  public startEmergencySiren(): void {
    this.stopEmergencySiren();
    const ctx = this.ensureAudioContext();
    if (!ctx) return;

    const pulseTone = () => {
      try {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        const freq = this.sirenHigh ? 920 : 620;
        this.sirenHigh = !this.sirenHigh;
        osc.frequency.setValueAtTime(freq, ctx.currentTime);
        gain.gain.setValueAtTime(0.0001, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.11, ctx.currentTime + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.42);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.45);
      } catch {
        // Ignore autoplay rejections
      }
    };

    pulseTone();
    this.sirenInterval = window.setInterval(pulseTone, 520);
  }

  public stopEmergencySiren(): void {
    if (this.sirenInterval !== null) {
      window.clearInterval(this.sirenInterval);
      this.sirenInterval = null;
    }
  }

  public playChime(tone: 'warning' | 'danger' | 'info' = 'warning'): void {
    const ctx = this.ensureAudioContext();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = tone === 'danger' ? 'triangle' : 'sine';
      const baseFreq = tone === 'danger' ? 740 : tone === 'warning' ? 587 : 440;
      osc.frequency.setValueAtTime(baseFreq, ctx.currentTime);
      osc.frequency.setValueAtTime(baseFreq * 1.25, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.34);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.36);
    } catch {
      // Ignore audio errors
    }
  }

  /**
   * Speak a voice warning using Web Speech API with cooldown throttling.
   * Urgent alerts cancel lower-priority queued utterances.
   */
  public speakWarning(
    key: string,
    text: string,
    opts: { enabled: boolean; cooldownMs?: number; urgent?: boolean }
  ): boolean {
    if (!opts.enabled) return false;
    const now = Date.now();
    const cooldown = opts.cooldownMs ?? 12_000;
    const prev = this.lastVoiceByKey[key] ?? 0;
    if (now - prev < cooldown) return false;
    this.lastVoiceByKey[key] = now;

    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      this.playChime(opts.urgent ? 'danger' : 'warning');
      return false;
    }

    try {
      if (opts.urgent) {
        window.speechSynthesis.cancel();
      }
      const utter = new SpeechSynthesisUtterance(text);
      utter.rate = opts.urgent ? 1.08 : 1.0;
      utter.pitch = opts.urgent ? 1.05 : 1.0;
      utter.volume = 1.0;
      utter.lang = 'en-US';
      this.playChime(opts.urgent ? 'danger' : 'warning');
      window.speechSynthesis.speak(utter);
      return true;
    } catch {
      return false;
    }
  }

  public stopVoice(): void {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cancellation errors
      }
    }
  }

  public async requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    try {
      return await Notification.requestPermission();
    } catch {
      return Notification.permission;
    }
  }

  /**
   * Sends a native OS / Service Worker notification (ideal for background tabs).
   */
  public async sendBackgroundNotification(
    key: string,
    title: string,
    body: string,
    opts: { cooldownMs?: number; tag?: string; requireInteraction?: boolean; forceEvenVisible?: boolean } = {}
  ): Promise<boolean> {
    if (typeof window === 'undefined' || !('Notification' in window)) return false;
    if (Notification.permission !== 'granted') return false;

    const now = Date.now();
    const cooldown = opts.cooldownMs ?? 15_000;
    const prev = this.lastNotificationByKey[key] ?? 0;
    if (now - prev < cooldown) return false;

    if (!opts.forceEvenVisible && document.visibilityState === 'visible') {
      // Allow foreground UI banners to handle visible state without duplicate OS popups
      return false;
    }

    this.lastNotificationByKey[key] = now;

    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg && 'showNotification' in reg) {
          await reg.showNotification(title, {
            body,
            icon: '/pwa-192x192.png',
            badge: '/pwa-192x192.png',
            tag: opts.tag ?? key,
            requireInteraction: Boolean(opts.requireInteraction),
          });
          return true;
        }
      }
      new Notification(title, {
        body,
        icon: '/pwa-192x192.png',
        tag: opts.tag ?? key,
      });
      return true;
    } catch {
      return false;
    }
  }

  public async setWakeLock(active: boolean): Promise<boolean> {
    if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return false;
    try {
      if (active) {
        if (!this.wakeLockSentinel) {
          this.wakeLockSentinel = await navigator.wakeLock.request('screen');
          this.wakeLockSentinel.addEventListener('release', () => {
            this.wakeLockSentinel = null;
          });
        }
        return true;
      } else {
        if (this.wakeLockSentinel) {
          await this.wakeLockSentinel.release();
          this.wakeLockSentinel = null;
        }
        return false;
      }
    } catch {
      return false;
    }
  }

  public isWakeLockActive(): boolean {
    return this.wakeLockSentinel !== null;
  }
}

export const alertEngine = new AlertEngine();
