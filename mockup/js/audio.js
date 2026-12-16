'use strict';
// Synthesised sound: no files, just WebAudio voices. Starts on the first key, click or tap.
G.audio = {
  ctx: null, out: null, noise: null, last: {}, on: true,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.out = this.ctx.createGain(); this.out.gain.value = 0.55;
      const comp = this.ctx.createDynamicsCompressor();
      this.out.connect(comp); comp.connect(this.ctx.destination);
      const n = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate), d = n.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.noise = n;
      this.ambience();
    } catch (e) { this.ctx = null; }
  },
  env(g, t, a, peak, dec) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); },
  tone(type, f0, f1, dur, vol, delay = 0) {
    const c = this.ctx, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    this.env(g, t, 0.004, vol, dur); o.connect(g); g.connect(this.out); o.start(t); o.stop(t + dur + 0.05);
  },
  hiss(kind, f0, f1, dur, vol, q = 1, delay = 0) {
    const c = this.ctx, t = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = kind; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    this.env(g, t, 0.006, vol, dur); s.connect(f); f.connect(g); g.connect(this.out);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  },
  ambience() {
    const c = this.ctx, g = c.createGain(); g.gain.value = 0.05; g.connect(this.out);
    for (const f of [55, 82.4, 110.3]) { const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f; const og = c.createGain(); og.gain.value = f > 100 ? 0.25 : 0.6; o.connect(og); og.connect(g); o.start(); }
    const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380;
    const ng = c.createGain(); ng.gain.value = 0.5; s.connect(f); f.connect(ng); ng.connect(g); s.start();
    const lfo = c.createOscillator(); lfo.frequency.value = 0.07; const lg = c.createGain(); lg.gain.value = 160; lfo.connect(lg); lg.connect(f.frequency); lfo.start();
  },
  play(name, k = 1) {
    if (!this.ctx || !this.on) return;
    const now = this.ctx.currentTime;
    if (this.last[name] && now - this.last[name] < 0.025) return;
    this.last[name] = now;
    const v = k;
    switch (name) {
      case 'swing': this.hiss('bandpass', 900, 3800, 0.11, 0.22 * v, 1.2); break;
      case 'swing2': this.hiss('bandpass', 3400, 800, 0.12, 0.22 * v, 1.2); break;
      case 'swing3': this.hiss('bandpass', 600, 2600, 0.2, 0.32 * v, 0.9); this.tone('sine', 180, 90, 0.18, 0.08 * v); break;
      case 'hit': this.tone('sine', 150, 48, 0.14, 0.55 * v); this.hiss('highpass', 3000, 1200, 0.05, 0.3 * v); this.tone('square', 90, 40, 0.06, 0.06 * v); break;
      case 'crit': this.tone('sine', 170, 40, 0.2, 0.6); this.hiss('highpass', 4000, 1500, 0.08, 0.35); this.tone('triangle', 1400, 900, 0.12, 0.12); break;
      case 'kill': this.hiss('lowpass', 2200, 200, 0.35, 0.4); this.tone('sine', 110, 30, 0.35, 0.5); this.tone('triangle', 620, 1500, 0.2, 0.06, 0.03); break;
      case 'jump': this.hiss('bandpass', 500, 1200, 0.07, 0.08, 0.8); break;
      case 'djump': this.hiss('bandpass', 700, 2200, 0.12, 0.12, 0.8); this.tone('sine', 420, 640, 0.08, 0.04); break;
      case 'land': this.hiss('lowpass', 700, 120, 0.09, 0.22 * v); break;
      case 'dodge': this.hiss('bandpass', 2400, 400, 0.22, 0.2, 0.7); break;
      case 'hurt': this.tone('sawtooth', 220, 70, 0.22, 0.18); this.hiss('lowpass', 1800, 300, 0.2, 0.35); break;
      case 'tell': this.tone('triangle', 1250, 1250, 0.07, 0.09); this.tone('triangle', 1870, 1870, 0.05, 0.04, 0.01); break;
      case 'mobswing': this.hiss('bandpass', 400, 1600, 0.16, 0.2, 0.8); break;
      case 'slam': this.tone('sine', 80, 28, 0.45, 0.8); this.hiss('lowpass', 900, 80, 0.5, 0.5); break;
      case 'bow': this.tone('triangle', 300, 900, 0.08, 0.08); this.hiss('highpass', 2500, 5000, 0.1, 0.12); break;
      case 'thunk': this.tone('square', 220, 90, 0.05, 0.06); break;
      case 'pound': this.tone('sine', 120, 30, 0.3, 0.7); this.hiss('lowpass', 1500, 100, 0.3, 0.45); break;
      case 'breach': this.tone('square', 660, 220, 0.25, 0.12); this.hiss('highpass', 3000, 900, 0.25, 0.3); break;
      case 'flask': for (let i = 0; i < 5; i++) this.tone('sine', 500 + i * 140, 900 + i * 140, 0.06, 0.06, i * 0.09); break;
      case 'way': [523, 659, 784, 1046].forEach((f, i) => this.tone('sine', f, f, 0.9, 0.08, i * 0.08)); break;
      case 'door': [392, 494, 587, 784, 988].forEach((f, i) => this.tone('triangle', f, f * 1.002, 1.2, 0.06, i * 0.1)); break;
      case 'step': this.hiss('lowpass', 500, 200, 0.03, 0.05); break;
      case 'splash': this.hiss('bandpass', 1400, 300, 0.25, 0.25, 0.6); break;
    }
  },
};
