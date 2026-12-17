'use strict';
// Keyboard, gamepad and touch, merged into one held state plus timestamped presses (for buffering).
G.input = {
  held: { left: 0, right: 0, up: 0, down: 0, jump: 0, attack: 0, dodge: 0 },
  press: { jump: -9, attack: -9, dodge: -9, flask: -9 },
  keys: new Set(), touch: {}, pad: {}, padPrev: {}, device: 'keyboard',
  map: {
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
    Space: 'jump', KeyK: 'jump', KeyZ: 'jump', KeyJ: 'attack', KeyX: 'attack', ShiftLeft: 'dodge', ShiftRight: 'dodge', KeyL: 'dodge', KeyC: 'dodge',
    KeyE: 'flask', KeyQ: 'flask',
  },
  init(el) {
    addEventListener('keydown', e => {
      if (e.target && /input|textarea|select/i.test(e.target.tagName)) return;
      const a = this.map[e.code];
      if (a || e.code === 'Space' || (e.code === 'Tab' && !(e.target && e.target.closest && e.target.closest('#tune')))) e.preventDefault();
      G.audio.init();
      this.device = 'keyboard';
      if (e.repeat) return;
      if (a) { this.keys.add(a); if (a in this.press) this.press[a] = G.t; }
      if (G.onKey) G.onKey(e.code);
    });
    addEventListener('keyup', e => { const a = this.map[e.code]; if (a) this.keys.delete(a); });
    addEventListener('blur', () => this.keys.clear());
    el.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button === 0 && G.started) { this.press.attack = G.t; } G.audio.init(); });
  },
  bindTouch(btn, action) {
    const down = e => { e.preventDefault(); btn.setPointerCapture?.(e.pointerId); this.touch[action] = 1; if (action in this.press) this.press[action] = G.t; btn.classList.add('on'); this.device = 'touch'; G.audio.init(); };
    const up = e => { e.preventDefault(); this.touch[action] = 0; btn.classList.remove('on'); };
    btn.addEventListener('pointerdown', down); btn.addEventListener('pointerup', up); btn.addEventListener('pointercancel', up); btn.addEventListener('lostpointercapture', up);
  },
  poll() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const p = pads && Array.from(pads).find(x => x && x.connected);
    const now = {};
    if (p) {
      const b = i => (p.buttons[i] && p.buttons[i].pressed ? 1 : 0), ax = p.axes[0] || 0, ay = p.axes[1] || 0;
      now.left = b(14) || ax < -0.35 ? 1 : 0; now.right = b(15) || ax > 0.35 ? 1 : 0;
      now.up = b(12) || ay < -0.55 ? 1 : 0; now.down = b(13) || ay > 0.55 ? 1 : 0;
      now.jump = b(0); now.attack = b(2); now.dodge = b(1) || b(5) || b(7); now.flask = b(3);
      now.map = b(8);
      if (now.map && !this.padPrev.map && G.onKey) G.onKey('Tab');
      for (const k of ['jump', 'attack', 'dodge', 'flask']) if (now[k] && !this.padPrev[k]) { this.press[k] = G.t; this.device = 'pad'; G.audio.init(); }
      if (Object.values(now).some(v => v)) this.device = 'pad';
    }
    this.padPrev = now;
    for (const k in this.held) this.held[k] = this.keys.has(k) || now[k] || this.touch[k] ? 1 : 0;
  },
  // Gamepad rumble (where the browser supports it): strength 0-1 for `dur` seconds.
  rumble(strength, dur) {
    try {
      const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()) : [];
      const a = (pads.find(x => x && x.connected) || {}).vibrationActuator;
      if (a && a.playEffect) a.playEffect('dual-rumble', { duration: Math.round(dur * 1000), strongMagnitude: strength, weakMagnitude: Math.min(1, strength * 0.7) });
    } catch (e) { /* no rumble */ }
  },
  // A press within `win` seconds; consumes it.
  take(k, win) { if (G.t - this.press[k] <= win) { this.press[k] = -9; return true; } return false; },
  peek(k, win) { return G.t - this.press[k] <= win; },
};
