/**
 * Procedural Web Audio API synthesizer for ARCGRID.
 */

const MUTE_KEY = 'arcgrid_muted';
const PENTATONIC = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0];

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    try {
      this.muted = typeof localStorage !== 'undefined' && localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      this.muted = false;
    }
  }

  unlock() {
    if (this.muted) return;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
      }
    } catch {
      // ignore storage errors
    }
    if (!this.muted) this.unlock();
    return this.muted;
  }

  _tone(freq, duration, type = 'sine', gainVal = 0.12, delay = 0, slideTo = null) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainVal, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playSelect() {
    this._tone(520, 0.06, 'triangle', 0.07, 0, 640);
  }

  playRotate() {
    this._tone(420, 0.07, 'sine', 0.08, 0, 560);
  }

  playPlace() {
    this._tone(160, 0.09, 'triangle', 0.14, 0, 95);
    this._tone(340, 0.05, 'sine', 0.06, 0.01, 440);
  }

  playOverloadStep(stepIndex = 0) {
    const freq = PENTATONIC[Math.min(stepIndex, PENTATONIC.length - 1)];
    this._tone(freq, 0.22, 'sawtooth', 0.08, 0, freq * 1.04);
    this._tone(freq * 2, 0.18, 'triangle', 0.07, 0.02);
  }

  playSuperchain() {
    this._tone(110, 0.35, 'sawtooth', 0.15, 0, 55);
    this._tone(523.25, 0.32, 'triangle', 0.09, 0.04);
    this._tone(659.25, 0.32, 'triangle', 0.09, 0.08);
    this._tone(783.99, 0.38, 'sine', 0.11, 0.12);
  }

  playHit() {
    this._tone(210, 0.08, 'square', 0.06, 0, 110);
  }

  playEnemyDie() {
    this._tone(300, 0.12, 'sawtooth', 0.08, 0, 80);
  }

  playCoreDamage() {
    this._tone(140, 0.28, 'sawtooth', 0.18, 0, 50);
    this._tone(95, 0.28, 'square', 0.12, 0.04, 45);
  }

  playUpgrade() {
    this._tone(440, 0.12, 'triangle', 0.09, 0);
    this._tone(554.37, 0.12, 'triangle', 0.09, 0.07);
    this._tone(659.25, 0.2, 'sine', 0.11, 0.14);
  }

  playGameOver() {
    this._tone(329.63, 0.2, 'sawtooth', 0.1, 0, 293.66);
    this._tone(261.63, 0.22, 'sawtooth', 0.1, 0.18, 220);
    this._tone(174.61, 0.4, 'sawtooth', 0.12, 0.36, 110);
  }
}
