/**
 * Synthesized Web Audio ambient engine hum & soft pit chime.
 * Gentle, non-fatiguing low-pass filtered cockpit hum suitable for long study sessions.
 */
class AmbientSoundEngine {
  private ctx: AudioContext | null = null;
  private oscPrimary: OscillatorNode | null = null;
  private oscSub: OscillatorNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private gainNode: GainNode | null = null;
  private enabled = false;
  private volume = 0.25;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (enabled) {
      this.startHum();
    } else {
      this.stopHum();
    }
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.gainNode && this.ctx) {
      this.gainNode.gain.setTargetAtTime(
        this.enabled ? this.volume * 0.09 : 0,
        this.ctx.currentTime,
        0.08
      );
    }
  }

  private startHum(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.oscPrimary) return;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 210;
    filter.Q.value = 1.4;

    const gain = ctx.createGain();
    gain.gain.value = 0;

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.value = 92;

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = 46;

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc1.start();
    osc2.start();

    this.oscPrimary = osc1;
    this.oscSub = osc2;
    this.filter = filter;
    this.gainNode = gain;
  }

  public updateTelemetry(rpm: number, isRunning: boolean): void {
    if (!this.enabled || !this.ctx || !this.oscPrimary || !this.oscSub || !this.filter || !this.gainNode) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!isRunning) {
      this.gainNode.gain.setTargetAtTime(0, now, 0.15);
      return;
    }

    const norm = Math.max(0, Math.min(1, (rpm - 4000) / 8500));
    const baseFreq = 78 + norm * 88;
    this.oscPrimary.frequency.setTargetAtTime(baseFreq, now, 0.12);
    this.oscSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.12);
    this.filter.frequency.setTargetAtTime(160 + norm * 190, now, 0.12);
    this.gainNode.gain.setTargetAtTime(this.volume * 0.085, now, 0.15);
  }

  public playChime(kind: 'start' | 'finish' | 'pit'): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes =
      kind === 'start'
        ? [440, 660]
        : kind === 'pit'
          ? [523.25, 392]
          : [523.25, 659.25, 783.99];

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      g.gain.setValueAtTime(0.001, now + idx * 0.12);
      g.gain.exponentialRampToValueAtTime(
        Math.max(0.01, this.volume * 0.14),
        now + idx * 0.12 + 0.02
      );
      g.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.12 + 0.34);

      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + idx * 0.12);
      osc.stop(now + idx * 0.12 + 0.36);
    });
  }

  public stopHum(): void {
    try {
      this.oscPrimary?.stop();
      this.oscSub?.stop();
    } catch {
      // Ignore already stopped oscillators
    }
    this.oscPrimary?.disconnect();
    this.oscSub?.disconnect();
    this.filter?.disconnect();
    this.gainNode?.disconnect();
    this.oscPrimary = null;
    this.oscSub = null;
    this.filter = null;
    this.gainNode = null;
  }
}

export const soundEngine = new AmbientSoundEngine();
