// Procedural Web Audio: Mediterranean village breeze, synced footsteps,
// wooden door latch/creak, and warm acoustic discovery chime (iOS/Chrome unlock safe).
export class MediterraneanAudio {
  constructor() {
    this.ctx = null;
    this.ambGain = null;
    this.sfxGain = null;
    this.ambVol = 0.55;
    this.sfxVol = 0.75;
    this.started = false;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.ambGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.ambGain.gain.value = this.ambVol * 0.14;
      this.sfxGain.gain.value = this.sfxVol;
      this.ambGain.connect(this.ctx.destination);
      this.sfxGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.started) {
      this.started = true;
      this._startBreeze();
    }
  }

  setAmbVolume(v) {
    this.ambVol = v;
    if (this.ambGain && this.ctx) {
      this.ambGain.gain.setTargetAtTime(v * 0.14, this.ctx.currentTime, 0.08);
    }
  }

  setSfxVolume(v) {
    this.sfxVol = v;
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.08);
    }
  }

  setPaused(paused) {
    if (!this.ambGain || !this.ctx) return;
    const mult = paused ? 0.35 : 1.0;
    this.ambGain.gain.setTargetAtTime(this.ambVol * 0.14 * mult, this.ctx.currentTime, 0.12);
  }

  _startBreeze() {
    if (!this.ctx) return;
    const sr = this.ctx.sampleRate;
    const len = sr * 4;
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.996 * b0 + w * 0.04;
      b1 = 0.985 * b1 + b0 * 0.08;
      b2 = 0.96 * b2 + b1 * 0.15;
      const mod = 0.72 + 0.28 * Math.sin((2 * Math.PI * i) / len);
      data[i] = Math.max(-0.5, Math.min(0.5, b2 * mod * 1.3));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.connect(this.ambGain);
    src.start();
  }

  playFootstep(sprint = false) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(sprint ? 128 + Math.random() * 22 : 102 + Math.random() * 18, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.075);
    g.gain.setValueAtTime(sprint ? 0.22 : 0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  playDoor(opening = true) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    const f0 = opening ? 165 : 220;
    const f1 = opening ? 235 : 150;
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(f1, now + 0.24);
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.value = 520;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(flt);
    flt.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  playChime() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const freqs = [523.25, 659.25, 783.99, 1046.5];
    freqs.forEach((f, idx) => {
      const t = now + idx * 0.08;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.18, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.85);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.9);
    });
  }
}
