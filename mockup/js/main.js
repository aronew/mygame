'use strict';
// Boot, main loop (fixed 60 Hz logic, hitstop and slow motion in real time), page controls.
(() => {
  const cv = document.getElementById('game'), stage = document.getElementById('stage');
  const TUNE = [
    ['runSpeed', 'Run speed', 5, 16, 0.1, 'cells/s'], ['runRamp', 'Run ramp', 0.05, 1, 0.01, ''],
    ['jump', 'Jump impulse', 0.1, 0.3, 0.005, ''], ['jumpHold', 'Jump hold', 0, 0.06, 0.001, ''],
    ['doubleJump', 'Double jump', 0.15, 0.5, 0.005, ''], ['fall', 'Fall speed', 8, 40, 0.5, 'cells/s'],
    ['coyote', 'Coyote time', 0, 0.3, 0.01, 's'], ['jumpBuffer', 'Jump buffer', 0, 0.3, 0.01, 's'],
    ['dodgeTime', 'Roll time', 0.2, 0.8, 0.01, 's'], ['dodgeDist', 'Roll distance', 2, 12, 0.1, 'cells'],
    ['dodgeCooldown', 'Roll cooldown', 0, 1, 0.01, 's'], ['attackSpeed', 'Attack speed', 0.5, 2, 0.05, '×'],
    ['hitstop', 'Whole-screen hitstop', 0, 3, 0.1, '×'], ['shake', 'Screen shake', 0, 3, 0.1, '×'],
    ['enemyDamage', 'Enemy damage', 0, 3, 0.1, '×'], ['enemyAggro', 'Enemy sight', 0.3, 2, 0.05, '×'],
    ['apexHang', 'Apex hang', 0.2, 1, 0.05, '× gravity'], ['fastFall', 'Fast fall', 1, 3, 0.05, '× gravity'],
    ['lunge', 'Attack step-in', 0, 2, 0.05, '×'], ['hitKnock', 'Enemy knockback', 0, 3, 0.05, '×'],
    ['ladderSpeed', 'Ladder speed', 2, 14, 0.5, 'cells/s'], ['view', 'Camera width', 24, 40, 1, 'cells'],
  ];

  const fit = () => {
    const full = document.fullscreenElement === stage;
    const availW = full ? innerWidth : stage.parentElement.clientWidth;
    const availH = full ? innerHeight : Math.max(240, innerHeight - (innerWidth < 700 ? 150 : 210));
    const s = Math.min(availW / G.W, availH / G.H);
    const cw = Math.round(G.W * s), ch = Math.round(G.H * s);
    cv.style.width = cw + 'px'; cv.style.height = ch + 'px';
    // Backing store at device resolution (capped), so the present step controls the upscale.
    const dpr = Math.min(window.devicePixelRatio || 1, 2, 3840 / cw);
    cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr);
  };
  // Art looks: 'painted' (code-painted Salt Cellars) or 'tiles' (the Gemini sewer tileset).
  const bdCache = {};
  const backdrop = () => { const k = G.look + ':' + G.W; return bdCache[k] || (bdCache[k] = G.buildBackdrop(G.lv)); };
  // The URL hash holds the look and the level: #sewer, #hall, #seed=123, combined with '&'.
  const hashParts = () => location.hash.slice(1).split('&').filter(Boolean);
  const writeHash = () => {
    const parts = [];
    if (G.look === 'tiles') parts.push('sewer');
    if (G.levelSpec) parts.push(G.levelSpec.kind === 'hall' ? 'hall' : 'seed=' + G.levelSpec.seed);
    try { history.replaceState(null, '', parts.length ? '#' + parts.join('&') : location.pathname + location.search); } catch (e) { /* not allowed here */ }
  };
  // Levels: 'gen' (stitched from room templates by the level kit's generator) or 'hall' (the hand-built test hall).
  const newSeed = () => 1 + Math.floor(Math.random() * 999999);
  const pickLevel = data => {
    const parts = hashParts();
    if (parts.includes('hall')) return { kind: 'hall' };
    const sp = parts.find(p => p.startsWith('seed='));
    if (sp && +sp.slice(5) > 0) return { kind: 'gen', seed: Math.floor(+sp.slice(5)) };
    if (data && data.level && (data.level.kind === 'hall' || data.level.seed > 0)) return data.level;
    try { const v = JSON.parse(localStorage.getItem('saltcellars.level')); if (v && (v.kind === 'hall' || v.seed > 0)) return v; } catch (e) { /* none saved */ }
    return { kind: 'gen', seed: newSeed() };
  };
  const loadLevel = spec => {
    let lv = null;
    if (spec.kind === 'gen') {
      try { lv = G.buildGenLevel(spec.seed); } catch (err) { console.warn('level generator failed: ' + err.message); }
      if (lv) spec = { kind: 'gen', seed: lv.seed };
    }
    if (!lv) { lv = G.buildLevel(); spec = { kind: 'hall' }; }
    G.lv = lv; G.levelSpec = spec;
    G.worlds = { painted: G.paintWorld(lv) };
    for (const k in bdCache) delete bdCache[k];
    G.R.map = null;
    try { localStorage.setItem('saltcellars.level', JSON.stringify(spec)); } catch (e) { /* storage may be off */ }
    const b = document.getElementById('b-level'); if (b) b.textContent = spec.kind === 'hall' ? 'Level: test hall' : 'Level: generated #' + spec.seed;
  };
  const pickLook = data => {
    if (hashParts().includes('sewer')) return 'tiles';
    if (data && (data.look === 'tiles' || data.look === 'painted')) return data.look;
    try { return localStorage.getItem('saltcellars.look') === 'tiles' ? 'tiles' : 'painted'; } catch (e) { return 'painted'; }
  };
  const applyLook = look => {
    if (look === 'tiles' && !G.TILESET.terrain) look = 'painted';
    if (look === 'tiles' && !G.worlds.tiles) {
      try { G.worlds.tiles = G.tileWorld(G.lv, G.worlds.painted); } catch (err) { console.warn('tileset look unavailable: ' + err.message); look = 'painted'; }
    }
    G.look = look; G.biome = look === 'tiles' ? G.BIOMES.sewer : G.BIOMES.salt; G.world = G.worlds[look];
    G.backdrop = backdrop(); G.R.init(cv);
    const b = document.getElementById('b-look'); if (b) b.textContent = look === 'tiles' ? 'Art: your tileset' : 'Art: painted';
    try { localStorage.setItem('saltcellars.look', look); } catch (e) { /* storage may be off */ }
    writeHash();
  };
  const toggleLook = () => applyLook(G.look === 'tiles' ? 'painted' : 'tiles');
  // Switching level rebuilds both worlds and the backdrop; it takes a moment, so say so first.
  let switching = false;
  const switchLevel = spec => {
    if (switching) return;
    switching = true;
    const note = document.createElement('div'); note.id = 'loading'; note.textContent = spec.kind === 'hall' ? 'building the test hall…' : 'stitching a new level…';
    stage.appendChild(note);
    requestAnimationFrame(() => setTimeout(() => {
      const t0 = performance.now();
      loadLevel(spec); applyLook(G.look); G.game.init();
      G.bootMs = Math.round(performance.now() - t0);
      note.remove(); switching = false; G.started = true; document.getElementById('start').classList.add('gone'); cv.focus();
    }, 30));
  };
  const newLevel = () => switchLevel({ kind: 'gen', seed: newSeed() });
  const toggleLevel = () => switchLevel(G.levelSpec.kind === 'hall' ? { kind: 'gen', seed: newSeed() } : { kind: 'hall' });
  const toggleMap = () => {
    if (G.lv.rooms) G.game.mapOpen = !G.game.mapOpen;
    else G.game.banner = { text: 'No map in the test hall', sub: 'the map is for generated levels: press N', t: 0 };
  };
  // Rebuild what depends on the view size after the camera width changes.
  let viewT = 0;
  const rebuildView = () => {
    clearTimeout(viewT);
    viewT = setTimeout(() => {
      if (G.W === Math.round(G.tune.view) * G.CELL) return;
      G.setView(G.tune.view); G.backdrop = backdrop(); G.R.init(cv); G.game.snapCam(); fit();
    }, 120);
  };

  const buildTune = () => {
    const list = document.getElementById('tune-list');
    list.innerHTML = TUNE.map(([k, label, min, max, step, unit]) =>
      `<label class="row"><span>${label}</span><input type="range" id="t-${k}" min="${min}" max="${max}" step="${step}" value="${G.tune[k]}"><output id="o-${k}"></output></label>`).join('');
    const show = () => { for (const [k, , , , step, unit] of TUNE) document.getElementById('o-' + k).textContent = (+G.tune[k]).toFixed(step < 0.01 ? 3 : step < 0.1 ? 2 : 1) + (unit ? ' ' + unit : ''); };
    for (const [k] of TUNE) document.getElementById('t-' + k).addEventListener('input', e => { G.tune[k] = +e.target.value; G.saveTune(); show(); if (k === 'view') rebuildView(); });
    show();
    document.getElementById('tune-reset').onclick = () => { Object.assign(G.tune, G.TUNE_DEFAULT); G.saveTune(); for (const [k] of TUNE) document.getElementById('t-' + k).value = G.tune[k]; show(); rebuildView(); };
    document.getElementById('tune-copy').onclick = async e => {
      try { await navigator.clipboard.writeText(JSON.stringify(G.tune, null, 2)); e.target.textContent = 'Copied'; } catch (err) { e.target.textContent = 'Copy blocked'; }
      setTimeout(() => (e.target.textContent = 'Copy values'), 1500);
    };
  };
  const toggleTune = () => document.getElementById('tune').classList.toggle('open');

  const begin = () => {
    if (G.started) return;
    G.started = true; G.audio.init();
    document.getElementById('start').classList.add('gone');
    cv.focus();
  };
  const restart = () => { G.game.init(); G.started = true; document.getElementById('start').classList.add('gone'); };

  G.onKey = code => {
    if (!G.started) { begin(); return; }
    if (code === 'KeyR') restart();
    else if (code === 'KeyT' || code === 'Backquote') toggleTune();
    else if (code === 'KeyG') toggleLook();
    else if (code === 'KeyN') newLevel();
    else if (code === 'KeyH') toggleLevel();
    else if (code === 'Tab') toggleMap();
    else if (code === 'Escape' && G.game.mapOpen) G.game.mapOpen = false;
    else if (code === 'KeyP' || code === 'Escape') G.game.paused = !G.game.paused;
    else if (code === 'KeyM') { G.audio.on = !G.audio.on; document.getElementById('b-sound').textContent = G.audio.on ? 'Sound on' : 'Sound off'; }
  };

  const start = data => {
    const msg = document.getElementById('loading');
    requestAnimationFrame(() => setTimeout(() => {
      const t0 = performance.now();
      loadLevel(pickLevel(data));
      applyLook(pickLook(data));
      G.game.init();
      const same = data && data.level && data.level.kind === G.levelSpec.kind && data.level.seed === G.levelSpec.seed;
      if (same && data.hero && typeof data.hero.x === 'number') {
        G.game.hero.spawn(data.hero.x, data.hero.y);
        if (Array.isArray(data.lit)) data.lit.forEach((l, i) => { if (G.game.waystones[i]) G.game.waystones[i].lit = !!l; });
        G.game.snapCam();
      }
      G.bootMs = Math.round(performance.now() - t0);
      G.input.init(stage);
      for (const btn of document.querySelectorAll('[data-act]')) G.input.bindTouch(btn, btn.dataset.act);
      buildTune();
      msg.remove();
      document.getElementById('start').classList.remove('gone');
      stage.addEventListener('pointerdown', () => begin());
      document.getElementById('b-restart').onclick = restart;
      document.getElementById('b-tune').onclick = toggleTune;
      document.getElementById('b-look').onclick = toggleLook;
      document.getElementById('b-level').onclick = toggleLevel;
      document.getElementById('b-new').onclick = newLevel;
      document.getElementById('b-map').onclick = toggleMap;
      document.getElementById('tune-close').onclick = toggleTune;
      document.getElementById('b-sound').onclick = () => G.onKey('KeyM');
      document.getElementById('b-full').onclick = async () => {
        try { if (document.fullscreenElement) await document.exitFullscreen(); else await stage.requestFullscreen(); } catch (e) { /* not allowed here */ }
      };
      addEventListener('resize', fit); document.addEventListener('fullscreenchange', fit); fit();
      window.claude?.hot?.snapshot?.(() => ({ hero: { x: G.game.hero.b.x, y: G.game.hero.b.y }, lit: G.game.waystones.map(w => w.lit), look: G.look, level: G.levelSpec }));
      let last = performance.now(), acc = 0, fpsT = 0, frames = 0;
      const frame = now => {
        const real = Math.min(0.1, (now - last) / 1000); last = now;
        G.input.poll(); G.fx.real(real);
        if (G.started) {
          if (G.fx.hitstop > 0) G.fx.hitstop -= real;
          else { acc += real * G.fx.scale(); let n = 0; while (acc >= G.STEP && n++ < 8) { G.game.step(G.STEP); acc -= G.STEP; } }
        }
        G.R.draw(G.fx.hitstop > 0 ? 1 : Math.min(1, acc / G.STEP));
        frames++; fpsT += real;
        if (fpsT > 0.5) { const el = document.getElementById('fps'); if (el) el.textContent = `${Math.round(frames / fpsT)} fps · last jump apex ${G.lastApex ? G.lastApex.toFixed(2) + ' cells' : '–'}`; frames = 0; fpsT = 0; }
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    }, 30));
  };
  const hot = window.claude?.hot;
  // The tileset images load first; if they are missing, the painted look still runs.
  const boot = d => G.TILESET.load().catch(err => console.warn(err.message)).then(() => start(d || {}));
  if (hot && hot.ready) hot.ready(boot); else boot(hot?.data ?? {});
})();
