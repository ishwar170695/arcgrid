/**
 * Warm wood & kalimba procedural Web Audio API synthesizer for ARCGRID.
 */

const MUTE_KEY = 'arcgrid_muted';
const KALIMBA_SCALE = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25, 739.99, 880.0, 987.77];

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
    gain.gain.linearRampToValueAtTime(gainVal, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playSelect() {
    // Crisp wooden tile tap
    this._tone(480, 0.045, 'sine', 0.07, 0, 580);
  }

  playRotate() {
    this._tone(520, 0.05, 'sine', 0.07, 0, 640);
  }

  playPlace() {
    // Warm wooden tock + soft ceramic click
    this._tone(220, 0.08, 'triangle', 0.15, 0, 105);
    this._tone(620, 0.03, 'sine', 0.06, 0.005, 500);
  }

  playOverloadStep(stepIndex = 0) {
    // Kalimba / marimba harmonic chime
    const freq = KALIMBA_SCALE[Math.min(stepIndex, KALIMBA_SCALE.length - 1)];
    this._tone(freq, 0.28, 'sine', 0.11, 0);
    this._tone(freq * 2, 0.16, 'sine', 0.04, 0.01);
  }

  playSuperchain() {
    // Deep warm taiko wood-drum thump + golden pentatonic arpeggio
    this._tone(115, 0.28, 'sine', 0.18, 0, 52);
    this._tone(440.0, 0.28, 'sine', 0.09, 0.03);
    this._tone(587.33, 0.28, 'sine', 0.09, 0.07);
    this._tone(739.99, 0.34, 'sine', 0.1, 0.11);
  }

  playHit() {
    // Crisp ceramic clack
    this._tone(340, 0.06, 'triangle', 0.08, 0, 180);
  }

  playEnemyDie() {
    // Warm woody release
    this._tone(380, 0.11, 'triangle', 0.09, 0, 130);
    this._tone(587.33, 0.12, 'sine', 0.05, 0.02);
  }

  playCoreDamage() {
    // Resonant hollow wood knock
    this._tone(130, 0.24, 'triangle', 0.18, 0, 62);
    this._tone(90, 0.22, 'sine', 0.12, 0.03, 48);
  }

  playUpgrade() {
    // Warm 3-note kalimba chord
    this._tone(440.0, 0.18, 'sine', 0.09, 0);
    this._tone(587.33, 0.18, 'sine', 0.09, 0.06);
    this._tone(739.99, 0.26, 'sine', 0.1, 0.12);
  }

  playGameOver() {
    // Gentle descending wood-marimba cadence
    this._tone(440.0, 0.22, 'sine', 0.1, 0, 392.0);
    this._tone(329.63, 0.24, 'sine', 0.1, 0.18, 293.66);
    this._tone(220.0, 0.38, 'triangle', 0.11, 0.36, 146.83);
  }
}
