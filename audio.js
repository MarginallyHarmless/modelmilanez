/* Retro Arcade Web Audio Synthesizer for Face-Man */

class ArcadeAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.wakaToggle = false;
    this.sirenOsc = null;
    this.sirenGain = null;
    this.sirenInterval = null;
    this.sirenMode = null;
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(muted) {
    this.muted = muted;
    if (muted) {
      this.stopSiren();
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  playTone(freqStart, freqEnd, duration, type = 'triangle', volume = 0.14, delay = 0) {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playWaka() {
    if (this.muted) return;
    this.wakaToggle = !this.wakaToggle;
    if (this.wakaToggle) {
      this.playTone(230, 440, 0.085, 'triangle', 0.15);
    } else {
      this.playTone(440, 210, 0.085, 'triangle', 0.15);
    }
  }

  playPowerPellet() {
    if (this.muted) return;
    this.playTone(180, 620, 0.16, 'sawtooth', 0.11, 0);
    this.playTone(260, 780, 0.16, 'sawtooth', 0.11, 0.1);
  }

  playEatGhost() {
    if (this.muted) return;
    const notes = [320, 480, 640, 960, 1280];
    notes.forEach((f, i) => {
      this.playTone(f, f * 1.18, 0.07, 'square', 0.11, i * 0.045);
    });
  }

  playEatFruit() {
    if (this.muted) return;
    this.playTone(523, 659, 0.08, 'square', 0.1, 0);
    this.playTone(659, 784, 0.08, 'square', 0.1, 0.07);
    this.playTone(784, 1046, 0.14, 'square', 0.11, 0.14);
  }

  playDeath() {
    if (this.muted) return;
    this.stopSiren();
    const steps = 11;
    for (let i = 0; i < steps; i++) {
      const base = 620 - i * 44;
      this.playTone(base, base * 0.72, 0.095, 'sawtooth', 0.12, i * 0.085);
    }
    this.playTone(150, 55, 0.25, 'triangle', 0.14, steps * 0.085);
  }

  playStartJingle() {
    if (this.muted) return;
    const melody = [
      [494, 0.11], [988, 0.11], [740, 0.11], [622, 0.11],
      [988, 0.08], [740, 0.14], [622, 0.22],
      [523, 0.11], [1046, 0.11], [784, 0.11], [659, 0.11],
      [1046, 0.08], [784, 0.14], [659, 0.22],
      [494, 0.11], [988, 0.11], [740, 0.11], [622, 0.11],
      [988, 0.08], [740, 0.14], [622, 0.2],
      [622, 0.07], [659, 0.07], [698, 0.11],
      [698, 0.07], [740, 0.07], [784, 0.11],
      [784, 0.07], [831, 0.07], [880, 0.11], [988, 0.26]
    ];
    let t = 0;
    for (const [freq, dur] of melody) {
      this.playTone(freq, freq, dur * 0.88, 'square', 0.085, t);
      this.playTone(freq * 0.5, freq * 0.5, dur * 0.88, 'triangle', 0.06, t);
      t += dur;
    }
  }

  playLevelWin() {
    if (this.muted) return;
    this.stopSiren();
    const notes = [523, 659, 784, 1046, 784, 1046];
    const durs = [0.1, 0.1, 0.1, 0.18, 0.1, 0.3];
    let t = 0;
    notes.forEach((n, idx) => {
      this.playTone(n, n * 1.02, durs[idx], 'square', 0.1, t);
      t += durs[idx] + 0.02;
    });
  }

  startSiren(mode = 'normal') {
    if (this.muted) return;
    if (this.sirenMode === mode && this.sirenInterval) return;
    this.stopSiren();
    this.sirenMode = mode;

    let step = 0;
    const tick = () => {
      if (this.muted) {
        this.stopSiren();
        return;
      }
      if (mode === 'frightened') {
        const f1 = step % 2 === 0 ? 220 : 290;
        const f2 = step % 2 === 0 ? 290 : 200;
        this.playTone(f1, f2, 0.16, 'triangle', 0.055);
      } else if (mode === 'eyes') {
        this.playTone(720, 480, 0.12, 'sine', 0.055);
      } else {
        const f1 = step % 2 === 0 ? 140 : 185;
        const f2 = step % 2 === 0 ? 185 : 140;
        this.playTone(f1, f2, 0.26, 'sine', 0.035);
      }
      step++;
    };

    tick();
    const period = mode === 'frightened' ? 180 : mode === 'eyes' ? 140 : 300;
    this.sirenInterval = setInterval(tick, period);
  }

  stopSiren() {
    if (this.sirenInterval) {
      clearInterval(this.sirenInterval);
      this.sirenInterval = null;
    }
    this.sirenMode = null;
  }
}

window.ArcadeAudio = ArcadeAudio;
