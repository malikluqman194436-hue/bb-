const SFX_FILES = {
  buttonClick: '/raw/sfx_button_click.wav',
  busTap: '/raw/sfx_bus_tap.wav',
  passengerSit: '/raw/sfx_passenger_sit.wav',
  busFull: '/raw/sfx_bus_full.wav',
  busDepart: '/raw/sfx_bus_depart.wav',
  busCollision: '/raw/sfx_bus_collision.wav',
  levelWin: '/raw/sfx_level_win.wav',
  levelApplause: '/raw/sfx_level_applause.wav',
  lockOpen: '/raw/sfx_lock_open.wav',
  levelLose: '/raw/sfx_level_lose.wav',
  helicopterFly: '/raw/sfx_helicopter_fly.wav',
} as const;

type SfxKey = keyof typeof SFX_FILES;

class SoundEffectsEngine {
  soundEnabled = true;
  vibrationEnabled = true;

  private ctx: AudioContext | null = null;
  private buffers = new Map<SfxKey, AudioBuffer>();
  private loading = new Map<SfxKey, Promise<AudioBuffer | null>>();
  private lastPassengerPlayTimeMs = 0;
  private heliSource: AudioBufferSourceNode | null = null;
  private heliGain: GainNode | null = null;
  private pendingHelicopterLoop = false;
  private unlocked = false;

  constructor() {
    if (typeof window !== 'undefined') {
      const unlockHandler = () => {
        this.unlock();
      };
      window.addEventListener('pointerdown', unlockHandler, { passive: true });
      window.addEventListener('keydown', unlockHandler, { passive: true });
    }
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    if (!this.unlocked) {
      this.unlocked = true;
      for (const key of Object.keys(SFX_FILES) as SfxKey[]) {
        void this.loadBuffer(key);
      }
    }
  }

  private async loadBuffer(key: SfxKey): Promise<AudioBuffer | null> {
    const existing = this.buffers.get(key);
    if (existing) return existing;
    const inflight = this.loading.get(key);
    if (inflight) return inflight;

    const p = (async () => {
      try {
        if (!this.ctx) return null;
        const resp = await fetch(SFX_FILES[key]);
        if (!resp.ok) return null;
        const arr = await resp.arrayBuffer();
        const decoded = await this.ctx.decodeAudioData(arr);
        this.buffers.set(key, decoded);
        if (key === 'helicopterFly' && this.pendingHelicopterLoop && this.soundEnabled && !this.heliSource) {
          this.startHelicopterSound();
        }
        return decoded;
      } catch {
        return null;
      } finally {
        this.loading.delete(key);
      }
    })();
    this.loading.set(key, p);
    return p;
  }

  private playSample(key: SfxKey, volume = 1.0, rate = 1.0): void {
    if (!this.soundEnabled) return;
    this.unlock();
    const ctx = this.ctx;
    if (!ctx) return;

    const buffer = this.buffers.get(key);
    if (!buffer) {
      void this.loadBuffer(key).then((loaded) => {
        if (loaded && this.soundEnabled) {
          this.playBuffer(loaded, volume, rate);
        }
      });
      return;
    }
    this.playBuffer(buffer, volume, rate);
  }

  private playBuffer(buffer: AudioBuffer, volume: number, rate: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    try {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = rate;
      const gain = ctx.createGain();
      gain.gain.value = volume;
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start();
    } catch {
      // Ignore audio errors
    }
  }

  playClick(): void {
    this.playSample('buttonClick', 1.0);
  }

  playPauseClick(): void {
    this.playSample('buttonClick', 1.0);
  }

  playBusTap(): void {
    this.playSample('busTap', 1.0);
  }

  playTock(): void {
    this.playSample('busTap', 0.72);
  }

  playBonk(): void {
    this.playSample('busCollision', 1.0);
    this.vibrate(55);
  }

  playTakBump(): void {
    this.playSample('busCollision', 1.0);
    this.vibrate(55);
  }

  playWhoosh(): void {
    this.playSample('busTap', 0.92);
  }

  playPop(_combo: number): void {
    if (!this.soundEnabled) return;
    const now = performance.now();
    if (now - this.lastPassengerPlayTimeMs < 100) return;
    this.lastPassengerPlayTimeMs = now;
    this.playSample('passengerSit', 0.96, 1.0);
  }

  playBusDepart(): void {
    if (!this.soundEnabled) return;
    this.vibrate(35);
    const sinceLastPop = performance.now() - this.lastPassengerPlayTimeMs;
    const gapRemaining = Math.max(0, Math.min(45, 45 - sinceLastPop));
    if (gapRemaining > 0) {
      window.setTimeout(() => {
        this.playSample('busDepart', 1.0);
      }, gapRemaining);
    } else {
      this.playSample('busDepart', 1.0);
    }
  }

  playDing(): void {
    this.playSample('busFull', 0.96);
    this.vibrate(35);
  }

  playUnlock(): void {
    this.playSample('busFull', 0.96);
    this.vibrate(40);
  }

  playLockOpen(): void {
    this.playSample('lockOpen', 0.72);
    this.vibrate(28);
  }

  playCoinRewardBurst(): void {
    if (!this.soundEnabled) return;
    this.vibrate(32);
    this.playSample('lockOpen', 0.7, 1.28);
    const rates = [1.12, 1.24, 1.36, 1.48, 1.6];
    rates.forEach((rate, idx) => {
      window.setTimeout(() => {
        if (!this.soundEnabled) return;
        this.playSample('passengerSit', 0.85, rate);
      }, 340 + idx * 80);
    });
    window.setTimeout(() => {
      if (this.soundEnabled) {
        this.playSample('busFull', 0.88, 1.18);
      }
    }, 340 + rates.length * 80);
  }

  playWin(): void {
    this.playSample('levelWin', 1.0);
    this.vibrate(70);
  }

  playApplause(): void {
    this.playSample('levelApplause', 0.92);
  }

  playLose(): void {
    this.playSample('levelLose', 0.92);
    this.vibrate(90);
  }

  startHelicopterSound(): void {
    if (!this.soundEnabled) return;
    this.unlock();
    this.pendingHelicopterLoop = true;
    const ctx = this.ctx;
    if (!ctx) return;
    const buffer = this.buffers.get('helicopterFly');
    if (!buffer) {
      void this.loadBuffer('helicopterFly');
      return;
    }
    this.stopHelicopterSound();
    try {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0.92;
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start();
      this.heliSource = src;
      this.heliGain = gain;
      this.pendingHelicopterLoop = false;
    } catch {
      // Ignore
    }
  }

  stopHelicopterSound(): void {
    this.pendingHelicopterLoop = false;
    if (this.heliSource) {
      try {
        this.heliSource.stop();
        this.heliSource.disconnect();
      } catch {
        // Ignore
      }
      this.heliSource = null;
    }
    if (this.heliGain) {
      try {
        this.heliGain.disconnect();
      } catch {
        // Ignore
      }
      this.heliGain = null;
    }
  }

  vibrate(durationMs: number): void {
    if (!this.vibrationEnabled) return;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(durationMs);
      } catch {
        // Ignore
      }
    }
  }
}

export const soundEngine = new SoundEffectsEngine();
