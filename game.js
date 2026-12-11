/* Hosewick — original lane-defense game: little firefighters vs. silly fire critters.
   All code, art and sound are generated procedurally (canvas + WebAudio). */
(() => {
  'use strict';

  // ---------- Platform adapter (CrazyGames SDK v3 only on crazygames domains) ----------
  const Platform = {
    sdk: null, ready: false, loaded: false, sdkMute: false, adMute: false,
    init() {
      if (!/crazygames/.test(location.hostname)) return;
      const s = document.createElement('script');
      s.src = 'https://sdk.crazygames.com/crazygames-sdk-v3.js';
      s.onload = async () => {
        try {
          await window.CrazyGames.SDK.init(); this.sdk = window.CrazyGames.SDK; this.ready = true;
          if (this.loaded) { try { this.sdk.game.loadingStop(); } catch (e) {} }
          try {
            const st = this.sdk.game.settings; this.sdkMute = !!(st && st.muteAudio); Sound.apply();
            this.sdk.game.addSettingsChangeListener((ns) => { this.sdkMute = !!(ns && ns.muteAudio); Sound.apply(); });
          } catch (e) {}
        } catch (e) {}
      };
      document.head.appendChild(s);
    },
    loadingStop() { this.loaded = true; try { this.ready && this.sdk.game.loadingStop(); } catch (e) {} },
    gameplayStart() { try { this.ready && this.sdk.game.gameplayStart(); } catch (e) {} },
    gameplayStop() { try { this.ready && this.sdk.game.gameplayStop(); } catch (e) {} },
    happytime() { try { this.ready && this.sdk.game.happytime(); } catch (e) {} },
    midgame(done) {
      if (!this.ready) { done(); return; }
      let finished = false;
      const fin = () => { if (finished) return; finished = true; this.adMute = false; Sound.apply(); done(); };
      const to = setTimeout(fin, 4000);
      try {
        this.sdk.ad.requestAd('midgame', {
          adStarted: () => { clearTimeout(to); this.adMute = true; Sound.apply(); },
          adFinished: fin, adError: () => { clearTimeout(to); fin(); }
        });
      } catch (e) { clearTimeout(to); fin(); }
    }
  };
  Platform.init();

  // ---------- Ads (rewarded + interstitial), one config for all placements ----------
  const Ads = window.Ads || { rewarded: () => Promise.resolve(false), interstitial: () => Promise.resolve(), canShow: () => false, cooldownLeft: () => 0, configure() {} };
  Ads.configure({
    noAdsFirstSec: 90, interstitialGapSec: 180,
    placements: {
      win_x2:         { on: true },
      continue:       { on: true },
      shop_coins:     { on: true, cooldownSec: 300, dailyLimit: 12 },
      daily_x2:       { on: true, dailyLimit: 1 },
      try_crew:       { on: true, cooldownSec: 180, dailyLimit: 10 }, // try a crew member before it unlocks
      free_upgrade:   { on: true, cooldownSec: 900, dailyLimit: 6 },  // one free crew level every 15 minutes
      between_levels: { on: true }
    }
  });
  Ads.onPause = () => { Platform.adPlaying = true; Platform.adMute = true; Sound.apply(); };
  Ads.onResume = () => { Platform.adPlaying = false; Platform.adMute = false; Sound.apply(); lastT = performance.now(); };
  Ads.onMessage = (m) => showToast(m);

  const store = {
    get(k, d) { try { const v = localStorage.getItem('hosewick_' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('hosewick_' + k, JSON.stringify(v)); } catch (e) {} }
  };

  // ---------- Sound ----------
  const Sound = {
    ctx: null, master: null, muted: store.get('muted', false), noiseBuf: null, last: {},
    ensure() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      this.ctx = new AC(); this.master = this.ctx.createGain(); this.master.connect(this.ctx.destination); this.apply();
      const len = this.ctx.sampleRate * 0.6, b = this.ctx.createBuffer(1, len, this.ctx.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1);
      this.noiseBuf = b;
    },
    apply() { if (this.master) this.master.gain.value = (this.muted || Platform.sdkMute || Platform.adMute) ? 0 : 0.4; },
    toggle() { this.muted = !this.muted; store.set('muted', this.muted); this.apply(); },
    gate(k, ms) { const n = performance.now(); if (this.last[k] && n - this.last[k] < ms) return false; this.last[k] = n; return true; },
    tone(f, d, type = 'sine', v = 0.3, f2 = null, delay = 0) {
      if (!this.ctx) return; const t = this.ctx.currentTime + delay;
      const o = this.ctx.createOscillator(), gn = this.ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
      gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(v, t + 0.01); gn.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(gn); gn.connect(this.master); o.start(t); o.stop(t + d + 0.02);
    },
    noise(d, v = 0.2, freq = 1200, q = 1, delay = 0, type = 'bandpass', f2 = null) {
      if (!this.ctx || !this.noiseBuf) return; const t = this.ctx.currentTime + delay;
      const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf;
      const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); if (f2) f.frequency.exponentialRampToValueAtTime(f2, t + d); f.Q.value = q;
      const gn = this.ctx.createGain(); gn.gain.setValueAtTime(v, t); gn.gain.exponentialRampToValueAtTime(0.0001, t + d);
      s.connect(f); f.connect(gn); gn.connect(this.master); s.start(t); s.stop(t + d + 0.02);
    },
    click() { this.tone(660, 0.06, 'triangle', 0.18, 880); },
    place() { this.tone(330, 0.09, 'sine', 0.3, 560); this.noise(0.1, 0.1, 900, 0.8); this.tone(820, 0.08, 'triangle', 0.15, 1100, 0.06); },
    spray() { if (this.gate('spray', 70)) this.noise(0.09, 0.07, 3200, 1.2, 0, 'bandpass', 1800); },
    drip() { if (this.gate('drip', 45)) this.tone(1100 + Math.random() * 300, 0.06, 'sine', 0.1, 600); },
    hiss() { if (this.gate('hiss', 60)) { this.noise(0.45, 0.2, 5000, 0.7, 0, 'highpass', 2500); this.tone(700, 0.25, 'sine', 0.06, 300); } },
    collect() { if (this.gate('col', 30)) { this.tone(988, 0.08, 'sine', 0.22); this.tone(1480, 0.12, 'sine', 0.2, null, 0.05); } },
    crackle() { if (this.gate('crk', 220)) { for (let i = 0; i < 3; i++) this.noise(0.03, 0.08, 2500 + Math.random() * 2000, 4, i * 0.05 + Math.random() * 0.03); } },
    foam() { this.noise(0.6, 0.4, 1500, 0.5, 0, 'lowpass', 300); this.tone(220, 0.35, 'sine', 0.35, 70); for (let i = 0; i < 6; i++) this.tone(600 + Math.random() * 900, 0.08, 'sine', 0.1, 1400, 0.05 + i * 0.05); },
    mist() { if (this.gate('mist', 90)) this.noise(0.15, 0.05, 6000, 0.6, 0, 'highpass'); },
    balloon() { if (this.gate('bal', 80)) this.tone(260, 0.12, 'sine', 0.15, 460); },
    splash() { if (this.gate('spl', 60)) { this.noise(0.22, 0.22, 900, 0.9, 0, 'bandpass', 400); this.tone(500, 0.12, 'sine', 0.1, 200); } },
    cannon() { this.noise(0.3, 0.3, 700, 0.7, 0, 'lowpass', 200); this.tone(160, 0.2, 'sine', 0.3, 60); },
    deny() { this.tone(200, 0.12, 'square', 0.08, 150); },
    bell() { [1568, 1568].forEach((f, i) => { this.tone(f, 0.4, 'triangle', 0.18, null, i * 0.16); this.tone(f * 2.01, 0.3, 'sine', 0.05, null, i * 0.16); }); },
    wave() { [523, 659, 784].forEach((f, i) => this.tone(f, 0.18, 'triangle', 0.18, null, i * 0.12)); },
    win() { [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.25, 'triangle', 0.22, null, i * 0.11)); },
    lose() { [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.2, null, i * 0.18)); },
    boss() { this.tone(110, 0.6, 'sawtooth', 0.12, 80); this.tone(165, 0.6, 'sawtooth', 0.08, 120, 0.1); this.noise(0.6, 0.15, 400, 0.6); },
    whoosh() { this.noise(0.4, 0.15, 400, 0.8, 0, 'bandpass', 1500); }
  };

  // ---------- Canvas ----------
  const cv = document.getElementById('c'), g = cv.getContext('2d');
  let W = 0, H = 0, DPR = 1;
  const TAU = Math.PI * 2;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, t) => a + (b - a) * t;
  const ROWS = 5, COLS = 9;

  // ---------- Data ----------
  const CREW = {
    hydrant:   { name: 'Hydrant Hal',  cost: 50,  cd: 6,  hp: 80,  desc: 'Makes water drops' },
    rookie:    { name: 'Hose Rookie',  cost: 100, cd: 6,  hp: 80,  desc: 'Sprays water', rate: 1.4, dmg: 20 },
    sandbag:   { name: 'Sandbags',     cost: 50,  cd: 20, hp: 560, desc: 'A sturdy wall' },
    foam:      { name: 'Foam Popper',  cost: 150, cd: 28, hp: 999, desc: 'Big foam burst!' },
    sprinkler: { name: 'Sprinkler',    cost: 125, cd: 7,  hp: 80,  desc: 'Slows critters, puts out fires', rate: 1.6, dmg: 12 },
    pup:       { name: 'Splash Pup',   cost: 175, cd: 8,  hp: 80,  desc: 'Lobs water balloons', rate: 2.4, dmg: 34 },
    cannon:    { name: 'Water Cannon', cost: 225, cd: 9,  hp: 100, desc: 'Blasts a whole row', rate: 2.3, dmg: 48 },
    twins:     { name: 'Hose Twins',   cost: 200, cd: 7,  hp: 85,  desc: 'Two jets at once', rate: 1.4, dmg: 20 },
    whistle:   { name: 'Whistle Wes',  cost: 75,  cd: 14, hp: 320, desc: 'Sends critters to another lane' },
    medic:     { name: 'Medic Mia',    cost: 100, cd: 12, hp: 90,  desc: 'Patches up the crew around her' },
    tower:     { name: 'Water Tower',  cost: 125, cd: 10, hp: 90,  desc: 'Makes BIG water drops' },
    puddle:    { name: 'Puddle Trap',  cost: 25,  cd: 20, hp: 60,  desc: 'Waits, then SPLASH!' },
    door:      { name: 'Fire Door',    cost: 125, cd: 24, hp: 1000, desc: 'Too tall to float over' },
    truck:     { name: 'Rescue Truck', cost: 125, cd: 32, hp: 999, desc: 'Washes a whole lane' },
    mat:       { name: 'Soaker Mat',   cost: 125, cd: 10, hp: 1,   desc: 'Soggy mat soaks walkers' },
    washer:    { name: 'Power Washer', cost: 175, cd: 8,  hp: 90,  desc: 'Jet goes through everyone', rate: 1.7, dmg: 24 },
    fan:       { name: 'Big Fan',      cost: 125, cd: 14, hp: 160, desc: 'Blows critters back' },
    triple:    { name: 'Triple Nozzle', cost: 150, cd: 8, hp: 75,  desc: 'Sprays into 3 lanes', rate: 1.6, dmg: 18 },
    drone:     { name: 'Hydro Drone',  cost: 150, cd: 8,  hp: 70,  desc: 'Hits jumpers in the air', rate: 1.1, dmg: 22 },
    bomber:    { name: 'Water Bomber', cost: 300, cd: 9,  hp: 80,  desc: 'Huge splashy water bombs', rate: 2.8, dmg: 75 },
    blanket:   { name: 'Fire Blanket', cost: 125, cd: 20, hp: 650, desc: 'Cozy armor over a teammate' }
  };
  const UNLOCK_ORDER = ['hydrant', 'rookie', 'sandbag', 'foam', 'sprinkler', 'pup', 'cannon'];
  // later crew join with new worlds (world 1 stays exactly as before)
  const LATE_UNLOCK = [['twins', 21], ['whistle', 24], ['medic', 28], ['tower', 32], ['puddle', 36], ['door', 40], ['truck', 44], ['mat', 48],
    ['washer', 52], ['fan', 56], ['triple', 60], ['drone', 64], ['bomber', 70], ['blanket', 80]];
  const crewForLevel = (L) => UNLOCK_ORDER.slice(0, Math.min(UNLOCK_ORDER.length, L + 1)).concat(LATE_UNLOCK.filter(([k, at]) => L >= at).map(([k]) => k));
  const TRAPS = { mat: 1 };
  const SHELLABLE = (p) => p && !TRAPS[p.type] && !['puddle', 'foam', 'truck', 'blanket'].includes(p.type) && !(p.shell > 0);
  const slotsFor = (L) => 8 + Math.max(meta.slotBuy || 0, L >= 70 ? 2 : L >= 40 ? 1 : 0);
  const SLOT_COST = [1500, 4000];
  const nextLocked = (L) => { const n = LATE_UNLOCK.find(([k, at]) => at > L); return n ? n[0] : null; };

  const FOES = {
    flicker:  { hp: 190, spd: 0.24, burn: 36, ignite: true },
    campfire: { hp: 190, armor: 240, spd: 0.2, burn: 38, ignite: true },
    puff:     { hp: 160, spd: 0.34, burn: 26, ignite: false },
    ember:    { hp: 420, spd: 0.17, burn: 50, ignite: true },
    magmo:    { hp: 3200, spd: 0.11, burn: 110, ignite: true },
    lantern:  { hp: 200, spd: 0.22, burn: 36, ignite: true, shield: 180 },
    kite:     { hp: 170, spd: 0.26, burn: 30, ignite: false, balloon: 70 },
    popcorn:  { hp: 220, spd: 0.32, burn: 34, ignite: false },
    bonfire:  { hp: 520, spd: 0.14, burn: 46, ignite: true },
    kettle:   { hp: 240, spd: 0.22, burn: 34, ignite: false },
    wisp:     { hp: 230, spd: 0.25, burn: 36, ignite: false },
    lava:     { hp: 330, spd: 0.21, burn: 40, ignite: true }
  };
  // world 1 keeps its four critters; new ones join from world 2 on
  const FOE_UNLOCK = { flicker: 1, campfire: 2, puff: 3, ember: 4, lantern: 23, kite: 27, popcorn: 38, bonfire: 45, kettle: 53, wisp: 67, lava: 88 };
  const FOE_NAMES = { lantern: 'Glass Lantern', kite: 'Sky Lantern', popcorn: 'Popcorn Pop', bonfire: 'Bonfire Mama', kettle: 'Steamy Kettle', wisp: 'Smoke Wisp', lava: 'Lava Blob' };
  const FOE_TIPS = {
    lantern: 'Its glass blocks water jets. Splash Pup and Water Bomber lob right over it!',
    kite: 'Floats over your crew! Water Cannon, Hydro Drone and Power Washer reach it.',
    popcorn: 'Pops over TWO crew members. A Fire Door stops it!',
    bonfire: 'Brings little flickers along. Cool her down quickly!',
    kettle: 'Its steam fogs up your crew for a moment. Medic Mia helps!',
    wisp: 'Too smoky to hit far away. Get ready when it comes closer!',
    lava: 'Warms itself back up when nobody sprays it. Keep the water coming!'
  };
  const BOSS_NAMES = ['Big Magmo', 'Pine Torch', 'Tumble Blaze', 'Steam Furnace', 'Neon Flare', 'Volcano King'];
  const BOSS_TIPS = ['', 'Its smoke makes crew sleepy for a moment.', 'Sometimes it rolls forward really fast!', 'Fogs up a few crew with a puff of steam.', 'Vanishes for a moment — water flies right through!', 'Warms up the critters around him. Bring big splashes!'];
  const BOSS_SUMMON = ['flicker', 'flicker', 'popcorn', 'kettle', 'wisp', 'lava'];
  const NLEVELS = 101;
  // 6 worlds; a boss on 6 and every 10 levels, grand finale on 101 (world 1 keeps its gentle curve)
  const WORLDS = [
    { name: 'Maple Town',     from: 1,  to: 20,  sky: ['#9fd6f2', '#6a9ab8'], plaza: ['#e8dcc6', '#d8cab0'], edge: '#5a5a6a', path: '#7a6a5e', house: 1,   tint: null,                     rain: 1,    spread: 8 },
    { name: 'Pine Camp',      from: 21, to: 35,  sky: ['#9fe0b0', '#3f8a5a'], plaza: ['#d8c8a0', '#c8b88e'], edge: '#3f5a3a', path: '#6a5a3a', house: 0.5, tint: 'rgba(30,90,40,0.10)',    rain: 1,    spread: 8 },
    { name: 'Cactus Ranch',   from: 36, to: 50,  sky: ['#ffd89a', '#e09a5a'], plaza: ['#f0d8a8', '#e4c890'], edge: '#8a5a3a', path: '#a8784a', house: 0.6, tint: 'rgba(255,160,60,0.10)',  rain: 1.15, spread: 7 },
    { name: 'Snowy Village',  from: 51, to: 65,  sky: ['#e0f2ff', '#9ac0d8'], plaza: ['#eef4fa', '#dfe8f2'], edge: '#5a6a80', path: '#9aa8b8', house: 1,   tint: 'rgba(210,235,255,0.12)', rain: 1.25, spread: 8.5 },
    { name: 'Night City',     from: 66, to: 85,  sky: ['#3a4a8a', '#1a2050'], plaza: ['#c8c0b8', '#b8b0a8'], edge: '#2a2a3a', path: '#5a5048', house: 1.3, tint: 'rgba(20,20,80,0.22)',    rain: 1.45, spread: 8 },
    { name: 'Volcano Island', from: 86, to: 101, sky: ['#ffb08a', '#8a3a3a'], plaza: ['#d8c0a8', '#c8ae96'], edge: '#4a2a2a', path: '#5a3a30', house: 0.4, tint: 'rgba(255,90,40,0.10)',   rain: 1.1,  spread: 6.5 }
  ];
  const worldOf = (L) => WORLDS.findIndex(w => L >= w.from && L <= w.to);
  const BOSS_LEVELS = Array.from({ length: NLEVELS }, (_, i) => i + 1).filter(L => L === 6 || L % 10 === 0 || L === NLEVELS);
  const levelMul = (L) => L <= 12 ? 1 + (L - 1) * 0.05 : 1.55 + (L - 12) * 0.032;

  // ---------- Meta progress ----------
  const meta = {
    unlocked: store.get('unlocked', 1), stars: store.get('stars', []), coins: store.get('coins', 0),
    upg: store.get('upg', { water: 0, dmg: 0, hp: 0, cd: 0 }), seenFire: store.get('seenFire', false),
    slotBuy: store.get('slotBuy', 0), squad: store.get('squad', []), plv: store.get('plv', {}), seen: store.get('seen', {}),
    save() { store.set('unlocked', this.unlocked); store.set('stars', this.stars); store.set('coins', this.coins); store.set('upg', this.upg); store.set('seenFire', this.seenFire); store.set('slotBuy', this.slotBuy); store.set('squad', this.squad); store.set('plv', this.plv); store.set('seen', this.seen); }
  };
  const UPGRADES = [
    { id: 'water', name: 'Full Tank',     desc: '+25 starting water' },
    { id: 'dmg',   name: 'Power Spray',   desc: '+15% water damage' },
    { id: 'hp',    name: 'Tough Gear',    desc: '+20% crew health' },
    { id: 'cd',    name: 'Quick Drill',   desc: '-10% placing cooldown' }
  ];
  const upCost = (lv) => 80 + lv * 70;
  const todayStr = () => new Date().toISOString().slice(0, 10);
  const daily = store.get('daily', { day: '', claimed: false, doubled: false });
  if (daily.day !== todayStr()) { daily.day = todayStr(); daily.claimed = false; daily.doubled = false; }
  const dailyAmount = () => 60 + meta.unlocked * 10;
  const shopAdAmount = () => 50 + meta.unlocked * 15;
  const MAXUP = 10;
  // per-crew levels: Lv 1..8, each step +12% power and health (water makers: faster drops)
  const PMAX = 8;
  const plv = (k) => (meta.plv[k] || 0);
  const pMul = (k) => 1 + plv(k) * 0.12;
  const pCost = (k) => [120, 240, 420, 650, 950, 1300, 1750][plv(k)] || 0;
  if (meta.unlocked === 12 && (meta.stars[11] || 0) > 0) { meta.unlocked = 13; meta.save(); } // migration from the 12-level version

  // ---------- Game state ----------
  let state = 'menu';
  let level = 1, G = null, sel = null, speed = 1, t = 0, paused = false;
  const crew = [], foes = [], shots = [], drops = [], parts = [], floats = [], fires = [];
  let cards = [], buttons = [], lay = null, toast = null, shake = 0, menuT = 0;
  let deathCount = 0, levelPage = 0;

  // Team picking: the squad screen shows up only when there are more crew than slots (never in world 1)
  function foesOfLevel(L) { const s = new Set(); for (const e of buildSchedule(L)) if (e.type) s.add(e.type); return [...s]; }
  function recommend(L, pool, n) {
    const en = foesOfLevel(L);
    const want = ['hydrant', 'tower', 'twins', 'rookie', en.includes('puff') && pool.includes('door') ? 'door' : 'sandbag'];
    if (en.includes('campfire')) want.push('pup', 'bomber');
    if (en.includes('magmo')) want.push('foam', 'truck');
    if (en.includes('kite')) want.splice(4, 0, 'cannon', 'drone', 'washer');
    if (en.includes('lantern')) want.push('bomber', 'pup');
    if (en.includes('kettle')) want.push('medic');
    want.push('cannon', 'bomber', 'washer', 'pup', 'triple', 'sprinkler', 'drone', 'foam', 'truck', 'puddle', 'medic', 'blanket', 'whistle', 'fan', 'mat', 'sandbag', 'door');
    const out = [];
    for (const k of want) if (pool.includes(k) && !out.includes(k)) out.push(k);
    for (const k of pool) if (!out.includes(k)) out.push(k);
    return out.slice(0, n);
  }
  let squadL = 1, squadSel = [], squadPool = [], squadTry = null, squadInfo = null, lastSquad = null;
  function startLevel(L) {
    const pool = crewForLevel(L), n = slotsFor(L);
    if (pool.length <= n) { newLevel(L); return; }
    squadL = L; squadPool = pool; squadTry = null; squadInfo = null;
    squadSel = (meta.squad || []).filter(k => pool.includes(k)).slice(0, n);
    if (squadSel.length < n) for (const k of recommend(L, pool, n)) if (squadSel.length < n && !squadSel.includes(k)) squadSel.push(k);
    squadSel.sort((a, b) => pool.indexOf(a) - pool.indexOf(b));
    if (lastSquad && lastSquad.L === L && lastSquad.tryK) squadTry = lastSquad.tryK;
    setState('squad');
  }
  function newLevel(L, squad, tryK) {
    level = L; crew.length = 0; foes.length = 0; shots.length = 0; drops.length = 0; parts.length = 0; floats.length = 0; fires.length = 0;
    const avail = (squad && squad.length ? squad.slice() : crewForLevel(L).slice(0, slotsFor(L)));
    if (tryK && !avail.includes(tryK)) avail.push(tryK);
    lastSquad = { L, squad: squad || null, tryK: tryK || null };
    G = {
      water: 50 + meta.upg.water * 25 + (L === 1 ? 100 : L <= 3 ? 25 : 0), hearts: 3, time: 0, spawnIdx: 0, schedule: buildSchedule(L),
      cds: Object.fromEntries(avail.map(k => [k, 0])), avail, skyT: 6, won: false, lost: false,
      bannerT: 0, banner: '', help: L === 1 ? 0 : -1, killed: 0, fireHelp: 0, world: worldOf(L)
    };
    if (bgWorld !== G.world) { bgWorld = G.world; bgCache = null; }
    G.total = G.schedule.length;
    sel = null; speed = 1; paused = false;
    setState('play');
    showBanner(L === 1 ? 'Protect the town!' : L === WORLDS[G.world].from ? WORLDS[G.world].name + '!' : 'Level ' + L);
  }

  function buildSchedule(L) {
    const rand = mulberry(L * 7919 + 29);
    const Math = { random: rand, floor: (x) => globalThis.Math.floor(x), round: (x) => globalThis.Math.round(x), min: globalThis.Math.min, max: globalThis.Math.max };
    const rnd = (a, b) => a + rand() * (b - a);
    const types = Object.keys(FOE_UNLOCK).filter(k => FOE_UNLOCK[k] <= L);
    const lanes = L === 1 ? [1, 2, 3] : [0, 1, 2, 3, 4];
    const list = [];
    let tm = L === 1 ? 32 : 22;
    const n = 7 + Math.round(Math.min(L, 12) * 2.5) + Math.floor(Math.max(0, L - 12) * 0.25);
    const pick = () => lanes[Math.floor(Math.random() * lanes.length)];
    for (let i = 0; i < n; i++) {
      const frac = i / n;
      let type = 'flicker';
      if (i >= 3 && types.length > 1 && Math.random() < 0.25 + frac * 0.45) type = types[1 + Math.floor(Math.random() * (types.length - 1))];
      list.push({ t: tm, type, row: pick() });
      tm += lerp(L === 1 ? 14 : 10, L === 1 ? 7 : 4, frac) * rnd(0.8, 1.2);
      if (L >= 3 && i === Math.floor(n / 2)) {
        list.push({ t: tm, flag: 'A big wave is coming!' });
        for (let k = 0; k < 3 + Math.floor(Math.min(L, 12) / 2) + Math.floor(Math.max(0, L - 12) / 15); k++) list.push({ t: tm + 3 + k * 0.9, type: k % 3 === 0 ? types[types.length - 1] : 'flicker', row: pick() });
        tm += 14;
      }
    }
    tm += 6;
    list.push({ t: tm, flag: L === NLEVELS ? 'All the Bosses are here!' : BOSS_LEVELS.includes(L) ? BOSS_NAMES[Math.max(0, WORLDS.findIndex(w => L >= w.from && L <= w.to))] + ' is coming!' : 'Final wave!' });
    const fin = 4 + Math.min(L, 12) + Math.floor(Math.max(0, L - 12) / 8);
    for (let k = 0; k < fin; k++) list.push({ t: tm + 3 + k * 1.1, type: k % 2 ? types[Math.floor(Math.random() * types.length)] : 'flicker', row: lanes[k % lanes.length] });
    if (BOSS_LEVELS.includes(L)) list.push({ t: tm + 5, type: 'magmo', row: 2 });
    if (L === NLEVELS) { list.push({ t: tm + 14, type: 'magmo', row: 0, boss: 2 }); list.push({ t: tm + 14, type: 'magmo', row: 4, boss: 4 }); }
    return list.sort((a, b) => a.t - b.t);
  }

  function setState(s) {
    const wasPlay = state === 'play'; state = s;
    if (wasPlay && s !== 'play') Platform.gameplayStop();
    if (!wasPlay && s === 'play' && G) Platform.gameplayStart();
  }
  function showBanner(txt) { G.banner = txt; G.bannerT = 2.6; }
  function showToast(txt) { toast = { txt, t: 2.2 }; }

  // ---------- Layout ----------
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    layout(); bgCache = null;
  }
  function layout() {
    const portrait = H > W * 1.05;
    const pad = Math.max(6, Math.min(W, H) * 0.015);
    const nCards = 8;
    const L = { portrait, pad };
    if (!portrait) {
      const top = clamp(H * 0.16, 62, 112);
      L.top = top;
      L.cell = Math.min((W - pad * 2) / 9.9, (H - top - pad * 2) / 5.15);
      L.bw = L.cell * 9; L.bh = L.cell * 5;
      L.bx = Math.max(pad + L.cell * 0.6, (W - L.bw) / 2 + L.cell * 0.15); L.by = top + (H - top - L.bh) / 2;
      const cw = Math.min(top * 0.86, (W * 0.72) / nCards);
      L.cardW = cw; L.cardH = Math.min(top - pad * 1.6, cw * 1.28);
      L.cardsY = (top - L.cardH) / 2;
    } else {
      const top = clamp(H * 0.075, 48, 74);
      const nC = (G && G.avail ? G.avail.length : 7) + 1;
      const cols = Math.max(4, Math.ceil(nC / 2)), rows = 2;
      const cw = Math.min((W - pad * 2) / cols - 6, 84);
      const chh = Math.min(cw * 0.95, H * 0.085);
      const bottom = rows * (chh + 6) + pad * 1.5;
      L.top = top; L.bottom = bottom;
      L.cell = Math.min((W - pad * 2) / 5.1, (H - top - bottom - pad) / 9.35);
      L.bw = L.cell * 5; L.bh = L.cell * 9;
      L.bx = (W - L.bw) / 2; L.by = top + (H - top - bottom - L.bh) / 2 + L.cell * 0.35;
      L.cardW = cw; L.cardH = chh; L.cardCols = cols;
      L.cardsX = (W - (cols * (cw + 6) - 6)) / 2; L.cardsY = H - bottom + pad * 0.5;
    }
    lay = L;
  }
  // lane coords -> screen. x in cells from the station side (0) toward the fire side (9)
  function scr(row, x) {
    if (!lay.portrait) return [lay.bx + x * lay.cell, lay.by + (row + 0.5) * lay.cell];
    return [lay.bx + (row + 0.5) * lay.cell, lay.by + (9 - x) * lay.cell];
  }
  function cellAt(px, py) {
    let row, col;
    if (!lay.portrait) { col = Math.floor((px - lay.bx) / lay.cell); row = Math.floor((py - lay.by) / lay.cell); }
    else { row = Math.floor((px - lay.bx) / lay.cell); col = 8 - Math.floor((py - lay.by) / lay.cell); }
    if (row < 0 || row >= ROWS || col < 0 || col >= COLS) return null;
    return { row, col };
  }
  const aim = () => (lay && lay.portrait ? -Math.PI / 2 : 0);

  // ---------- Drawing helpers ----------
  function rr(x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function txt(s, x, y, size, col = '#fff', align = 'center', stroke = 'rgba(20,30,50,0.85)', weight = 900) {
    g.font = `${weight} ${size}px "Trebuchet MS", system-ui, sans-serif`; g.textAlign = align; g.textBaseline = 'middle';
    if (stroke) { g.lineJoin = 'round'; g.lineWidth = Math.max(2, size * 0.18); g.strokeStyle = stroke; g.strokeText(s, x, y); }
    g.fillStyle = col; g.fillText(s, x, y);
  }
  function rg(x, y, r, c1, c2) { const gr = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r * 1.1); gr.addColorStop(0, c1); gr.addColorStop(1, c2); return gr; }
  function lgV(y0, y1, stops) { const gr = g.createLinearGradient(0, y0, 0, y1); stops.forEach((c, i) => gr.addColorStop(i / (stops.length - 1), c)); return gr; }
  function shadow(w = 34, y = 34) { g.fillStyle = 'rgba(30,30,50,0.22)'; g.beginPath(); g.ellipse(0, y, w, w * 0.32, 0, 0, TAU); g.fill(); }
  function eyes(x, y, sp, r, blink, look = 0.2, mood = 0) {
    for (const s of [-1, 1]) {
      const ex = x + s * sp;
      g.fillStyle = '#fff'; g.strokeStyle = '#2a1a14'; g.lineWidth = 2.5;
      g.beginPath(); g.ellipse(ex, y, r * 0.85, r * (blink ? 0.12 : 1), 0, 0, TAU); g.fill(); g.stroke();
      if (!blink) {
        g.fillStyle = '#1b1410'; g.beginPath(); g.arc(ex + look * r * 0.4, y + r * 0.12, r * 0.5, 0, TAU); g.fill();
        g.fillStyle = '#fff'; g.beginPath(); g.arc(ex + look * r * 0.4 - r * 0.18, y - r * 0.12, r * 0.18, 0, TAU); g.fill();
      }
      if (mood) { g.strokeStyle = '#2a1a14'; g.lineWidth = 3; g.beginPath(); g.moveTo(ex - r * 0.8 * s - s * 2, y - r * 1.25); g.lineTo(ex + r * 0.7 * s, y - r * 0.85); g.stroke(); }
    }
  }
  function cheeks(x, y, sp, r = 5, col = 'rgba(255,110,120,0.45)') { g.fillStyle = col; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(x + s * sp, y, r, r * 0.6, 0, 0, TAU); g.fill(); } }
  function smile(x, y, w, open = 0) {
    g.strokeStyle = '#2a1a14'; g.lineWidth = 2.8; g.lineCap = 'round';
    if (open > 0) { g.fillStyle = '#7a2626'; g.beginPath(); g.ellipse(x, y + 2, w * 0.55, w * 0.45 * open + 1, 0, 0, TAU); g.fill(); g.stroke(); }
    else { g.beginPath(); g.arc(x, y - w * 0.3, w * 0.6, 0.25 * Math.PI, 0.75 * Math.PI); g.stroke(); }
  }
  function blinkOf(seed, tt = t) { const p = (tt * 0.37 + seed * 7.3) % 4.2; return p < 0.12; }

  // ---------- Crew sprites (100-unit cell space, origin at cell centre, feet ~ y=34) ----------
  function drawCrew(type, p, icon = false) {
    const tt = icon ? menuT : t;
    const seed = p ? p.seed : 0.3;
    const br = Math.sin(tt * 2.6 + seed * 9) * 0.035;
    const sq = p && p.kick > 0 ? p.kick : 0;
    const blink = blinkOf(seed, tt);
    const hurt = p && p.hurtT > 0;
    const A = icon ? 0 : aim();
    g.save();
    if (!icon) shadow(type === 'sandbag' ? 40 : 30, 34);
    g.scale(1 + sq * 0.12 - br * 0.5, 1 - sq * 0.12 + br);
    g.translate(0, (1 - (1 - sq * 0.12 + br)) * 30);
    if (hurt) g.translate(Math.sin(t * 60) * 2, 0);
    const shelled = p && p.shell > 0;
    if (shelled) { g.save(); g.fillStyle = lgV(-50, 30, ['#ffc070', '#d8701a']); g.strokeStyle = '#7a3206'; g.lineWidth = 3; g.beginPath(); g.moveTo(-46, 30); g.quadraticCurveTo(-50, -48, 0, -54); g.quadraticCurveTo(50, -48, 46, 30); g.closePath(); g.fill(); g.stroke(); g.restore(); g.save(); g.translate(0, -4); g.scale(0.84, 0.84); }
    switch (type) {
      case 'hydrant': {
        const glow = p ? clamp(1 - p.timer / 1.2, 0, 1) : 0;
        if (glow > 0) { g.fillStyle = `rgba(120,210,255,${glow * 0.5})`; g.beginPath(); g.arc(0, -6, 48, 0, TAU); g.fill(); }
        g.strokeStyle = '#6a0e0e'; g.lineWidth = 3.5;
        // base
        g.fillStyle = lgV(26, 38, ['#ff6a5a', '#b41e1e']); rr(-26, 24, 52, 13, 5); g.fill(); g.stroke();
        // side caps
        g.fillStyle = rg(-30, 0, 10, '#ffe27a', '#e0a010'); g.strokeStyle = '#7a4a06'; rr(-36, -8, 14, 16, 4); g.fill(); g.stroke(); rr(22, -8, 14, 16, 4); g.fill(); g.stroke();
        // body
        g.fillStyle = rg(0, -4, 36, '#ff8a7a', '#d4281e'); g.strokeStyle = '#6a0e0e';
        rr(-22, -20, 44, 46, 12); g.fill(); g.stroke();
        // dome
        g.beginPath(); g.ellipse(0, -20, 24, 18, 0, Math.PI, TAU); g.closePath(); g.fill(); g.stroke();
        g.fillStyle = rg(0, -40, 8, '#ffe27a', '#e0a010'); g.strokeStyle = '#7a4a06'; rr(-6, -44, 12, 9, 3); g.fill(); g.stroke();
        // bolts
        g.fillStyle = '#ffd24a'; [[-17, -14], [17, -14]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 3, 0, TAU); g.fill(); });
        g.fillStyle = 'rgba(255,255,255,0.45)'; g.beginPath(); g.ellipse(-12, -26, 5, 9, 0.5, 0, TAU); g.fill();
        eyes(0, -2, 9, 6.5, blink, 0.1); cheeks(0, 9, 14, 4); smile(0, 13, 8, glow > 0.6 ? 0.7 : 0);
        break;
      }
      case 'rookie': {
        // boots
        g.fillStyle = '#2a2a3a'; g.strokeStyle = '#111'; g.lineWidth = 2.5;
        rr(-18, 28, 15, 9, 4); g.fill(); g.stroke(); rr(3, 28, 15, 9, 4); g.fill(); g.stroke();
        // coat
        g.fillStyle = lgV(-4, 32, ['#ffe066', '#f2b21a']); g.strokeStyle = '#7a5206'; g.lineWidth = 3.5;
        rr(-21, -4, 42, 36, 12); g.fill(); g.stroke();
        g.fillStyle = '#d8f2ff'; g.fillRect(-20, 16, 40, 5); g.fillStyle = '#9aa8b8'; g.fillRect(-20, 21, 40, 1.5);
        g.strokeStyle = 'rgba(122,82,6,0.5)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -2); g.lineTo(0, 30); g.stroke();
        // hose coiled on back
        g.strokeStyle = '#2f6fb8'; g.lineWidth = 5; g.beginPath(); g.arc(-18, 10, 10, 0.8, 5.2); g.stroke();
        // head
        g.fillStyle = rg(0, -20, 22, '#ffe6cc', '#f2b98a'); g.strokeStyle = '#8a5a30'; g.lineWidth = 3;
        g.beginPath(); g.arc(0, -20, 19, 0, TAU); g.fill(); g.stroke();
        // helmet
        g.fillStyle = rg(0, -36, 26, '#ff7a6a', '#c81e1e'); g.strokeStyle = '#5a0a0a'; g.lineWidth = 3;
        g.beginPath(); g.ellipse(0, -30, 22, 15, 0, Math.PI, TAU); g.closePath(); g.fill(); g.stroke();
        g.beginPath(); g.ellipse(2, -29, 27, 5, 0, 0, TAU); g.fill(); g.stroke();
        g.fillStyle = rg(0, -38, 6, '#fff6b0', '#e0a010'); g.strokeStyle = '#7a4a06'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(0, -46); g.lineTo(6, -40); g.lineTo(0, -33); g.lineTo(-6, -40); g.closePath(); g.fill(); g.stroke();
        eyes(0, -18, 7, 5.5, blink, icon ? 0.3 : (A ? 0 : 0.6)); cheeks(0, -10, 11, 3.5); smile(0, -7, 6, sq > 0.2 ? 0.9 : 0);
        // nozzle arm
        g.save(); g.translate(10, 6); g.rotate(A);
        g.fillStyle = '#ffe066'; g.strokeStyle = '#7a5206'; g.lineWidth = 2.5; rr(-4, -6, 18, 12, 6); g.fill(); g.stroke();
        g.fillStyle = lgV(-5, 5, ['#e6eef8', '#8a98b0']); g.strokeStyle = '#3a4458'; rr(12, -5, 18, 10, 3); g.fill(); g.stroke();
        g.fillStyle = '#c81e1e'; rr(26, -6, 6, 12, 2); g.fill();
        g.restore();
        break;
      }
      case 'sandbag': {
        const dmg = p ? 1 - p.hp / p.maxHp : 0;
        const bag = (x, y, w, h, rot) => {
          g.save(); g.translate(x, y); g.rotate(rot);
          g.fillStyle = rg(0, -2, w, '#f6e2b0', '#c99a58'); g.strokeStyle = '#6a4a1a'; g.lineWidth = 3;
          rr(-w / 2, -h / 2, w, h, h * 0.45); g.fill(); g.stroke();
          g.strokeStyle = 'rgba(106,74,26,0.35)'; g.lineWidth = 1.5;
          for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(i * w * 0.15, -h * 0.35); g.lineTo(i * w * 0.15 + 2, h * 0.35); g.stroke(); }
          g.strokeStyle = '#8a6a3a'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(w / 2 - 6, -h * 0.4); g.lineTo(w / 2 - 6, h * 0.4); g.stroke();
          g.restore();
        };
        bag(-17, 24, 36, 20, -0.05); bag(17, 24, 36, 20, 0.05);
        if (dmg < 0.75) bag(0, 4, 40, 22, 0);
        if (dmg < 0.4) bag(0, -16, 34, 20, 0.04);
        const fy = dmg < 0.4 ? -16 : dmg < 0.75 ? 4 : 24;
        if (dmg > 0.2) { g.fillStyle = '#2a2a2a'; g.globalAlpha = 0.35; g.beginPath(); g.arc(14, fy + 18, 7, 0, TAU); g.fill(); g.globalAlpha = 1; }
        eyes(0, fy - 1, 8, 5.5, blink || dmg > 0.75, 0.3); cheeks(0, fy + 7, 13, 3.5); smile(0, fy + 9, 7, dmg > 0.5 ? 0.5 : 0);
        break;
      }
      case 'foam': {
        const fuse = p ? p.fuse : -1; const swell = fuse >= 0 ? (1 - fuse / 0.9) * 0.25 + Math.sin(t * 40) * 0.03 : 0;
        g.scale(1 + swell, 1 + swell);
        if (fuse >= 0 && Math.floor(t * 12) % 2) { g.fillStyle = 'rgba(255,255,255,0.6)'; g.beginPath(); g.arc(0, 0, 46, 0, TAU); g.fill(); }
        // cylinder
        g.fillStyle = rg(-6, 0, 40, '#ff8a7a', '#c41a1a'); g.strokeStyle = '#5a0606'; g.lineWidth = 3.5;
        rr(-20, -22, 40, 58, 16); g.fill(); g.stroke();
        g.fillStyle = 'rgba(255,255,255,0.4)'; rr(-14, -16, 6, 40, 3); g.fill();
        // label
        g.fillStyle = '#fff6e0'; rr(-15, 12, 30, 14, 4); g.fill(); g.fillStyle = '#39a8f0'; g.beginPath(); g.arc(0, 19, 4, 0, TAU); g.fill();
        // valve + hose
        g.fillStyle = '#3a3a4a'; g.strokeStyle = '#111'; g.lineWidth = 2.5; rr(-8, -32, 16, 12, 3); g.fill(); g.stroke();
        g.fillStyle = '#c8ccd6'; rr(-16, -38, 26, 6, 3); g.fill(); g.stroke();
        g.strokeStyle = '#2a2a3a'; g.lineWidth = 4.5; g.beginPath(); g.moveTo(8, -28); g.quadraticCurveTo(34, -30, 26, 0); g.stroke();
        // gauge
        g.fillStyle = '#fff'; g.strokeStyle = '#111'; g.lineWidth = 2; g.beginPath(); g.arc(-10, -26, 5, 0, TAU); g.fill(); g.stroke();
        eyes(0, -6, 9, 6.5, false, 0.3, 1); smile(0, 6, 8, fuse >= 0 ? 1 : 0.4);
        break;
      }
      case 'sprinkler': {
        const sp = (p ? p.spin : tt * 2);
        g.fillStyle = 'rgba(170,230,255,0.35)'; g.beginPath(); g.arc(0, -10, 44, 0, TAU); g.fill();
        // spray arcs
        g.strokeStyle = 'rgba(120,200,255,0.8)'; g.lineWidth = 2.5;
        for (let i = 0; i < 6; i++) { const a = sp + i * TAU / 6; g.beginPath(); g.arc(0, -30, 16 + (i % 2) * 8, a, a + 0.5); g.stroke(); }
        // base
        g.fillStyle = rg(0, 14, 34, '#8af08a', '#2fa04a'); g.strokeStyle = '#145a24'; g.lineWidth = 3.5;
        g.beginPath(); g.ellipse(0, 26, 30, 11, 0, 0, TAU); g.fill(); g.stroke();
        rr(-20, -6, 40, 32, 14); g.fill(); g.stroke();
        // stem + spinning head
        g.fillStyle = '#c8ccd6'; g.strokeStyle = '#3a4458'; g.lineWidth = 2.5; rr(-4, -28, 8, 24, 3); g.fill(); g.stroke();
        g.save(); g.translate(0, -30); g.scale(1, 0.5); g.rotate(sp * 2);
        g.fillStyle = '#ffd24a'; g.strokeStyle = '#7a4a06'; rr(-22, -4, 44, 8, 4); g.fill(); g.stroke();
        g.fillStyle = '#39a8f0'; g.beginPath(); g.arc(-22, 0, 4, 0, TAU); g.arc(22, 0, 4, 0, TAU); g.fill();
        g.restore();
        eyes(0, 6, 8, 6, blink, 0.4); cheeks(0, 16, 13, 4); smile(0, 18, 7, sq > 0.2 ? 0.8 : 0);
        break;
      }
      case 'pup': {
        const ready = p ? p.timer < 0.6 : true;
        // tail
        g.strokeStyle = '#6a4a2a'; g.lineWidth = 5; g.lineCap = 'round'; g.beginPath(); g.moveTo(-20, 22); g.quadraticCurveTo(-34, 14 + Math.sin(tt * 12) * 6, -32, 2); g.stroke();
        // body
        g.fillStyle = rg(0, 14, 30, '#fffaf0', '#e8dcc8'); g.strokeStyle = '#6a4a2a'; g.lineWidth = 3;
        g.beginPath(); g.ellipse(0, 20, 24, 16, 0, 0, TAU); g.fill(); g.stroke();
        g.fillStyle = '#4a3a3a'; [[-10, 16, 4], [10, 24, 3.5], [4, 12, 3]].forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); });
        // paws
        g.fillStyle = '#fffaf0'; g.strokeStyle = '#6a4a2a'; [[-12, 34], [12, 34]].forEach(([x, y]) => { g.beginPath(); g.ellipse(x, y, 7, 4.5, 0, 0, TAU); g.fill(); g.stroke(); });
        // head
        g.fillStyle = rg(0, -12, 26, '#fffaf0', '#e8dcc8');
        g.beginPath(); g.ellipse(0, -10, 22, 19, 0, 0, TAU); g.fill(); g.stroke();
        // ears
        g.fillStyle = '#8a5a3a'; g.save(); g.translate(-20, -12); g.rotate(0.3 + Math.sin(tt * 3) * 0.08); g.beginPath(); g.ellipse(0, 6, 7, 13, 0, 0, TAU); g.fill(); g.stroke(); g.restore();
        g.save(); g.translate(20, -12); g.rotate(-0.3 - Math.sin(tt * 3) * 0.08); g.beginPath(); g.ellipse(0, 6, 7, 13, 0, 0, TAU); g.fill(); g.stroke(); g.restore();
        g.fillStyle = '#4a3a3a'; g.beginPath(); g.arc(9, -16, 4, 0, TAU); g.fill();
        // little helmet
        g.fillStyle = rg(0, -30, 16, '#ff7a6a', '#c81e1e'); g.strokeStyle = '#5a0a0a'; g.lineWidth = 2.5;
        g.beginPath(); g.ellipse(0, -24, 14, 10, 0, Math.PI, TAU); g.closePath(); g.fill(); g.stroke();
        g.beginPath(); g.ellipse(0, -24, 18, 3.5, 0, 0, TAU); g.fill(); g.stroke();
        eyes(0, -10, 8, 5.5, blink, 0.3); g.fillStyle = '#2a1a14'; g.beginPath(); g.ellipse(0, -2, 4.5, 3, 0, 0, TAU); g.fill();
        cheeks(0, 0, 13, 3.5); smile(0, 5, 6, sq > 0.2 ? 0.9 : 0);
        // balloon
        if (ready || icon) {
          const by = -42 + Math.sin(tt * 4) * 2;
          g.fillStyle = rg(10, by, 12, '#bfe8ff', '#2f8fe0'); g.strokeStyle = '#124a8a'; g.lineWidth = 2;
          g.beginPath(); g.ellipse(14, by, 10, 12, 0.2, 0, TAU); g.fill(); g.stroke();
          g.fillStyle = '#fff'; g.globalAlpha = 0.7; g.beginPath(); g.ellipse(10, by - 4, 2.5, 4, 0.3, 0, TAU); g.fill(); g.globalAlpha = 1;
        }
        break;
      }
      case 'cannon': {
        const kickX = -sq * 8;
        // wagon
        g.fillStyle = lgV(6, 28, ['#ff6a5a', '#b41e1e']); g.strokeStyle = '#5a0a0a'; g.lineWidth = 3;
        rr(-30, 6, 60, 22, 7); g.fill(); g.stroke();
        g.fillStyle = '#ffd24a'; g.fillRect(-26, 12, 52, 3);
        for (const wx of [-18, 18]) { g.fillStyle = rg(wx, 28, 10, '#6a6a7a', '#2a2a3a'); g.strokeStyle = '#111'; g.beginPath(); g.arc(wx, 28, 9, 0, TAU); g.fill(); g.stroke(); g.fillStyle = '#c8ccd6'; g.beginPath(); g.arc(wx, 28, 3, 0, TAU); g.fill(); }
        // tank
        g.fillStyle = rg(-8, -8, 26, '#bfe8ff', '#3a8ad6'); g.strokeStyle = '#123a6a'; g.lineWidth = 3;
        g.beginPath(); g.ellipse(-8, -6, 22, 16, 0, 0, TAU); g.fill(); g.stroke();
        g.fillStyle = 'rgba(255,255,255,0.5)'; g.beginPath(); g.ellipse(-16, -12, 5, 7, 0.5, 0, TAU); g.fill();
        // barrel
        g.save(); g.translate(4 + kickX * 0.5, -6); g.rotate(icon ? -0.2 : A - 0.15);
        g.fillStyle = lgV(-8, 8, ['#e6eef8', '#7a889e']); g.strokeStyle = '#2a3448'; g.lineWidth = 3;
        rr(0, -8, 34, 16, 5); g.fill(); g.stroke();
        g.fillStyle = '#c81e1e'; rr(30, -10, 8, 20, 3); g.fill(); g.stroke();
        g.restore();
        eyes(-9, -7, 7, 5.5, blink, 0.5); cheeks(-9, 2, 12, 3.5); smile(-9, 4, 6, sq > 0.2 ? 0.9 : 0);
        break;
      }
      case 'twins': {
        g.fillStyle = '#2f6fb8'; g.strokeStyle = '#123a6a'; g.lineWidth = 3; g.beginPath(); g.ellipse(0, 30, 30, 8, 0, 0, TAU); g.fill(); g.stroke();
        for (const [ox, oy, ph] of [[-16, 2, 0], [16, -6, 1.7]]) {
          g.save(); g.translate(ox, oy + Math.sin(tt * 3 + ph) * 2);
          g.fillStyle = lgV(6, 30, ['#ffe066', '#f2b21a']); g.strokeStyle = '#7a5206'; g.lineWidth = 3; rr(-13, 8, 26, 22, 8); g.fill(); g.stroke();
          ffHead(0, -6, 0.72, blink, 0.6, '#c81e1e', sq > 0.2 ? 0.9 : 0);
          g.fillStyle = lgV(-5, 5, ['#e6eef8', '#8a98b0']); g.strokeStyle = '#3a4458'; g.lineWidth = 2; rr(10, 12, 14, 7, 3); g.fill(); g.stroke();
          g.restore();
        }
        break;
      }
      case 'whistle': {
        const dmg = p ? 1 - p.hp / p.maxHp : 0;
        g.fillStyle = '#2a2a3a'; g.strokeStyle = '#111'; g.lineWidth = 2.5; rr(-18, 28, 15, 9, 4); g.fill(); g.stroke(); rr(3, 28, 15, 9, 4); g.fill(); g.stroke();
        g.fillStyle = lgV(-6, 32, ['#ffb04a', '#f2741a']); g.strokeStyle = '#7a3206'; g.lineWidth = 3.5; rr(-26, -6, 52, 38, 16); g.fill(); g.stroke();
        g.fillStyle = '#fff6c0'; g.fillRect(-25, 10, 50, 5); g.fillRect(-25, 20, 50, 5);
        ffHead(0, -20, 1, blink || dmg > 0.6, 0.3, '#ffd24a', 0);
        g.fillStyle = '#c8ccd6'; g.strokeStyle = '#3a4458'; g.lineWidth = 2; rr(-2, -9, 14, 7, 3); g.fill(); g.stroke(); g.beginPath(); g.arc(12, -5, 4, 0, TAU); g.fill(); g.stroke();
        if (p && p.kick > 0) { g.strokeStyle = `rgba(255,255,255,${p.kick})`; g.lineWidth = 2.5; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(20, -6, 8 + i * 7, -0.6, 0.6); g.stroke(); } }
        break;
      }
      case 'medic': {
        const heal = p ? p.kick : 0;
        if (heal > 0) { g.fillStyle = `rgba(255,170,200,${heal * 0.35})`; g.beginPath(); g.arc(0, 0, 52, 0, TAU); g.fill(); }
        g.fillStyle = '#2a2a3a'; g.strokeStyle = '#111'; g.lineWidth = 2.5; rr(-16, 28, 13, 9, 4); g.fill(); g.stroke(); rr(3, 28, 13, 9, 4); g.fill(); g.stroke();
        g.fillStyle = lgV(-4, 32, ['#ffffff', '#d8e2f0']); g.strokeStyle = '#5a6a80'; g.lineWidth = 3.5; rr(-21, -4, 42, 36, 12); g.fill(); g.stroke();
        g.save(); g.translate(0, 12); g.fillStyle = '#ff6a8a'; g.strokeStyle = '#8a1a3a'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 8); g.bezierCurveTo(-12, -2, -6, -12, 0, -5); g.bezierCurveTo(6, -12, 12, -2, 0, 8); g.fill(); g.stroke(); g.restore();
        g.fillStyle = '#5ac8a8'; g.strokeStyle = '#1a5a4a'; g.lineWidth = 2.5; rr(18, 6, 16, 14, 4); g.fill(); g.stroke();
        ffHead(0, -20, 1, blink, 0.2, '#e8eef8', heal > 0.3 ? 0.6 : 0);
        break;
      }
      case 'tower': {
        const glow = p ? clamp(1 - p.timer / 1.2, 0, 1) : 0;
        if (glow > 0) { g.fillStyle = `rgba(120,210,255,${glow * 0.5})`; g.beginPath(); g.arc(0, -14, 50, 0, TAU); g.fill(); }
        g.strokeStyle = '#6a4a2a'; g.lineWidth = 5; g.lineCap = 'round';
        g.beginPath(); g.moveTo(-18, 8); g.lineTo(-24, 38); g.moveTo(18, 8); g.lineTo(24, 38); g.moveTo(-20, 22); g.lineTo(20, 30); g.moveTo(20, 22); g.lineTo(-20, 30); g.stroke();
        g.fillStyle = rg(-6, -16, 36, '#bfe8ff', '#3a8ad6'); g.strokeStyle = '#123a6a'; g.lineWidth = 3.5; rr(-28, -34, 56, 44, 14); g.fill(); g.stroke();
        g.fillStyle = '#c81e1e'; g.strokeStyle = '#5a0a0a'; g.beginPath(); g.moveTo(-32, -32); g.quadraticCurveTo(0, -56, 32, -32); g.closePath(); g.fill(); g.stroke();
        g.fillStyle = 'rgba(255,255,255,0.45)'; rr(-22, -28, 6, 30, 3); g.fill();
        eyes(0, -14, 9, 6, blink, 0.1); cheeks(0, -3, 14, 4); smile(0, 0, 7, glow > 0.5 ? 0.7 : 0);
        break;
      }
      case 'puddle': {
        const armed = !p || p.arm <= 0;
        g.fillStyle = rg(0, 26, 40, '#bfe8ff', '#3a8ad6'); g.strokeStyle = '#123a6a'; g.lineWidth = 3;
        g.beginPath(); g.ellipse(0, 26, 38, 13, 0, 0, TAU); g.fill(); g.stroke();
        g.fillStyle = 'rgba(255,255,255,0.6)'; g.beginPath(); g.ellipse(-14, 22, 9, 3, 0, 0, TAU); g.fill();
        if (armed) {
          for (let i = 0; i < 3; i++) { const k = (tt * 0.8 + i / 3) % 1; g.strokeStyle = `rgba(255,255,255,${1 - k})`; g.lineWidth = 2; g.beginPath(); g.arc(-10 + i * 12, 22 - k * 26, 3 + k * 3, 0, TAU); g.stroke(); }
          eyes(0, 22, 9, 5.5, blink, 0.2); smile(0, 30, 6, 0.6);
        } else { g.strokeStyle = '#123a6a'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(-14, 24); g.lineTo(-5, 24); g.moveTo(5, 24); g.lineTo(14, 24); g.stroke(); txt('z', 22, 6 - (tt * 10 % 8), 14, '#fff', 'center', null, 800); }
        break;
      }
      case 'door': {
        const dmg = p ? 1 - p.hp / p.maxHp : 0;
        g.fillStyle = '#8a98b0'; g.strokeStyle = '#3a4458'; g.lineWidth = 3; rr(-30, -60, 60, 98, 8); g.fill(); g.stroke();
        g.fillStyle = lgV(-56, 36, ['#ff6a5a', '#b41e1e']); g.strokeStyle = '#5a0a0a'; g.lineWidth = 3.5; rr(-24, -54, 48, 90, 6); g.fill(); g.stroke();
        g.fillStyle = '#bfe8ff'; g.strokeStyle = '#3a4458'; g.lineWidth = 2.5; rr(-14, -46, 28, 18, 4); g.fill(); g.stroke();
        g.fillStyle = '#ffd24a'; g.strokeStyle = '#7a4a06'; g.beginPath(); g.arc(14, 6, 4, 0, TAU); g.fill(); g.stroke();
        g.fillStyle = '#fff'; rr(-18, 20, 36, 7, 3); g.fill();
        if (dmg > 0.5) { g.strokeStyle = '#3a0a0a'; g.lineWidth = 2; g.beginPath(); g.moveTo(-10, -20); g.lineTo(-2, -12); g.lineTo(-8, -4); g.stroke(); }
        eyes(0, -10, 9, 6, blink || dmg > 0.75, 0.3); cheeks(0, 0, 14, 4); smile(0, 4, 7, dmg > 0.4 ? 0.5 : 0);
        break;
      }
      case 'truck': {
        const fuse = p ? p.fuse : -1; const go = fuse >= 0 ? (1 - fuse / 0.8) : 0;
        g.translate(go * 20, 0);
        for (const wx of [-20, 20]) { g.fillStyle = rg(wx, 28, 10, '#6a6a7a', '#2a2a3a'); g.strokeStyle = '#111'; g.lineWidth = 2.5; g.beginPath(); g.arc(wx, 28, 9, 0, TAU); g.fill(); g.stroke(); g.fillStyle = '#c8ccd6'; g.beginPath(); g.arc(wx, 28, 3, 0, TAU); g.fill(); }
        g.fillStyle = lgV(-14, 26, ['#ff6a5a', '#b41e1e']); g.strokeStyle = '#5a0a0a'; g.lineWidth = 3.5; rr(-36, -10, 72, 36, 8); g.fill(); g.stroke();
        g.fillStyle = '#bfe8ff'; g.strokeStyle = '#3a4458'; g.lineWidth = 2.5; rr(10, -4, 22, 16, 4); g.fill(); g.stroke();
        g.strokeStyle = '#e8eef8'; g.lineWidth = 3; g.beginPath(); g.moveTo(-32, -16); g.lineTo(8, -16); for (let x = -28; x <= 4; x += 8) { g.moveTo(x, -20); g.lineTo(x, -12); } g.moveTo(-32, -20); g.lineTo(8, -20); g.stroke();
        g.fillStyle = Math.floor(tt * 6) % 2 ? '#4ad6ff' : '#ff4a4a'; g.beginPath(); g.arc(-4, -14, 5, 0, TAU); g.fill();
        g.fillStyle = '#ffd24a'; g.fillRect(-34, 10, 68, 3);
        eyes(21, 4, 5, 4, false, 0.5, 1); smile(-14, 6, 7, fuse >= 0 ? 1 : 0.4);
        break;
      }
      case 'mat': {
        g.fillStyle = lgV(16, 38, ['#8ad0ff', '#2f7ac8']); g.strokeStyle = '#123a6a'; g.lineWidth = 3;
        g.beginPath(); g.ellipse(0, 28, 42, 13, 0, 0, TAU); g.fill(); g.stroke();
        g.fillStyle = 'rgba(255,255,255,0.55)'; for (let i = 0; i < 9; i++) { const a = i * TAU / 9 + 0.3; g.beginPath(); g.arc(Math.cos(a) * 28, 28 + Math.sin(a) * 8, 3, 0, TAU); g.fill(); }
        for (let i = 0; i < 3; i++) { const k = (tt * 0.7 + i / 3) % 1; g.fillStyle = `rgba(200,240,255,${1 - k})`; g.beginPath(); g.arc(-18 + i * 18, 24 - k * 18, 3, 0, TAU); g.fill(); }
        if (icon) eyes(0, 12, 8, 6, blink, 0); else eyes(0, 24, 7, 4.5, blink, 0);
        break;
      }
      case 'washer': {
        g.fillStyle = lgV(0, 34, ['#ffe066', '#e0a010']); g.strokeStyle = '#7a4a06'; g.lineWidth = 3.5; rr(-30, -4, 44, 38, 10); g.fill(); g.stroke();
        for (const wx of [-22, 6]) { g.fillStyle = '#2a2a3a'; g.beginPath(); g.arc(wx, 34, 6, 0, TAU); g.fill(); }
        g.strokeStyle = '#2a2a3a'; g.lineWidth = 4; g.beginPath(); g.moveTo(10, 6); g.quadraticCurveTo(26, 4, 28, -12); g.stroke();
        g.save(); g.translate(28, -14); g.rotate(icon ? 0 : A * 0.5);
        g.fillStyle = lgV(-4, 4, ['#e6eef8', '#7a889e']); g.strokeStyle = '#2a3448'; g.lineWidth = 2.5; rr(-4, -4, 26, 8, 3); g.fill(); g.stroke();
        g.fillStyle = '#c81e1e'; rr(20, -5, 5, 10, 2); g.fill(); g.restore();
        g.fillStyle = '#fff'; g.strokeStyle = '#111'; g.lineWidth = 2; g.beginPath(); g.arc(-22, 4, 5, 0, TAU); g.fill(); g.stroke(); g.strokeStyle = '#c81e1e'; g.beginPath(); g.moveTo(-22, 4); g.lineTo(-19, 1); g.stroke();
        eyes(-6, 12, 7, 5.5, blink, 0.6); cheeks(-6, 21, 11, 3.5); smile(-6, 24, 6, sq > 0.2 ? 0.9 : 0);
        break;
      }
      case 'fan': {
        const puff = p ? (p.puff || 0) : 0, sp = p ? p.spin : tt * 4;
        if (puff > 0) { g.strokeStyle = `rgba(230,245,255,${puff})`; g.lineWidth = 4; g.lineCap = 'round'; for (let i = 0; i < 3; i++) { const yy = -26 + i * 16; g.beginPath(); g.moveTo(36, yy); g.bezierCurveTo(50, yy - 8, 58, yy + 8, 74 + (1 - puff) * 20, yy); g.stroke(); } }
        g.fillStyle = '#3a4458'; rr(-5, 4, 10, 26, 3); g.fill(); g.fillStyle = lgV(26, 38, ['#8a98b0', '#3a4458']); rr(-22, 28, 44, 9, 4); g.fill();
        g.fillStyle = rg(0, -10, 40, '#e6f6ff', '#8ab8d8'); g.strokeStyle = '#2a4a6a'; g.lineWidth = 3.5; g.beginPath(); g.arc(0, -10, 36, 0, TAU); g.fill(); g.stroke();
        g.save(); g.translate(0, -10); g.rotate(sp);
        g.fillStyle = 'rgba(58,138,214,0.75)'; for (let i = 0; i < 4; i++) { g.rotate(TAU / 4); g.beginPath(); g.ellipse(0, -18, 8, 16, 0.4, 0, TAU); g.fill(); }
        g.restore();
        g.strokeStyle = 'rgba(42,74,106,0.6)'; g.lineWidth = 1.5; for (let i = 0; i < 8; i++) { const a = i * TAU / 8; g.beginPath(); g.moveTo(Math.cos(a) * 16, -10 + Math.sin(a) * 16); g.lineTo(Math.cos(a) * 34, -10 + Math.sin(a) * 34); g.stroke(); }
        g.fillStyle = rg(0, -10, 16, '#fff6b0', '#ffd24a'); g.strokeStyle = '#7a4a06'; g.lineWidth = 2.5; g.beginPath(); g.arc(0, -10, 14, 0, TAU); g.fill(); g.stroke();
        eyes(0, -12, 5, 3.8, puff > 0 ? true : blink, 0.3); smile(0, -5, 4, puff > 0 ? 0.8 : 0);
        break;
      }
      case 'triple': {
        g.fillStyle = rg(0, 14, 34, '#8af0e0', '#1a9a8a'); g.strokeStyle = '#0a4a42'; g.lineWidth = 3.5;
        g.beginPath(); g.ellipse(0, 28, 30, 10, 0, 0, TAU); g.fill(); g.stroke(); rr(-20, -8, 40, 36, 14); g.fill(); g.stroke();
        for (const a of [-0.6, 0, 0.6]) { g.save(); g.translate(0, -8); g.rotate(a); g.fillStyle = lgV(-30, -20, ['#e6eef8', '#7a889e']); g.strokeStyle = '#2a3448'; g.lineWidth = 2.5; rr(-4, -32, 8, 24, 3); g.fill(); g.stroke(); g.fillStyle = '#ffd24a'; g.beginPath(); g.arc(0, -33, 4, 0, TAU); g.fill(); g.restore(); }
        eyes(0, 6, 8, 6, blink, 0.4); cheeks(0, 16, 13, 4); smile(0, 19, 7, sq > 0.2 ? 0.9 : 0);
        break;
      }
      case 'drone': {
        g.translate(0, -16 + Math.sin(tt * 4 + seed * 6) * 4);
        g.strokeStyle = '#3a4458'; g.lineWidth = 3; g.beginPath(); g.moveTo(-30, -14); g.lineTo(30, -14); g.stroke();
        for (const x of [-30, 30]) { g.fillStyle = 'rgba(200,220,240,0.6)'; g.beginPath(); g.ellipse(x, -18, 16 * Math.abs(Math.sin(tt * 30 + x)), 3, 0, 0, TAU); g.fill(); g.fillStyle = '#3a4458'; g.fillRect(x - 2, -18, 4, 6); }
        g.fillStyle = rg(0, 0, 30, '#ffffff', '#c8d8ea'); g.strokeStyle = '#2a3448'; g.lineWidth = 3.5; rr(-24, -12, 48, 30, 12); g.fill(); g.stroke();
        g.fillStyle = rg(0, 24, 12, '#bfe8ff', '#2f8fe0'); g.strokeStyle = '#123a6a'; g.lineWidth = 2.5; g.beginPath(); g.ellipse(0, 24, 12, 9, 0, 0, TAU); g.fill(); g.stroke();
        g.fillStyle = '#c81e1e'; g.beginPath(); g.arc(0, -14, 4, 0, TAU); g.fill();
        eyes(0, 0, 8, 5.5, blink, 0.5); cheeks(0, 9, 13, 3.5); smile(0, 10, 5, sq > 0.2 ? 0.9 : 0);
        if (!icon) { g.fillStyle = 'rgba(30,30,50,0.15)'; g.beginPath(); g.ellipse(0, 52, 22, 6, 0, 0, TAU); g.fill(); }
        break;
      }
      case 'bomber': {
        g.fillStyle = lgV(6, 28, ['#ff6a5a', '#b41e1e']); g.strokeStyle = '#5a0a0a'; g.lineWidth = 3; rr(-32, 8, 64, 20, 7); g.fill(); g.stroke();
        for (const wx of [-20, 20]) { g.fillStyle = rg(wx, 30, 10, '#6a6a7a', '#2a2a3a'); g.strokeStyle = '#111'; g.beginPath(); g.arc(wx, 30, 8, 0, TAU); g.fill(); g.stroke(); }
        g.save(); g.translate(-18, 8); g.rotate(-0.7 + sq * 0.6);
        g.strokeStyle = '#8a5a2a'; g.lineWidth = 6; g.lineCap = 'round'; g.beginPath(); g.moveTo(0, 0); g.lineTo(44, 0); g.stroke();
        if (!p || p.timer < 0.8 || icon) { g.fillStyle = rg(46, -14, 18, '#bfe8ff', '#2f8fe0'); g.strokeStyle = '#124a8a'; g.lineWidth = 2.5; g.beginPath(); g.arc(46, -12, 15, 0, TAU); g.fill(); g.stroke(); g.fillStyle = 'rgba(255,255,255,0.6)'; g.beginPath(); g.ellipse(41, -18, 4, 6, 0.4, 0, TAU); g.fill(); }
        g.restore();
        eyes(10, 16, 6, 4.5, blink, 0.5); smile(10, 23, 5, sq > 0.2 ? 0.9 : 0);
        break;
      }
      case 'blanket': {
        const dmg = p ? 1 - p.hp / p.maxHp : 0;
        g.fillStyle = lgV(-30, 36, ['#ffd08a', '#e8862a']); g.strokeStyle = '#7a3206'; g.lineWidth = 3.5;
        g.beginPath(); g.moveTo(-30, -26); g.quadraticCurveTo(0, -40, 30, -26); g.lineTo(36, 32); g.quadraticCurveTo(0, 40, -36, 32); g.closePath(); g.fill(); g.stroke();
        g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 3; g.beginPath(); g.moveTo(-32, 16); g.lineTo(32, 16); g.stroke();
        g.strokeStyle = 'rgba(150,160,180,0.9)'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(-33, 23); g.lineTo(33, 23); g.stroke();
        eyes(0, -6, 10, 6.5, blink || dmg > 0.7, 0.3); cheeks(0, 4, 16, 4.5); smile(0, 7, 8, dmg > 0.4 ? 0.5 : 0);
        break;
      }
      case 'remove': {
        g.fillStyle = lgV(-36, 30, ['#ffb04a', '#f2741a']); g.strokeStyle = '#7a3206'; g.lineWidth = 3;
        g.beginPath(); g.moveTo(-6, -38); g.lineTo(6, -38); g.lineTo(22, 26); g.lineTo(-22, 26); g.closePath(); g.fill(); g.stroke();
        g.fillStyle = '#fff'; g.beginPath(); g.moveTo(-10, -14); g.lineTo(10, -14); g.lineTo(13, -2); g.lineTo(-13, -2); g.closePath(); g.fill();
        g.fillStyle = '#3a3a4a'; rr(-30, 24, 60, 10, 4); g.fill();
        break;
      }
    }
    if (shelled) { g.restore(); blanketFront(1 - p.shell / p.shellMax); }
    if (p && p.frozenT > 0) { g.fillStyle = 'rgba(235,242,250,0.6)'; for (const [x, y, r] of [[-18, -20, 18], [14, -26, 20], [0, -4, 24], [-20, 10, 16], [20, 10, 16]]) { g.beginPath(); g.arc(x + Math.sin(t * 2 + x) * 2, y, r, 0, TAU); g.fill(); } }
    g.restore();
  }

  // ---------- Fire critter sprites ----------
  // generic little firefighter head with helmet (used by several crew)
  function ffHead(x, y, k, blink, look, helmet = '#c81e1e', mouth = 0) {
    g.save(); g.translate(x, y); g.scale(k, k);
    g.fillStyle = rg(0, 0, 22, '#ffe6cc', '#f2b98a'); g.strokeStyle = '#8a5a30'; g.lineWidth = 3;
    g.beginPath(); g.arc(0, 0, 19, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = rg(0, -16, 26, '#ff9a8a', helmet); g.strokeStyle = '#5a0a0a'; g.lineWidth = 3;
    g.beginPath(); g.ellipse(0, -10, 22, 15, 0, Math.PI, TAU); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.ellipse(2, -9, 27, 5, 0, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = rg(0, -18, 6, '#fff6b0', '#e0a010'); g.strokeStyle = '#7a4a06'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, -26); g.lineTo(6, -20); g.lineTo(0, -13); g.lineTo(-6, -20); g.closePath(); g.fill(); g.stroke();
    eyes(0, 2, 7, 5.5, blink, look); cheeks(0, 10, 11, 3.5); smile(0, 13, 6, mouth);
    g.restore();
  }
  function blanketFront(dmg) {
    g.save(); g.translate(0, 8);
    g.fillStyle = lgV(0, 40, ['#ffd08a', '#e8862a']); g.strokeStyle = '#7a3206'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(-46, -4); g.quadraticCurveTo(-48, 34, -30, 38); g.lineTo(30, 38); g.quadraticCurveTo(48, 34, 46, -4); g.quadraticCurveTo(0, 14, -46, -4); g.fill(); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 3; g.beginPath(); g.moveTo(-40, 24); g.lineTo(40, 24); g.stroke();
    g.strokeStyle = 'rgba(160,170,190,0.9)'; g.lineWidth = 2; g.beginPath(); g.moveTo(-40, 30); g.lineTo(40, 30); g.stroke();
    if (dmg > 0.5) { g.strokeStyle = '#5a2206'; g.lineWidth = 2; g.beginPath(); g.moveTo(18, 8); g.lineTo(26, 18); g.lineTo(20, 26); g.stroke(); }
    g.restore();
  }
  function flamePath(w, h, ph) {
    const k1 = Math.sin(ph * 9) * 4, k2 = Math.sin(ph * 11 + 1) * 5, k3 = Math.sin(ph * 8 + 2) * 4;
    g.beginPath();
    g.moveTo(-w, 8);
    g.bezierCurveTo(-w, 40, w, 40, w, 8);
    g.bezierCurveTo(w, -h * 0.25, w * 0.75 + k1, -h * 0.5, w * 0.45 + k1, -h * 0.72);
    g.quadraticCurveTo(w * 0.28, -h * 0.5, k2, -h);
    g.quadraticCurveTo(-w * 0.25, -h * 0.55, -w * 0.5 + k3, -h * 0.68);
    g.bezierCurveTo(-w * 0.8, -h * 0.4, -w, -h * 0.1, -w, 8);
    g.closePath();
  }
  function drawFlame(w, h, ph, damp, flash) {
    const outer = flash ? lgV(-h, 36, ['#ffffff', '#ffffff']) : damp ? lgV(-h, 36, ['#d8f0ff', '#8ac8e8', '#4a8ab8']) : lgV(-h, 36, ['#fff6a0', '#ffb030', '#ff5a1a']);
    g.fillStyle = outer; g.strokeStyle = damp ? '#1e4a7a' : '#a8240a'; g.lineWidth = 3.5;
    flamePath(w, h, ph); g.fill(); g.stroke();
    g.fillStyle = damp ? 'rgba(255,255,255,0.6)' : 'rgba(255,250,200,0.85)';
    g.save(); g.translate(0, 10); g.scale(0.55, 0.5); flamePath(w, h, ph + 1.3); g.fill(); g.restore();
  }
  function magmoHat(b) {
    g.save();
    if (b === 1) { g.fillStyle = '#3a8a3a'; g.strokeStyle = '#0a3a0a'; g.lineWidth = 3; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(-26 + i * 4, -22 - i * 12); g.lineTo(0, -48 - i * 12); g.lineTo(26 - i * 4, -22 - i * 12); g.closePath(); g.fill(); g.stroke(); } }
    else if (b === 2) { g.strokeStyle = '#a8803a'; g.lineWidth = 3; for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + t; g.beginPath(); g.arc(0, -36, 16 + (i % 3) * 4, a, a + 1.2); g.stroke(); } }
    else if (b === 3) { g.fillStyle = '#8a98b0'; g.strokeStyle = '#2a3448'; g.lineWidth = 3; rr(-10, -56, 20, 26, 4); g.fill(); g.stroke(); g.fillStyle = 'rgba(240,244,250,0.8)'; for (let i = 0; i < 3; i++) { const k = (t * 0.7 + i / 3) % 1; g.beginPath(); g.arc(Math.sin(i) * 6, -60 - k * 30, 5 + k * 8, 0, TAU); g.fill(); } }
    else if (b === 4) { g.strokeStyle = `hsl(${(t * 120) % 360},90%,65%)`; g.lineWidth = 4; g.beginPath(); g.ellipse(0, -44, 26, 7, 0, 0, TAU); g.stroke(); g.fillStyle = '#fff'; for (const [x, y] of [[-26, -30], [26, -34]]) { g.save(); g.translate(x, y); g.rotate(t); star(5); g.restore(); } }
    else if (b === 5) { g.fillStyle = rg(0, -44, 26, '#fff4a0', '#f2b01a'); g.strokeStyle = '#7a4a08'; g.lineWidth = 3; g.beginPath(); g.moveTo(-22, -28); g.lineTo(-24, -50); g.lineTo(-12, -40); g.lineTo(0, -56); g.lineTo(12, -40); g.lineTo(24, -50); g.lineTo(22, -28); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#ff4a2a'; g.beginPath(); g.arc(0, -38, 4, 0, TAU); g.fill(); }
    g.restore();
  }
  function drawFoe(e) {
    const sc = e.type === 'magmo' ? 1.75 : e.small ? 0.68 : e.type === 'ember' ? 1.15 : e.type === 'bonfire' ? 1.3 : e.type === 'popcorn' ? 0.85 : 1;
    const flying = e.type === 'kite' && e.fly !== false;
    const hpK = e.type === 'flicker' || e.type === 'ember' ? 0.78 + 0.22 * clamp(e.hp / e.maxHp, 0, 1) : 1;
    const wob = Math.sin(t * 7 + e.seed * 5);
    let sx = 1 + wob * 0.05, sy = 1 - wob * 0.05;
    if (e.eating) { const k = Math.abs(Math.sin(t * 9)); sx += k * 0.1; sy -= k * 0.1; }
    let hop = 0;
    if (e.type === 'puff' || e.type === 'wisp') hop = 12 + Math.sin(t * 3 + e.seed * 4) * 5;
    if (e.type === 'popcorn') hop = Math.abs(Math.sin(t * 6 + e.seed)) * 16;
    if (flying) hop = e.icon ? 6 : 46 + Math.sin(t * 2 + e.seed * 3) * 5;
    if (e.jump > 0) hop = Math.sin((1 - e.jump / 0.8) * Math.PI) * 60 + 12;
    const ph = t + e.seed * 10;
    const damp = e.slowT > 0, flash = e.flash > 0;
    g.save();
    const ghosty = (e.type === 'wisp' && (e.x == null || e.x > 6.5)) || e.ghostT > 0;
    if (ghosty) g.globalAlpha *= 0.35 + Math.sin(t * 4 + e.seed) * 0.1; else if (e.type === 'wisp') g.globalAlpha *= 0.85;
    shadow(28 * sc * (flying ? 0.6 : 1), 34);
    g.translate(0, -hop);
    g.scale(sc * sx * hpK, sc * sy * hpK); g.translate(0, (1 - sy) * 30);
    const look = lay && lay.portrait ? 0 : -0.6;
    if (e.type === 'flicker') {
      // tiny feet
      g.fillStyle = '#c8320a'; const st = Math.sin(t * 12 + e.seed * 6) * 4;
      g.beginPath(); g.ellipse(-12 + st, 34, 8, 4, 0, 0, TAU); g.ellipse(12 - st, 34, 8, 4, 0, 0, TAU); g.fill();
      drawFlame(30, 66, ph, damp, flash);
      eyes(-4, 6, 9, 7, blinkOf(e.seed), look); cheeks(-4, 17, 15, 4.5, 'rgba(255,80,60,0.55)'); smile(-4, 20, 8, e.eating ? 0.9 : 0.2);
    } else if (e.type === 'campfire') {
      const st = Math.sin(t * 10 + e.seed * 6) * 5;
      g.strokeStyle = '#4a2a0a'; g.lineWidth = 5; g.lineCap = 'round';
      g.beginPath(); g.moveTo(-10, 22); g.lineTo(-12 + st, 36); g.moveTo(10, 22); g.lineTo(12 - st, 36); g.stroke();
      g.save(); g.translate(0, -10); g.scale(0.8, 0.8); drawFlame(30, 60, ph, damp, flash); g.restore();
      eyes(-4, -6, 8, 6, blinkOf(e.seed), look); smile(-4, 6, 7, e.eating ? 0.9 : 0.2);
      if (e.armor > 0) {
        const cr = e.armor < FOES.campfire.armor * 0.5;
        const log = (rot, yy) => {
          g.save(); g.translate(0, yy); g.rotate(rot);
          g.fillStyle = lgV(-7, 7, ['#c88a4a', '#7a4a1a']); g.strokeStyle = '#3a1e06'; g.lineWidth = 3; rr(-30, -7, 60, 14, 7); g.fill(); g.stroke();
          g.fillStyle = '#e8c08a'; g.beginPath(); g.ellipse(28, 0, 4, 6, 0, 0, TAU); g.fill(); g.stroke();
          g.strokeStyle = '#a86a2a'; g.lineWidth = 1.2; g.beginPath(); g.ellipse(28, 0, 1.8, 3, 0, 0, TAU); g.stroke();
          g.restore();
        };
        log(0.32, 20); if (!cr) log(-0.32, 20); else log(-0.1, 26);
      } else { g.fillStyle = '#6a4a2a'; g.beginPath(); g.ellipse(0, 24, 18, 6, 0, 0, TAU); g.fill(); }
    } else if (e.type === 'puff') {
      const blobs = [[-18, 8, 18], [16, 8, 18], [0, -8, 22], [-12, -18, 14], [14, -16, 13], [0, 16, 18]];
      g.strokeStyle = damp ? '#3a6a9a' : '#4a4a5a'; g.lineWidth = 7;
      blobs.forEach(([x, y, r], i) => { g.beginPath(); g.arc(x + Math.sin(t * 2 + i) * 2, y, r, 0, TAU); g.stroke(); });
      blobs.forEach(([x, y, r], i) => { g.fillStyle = flash ? '#fff' : rg(x, y, r, damp ? '#f0faff' : '#f4f4f8', damp ? '#a8d0ec' : '#a8a8b8'); g.beginPath(); g.arc(x + Math.sin(t * 2 + i) * 2, y, r, 0, TAU); g.fill(); });
      // a glowing ember cheek-spark
      g.fillStyle = `rgba(255,${140 + Math.sin(t * 8) * 40 | 0},40,0.9)`; g.beginPath(); g.arc(18, -26, 4, 0, TAU); g.fill();
      eyes(-4, 0, 9, 6.5, blinkOf(e.seed), look); cheeks(-4, 11, 15, 4); smile(-4, 13, 7, 0.3);
    } else if (e.type === 'ember') {
      g.save(); g.translate(0, -26); g.scale(0.5, 0.5); drawFlame(30, 60, ph, damp, flash); g.restore();
      g.fillStyle = flash ? '#fff' : rg(0, 6, 36, damp ? '#8ab0d0' : '#a83a2a', damp ? '#2a3a5a' : '#3a1410'); g.strokeStyle = '#1a0806'; g.lineWidth = 3.5;
      g.beginPath(); g.ellipse(0, 8, 33, 28, 0, 0, TAU); g.fill(); g.stroke();
      if (!damp) {
        const glowA = 0.6 + Math.sin(t * 5 + e.seed) * 0.3;
        g.strokeStyle = `rgba(255,160,40,${glowA})`; g.lineWidth = 3;
        g.beginPath(); g.moveTo(-22, -4); g.lineTo(-10, 4); g.lineTo(-16, 18); g.moveTo(14, -10); g.lineTo(20, 4); g.lineTo(28, 8); g.moveTo(4, 26); g.lineTo(10, 18); g.stroke();
      }
      eyes(-5, 4, 9, 6.5, blinkOf(e.seed), look); cheeks(-5, 15, 16, 4.5, 'rgba(255,110,60,0.6)'); smile(-5, 18, 8, e.eating ? 0.9 : 0.2);
    } else if (e.type === 'lantern') {
      g.fillStyle = '#4a3a2a'; g.strokeStyle = '#1a0e06'; g.lineWidth = 3; rr(-22, 22, 44, 10, 4); g.fill(); g.stroke(); rr(-16, -40, 32, 8, 3); g.fill(); g.stroke();
      g.strokeStyle = '#4a3a2a'; g.lineWidth = 3; g.beginPath(); g.arc(0, -44, 8, Math.PI, TAU); g.stroke();
      g.save(); g.translate(0, 0); g.scale(0.62, 0.62); drawFlame(30, 60, ph, damp, flash); g.restore();
      eyes(-3, -2, 7, 5.5, blinkOf(e.seed), look); smile(-3, 8, 6, e.eating ? 0.9 : 0.2);
      if (e.shield > 0) { g.fillStyle = `rgba(200,235,255,${0.25 + 0.25 * e.shield / e.shieldMax})`; g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 2.5; rr(-20, -32, 40, 54, 8); g.fill(); g.stroke(); g.strokeStyle = '#4a3a2a'; g.lineWidth = 3; g.beginPath(); g.moveTo(-20, -32); g.lineTo(-20, 22); g.moveTo(20, -32); g.lineTo(20, 22); g.stroke(); g.fillStyle = 'rgba(255,255,255,0.7)'; g.beginPath(); g.ellipse(-12, -16, 3, 10, 0.2, 0, TAU); g.fill(); }
    } else if (e.type === 'kite') {
      if (flying) {
        g.strokeStyle = '#8a6a4a'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -20); g.quadraticCurveTo(6, -40, 0, -58); g.stroke();
        g.fillStyle = rg(-6, -82, 30, '#fff6d0', '#ff9a3a'); g.strokeStyle = '#a8401a'; g.lineWidth = 3; rr(-20, -104, 40, 46, 12); g.fill(); g.stroke();
        g.strokeStyle = 'rgba(168,64,26,0.5)'; g.lineWidth = 2; g.beginPath(); g.moveTo(-8, -102); g.lineTo(-8, -60); g.moveTo(8, -102); g.lineTo(8, -60); g.stroke();
        g.fillStyle = `rgba(255,230,120,${0.5 + Math.sin(t * 5) * 0.2})`; g.beginPath(); g.arc(0, -72, 7, 0, TAU); g.fill();
      }
      drawFlame(24, 52, ph, damp, flash);
      eyes(-3, 8, 7, 5.5, blinkOf(e.seed), look); cheeks(-3, 17, 12, 3.5, 'rgba(255,80,60,0.55)'); smile(-3, 19, 6, 0.3);
    } else if (e.type === 'popcorn') {
      const kern = (x, y, r) => { g.fillStyle = flash ? '#fff' : rg(x, y, r, '#fffdf0', '#f2e0a0'); g.strokeStyle = '#a8801a'; g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.stroke(); };
      [[-16, 6, 15], [16, 6, 15], [0, -12, 18], [-12, -24, 11], [12, -22, 11], [0, 18, 15]].forEach(([x, y, r]) => kern(x, y, r));
      g.fillStyle = '#ffb030'; g.beginPath(); g.arc(-18, 14, 4, 0, TAU); g.arc(18, -6, 3, 0, TAU); g.fill();
      g.save(); g.translate(0, -40); g.scale(0.3, 0.3); drawFlame(30, 60, ph, damp, flash); g.restore();
      eyes(-3, 0, 8, 6, blinkOf(e.seed), look); smile(-3, 10, 6, 0.4);
    } else if (e.type === 'bonfire') {
      g.strokeStyle = '#3a1e06'; g.lineWidth = 3;
      for (const r of [-0.4, 0.4, 0]) { g.save(); g.translate(0, 24); g.rotate(r); g.fillStyle = lgV(-7, 7, ['#c88a4a', '#7a4a1a']); rr(-32, -7, 64, 14, 7); g.fill(); g.stroke(); g.restore(); }
      drawFlame(36, 76, ph, damp, flash);
      g.fillStyle = '#ff7ab8'; g.strokeStyle = '#8a1a4a'; g.lineWidth = 2.5; g.beginPath(); g.ellipse(-12, -40, 10, 6, -0.4, 0, TAU); g.ellipse(12, -40, 10, 6, 0.4, 0, TAU); g.fill(); g.stroke(); g.beginPath(); g.arc(0, -40, 4.5, 0, TAU); g.fill(); g.stroke();
      eyes(-4, -4, 10, 7, blinkOf(e.seed), look); cheeks(-4, 8, 17, 5, 'rgba(255,80,60,0.55)'); smile(-4, 11, 8, e.eating ? 0.9 : 0.3);
    } else if (e.type === 'kettle') {
      g.fillStyle = flash ? '#fff' : rg(-6, 0, 40, '#e8eef8', '#8a98b0'); g.strokeStyle = '#2a3448'; g.lineWidth = 3.5;
      g.beginPath(); g.ellipse(0, 8, 30, 26, 0, 0, TAU); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(-28, 2); g.quadraticCurveTo(-46, -4, -44, -20); g.lineWidth = 6; g.stroke(); g.lineWidth = 3.5;
      g.beginPath(); g.arc(0, -16, 12, Math.PI, TAU); g.stroke(); g.fillStyle = '#c81e1e'; g.beginPath(); g.arc(0, -20, 4, 0, TAU); g.fill();
      g.fillStyle = 'rgba(240,244,250,0.8)'; for (let i = 0; i < 3; i++) { const k = (t * 0.8 + i / 3) % 1; g.beginPath(); g.arc(-44 - k * 10, -24 - k * 30, 4 + k * 6, 0, TAU); g.fill(); }
      g.save(); g.translate(0, 34); g.scale(0.5, 0.25); drawFlame(40, 40, ph, damp, flash); g.restore();
      eyes(-2, 4, 9, 6.5, blinkOf(e.seed), look); cheeks(-2, 15, 15, 4); smile(-2, 18, 7, e.eating ? 0.9 : 0.2);
    } else if (e.type === 'wisp') {
      const blobs = [[-14, 8, 16], [14, 8, 16], [0, -8, 20], [0, 18, 14]];
      blobs.forEach(([x, y, r], i) => { g.fillStyle = flash ? '#fff' : rg(x, y, r, '#f0f0ff', '#8a8ab8'); g.beginPath(); g.arc(x + Math.sin(t * 2 + i) * 3, y, r, 0, TAU); g.fill(); });
      g.strokeStyle = 'rgba(120,120,180,0.5)'; g.lineWidth = 3; g.beginPath(); g.moveTo(-10, 30); g.quadraticCurveTo(0, 44 + Math.sin(t * 4) * 4, 10, 30); g.stroke();
      eyes(-3, 0, 8, 6, blinkOf(e.seed), look); smile(-3, 10, 6, 0.3);
    } else if (e.type === 'lava') {
      g.fillStyle = flash ? '#fff' : rg(0, 4, 40, '#ffb04a', '#c8320a'); g.strokeStyle = '#5a1004'; g.lineWidth = 3.5;
      g.beginPath(); g.moveTo(-34, 30); g.quadraticCurveTo(-38, -26, 0, -28); g.quadraticCurveTo(38, -26, 34, 30); g.quadraticCurveTo(18, 38, 0, 32); g.quadraticCurveTo(-18, 38, -34, 30); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = 'rgba(80,20,10,0.45)'; [[-14, -10, 5], [16, 4, 6], [-4, 18, 4]].forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); });
      g.fillStyle = 'rgba(255,240,180,0.6)'; g.beginPath(); g.ellipse(-16, -16, 5, 9, 0.5, 0, TAU); g.fill();
      eyes(-4, -2, 10, 7, blinkOf(e.seed), look); cheeks(-4, 10, 17, 5, 'rgba(255,200,80,0.6)'); smile(-4, 14, 8, e.eating ? 0.9 : 0.2);
    } else if (e.type === 'magmo') {
      g.save(); g.translate(0, -30); g.scale(0.9, 0.7); drawFlame(36, 64, ph, damp, flash); g.restore();
      const BL = [['#8a3a2a', '#2a0e0a'], ['#5a7a3a', '#1a2a0a'], ['#c8843a', '#4a2a0a'], ['#8aa8c8', '#2a3a5a'], ['#a84ac8', '#2a0a4a'], ['#c83a1a', '#3a0602']][e.boss || 0];
      g.fillStyle = flash ? '#fff' : rg(0, 6, 42, BL[0], BL[1]); g.strokeStyle = '#120402'; g.lineWidth = 3.5;
      g.beginPath(); g.moveTo(-38, 30); g.quadraticCurveTo(-46, -20, -10, -26); g.quadraticCurveTo(30, -34, 40, 0); g.quadraticCurveTo(46, 30, 30, 34); g.quadraticCurveTo(0, 40, -38, 30); g.closePath(); g.fill(); g.stroke();
      const glowA = 0.7 + Math.sin(t * 4) * 0.25;
      g.strokeStyle = `rgba(255,${150 + Math.sin(t * 6) * 50 | 0},30,${glowA})`; g.lineWidth = 3.5; g.lineCap = 'round';
      g.beginPath(); g.moveTo(-30, -8); g.lineTo(-18, 0); g.lineTo(-24, 16); g.moveTo(20, -16); g.lineTo(28, -2); g.lineTo(38, 4); g.moveTo(0, 30); g.lineTo(8, 20); g.lineTo(20, 24); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.18)'; g.beginPath(); g.ellipse(-18, -14, 8, 5, -0.4, 0, TAU); g.fill();
      eyes(-4, 0, 12, 8, blinkOf(e.seed), look, 1); cheeks(-4, 13, 19, 5, 'rgba(255,120,60,0.6)'); smile(-4, 17, 10, e.eating || e.throwT < 0.6 ? 0.9 : 0.3);
      if (e.boss > 0) magmoHat(e.boss);
    }
    if (damp) { g.fillStyle = 'rgba(80,170,240,0.9)'; for (let i = 0; i < 3; i++) { const yy = ((t * 40 + i * 20) % 50) - 20; g.beginPath(); g.ellipse(-24 + i * 24, yy, 2.5, 4, 0, 0, TAU); g.fill(); } }
    g.restore();
  }

  // ---------- Entities ----------
  function addCrew(type, row, col) {
    const d = CREW[type];
    const hp = Math.round(d.hp * (1 + meta.upg.hp * 0.2) * (d.hp >= 999 ? 1 : pMul(type)));
    const p = { type, row, col, x: col + 0.5, hp, maxHp: hp, timer: type === 'hydrant' ? 3.5 : type === 'tower' ? 4.5 : rnd(0.2, 0.6), kick: 0, hurtT: 0, seed: Math.random(), pop: 0.4, fuse: type === 'foam' ? 0.9 : type === 'truck' ? 0.8 : -1, spin: 0, arm: type === 'puddle' ? 9 : 0 };
    crew.push(p);
    for (let i = 0; i < 10; i++) part(row, col + 0.5, { col: i % 2 ? '#8ad0ff' : '#ffffff', sp: 2.2, life: 0.6, size: 0.06, grav: 6 });
    return p;
  }
  function putShell(p) {
    p.shell = p.shellMax = Math.round(CREW.blanket.hp * (1 + meta.upg.hp * 0.2) * pMul('blanket')); p.pop = 0.4;
    for (let i = 0; i < 10; i++) part(p.row, p.x, { col: i % 2 ? '#ffb04a' : '#e8eef8', sp: 2.2, life: 0.6, size: 0.06, grav: 6 });
  }
  function crewAt(row, col) { return crew.find(p => p.row === row && p.col === col); }
  function addFoe(type, row, x = 9.5, small = false) {
    const d = FOES[type];
    const lvMul = type === 'magmo' ? 1 + (levelMul(level) - 1) * 0.6 : levelMul(level);
    const e = { type, row, x, hp: d.hp * lvMul * (small ? 0.45 : 1), maxHp: d.hp * lvMul * (small ? 0.45 : 1), armor: (d.armor || 0) * lvMul, eating: null, slowT: 0, flash: 0, seed: Math.random(), jumped: false, jump: 0, small, spawnT: 0, ignT: 2.2, throwT: 7 };
    if (type === 'magmo') { Sound.boss(); e.boss = G.world; e.skillT = 5; e.summonT = 6; }
    if (d.shield) e.shield = e.shieldMax = d.shield * lvMul;
    if (d.balloon) { e.fly = true; e.balloon = d.balloon * lvMul; }
    if (type === 'bonfire') { e.babyT = 5; e.babies = 0; }
    e.lastHit = 0;
    foes.push(e);
    return e;
  }
  function part(row, x, o) {
    if (parts.length > 450) return;
    const a = rnd(0, TAU), s = (o.sp || 2) * rnd(0.4, 1);
    parts.push({ row, x, ox: o.ox || 0, oy: o.oy || 0, vx: Math.cos(a) * s, vy: Math.sin(a) * s - (o.up || 1.5), life: o.life || 0.6, max: o.life || 0.6, col: o.col, size: o.size || 0.07, grav: o.grav == null ? 5 : o.grav, star: o.star, steam: o.steam });
  }
  function steam(row, x, n = 6) { for (let i = 0; i < n; i++) part(row, x + rnd(-0.2, 0.2), { col: 'rgba(240,244,250,0.9)', sp: 1, size: rnd(0.08, 0.15), up: 2.2, grav: -1.5, life: rnd(0.7, 1.1), steam: true }); }
  function floatTxt(row, x, s, col = '#fff') { floats.push({ row, x, s, col, life: 1.1 }); }
  function spawnDrop(row, x, val = 25, fromSky = false) {
    drops.push({ row: clamp(row + (fromSky ? 0 : rnd(-0.2, 0.2)), -0.2, 4.2), x: clamp(x + (fromSky ? 0 : rnd(-0.3, 0.4)), 0.3, 8.7), val, fall: fromSky ? 1 : 0, pop: fromSky ? 0 : 1, life: 9, fly: -1, seed: Math.random() });
  }

  // ---------- Fire patches (the twist: fire spreads to neighbour tiles if you don't put it out) ----------
  function fireAt(row, col) { return fires.find(f => f.row === row && f.col === col); }
  function ignite(row, col, start = 0.2) {
    if (row < 0 || row >= ROWS || col < 0 || col >= COLS) return null;
    if (fires.length >= 7) return null;
    let f = fireAt(row, col);
    if (f) { f.int = Math.max(f.int, start); return f; }
    f = { row, col, int: start, spreadT: 5.5, life: 20, seed: Math.random() };
    fires.push(f); Sound.crackle();
    if (!meta.seenFire && G.fireHelp === 0) { G.fireHelp = 1; showBanner('Tap fires to put them out!'); }
    return f;
  }
  function douse(f, byPlayer = false) {
    const i = fires.indexOf(f); if (i < 0) return;
    fires.splice(i, 1); Sound.hiss(); steam(f.row, f.col + 0.5, 10);
    for (let k = 0; k < 6; k++) part(f.row, f.col + 0.5, { col: '#8ad0ff', sp: 2.5, size: 0.05, life: 0.4 });
    if (byPlayer) { floatTxt(f.row, f.col + 0.5, 'Psssh!', '#d8f2ff'); if (G.fireHelp === 1) { G.fireHelp = 2; meta.seenFire = true; meta.save(); } }
  }

  function popKite(e) {
    e.fly = false; e.jump = 0.5; Sound.splash(); floatTxt(e.row, e.x, 'Pop!', '#fff0d0');
    for (let i = 0; i < 10; i++) part(e.row, e.x, { col: i % 2 ? '#ffb030' : '#fff6d0', sp: 3, size: 0.07, up: 3 });
  }
  function hittable(e, kind) {
    if (e.ghostT > 0) return false;
    if (e.type === 'wisp' && e.x > 6.5) return false;
    if (e.fly) return kind === 'blast' || kind === 'drone' || kind === 'pierce' || kind === 'bigballoon' || kind === 'burst';
    return true;
  }
  function damage(e, amt, kind) {
    e.lastHit = G.time;
    if (e.shield > 0 && !kind) { const a = Math.min(e.shield, amt * (1 + meta.upg.dmg * 0.15)); e.shield -= a; amt -= a / (1 + meta.upg.dmg * 0.15); e.flash = 0.06; Sound.drip(); if (e.shield <= 0) { for (let i = 0; i < 8; i++) part(e.row, e.x - 0.2, { col: '#e8f6ff', sp: 3, size: 0.07 }); Sound.splash(); floatTxt(e.row, e.x, 'Glass off!', '#e8f6ff'); } if (amt <= 0) return; }
    if (e.fly) { e.balloon -= amt * (1 + meta.upg.dmg * 0.15); e.flash = 0.06; if (e.balloon <= 0) popKite(e); return; }
    amt *= 1 + meta.upg.dmg * 0.15;
    if (e.armor > 0) { const a = Math.min(e.armor, amt); e.armor -= a; amt -= a; if (e.armor <= 0) { for (let i = 0; i < 8; i++) part(e.row, e.x, { col: '#a86a2a', sp: 3, size: 0.07 }); Sound.splash(); } }
    e.hp -= amt; e.flash = 0.08;
    if (Math.random() < 0.35) steam(e.row, e.x, 1);
    if (kind !== 'quiet') Sound.drip();
    if (e.hp <= 0 && !e.dead) kill(e);
  }
  function kill(e) {
    e.dead = true; G.killed++;
    steam(e.row, e.x, e.type === 'magmo' ? 24 : 10);
    for (let i = 0; i < 10; i++) part(e.row, e.x, { col: i % 2 ? '#ffb030' : '#8ad0ff', sp: 3, size: rnd(0.04, 0.08), up: 2 });
    for (let i = 0; i < 4; i++) part(e.row, e.x, { col: '#ffe14a', sp: 2.5, size: 0.09, star: true, up: 2.5 });
    Sound.hiss();
    if (e.type === 'ember' && !e.small) { addFoe('flicker', e.row, e.x + 0.15, true); const z = addFoe('flicker', e.row, e.x + 0.55, true); z.spawnT = 0.3; }
    if (e.type === 'magmo') { shake = 0.6; Platform.happytime(); for (let i = 0; i < 4; i++) spawnDrop(e.row, e.x, 25); showBanner(BOSS_NAMES[e.boss || 0] + ' cooled down!'); for (let i = 0; i < 30; i++) part(e.row, e.x, { col: ['#ffe14a', '#8ad0ff', '#ffffff', '#ff8a6a'][i % 4], sp: 5, size: 0.1, star: i % 2 === 0, up: 3 }); }
    else if (FOES[e.type].ignite && !e.small && Math.random() < 0.15) ignite(e.row, clamp(Math.floor(e.x), 0, 8), 0.15);
    else if (Math.random() < 0.12) spawnDrop(e.row, e.x, 15);
  }

  // ---------- Update ----------
  function update(dt) {
    t += dt; G.time += dt;
    if (G.bannerT > 0) G.bannerT -= dt;
    while (G.spawnIdx < G.schedule.length && G.schedule[G.spawnIdx].t <= G.time) {
      const s = G.schedule[G.spawnIdx++];
      if (s.flag) { showBanner(s.flag); Sound.wave(); }
      else {
        const e = addFoe(s.type, s.row); if (s.boss != null) e.boss = s.boss;
        const key = s.type === 'magmo' ? 'boss' + (e.boss || 0) : s.type;
        if (!meta.seen[key] && (FOE_TIPS[s.type] || (s.type === 'magmo' && e.boss > 0))) { G.intro = { type: s.type, boss: e.boss || 0, key }; paused = true; }
      }
    }
    G.skyT -= dt;
    if (G.skyT <= 0) { G.skyT = rnd(7, 10) * WORLDS[G.world].rain; spawnDrop(Math.floor(rnd(0, 5)), rnd(1, 8.5), 25, true); }
    for (const k in G.cds) G.cds[k] = Math.max(0, G.cds[k] - dt);
    // crew
    for (let i = crew.length - 1; i >= 0; i--) {
      const p = crew[i];
      p.kick = Math.max(0, p.kick - dt * 4); p.hurtT -= dt; p.pop = Math.max(0, p.pop - dt);
      if (p.hp <= 0) { crew.splice(i, 1); steam(p.row, p.x, 6); for (let k = 0; k < 8; k++) part(p.row, p.x, { col: '#8a8a9a', sp: 2.5, size: 0.07 }); Sound.whoosh(); continue; }
      const d = CREW[p.type];
      if (p.frozenT > 0) { p.frozenT -= dt; if (p.type !== 'foam' && p.type !== 'truck') continue; }
      if (p.type === 'hydrant') { p.timer -= dt; if (p.timer <= 0) { p.timer = 10 / (1 + plv('hydrant') * 0.06); spawnDrop(p.row, p.x, 25); Sound.tone(880, 0.1, 'sine', 0.12, 1320); } continue; }
      if (p.type === 'tower') { p.timer -= dt; if (p.timer <= 0) { p.timer = 11 / (1 + plv('tower') * 0.06); spawnDrop(p.row, p.x, 50); Sound.tone(660, 0.12, 'sine', 0.14, 1320); } continue; }
      if (p.type === 'foam') { p.fuse -= dt; if (p.fuse <= 0) { foamBurst(p); crew.splice(i, 1); } continue; }
      if (p.type === 'truck') { p.fuse -= dt; if (p.fuse <= 0) { truckRun(p); crew.splice(i, 1); } continue; }
      if (p.type === 'sandbag' || p.type === 'door' || p.type === 'whistle' || p.type === 'blanket' || TRAPS[p.type]) continue;
      if (p.type === 'puddle') {
        if (p.arm > 0) { p.arm -= dt; if (p.arm <= 0) { p.pop = 0.4; Sound.tone(520, 0.12, 'sine', 0.15, 880); } continue; }
        if (foes.some(e => !e.dead && !e.fly && e.row === p.row && Math.abs(e.x - p.x) < 0.7 && e.jump <= 0)) {
          Sound.splash(); Sound.foam(); shake = 0.25;
          for (const e of foes) if (!e.dead && e.row === p.row && Math.abs(e.x - p.x) <= 0.9) damage(e, (e.type === 'magmo' ? 900 : 700) * pMul('puddle') * (e.type === 'magmo' ? 1 : levelMul(level)), 'quiet');
          const f = fireAt(p.row, p.col); if (f) douse(f);
          for (let k = 0; k < 24; k++) part(p.row, p.x + rnd(-0.5, 0.5), { col: ['#2f8fe0', '#bfe8ff', '#ffffff', '#6ac0ff'][k % 4], sp: 3.2, size: rnd(0.05, 0.11), up: 2.2, star: k % 6 === 0 });
          floatTxt(p.row, p.x, 'SPLASH!', '#d8f2ff'); crew.splice(i, 1);
        }
        continue;
      }
      if (p.type === 'medic') {
        p.timer -= dt;
        if (p.timer <= 0) {
          p.timer = 1;
          for (const q of crew) if (q !== p && Math.abs(q.row - p.row) <= 1 && Math.abs(q.col - p.col) <= 1 && q.hp < q.maxHp && q.hp > 0 && !TRAPS[q.type]) {
            q.hp = Math.min(q.maxHp, q.hp + (14 + q.maxHp * 0.012) * pMul('medic')); p.kick = 0.6;
            if (Math.random() < 0.6) part(q.row, q.x, { col: '#ff8aa8', sp: 1, size: 0.05, up: 2.2, grav: -1, life: 0.6, star: true });
          }
        }
        continue;
      }
      if (p.type === 'fan') {
        p.timer -= dt; p.puff = Math.max(0, (p.puff || 0) - dt); p.spin += dt * (p.puff > 0 ? 25 : 4);
        if (p.timer <= 0) {
          const near = foes.filter(e => !e.dead && e.row === p.row && e.x - p.x > -0.15 && e.x - p.x < 1.6 && e.type !== 'magmo' && e.jump <= 0 && !e.fly);
          if (near.length) {
            p.timer = 3.5; p.puff = 0.8; p.kick = 1; Sound.whoosh();
            for (const e of near) { e.x = Math.min(9.3, e.x + 1.2); e.eating = null; e.slowT = Math.max(e.slowT, 0.6); damage(e, 10 * pMul('fan'), 'quiet'); }
            for (let k = 0; k < 14; k++) part(p.row, p.x + 0.4 + k * 0.08, { col: 'rgba(230,245,255,0.9)', sp: 1.6, size: rnd(0.05, 0.1), up: 0.6, grav: -0.5, life: 0.8 });
          } else p.timer = 0.2;
        }
        continue;
      }
      if (p.type === 'sprinkler') {
        p.spin += dt * 3;
        for (const f of fires) if (Math.abs(f.row - p.row) <= 1 && Math.abs(f.col - p.col) <= 1) { f.int -= dt * 0.7; if (f.int <= 0) douse(f); }
      }
      p.timer -= dt;
      if (p.timer <= 0) {
        const sk = p.type === 'cannon' ? 'blast' : p.type === 'drone' ? 'drone' : p.type === 'washer' ? 'pierce' : p.type === 'bomber' ? 'bigballoon' : p.type === 'pup' ? 'balloon' : p.type === 'sprinkler' ? 'mist' : 'jet';
        const target = foes.find(e => !e.dead && (p.type === 'triple' ? Math.abs(e.row - p.row) <= 1 : e.row === p.row) && e.x > p.x - 0.1 && e.x < 9.4 && hittable(e, sk));
        if (target) {
          p.timer = d.rate; p.kick = 1;
          if (p.type === 'pup' || p.type === 'bomber') {
            const tx = target.x - FOES[target.type].spd * 0.9;
            shots.push({ kind: 'balloon', big: p.type === 'bomber', row: p.row, x: p.x, x0: p.x, x1: Math.max(p.x + 0.3, tx), t: 0, dur: p.type === 'bomber' ? 1.0 : 0.9, dmg: d.dmg * pMul(p.type) }); Sound.balloon();
          } else if (p.type === 'triple') {
            for (const r of [p.row - 1, p.row, p.row + 1]) if (r >= 0 && r < ROWS) shots.push({ kind: 'jet', row: r, x: p.x + 0.25, dmg: d.dmg * pMul(p.type), spd: 6 });
            Sound.spray();
          } else if (p.type === 'washer') {
            shots.push({ kind: 'pierce', row: p.row, x: p.x + 0.3, dmg: d.dmg * pMul(p.type), spd: 7.5, hit: new Set() }); Sound.spray();
          } else if (p.type === 'drone') {
            shots.push({ kind: 'drone', row: p.row, x: p.x + 0.3, dmg: d.dmg * pMul(p.type), spd: 7, air: true }); Sound.spray();
          } else if (p.type === 'cannon') {
            shots.push({ kind: 'blast', row: p.row, x: p.x + 0.35, dmg: d.dmg * pMul(p.type), spd: 5.5, hit: new Set() }); Sound.cannon();
          } else {
            shots.push({ kind: p.type === 'sprinkler' ? 'mist' : 'jet', row: p.row, x: p.x + 0.3, dmg: d.dmg * pMul(p.type), spd: 6.5 });
            if (p.type === 'twins') shots.push({ kind: 'jet', row: p.row, x: p.x + 0.02, dmg: d.dmg * pMul(p.type), spd: 6.5 });
            if (p.type === 'sprinkler') Sound.mist(); else Sound.spray();
          }
        } else p.timer = 0.15;
      }
    }
    // shots
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i];
      if (s.kind === 'fireball') continue;
      if (s.kind === 'balloon') {
        s.t += dt; const k = s.t / s.dur; s.x = lerp(s.x0, s.x1, k);
        if (k >= 1) {
          for (const e of foes) if (!e.dead && hittable(e, s.big ? 'bigballoon' : 'balloon')) {
            if (e.row === s.row && Math.abs(e.x - s.x1) < (s.big ? 1.0 : 0.75)) damage(e, s.dmg, 'quiet');
            else if (s.big && Math.abs(e.row - s.row) === 1 && Math.abs(e.x - s.x1) < 0.8) damage(e, s.dmg * 0.5, 'quiet');
          }
          const fc = clamp(Math.floor(s.x1), 0, 8);
          for (const f of fires.slice()) if ((f.row === s.row && f.col === fc) || (s.big && Math.abs(f.row - s.row) <= 1 && Math.abs(f.col - fc) <= 1)) douse(f);
          for (let j = 0; j < (s.big ? 22 : 12); j++) part(s.row, s.x1, { col: j % 2 ? '#2f8fe0' : '#bfe8ff', sp: s.big ? 4 : 3, size: s.big ? 0.09 : 0.07, up: 1 });
          if (s.big) shake = Math.max(shake, 0.12);
          Sound.splash(); shots.splice(i, 1);
        }
        continue;
      }
      s.x += s.spd * dt;
      if (Math.random() < dt * 20) part(s.row, s.x - 0.1, { col: 'rgba(170,220,255,0.8)', sp: 0.4, size: 0.035, life: 0.25, grav: 2, up: 0.2 });
      if (s.x > 9.8) { shots.splice(i, 1); continue; }
      // water shots also put out fires they pass over
      const fc = Math.floor(s.x), f = fireAt(s.row, fc); if (f && s.fc !== fc) { s.fc = fc; f.int -= s.kind === 'blast' ? 1 : 0.2; if (f.int <= 0) douse(f); }
      if (s.kind === 'pierce') {
        for (const e of foes) if (!e.dead && e.row === s.row && Math.abs(e.x - s.x) < 0.3 && !s.hit.has(e) && (e.jump <= 0 || e.fly) && hittable(e, 'pierce')) { s.hit.add(e); damage(e, s.dmg); part(s.row, s.x, { col: '#e6f6ff', sp: 1.5, size: 0.04, life: 0.3 }); }
        continue;
      }
      if (s.kind === 'blast') {
        for (const e of foes) if (!e.dead && e.row === s.row && Math.abs(e.x - s.x) < 0.35 && !s.hit.has(e) && (e.jump <= 0 || e.fly) && hittable(e, 'blast')) { s.hit.add(e); damage(e, s.dmg); for (let j = 0; j < 6; j++) part(s.row, s.x, { col: '#bfe8ff', sp: 2.5, size: 0.06, life: 0.4 }); }
        continue;
      }
      const e = foes.find(e => !e.dead && e.row === s.row && Math.abs(e.x - s.x) < 0.28 && (e.jump <= 0 || s.air || e.fly) && hittable(e, s.kind));
      if (e) {
        damage(e, s.dmg);
        if (s.kind === 'mint' || s.kind === 'mist') e.slowT = 3.2;
        for (let j = 0; j < 5; j++) part(s.row, s.x, { col: s.kind === 'mist' ? '#e6f8ff' : '#6ac0ff', sp: 2, size: 0.05, life: 0.35 });
        shots.splice(i, 1);
      }
    }
    // foes
    for (let i = foes.length - 1; i >= 0; i--) {
      const e = foes[i]; const d = FOES[e.type];
      if (e.dead) { foes.splice(i, 1); continue; }
      e.flash -= dt; e.slowT -= dt; e.spawnT -= dt;
      const sp = d.spd * (e.slowT > 0 ? 0.5 : 1) * (e.small ? 1.6 : 1);
      if (e.jump > 0) { e.jump -= dt; e.x -= dt * 1.3; continue; }
      if (e.vr == null) e.vr = e.row; e.vr += (e.row - e.vr) * Math.min(1, dt * 6);
      if (e.ghostT > 0) e.ghostT -= dt;
      if (e.type === 'lava' && G.time - e.lastHit > 2 && e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.02 * dt);
      if (e.type === 'bonfire' && (e.babies || 0) < 3) { e.babyT -= dt; if (e.babyT <= 0) { e.babyT = 8; e.babies++; const b = addFoe('flicker', e.row, Math.min(9.4, e.x + 0.45), true); b.spawnT = 0.4; steam(e.row, e.x + 0.3, 3); } }
      if (e.type === 'magmo') bossSkill(e, dt);
      if (e.fly) { e.x -= sp * dt; if (e.x < 5.5) popKite(e); continue; }
      const mat = crew.find(p => TRAPS[p.type] && p.row === e.row && Math.abs(p.x - e.x) < 0.55);
      if (mat) { e.matT = (e.matT || 0) - dt; if (e.matT <= 0) { e.matT = 0.5; damage(e, 30 * pMul('mat'), 'quiet'); e.slowT = Math.max(e.slowT, 0.6); part(e.row, e.x, { col: '#8ad0ff', sp: 1.5, size: 0.04, life: 0.3 }); } }
      const food = crew.find(p => !TRAPS[p.type] && p.row === e.row && e.x - p.x < 0.62 && e.x - p.x > -0.1);
      if (food && food.type !== 'door' && ((e.type === 'puff' && !e.jumped) || (e.type === 'popcorn' && (e.jumpsN || 0) < 2))) { e.jumped = true; e.jumpsN = (e.jumpsN || 0) + 1; e.jump = 0.8; Sound.whoosh(); continue; }
      if (food && food.type === 'whistle' && e.type !== 'magmo') {
        e.wh = (e.wh || 0) + dt;
        if (e.wh > 0.7) {
          e.wh = 0; food.hp -= d.burn * 0.5; food.hurtT = 0.2; food.kick = 1;
          const opts = [e.row - 1, e.row + 1].filter(r => r >= 0 && r < ROWS);
          e.row = opts.length === 1 ? opts[0] : opts[Math.floor(Math.random() * 2)]; e.eating = null; e.x = Math.max(e.x, food.x + 0.65);
          Sound.tone(1800, 0.18, 'square', 0.06, 2200); floatTxt(e.vr, e.x, 'Tweet!', '#fff6c0');
          continue;
        }
      }
      if (food) {
        e.eating = food; let bite = d.burn * dt * (e.slowT > 0 ? 0.5 : 1);
        if (food.shell > 0) { const a = Math.min(food.shell, bite); food.shell -= a; bite -= a; if (food.shell <= 0) { for (let j = 0; j < 10; j++) part(food.row, food.x, { col: '#ffb04a', sp: 2.5, size: 0.07 }); Sound.splash(); } }
        food.hp -= bite; food.hurtT = 0.1; Sound.crackle();
        if (e.type === 'kettle' && !(food.frozenT > 0) && Math.random() < dt * 0.8) { food.frozenT = 2.5; Sound.hiss(); steam(food.row, food.x, 6); }
        if (Math.random() < dt * 5) part(food.row, food.x, { col: Math.random() < 0.5 ? '#ffb030' : '#ff6a2a', sp: 1.5, size: 0.04, life: 0.4, up: 2 });
        if (d.ignite) { e.ignT -= dt; if (e.ignT <= 0) { e.ignT = 3; ignite(food.row, food.col, 0.25); } }
      } else {
        e.eating = null; e.x -= sp * dt * (e.rollT > 0 ? 5 : 1);
      }
      if (e.type === 'magmo') {
        e.throwT -= dt;
        if (e.throwT <= 0) {
          e.throwT = 8;
          const targets = crew.filter(p => p.col < e.x - 1);
          if (targets.length) { const tp = targets[Math.floor(Math.random() * targets.length)]; shots.push({ kind: 'fireball', row: e.row, x: e.x, x0: e.x, x1: tp.col + 0.5, r0: e.row, r1: tp.row, t: 0, dur: 1.2 }); Sound.whoosh(); }
          else { const r = clamp(e.row + (Math.random() < 0.5 ? -1 : 1), 0, 4); addFoe('flicker', r, Math.min(9.3, e.x + 0.2)); steam(r, e.x, 4); }
        }
      }
      if (e.x < -0.35) {
        e.dead = true; foes.splice(i, 1); G.hearts--; shake = 0.4; Sound.bell();
        for (let j = 0; j < 12; j++) part(e.row, 0, { col: '#ff8a5a', sp: 3, size: 0.07 });
        floatTxt(e.row, 0.4, 'Oh no!', '#ffb0a0');
        if (G.hearts <= 0) lose();
      }
    }
    // fires
    for (let i = fires.length - 1; i >= 0; i--) {
      const f = fires[i];
      f.life -= dt;
      if (f.life <= 0) { douse(f); continue; } // they burn out on their own eventually (kid friendly)
      f.int = Math.min(1, f.int + dt * 0.22);
      const p = crewAt(f.row, f.col);
      if (p && p.type !== 'foam' && !TRAPS[p.type]) { if (p.shell > 0) p.shell -= dt * 10 * f.int; else p.hp -= dt * 10 * f.int; p.hurtT = 0.1; }
      if (f.int >= 1) {
        f.spreadT -= dt;
        if (f.spreadT <= 0) {
          f.spreadT = WORLDS[G.world].spread;
          const opts = [[f.row - 1, f.col], [f.row + 1, f.col], [f.row, f.col - 1]].filter(([r, c]) => r >= 0 && r < ROWS && c >= 0 && !fireAt(r, c));
          if (opts.length) { const [r, c] = opts[Math.floor(Math.random() * opts.length)]; ignite(r, c, 0.15); for (let k = 0; k < 5; k++) part(r, c + 0.5, { col: '#ffb030', sp: 2, size: 0.05, up: 2 }); }
        }
      }
      if (Math.random() < dt * 3 * f.int) part(f.row, f.col + 0.5 + rnd(-0.3, 0.3), { col: Math.random() < 0.5 ? '#ffd24a' : '#ff7a2a', sp: 0.5, size: 0.035, up: 2.2, grav: -0.5, life: 0.6 });
    }
    // drops
    for (let i = drops.length - 1; i >= 0; i--) {
      const dr = drops[i];
      if (dr.fly >= 0) { dr.fly += dt * 2.2; if (dr.fly >= 1) { G.water += dr.val; drops.splice(i, 1); } continue; }
      if (dr.fall > 0) dr.fall = Math.max(0, dr.fall - dt * 0.55);
      dr.pop = Math.max(0, dr.pop - dt * 2);
      dr.life -= dt;
      if (dr.life <= 0) collectDrop(dr);
    }
    for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.life -= dt; if (p.life <= 0) { parts.splice(i, 1); continue; } p.vy += p.grav * dt; p.ox += p.vx * dt; p.oy += p.vy * dt; }
    for (let i = floats.length - 1; i >= 0; i--) { floats[i].life -= dt; if (floats[i].life <= 0) floats.splice(i, 1); }
    if (shake > 0) shake -= dt;
    if (G.help >= 0) {
      if (G.help === 0 && crew.some(p => p.type === 'hydrant')) G.help = 1;
      if (G.help === 1 && crew.some(p => p.type === 'rookie')) G.help = 2;
      if (G.help === 2 && G.time > 40) G.help = -1;
    }
    if (!G.won && !G.lost && G.spawnIdx >= G.schedule.length && foes.length === 0) win();
  }
  // fireball flight handled in its own pass so we can land on another row
  function updateFireballs(dt) {
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i]; if (s.kind !== 'fireball') continue;
      s.t += dt; const k = s.t / s.dur; s.x = lerp(s.x0, s.x1, k); s.rowF = lerp(s.r0, s.r1, k);
      if (Math.random() < dt * 30) part(s.rowF, s.x, { col: Math.random() < 0.5 ? '#ffd24a' : '#ff5a1a', sp: 0.6, size: 0.05, life: 0.4, up: 0, grav: 0, oy: -Math.sin(k * Math.PI) * 4 });
      if (k >= 1) { shots.splice(i, 1); ignite(s.r1, Math.floor(s.x1), 0.4); shake = 0.2; for (let j = 0; j < 10; j++) part(s.r1, s.x1, { col: '#ff8a2a', sp: 3, size: 0.06 }); }
    }
  }

  function bossSkill(e, dt) {
    const b = e.boss || 0;
    if (e.rollT > 0) e.rollT -= dt;
    if (b === 0) return;
    e.summonT -= dt;
    if (e.summonT <= 0) { e.summonT = 10; const r = clamp(e.row + (Math.random() < 0.5 ? -1 : 1), 0, 4); const k = level >= (FOE_UNLOCK[BOSS_SUMMON[b]] || 1) ? BOSS_SUMMON[b] : 'flicker'; addFoe(k, r, Math.min(9.3, e.x + 0.2)); steam(r, e.x, 4); }
    e.skillT -= dt; if (e.skillT > 0) return;
    e.skillT = b === 5 ? 8 : 9;
    const near = crew.filter(p => !TRAPS[p.type] && Math.abs(p.row - e.row) <= 2);
    if (b === 1) {
      for (let i = 0; i < 2 && near.length; i++) { const p = near.splice(Math.floor(Math.random() * near.length), 1)[0]; p.frozenT = 2.5; floatTxt(p.row, p.x, 'zZz', '#e8e0ff'); steam(p.row, p.x, 5); }
      Sound.tone(500, 0.3, 'sine', 0.12, 250);
    } else if (b === 2) { e.rollT = 1.2; floatTxt(e.row, e.x, 'Roll!', '#ffe0a0'); Sound.whoosh(); }
    else if (b === 3) { if (near.length) { const c = near[Math.floor(Math.random() * near.length)]; for (const p of crew) if (Math.abs(p.row - c.row) <= 1 && Math.abs(p.col - c.col) <= 1 && !TRAPS[p.type]) { p.frozenT = 3; steam(p.row, p.x, 3); } Sound.hiss(); } }
    else if (b === 4) { e.ghostT = 3; Sound.tone(900, 0.4, 'sine', 0.08, 400); }
    else if (b === 5) { for (const o of foes) if (!o.dead && o !== e && Math.abs(o.row - e.row) <= 2 && Math.abs(o.x - e.x) < 3) { o.hp = Math.min(o.maxHp, o.hp + o.maxHp * 0.25); part(o.row, o.x, { col: '#ffb060', sp: 1, size: 0.07, star: true, grav: -1 }); } floatTxt(e.row, e.x, 'Warm!', '#ffd0a0'); Sound.tone(300, 0.3, 'triangle', 0.1, 600); }
  }
  function truckRun(p) {
    Sound.cannon(); Sound.foam(); shake = 0.35;
    for (const e of foes) if (!e.dead && e.row === p.row) { if (e.fly) popKite(e); damage(e, (e.type === 'magmo' ? 900 : 1300) * pMul('truck'), 'quiet'); }
    for (const f of fires.slice()) if (f.row === p.row) douse(f);
    for (let i = 0; i < 46; i++) part(p.row + rnd(-0.25, 0.25), rnd(0.2, 9.2), { col: ['#2f8fe0', '#bfe8ff', '#ffffff', '#6ac0ff'][i % 4], sp: 2.2, size: rnd(0.07, 0.14), up: 1.5, grav: 1, life: 0.9 });
    floatTxt(p.row, p.x + 1.5, 'WHOOSH!', '#d8f2ff');
  }
  function foamBurst(p) {
    Sound.foam(); shake = 0.45;
    for (const e of foes) if (!e.dead && Math.abs(e.row - p.row) <= 1 && Math.abs(e.x - p.x) <= 1.5) { if (e.fly) popKite(e); damage(e, 1200 * pMul('foam'), 'quiet'); }
    for (const f of fires.slice()) if (Math.abs(f.row - p.row) <= 1 && Math.abs(f.col - p.col) <= 1) douse(f);
    for (let i = 0; i < 46; i++) part(p.row + rnd(-1, 1), p.x + rnd(-1.2, 1.2), { col: ['#ffffff', '#e6f6ff', '#bfe8ff', '#ffffff'][i % 4], sp: 3, size: rnd(0.07, 0.16), up: 1.5, grav: 1, life: rnd(0.8, 1.3), star: i % 9 === 0 });
    floatTxt(p.row, p.x, 'FOAM!', '#ffffff');
  }

  function collectDrop(dr) { if (dr.fly >= 0) return; dr.fly = 0; const [sx, sy] = dropPos(dr); dr.sx = sx; dr.sy = sy; Sound.collect(); floatTxt(dr.row, dr.x, '+' + dr.val, '#bfe8ff'); }
  function dropPos(dr) {
    const [x, y] = scr(dr.row, dr.x);
    const fallOff = dr.fall * dr.fall * (lay.by + lay.cell * 3);
    const bob = Math.sin(t * 3 + dr.seed * 6) * lay.cell * 0.04;
    return [x, y - fallOff - dr.pop * lay.cell * 0.4 + bob];
  }

  function win() {
    G.won = true; Sound.win(); Platform.happytime();
    const stars = G.hearts;
    const reward = 40 + level * 12 + stars * 10;
    meta.coins += reward; G.reward = reward; G.stars = stars;
    meta.stars[level - 1] = Math.max(meta.stars[level - 1] || 0, stars);
    const firstClear = meta.unlocked === level;
    if (meta.unlocked === level && level < NLEVELS) meta.unlocked = level + 1;
    G.newCrew = firstClear && level < NLEVELS ? (crewForLevel(level + 1).find(k => !crewForLevel(level).includes(k)) || null) : null;
    meta.save();
    setTimeout(() => setState('win'), 900);
  }
  function lose() {
    if (G.lost) return; G.lost = true; Sound.lose(); deathCount++;
    setTimeout(() => {
      setState('lose');
    }, 700);
  }

  function continueLevel() {
    G.continued = true; G.lost = false; G.hearts = 1;
    for (let i = foes.length - 1; i >= 0; i--) { const e = foes[i]; if (e.x < 4 && e.type !== 'magmo') { for (let k = 0; k < 6; k++) part(e.row, e.x, { col: '#cfefff', sp: 2, size: 0.06 }); foes.splice(i, 1); } else if (e.x < 4) e.x = 4; }
    if (typeof fires !== 'undefined' && Array.isArray(fires)) fires.length = 0;
    G.water += 100; setState('play'); showBanner('Second chance!'); Sound.win();
  }

  // ---------- Background (cached) ----------
  let bgCache = null, bgWorld = 0;
  function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let x = Math.imul(a ^ a >>> 15, 1 | a); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; }; }
  function rr2(b, x, y, w, h, r) { b.beginPath(); b.moveTo(x + r, y); b.arcTo(x + w, y, x + w, y + h, r); b.arcTo(x + w, y + h, x, y + h, r); b.arcTo(x, y + h, x, y, r); b.arcTo(x, y, x + w, y, r); b.closePath(); }
  function cellRect(r, c) { if (!lay.portrait) return [lay.bx + c * lay.cell, lay.by + r * lay.cell]; return [lay.bx + r * lay.cell, lay.by + (8 - c) * lay.cell]; }
  function buildBg() {
    const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height;
    const b = c.getContext('2d'); b.scale(DPR, DPR);
    const WP = WORLDS[bgWorld] || WORLDS[0];
    const sky = b.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, WP.sky[0]); sky.addColorStop(1, WP.sky[1]); b.fillStyle = sky; b.fillRect(0, 0, W, H);
    const rand = mulberry(11);
    // little town houses in the background
    for (let i = 0; i < 30 * WP.house; i++) {
      const x = rand() * W, y = rand() * H, w = 30 + rand() * 50, h = 26 + rand() * 40;
      const cols = ['#f2c48a', '#e89a8a', '#b8d48a', '#f2e0a0', '#a8c8e8'];
      b.globalAlpha = 0.45; b.fillStyle = cols[Math.floor(rand() * cols.length)]; b.fillRect(x, y, w, h);
      b.fillStyle = '#b84a3a'; b.beginPath(); b.moveTo(x - 5, y); b.lineTo(x + w / 2, y - h * 0.5); b.lineTo(x + w + 5, y); b.closePath(); b.fill();
      b.fillStyle = '#fff6d0'; b.fillRect(x + w * 0.2, y + h * 0.3, w * 0.2, h * 0.25); b.fillRect(x + w * 0.6, y + h * 0.3, w * 0.2, h * 0.25);
      b.globalAlpha = 1;
    }
    const cl = lay.cell;
    // scorched path where the critters come from
    if (bgWorld === 1) for (let i = 0; i < 40; i++) { const x = rand() * W, y = rand() * H, s = 14 + rand() * 22; b.fillStyle = 'rgba(30,100,50,0.5)'; b.beginPath(); b.moveTo(x, y - s * 1.6); b.lineTo(x + s * 0.7, y); b.lineTo(x - s * 0.7, y); b.closePath(); b.fill(); }
    if (bgWorld === 2) for (let i = 0; i < 22; i++) { const x = rand() * W, y = rand() * H, s = 10 + rand() * 14; b.fillStyle = 'rgba(70,140,70,0.55)'; rr2(b, x - s * 0.3, y - s * 1.6, s * 0.6, s * 1.6, s * 0.3); b.fill(); rr2(b, x - s * 0.9, y - s, s * 0.4, s * 0.7, s * 0.2); b.fill(); rr2(b, x + s * 0.5, y - s * 1.2, s * 0.4, s * 0.7, s * 0.2); b.fill(); }
    if (bgWorld === 5) for (let i = 0; i < 6; i++) { const x = rand() * W, y = rand() * H * 0.6, s = 50 + rand() * 60; b.fillStyle = 'rgba(90,40,40,0.35)'; b.beginPath(); b.moveTo(x - s, y + s * 0.8); b.lineTo(x - s * 0.2, y); b.lineTo(x + s * 0.2, y); b.lineTo(x + s, y + s * 0.8); b.closePath(); b.fill(); b.fillStyle = 'rgba(255,120,40,0.5)'; b.beginPath(); b.ellipse(x, y + 2, s * 0.2, s * 0.06, 0, 0, TAU); b.fill(); }
    b.fillStyle = WP.path;
    if (!lay.portrait) rr2(b, lay.bx + lay.bw - cl * 0.05, lay.by - cl * 0.1, cl * 1.2, lay.bh + cl * 0.2, cl * 0.2);
    else rr2(b, lay.bx - cl * 0.1, lay.by - cl * 0.95, lay.bw + cl * 0.2, cl * 1.1, cl * 0.2);
    b.fill();
    b.fillStyle = 'rgba(40,30,20,0.35)'; for (let i = 0; i < 26; i++) { let x, y; if (!lay.portrait) { x = lay.bx + lay.bw + rand() * cl * 1.05; y = lay.by + rand() * lay.bh; } else { x = lay.bx + rand() * lay.bw; y = lay.by - cl * 0.9 + rand() * cl; } b.beginPath(); b.ellipse(x, y, 4 + rand() * 6, 3 + rand() * 3, 0, 0, TAU); b.fill(); }
    // plaza
    b.fillStyle = WP.edge; rr2(b, lay.bx - 6, lay.by - 6, lay.bw + 12, lay.bh + 12, 14); b.fill();
    for (let r = 0; r < ROWS; r++) for (let cc = 0; cc < COLS; cc++) {
      const [x, y] = cellRect(r, cc);
      const even = (r + cc) % 2 === 0;
      b.fillStyle = even ? WP.plaza[0] : WP.plaza[1]; b.fillRect(x, y, cl + 0.5, cl + 0.5);
      // cobblestones
      for (let k = 0; k < 6; k++) {
        const sx = x + (k % 3 + 0.5) * cl / 3 + (rand() - 0.5) * cl * 0.06, sy = y + (Math.floor(k / 3) + 0.5) * cl / 2 + (rand() - 0.5) * cl * 0.06;
        b.fillStyle = even ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.14)';
        b.beginPath(); b.ellipse(sx, sy, cl * 0.14, cl * 0.2, 0, 0, TAU); b.fill();
        b.strokeStyle = 'rgba(120,100,70,0.14)'; b.lineWidth = 1; b.stroke();
      }
      if (rand() < 0.08) { b.fillStyle = 'rgba(120,190,240,0.45)'; b.beginPath(); b.ellipse(x + cl * (0.3 + rand() * 0.4), y + cl * (0.3 + rand() * 0.4), cl * 0.18, cl * 0.09, 0, 0, TAU); b.fill(); }
      if (rand() < 0.07) { const fx = x + rand() * cl, fy = y + rand() * cl; b.fillStyle = '#6ab84a'; b.beginPath(); b.arc(fx, fy, 3, 0, TAU); b.arc(fx + 4, fy - 2, 2.5, 0, TAU); b.fill(); }
    }
    // fire station wall on the home side (red bricks)
    const brick = (x, y, w, h) => {
      b.fillStyle = '#c8402e'; b.fillRect(x, y, w, h);
      b.strokeStyle = 'rgba(255,230,210,0.55)'; b.lineWidth = 1.2;
      const bh = 8, bw = 16;
      for (let yy = y, row = 0; yy < y + h; yy += bh, row++) { b.beginPath(); b.moveTo(x, yy); b.lineTo(x + w, yy); b.stroke(); for (let xx = x + (row % 2 ? bw / 2 : 0); xx < x + w; xx += bw) { b.beginPath(); b.moveTo(xx, yy); b.lineTo(xx, yy + bh); b.stroke(); } }
      b.strokeStyle = '#6a1a10'; b.lineWidth = 2.5; b.strokeRect(x, y, w, h);
    };
    if (!lay.portrait) brick(lay.bx - cl * 0.48, lay.by - 6, cl * 0.36, lay.bh + 12);
    else brick(lay.bx - 6, lay.by + lay.bh + cl * 0.1, lay.bw + 12, cl * 0.3);
    if (WP.tint) { b.fillStyle = WP.tint; b.fillRect(0, 0, W, H); }
    if (bgWorld === 4) { const sr = mulberry(99); for (let i = 0; i < 60; i++) { b.fillStyle = 'rgba(255,255,220,' + (0.3 + sr() * 0.6) + ')'; b.beginPath(); b.arc(sr() * W, sr() * H, 0.8 + sr() * 1.6, 0, TAU); b.fill(); } }
    if (bgWorld === 3) { const sr = mulberry(55); b.fillStyle = 'rgba(255,255,255,0.6)'; for (let i = 0; i < 50; i++) { b.beginPath(); b.arc(sr() * W, sr() * H, 1 + sr() * 2.5, 0, TAU); b.fill(); } }
    bgCache = c;
  }

  // ---------- Render ----------
  function withCell(x, y, sc, fn) { g.save(); g.translate(x, y); g.scale(sc / 100, sc / 100); fn(); g.restore(); }
  let hover = null;

  function drawFirePatch(f) {
    const [cx, cy] = scr(f.row, f.col + 0.5); const cl = lay.cell;
    g.save(); g.translate(cx, cy + cl * 0.22);
    g.fillStyle = `rgba(60,30,20,${0.25 + f.int * 0.25})`; g.beginPath(); g.ellipse(0, 0, cl * 0.42, cl * 0.16, 0, 0, TAU); g.fill();
    if (f.int >= 1) { g.strokeStyle = `rgba(255,90,40,${0.5 + 0.5 * Math.sin(t * 8)})`; g.lineWidth = 3; g.beginPath(); g.ellipse(0, 0, cl * 0.46, cl * 0.19, 0, 0, TAU); g.stroke(); }
    const s = cl / 100 * (0.35 + f.int * 0.45);
    for (let k = -1; k <= 1; k++) {
      g.save(); g.translate(k * cl * 0.2, -Math.abs(k) * -cl * 0.02); g.scale(s * (k ? 0.7 : 1), s * (k ? 0.7 : 1));
      drawFlame(22, 54, t * 1.3 + f.seed * 5 + k, false, false); g.restore();
    }
    g.restore();
  }

  let G3 = null, A3 = false;
  function ensureG3() { if (G3 === null) { G3 = false; try { const c3 = document.getElementById('g3'); G3 = !!(c3 && window.Town3D && !/[?&]flat/.test(location.search) && window.Town3D.init(c3)); if (!G3 && c3) c3.style.display = 'none'; } catch (e) { G3 = false; } } return G3; }
  function frame3d(pl, en, fi, world, tt) {
    A3 = false;
    try { A3 = !!window.Town3D.frame({ lay, WP: WORLDS[world] || WORLDS[0], rows: ROWS, cols: COLS, cellRect, world, w: W, h: H, dpr: DPR, plants: pl, enemies: en, fires: fi, scr, t: tt == null ? t : tt, cl: lay.cell, portrait: lay.portrait }); }
    catch (e) { console.error(e); G3 = false; A3 = false; document.getElementById('g3').style.display = 'none'; }
    if (A3) { const WP = WORLDS[world] || WORLDS[0]; if (WP.tint) { g.fillStyle = WP.tint; g.fillRect(0, 0, W, H); } }
  }
  function renderGame() {
    if (ensureG3()) { g.clearRect(0, 0, W, H); frame3d(crew, foes, fires, bgWorld); }
    if (!A3) {
    if (!bgCache) buildBg();
    g.drawImage(bgCache, 0, 0, W, H);
    }
    g.save();
    if (shake > 0) g.translate(rnd(-1, 1) * shake * 14, rnd(-1, 1) * shake * 14);
    const cl = lay.cell;
    if (sel && hover) {
      const c = cellAt(hover.x, hover.y);
      if (c) {
        const [x, y] = cellRect(c.row, c.col);
        const ex_ = crewAt(c.row, c.col);
        const ok = sel === 'remove' ? !!ex_ : sel === 'blanket' ? (!fireAt(c.row, c.col) && (!ex_ || SHELLABLE(ex_))) : !ex_ && !fireAt(c.row, c.col);
        g.fillStyle = ok ? 'rgba(255,255,255,0.3)' : 'rgba(255,60,60,0.2)'; g.fillRect(x, y, cl, cl);
        if (ok && sel !== 'remove') { const [sx, sy] = scr(c.row, c.col + 0.5); g.globalAlpha = 0.5; withCell(sx, sy, cl, () => drawCrew(sel, null, true)); g.globalAlpha = 1; }
      }
    }
    if (!A3) for (const f of fires) { const [x, y] = scr(f.row, f.col + 0.5); g.fillStyle = 'rgba(40,20,10,0.12)'; g.beginPath(); g.ellipse(x, y + cl * 0.22, cl * 0.45, cl * 0.17, 0, 0, TAU); g.fill(); }
    const list = [];
    if (!A3) for (const p of crew) { const [x, y] = scr(p.row, p.x); list.push({ y, f: () => withCell(x, y, cl * (1 + p.pop * 0.6 * Math.sin(p.pop * 20)), () => drawCrew(p.type, p)) }); }
    if (!A3) for (const f of fires) { const [, y] = scr(f.row, f.col + 0.5); list.push({ y: y + 0.5, f: () => drawFirePatch(f) }); }
    for (const e of foes) { const [x, y] = scr(e.vr == null ? e.row : e.vr, e.x); const k = e.spawnT > 0 ? 0.6 : 1; list.push({ y: y + 1, f: () => { if (!A3) withCell(x, y, cl * k, () => drawFoe(e)); if (e.type === 'magmo' || (e.hp < e.maxHp && e.maxHp > 300)) hpBar(x, y - cl * (e.type === 'magmo' ? 1.3 : 0.65), cl * (e.type === 'magmo' ? 1.2 : 0.6), e.hp / e.maxHp); } }); }
    list.sort((a, b) => a.y - b.y);
    for (const it of list) it.f();
    // shots
    for (const s of shots) {
      if (s.kind === 'fireball') {
        const k = s.t / s.dur; let [x, y] = scr(s.rowF != null ? s.rowF : s.r0, s.x); y -= Math.sin(k * Math.PI) * cl * 1.4;
        g.fillStyle = 'rgba(255,160,40,0.35)'; g.beginPath(); g.arc(x, y, cl * 0.22, 0, TAU); g.fill();
        g.fillStyle = rg(x, y, cl * 0.14, '#fff6a0', '#ff5a1a'); g.strokeStyle = '#a8240a'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, cl * 0.13, 0, TAU); g.fill(); g.stroke();
        continue;
      }
      let [x, y] = scr(s.row, s.x);
      if (s.kind === 'balloon') {
        const k = s.t / s.dur, h = Math.sin(k * Math.PI) * cl * 1.2;
        if (!lay.portrait) y -= h; else x += h * 0.5;
        const bk = s.big ? 1.5 : 1;
        g.fillStyle = rg(x, y, cl * 0.13 * bk, '#bfe8ff', '#2f8fe0'); g.strokeStyle = '#124a8a'; g.lineWidth = 2;
        g.beginPath(); g.ellipse(x, y, cl * 0.11 * bk, cl * 0.13 * bk, k * 4, 0, TAU); g.fill(); g.stroke();
        continue;
      }
      y -= cl * 0.1;
      if (s.kind === 'blast') {
        g.fillStyle = 'rgba(170,220,255,0.35)'; g.beginPath(); g.arc(x, y, cl * 0.3, 0, TAU); g.fill();
        g.fillStyle = rg(x, y, cl * 0.2, '#ffffff', '#3a9ae0'); g.strokeStyle = '#124a8a'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, cl * 0.19, 0, TAU); g.fill(); g.stroke();
        continue;
      }
      if (s.kind === 'pierce') {
        g.strokeStyle = 'rgba(200,240,255,0.95)'; g.lineWidth = Math.max(2, cl * 0.04); g.lineCap = 'round';
        g.beginPath(); if (!lay.portrait) { g.moveTo(x - cl * 0.22, y); g.lineTo(x + cl * 0.08, y); } else { g.moveTo(x, y + cl * 0.22); g.lineTo(x, y - cl * 0.08); } g.stroke();
        continue;
      }
      if (s.kind === 'drone') { y -= cl * 0.15; g.fillStyle = rg(x, y, cl * 0.09, '#ffffff', '#2fd0e8'); g.strokeStyle = '#124a8a'; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, cl * 0.075, 0, TAU); g.fill(); g.stroke(); continue; }
      if (s.kind === 'mist') {
        g.fillStyle = 'rgba(230,248,255,0.75)'; for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(x - k * cl * 0.06 * (lay.portrait ? 0 : 1), y + k * cl * 0.06 * (lay.portrait ? 1 : 0), cl * (0.1 - k * 0.02), 0, TAU); g.fill(); }
        continue;
      }
      // jet droplet with tail
      g.fillStyle = 'rgba(120,200,255,0.5)';
      if (!lay.portrait) { g.beginPath(); g.ellipse(x - cl * 0.12, y, cl * 0.16, cl * 0.04, 0, 0, TAU); g.fill(); }
      else { g.beginPath(); g.ellipse(x, y + cl * 0.12, cl * 0.04, cl * 0.16, 0, 0, TAU); g.fill(); }
      g.fillStyle = rg(x, y, cl * 0.1, '#ffffff', '#2f9ae8'); g.strokeStyle = '#124a8a'; g.lineWidth = 1.5;
      g.beginPath(); g.arc(x, y, cl * 0.08, 0, TAU); g.fill(); g.stroke();
    }
    // particles
    for (const p of parts) {
      const [x, y] = scr(p.row, p.x); const px = x + p.ox * cl * 0.25, py = y + p.oy * cl * 0.25 - cl * 0.15;
      const a = clamp(p.life / p.max * 1.5, 0, 1);
      const s = p.size * cl * (p.steam ? 1 + (1 - p.life / p.max) * 1.2 : 1);
      g.globalAlpha = p.steam ? a * 0.7 : a; g.fillStyle = p.col;
      if (p.star) { g.save(); g.translate(px, py); g.rotate(p.life * 6); star(s * 1.3); g.restore(); }
      else { g.beginPath(); g.arc(px, py, s, 0, TAU); g.fill(); }
    }
    g.globalAlpha = 1;
    for (const dr of drops) {
      let x, y;
      if (dr.fly >= 0) { const k = dr.fly * dr.fly; x = lerp(dr.sx, waterIcon.x, k); y = lerp(dr.sy, waterIcon.y, k); }
      else [x, y] = dropPos(dr);
      const s = cl * (dr.val >= 50 ? 0.31 : 0.24) * (dr.fly >= 0 ? 1 - dr.fly * 0.4 : 1);
      drawDrop(x, y, s, dr.life < 2 && dr.fly < 0 ? 0.5 + 0.5 * Math.sin(t * 16) : 1);
    }
    for (const f of floats) { const [x, y] = scr(f.row, f.x); g.globalAlpha = clamp(f.life * 2, 0, 1); txt(f.s, x, y - cl * 0.5 - (1.1 - f.life) * cl * 0.6, cl * 0.24, f.col); }
    g.globalAlpha = 1;
    g.restore();
    if (COVER) { const fs = Math.min(W / 7, H / 6.5); g.fillStyle = 'rgba(20,30,60,0.15)'; g.fillRect(0, 0, W, H); const yy = lay.portrait ? H * 0.1 : H * 0.12; g.font = `900 ${fs}px "Trebuchet MS", system-ui, sans-serif`; const w1 = g.measureText('HOSE').width, w2 = g.measureText('WICK').width, x0 = W / 2 - (w1 + w2 + fs * 0.1) / 2; txt('HOSE', x0 + w1 / 2, yy, fs, '#ff6a4a', 'center', 'rgba(90,10,0,0.95)'); txt('WICK', x0 + w1 + fs * 0.1 + w2 / 2, yy, fs, '#6ac8ff', 'center', 'rgba(10,40,90,0.95)'); return; }
    renderHud();
  }
  function star(r) { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r2 = i % 2 ? r * 0.45 : r; g.lineTo(Math.cos(a) * r2, Math.sin(a) * r2); } g.closePath(); g.fill(); }
  function drawDrop(x, y, s, alpha = 1) {
    g.save(); g.globalAlpha = alpha; g.translate(x, y);
    g.fillStyle = 'rgba(120,200,255,0.35)'; g.beginPath(); g.arc(0, s * 0.2, s * 1.35, 0, TAU); g.fill();
    g.fillStyle = rg(0, s * 0.2, s, '#ffffff', '#1f8ae0'); g.strokeStyle = '#0a4a8a'; g.lineWidth = Math.max(1.5, s * 0.12);
    g.beginPath(); g.moveTo(0, -s * 1.1); g.bezierCurveTo(s * 0.9, -s * 0.1, s * 0.9, s * 0.9, 0, s * 0.9); g.bezierCurveTo(-s * 0.9, s * 0.9, -s * 0.9, -s * 0.1, 0, -s * 1.1); g.fill(); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.85)'; g.beginPath(); g.ellipse(-s * 0.28, s * 0.05, s * 0.14, s * 0.26, 0.3, 0, TAU); g.fill();
    g.restore();
  }
  function hpBar(x, y, w, k) { g.fillStyle = 'rgba(0,0,0,0.45)'; rr(x - w / 2, y, w, 7, 3.5); g.fill(); g.fillStyle = k > 0.5 ? '#ff8a3a' : k > 0.25 ? '#ffd23a' : '#8ad0ff'; rr(x - w / 2 + 1, y + 1, Math.max(0, (w - 2) * k), 5, 2.5); g.fill(); }

  const waterIcon = { x: 0, y: 0 };
  function button(id, x, y, w, h, label, o = {}) {
    buttons.push({ id, x, y, w, h });
    const hov = hover && hover.x > x && hover.x < x + w && hover.y > y && hover.y < y + h;
    g.save();
    g.fillStyle = 'rgba(0,0,0,0.25)'; rr(x, y + 4, w, h, h * 0.3); g.fill();
    const gr = g.createLinearGradient(0, y, 0, y + h);
    const c = o.color || ['#ff8a6a', '#e0301e'];
    gr.addColorStop(0, c[0]); gr.addColorStop(1, c[1]);
    g.fillStyle = gr; rr(x, y - (hov ? 2 : 0), w, h, h * 0.3); g.fill();
    g.strokeStyle = o.stroke || '#6a0e0e'; g.lineWidth = 3; g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.25)'; rr(x + 6, y + 4 - (hov ? 2 : 0), w - 12, h * 0.3, h * 0.15); g.fill();
    txt(label, x + w / 2, y + h / 2 - (hov ? 2 : 0), o.fs || h * 0.42, o.tc || '#fff', 'center', o.ts || 'rgba(100,10,0,0.9)');
    g.restore();
  }
  function iconBtn(id, x, y, r, draw) {
    buttons.push({ id, x: x - r, y: y - r, w: r * 2, h: r * 2 });
    g.fillStyle = 'rgba(20,40,70,0.5)'; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 2; g.stroke();
    g.save(); g.translate(x, y); draw(r); g.restore();
  }
  function adButton(id, placement, x, y, w, h, label) {
    if (Ads.canShow(placement)) { button(id, x, y, w, h, label, { color: ['#c9a8ff', '#7a4ee0'], stroke: '#2e1470', ts: 'rgba(40,10,90,0.9)', fs: Math.min(h * 0.42, 22) }); return; }
    const cd = Ads.cooldownLeft ? Ads.cooldownLeft(placement) : 0;
    if (cd > 0) { g.fillStyle = 'rgba(0,0,0,0.25)'; rr(x, y, w, h, h * 0.3); g.fill(); txt('▶ ready in ' + Math.floor(cd / 60) + ':' + String(cd % 60).padStart(2, '0'), x + w / 2, y + h / 2, Math.min(h * 0.36, 18), '#fff', 'center', null, 800); }
  }
  function drawMuteIcon(r) {
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(-r * 0.45, -r * 0.18); g.lineTo(-r * 0.2, -r * 0.18); g.lineTo(r * 0.12, -r * 0.45); g.lineTo(r * 0.12, r * 0.45); g.lineTo(-r * 0.2, r * 0.18); g.lineTo(-r * 0.45, r * 0.18); g.closePath(); g.fill();
    if (Sound.muted) { g.strokeStyle = '#ff6a6a'; g.lineWidth = 3; g.beginPath(); g.moveTo(-r * 0.5, -r * 0.5); g.lineTo(r * 0.5, r * 0.5); g.stroke(); }
    else { g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(r * 0.15, 0, r * 0.35, -0.8, 0.8); g.stroke(); }
  }
  function heart(x, y, r, full) {
    g.save(); g.translate(x, y);
    g.fillStyle = full ? '#ff4a6a' : 'rgba(0,0,0,0.3)'; g.strokeStyle = full ? '#8a0a24' : 'rgba(255,255,255,0.4)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, r * 0.9); g.bezierCurveTo(-r * 1.6, -r * 0.2, -r * 0.6, -r * 1.4, 0, -r * 0.45); g.bezierCurveTo(r * 0.6, -r * 1.4, r * 1.6, -r * 0.2, 0, r * 0.9); g.fill(); g.stroke();
    g.restore();
  }

  function renderHud() {
    buttons = []; cards = [];
    const L = lay;
    g.fillStyle = 'rgba(30,50,80,0.6)'; g.fillRect(0, 0, W, L.top);
    g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(0, L.top - 3, W, 3);
    const dh = Math.min(L.top * 0.62, 60), dw = dh * 2.1;
    const dx = L.pad, dy = (L.top - dh) / 2;
    g.fillStyle = 'rgba(10,30,60,0.6)'; rr(dx, dy, dw, dh, dh / 2); g.fill();
    waterIcon.x = dx + dh * 0.5; waterIcon.y = dy + dh / 2;
    drawDrop(waterIcon.x, waterIcon.y + 2, dh * 0.28);
    txt(String(G.water), dx + dh * 0.95, dy + dh / 2 + 1, dh * 0.42, '#fff', 'left');
    const list = G.avail.concat(['remove']);
    const r = Math.min(L.top * 0.3, 24);
    if (!L.portrait) {
      const rightW = r * 4.6 + 130;
      const availW = W - (dx + dw + L.pad * 1.2) - rightW;
      const cwL = Math.min(L.cardW, availW / list.length - 5), chL = Math.min(L.cardH, cwL * 1.3);
      list.forEach((k, i) => { const x = dx + dw + L.pad * 1.2 + i * (cwL + 5), y = L.cardsY + (L.cardH - chL) / 2; drawCard(k, x, y, cwL, chL); cards.push({ k, x, y, w: cwL, h: chL }); });
    } else {
      list.forEach((k, i) => { const col = i % L.cardCols, row = Math.floor(i / L.cardCols); const x = L.cardsX + col * (L.cardW + 6), y = L.cardsY + row * (L.cardH + 6); drawCard(k, x, y, L.cardW, L.cardH); cards.push({ k, x, y, w: L.cardW, h: L.cardH }); });
    }
    const by = L.top / 2;
    iconBtn('pause', W - L.pad - r, by, r, (q) => { g.fillStyle = '#fff'; g.fillRect(-q * 0.32, -q * 0.38, q * 0.22, q * 0.76); g.fillRect(q * 0.1, -q * 0.38, q * 0.22, q * 0.76); });
    iconBtn('speed', W - L.pad - r * 3.3, by, r, (q) => { txt(speed === 2 ? 'x2' : 'x1', 0, 1, q * 0.75, speed === 2 ? '#ffe14a' : '#fff', 'center', null); });
    const hx = L.portrait ? W / 2 - 10 : W - L.pad - r * 4.6 - 62, hy = L.portrait ? L.top * 0.32 : by - 10;
    for (let i = 0; i < 3; i++) heart(hx - 22 + i * 22 - (L.portrait ? 10 : 0), hy, 9, i < G.hearts);
    const prog = G.schedule.length ? G.spawnIdx / G.schedule.length : 0;
    const pw = L.portrait ? Math.min(W * 0.42, 200) : 112, px = L.portrait ? W / 2 - pw / 2 - 8 : W - L.pad - r * 4.6 - 8 - 112, py = L.portrait ? L.top * 0.66 : by + 6;
    g.fillStyle = 'rgba(0,0,0,0.35)'; rr(px, py, pw, 12, 6); g.fill();
    g.fillStyle = '#ff8a3a'; rr(px + 1.5, py + 1.5, Math.max(8, (pw - 3) * prog), 9, 4.5); g.fill();
    if (L.portrait) txt('Lv ' + level, px - 6, py + 6, 13, '#fff', 'right'); else txt('LEVEL ' + level, px + pw / 2, py + 6, 10, '#fff', 'center', 'rgba(0,0,0,0.6)');
    if (G.bannerT > 0) {
      const a = clamp(G.bannerT, 0, 1) * clamp((2.6 - G.bannerT) * 4, 0, 1);
      g.globalAlpha = a; const fs = Math.min(W * 0.07, 44);
      txt(G.banner, W / 2, lay.by + lay.bh * 0.45, fs, '#fff6c0', 'center', 'rgba(120,30,0,0.85)');
      g.globalAlpha = 1;
    }
    // tap rings on fires so kids notice them
    if (fires.length && (meta.unlocked <= 4 || G.fireHelp === 1)) {
      for (const f of fires) { const [x, y] = scr(f.row, f.col + 0.5); const k = (t * 1.2 + f.seed) % 1; g.strokeStyle = `rgba(255,255,255,${0.8 * (1 - k)})`; g.lineWidth = 3; g.beginPath(); g.arc(x, y, lay.cell * (0.25 + k * 0.3), 0, TAU); g.stroke(); }
    }
    if (G.help >= 0 && !G.won) {
      const msg = G.help === 0 ? (G.water >= 50 ? 'Tap the Hydrant card, then tap the street!' : 'Tap the falling drops to collect water!') : G.help === 1 ? 'Now place a Hose Rookie to stop the flames!' : 'Great! Collect water and add more crew!';
      const fs = Math.min(18, W * 0.035);
      g.font = `800 ${fs}px "Trebuchet MS", system-ui, sans-serif`; const tw = g.measureText(msg).width + 30;
      const yy = L.portrait ? L.top + 26 : L.by + L.bh - fs * 2.2;
      g.fillStyle = 'rgba(255,255,245,0.93)'; rr(W / 2 - tw / 2, yy - fs, tw, fs * 2, fs); g.fill(); g.strokeStyle = '#6a0e0e'; g.lineWidth = 2; g.stroke();
      txt(msg, W / 2, yy, fs, '#4a1a08', 'center', null, 800);
      const target = G.help === 0 ? (G.water >= 50 ? cards.find(c => c.k === 'hydrant') : null) : G.help === 1 ? cards.find(c => c.k === 'rookie') : null;
      if (target) { const bob = Math.sin(t * 6) * 6; g.fillStyle = '#fff'; g.strokeStyle = '#6a0e0e'; g.lineWidth = 2; const ax = target.x + target.w / 2, ay = L.portrait ? target.y - 8 + bob : target.y + target.h + 8 + bob; g.beginPath(); if (!L.portrait) { g.moveTo(ax, ay); g.lineTo(ax - 10, ay + 14); g.lineTo(ax + 10, ay + 14); } else { g.moveTo(ax, ay); g.lineTo(ax - 10, ay - 14); g.lineTo(ax + 10, ay - 14); } g.closePath(); g.fill(); g.stroke(); }
    }
    if (toast) { g.globalAlpha = clamp(toast.t, 0, 1); txt(toast.txt, W / 2, L.top + 30, 18, '#fff'); g.globalAlpha = 1; }
    if (G.intro) renderIntro();
  }
  function renderIntro() {
    const it = G.intro; overlay(0.45);
    const pw = Math.min(W * 0.9, 440), ph = Math.min(H * 0.62, 360), px = (W - pw) / 2, py = (H - ph) / 2;
    g.fillStyle = 'rgba(255,250,240,0.97)'; rr(px, py, pw, ph, 24); g.fill(); g.strokeStyle = '#6a0e0e'; g.lineWidth = 4; g.stroke();
    const boss = it.type === 'magmo', fl = it.type === 'kite';
    txt(boss ? 'A BOSS!' : 'New fire critter!', W / 2, py + ph * 0.1, Math.min(28, pw * 0.07), boss ? '#e0401e' : '#2f8ae0', 'center', 'rgba(255,255,255,0.9)');
    withCell(W / 2, py + ph * (fl ? 0.47 : 0.38), Math.min(ph * (boss || fl ? 0.24 : 0.32), fl ? 90 : 120), () => drawFoe({ type: it.type, seed: 1, eating: null, slowT: 0, flash: 0, jump: 0, armor: 100, hp: 1, maxHp: 1, shield: 1, shieldMax: 1, boss: it.boss, x: 1, icon: true, throwT: 5 }));
    txt(boss ? BOSS_NAMES[it.boss] : FOE_NAMES[it.type], W / 2, py + ph * 0.64, Math.min(24, pw * 0.06), '#4a1a08', 'center', null);
    const tip = boss ? BOSS_TIPS[it.boss] : FOE_TIPS[it.type];
    const fs = Math.min(16, pw * 0.04); g.font = `700 ${fs}px "Trebuchet MS", system-ui, sans-serif`;
    const words = tip.split(' '); const lines = ['']; for (const w of words) { const tl = (lines[lines.length - 1] + ' ' + w).trim(); if (g.measureText(tl).width > pw - 40) lines.push(w); else lines[lines.length - 1] = tl; }
    lines.forEach((l, i) => txt(l, W / 2, py + ph * 0.73 + i * fs * 1.3, fs, '#7a4a28', 'center', null, 700));
    button('intro_ok', W / 2 - 80, py + ph - 64, 160, 50, 'Got it!', { color: ['#9fd8ff', '#3a8ad6'], stroke: '#123a6a', ts: 'rgba(10,30,70,0.9)', fs: 22 });
  }
  function drawCard(k, x, y, w, h) {
    const isSel = sel === k;
    const d = CREW[k];
    const cd = d ? G.cds[k] / (d.cd * (1 - meta.upg.cd * 0.1)) : 0;
    const afford = !d || G.water >= d.cost;
    g.save();
    g.fillStyle = 'rgba(0,0,0,0.25)'; rr(x, y + 3, w, h, 10); g.fill();
    const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, k === 'remove' ? '#e0e6f0' : '#fff4e0'); gr.addColorStop(1, k === 'remove' ? '#9aa8c0' : '#f2b88a');
    const yy = y - (isSel ? 4 : 0);
    g.fillStyle = gr; rr(x, yy, w, h, 10); g.fill();
    g.strokeStyle = isSel ? '#ffffff' : '#8a2a10'; g.lineWidth = isSel ? 4 : 2.5; g.stroke();
    g.save(); rr(x, yy, w, h, 10); g.clip();
    withCell(x + w / 2, yy + h * 0.42, Math.min(w, h * 0.8) * 0.82, () => drawCrew(k, null, true));
    if (d) {
      g.fillStyle = 'rgba(30,50,90,0.8)'; g.fillRect(x, yy + h * 0.76, w, h * 0.24);
      txt(String(d.cost), x + w / 2 + h * 0.06, yy + h * 0.88, h * 0.17, afford ? '#fff' : '#ff9a9a', 'center', null);
      drawDrop(x + w / 2 - h * 0.2 - String(d.cost).length * h * 0.03, yy + h * 0.885, h * 0.06);
    }
    if (!afford || cd > 0) { g.fillStyle = 'rgba(30,30,40,0.5)'; g.fillRect(x, yy, w, h); }
    if (cd > 0) { g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x, yy, w, h * cd); }
    g.restore();
    if (isSel) { g.strokeStyle = `rgba(255,255,255,${0.5 + 0.5 * Math.sin(t * 8)})`; g.lineWidth = 3; rr(x - 3, yy - 3, w + 6, h + 6, 12); g.stroke(); }
    g.restore();
  }

  // ---------- Menus ----------
  function overlay(a = 0.5) { g.fillStyle = `rgba(20,30,60,${a})`; g.fillRect(0, 0, W, H); }
  let demo3 = null;
  function renderMenuBg() {
    if (ensureG3()) {
      if (!demo3) { demo3 = { p: [], e: [] }; const types = ['rookie', 'sandbag', 'hydrant', 'sprinkler', 'pup']; const et = ['flicker', 'puff', 'campfire', 'ember', 'flicker'];
        for (let r = 0; r < 5; r++) { demo3.p.push({ type: types[r], row: r, x: 0.5 + (r % 2), seed: r * 0.17, kick: 0, hurtT: 0, timer: 9, hp: 1, maxHp: 1, fuse: -1, pop: 0, spin: 0 }); demo3.e.push({ type: et[r], row: r, x: 7, seed: r, eating: null, slowT: 0, flash: 0, jump: 0, armor: 100, hp: 1, maxHp: 1, spawnT: 0 }); } }
      demo3.e.forEach((e, r) => { e.x = 6 + ((menuT * 0.3 + r * 1.7) % 4); });
      g.clearRect(0, 0, W, H); frame3d(demo3.p, demo3.e, [], 0, menuT);
      if (A3) return;
    }
    if (!bgCache) buildBg();
    g.drawImage(bgCache, 0, 0, W, H);
    const cl = lay.cell;
    const types = ['rookie', 'sandbag', 'hydrant', 'sprinkler', 'pup'];
    const save = t; t = menuT;
    for (let r = 0; r < 5; r++) {
      const [x, y] = scr(r, 0.5 + (r % 2)); withCell(x, y, cl, () => drawCrew(types[r], { seed: r * 0.17, kick: 0, hurtT: 0, timer: 9, hp: 1, maxHp: 1, fuse: -1, spin: menuT * 3 }));
      const ex = 6 + ((menuT * 0.3 + r * 1.7) % 4);
      const [x2, y2] = scr(r, ex); withCell(x2, y2, cl, () => drawFoe({ type: ['flicker', 'puff', 'campfire', 'ember', 'flicker'][r], seed: r, eating: null, slowT: 0, flash: 0, jump: 0, armor: 100, hp: 1, maxHp: 1, throwT: 5 }));
    }
    t = save;
  }
  function coinsLabel(x, y) {
    g.fillStyle = 'rgba(40,30,0,0.5)'; rr(x, y, 120, 40, 20); g.fill();
    g.fillStyle = rg(x + 20, y + 20, 12, '#fff6a0', '#f2a81a'); g.strokeStyle = '#8a5208'; g.lineWidth = 2; g.beginPath(); g.arc(x + 20, y + 20, 12, 0, TAU); g.fill(); g.stroke();
    txt(String(meta.coins), x + 40, y + 21, 20, '#fff', 'left');
  }
  const COVER = /cover/.test(location.search);
  function renderMenu() {
    renderMenuBg(); overlay(COVER ? 0.12 : 0.35);
    if (COVER) { const s = Math.min(W / 5.2, H / 4.2); txt('HOSE', W / 2, H * 0.36, s, '#ff6a4a', 'center', 'rgba(90,10,0,0.9)'); txt('WICK', W / 2, H * 0.36 + s * 0.95, s, '#6ac8ff', 'center', 'rgba(10,40,90,0.9)'); buttons = []; return; }
    const s = Math.min(W / 7.5, H / 6.5);
    txt('HOSE', W / 2, H * 0.2, s, '#ff6a4a', 'center', 'rgba(90,10,0,0.9)');
    txt('WICK', W / 2, H * 0.2 + s * 0.95, s, '#6ac8ff', 'center', 'rgba(10,40,90,0.9)');
    txt('Brave firefighters vs. silly fire critters!', W / 2, H * 0.2 + s * 1.75, Math.max(14, s * 0.2), '#fff');
    buttons = [];
    const bw = Math.min(W * 0.62, 300), bh = Math.min(H * 0.1, 66), bx = (W - bw) / 2;
    let by = H * 0.52;
    const nextL = Math.min(meta.unlocked, NLEVELS);
    button('play', bx, by, bw, bh, meta.unlocked > 1 ? 'PLAY  •  LEVEL ' + nextL : 'PLAY');
    by += bh * 1.25;
    button('levels', bx, by, bw * 0.48, bh * 0.8, 'LEVELS', { color: ['#ffe36a', '#f2a81a'], stroke: '#7a4a06', ts: 'rgba(100,50,0,0.9)', fs: bh * 0.3 });
    button('shop', bx + bw * 0.52, by, bw * 0.48, bh * 0.8, 'UPGRADES', { color: ['#9fd8ff', '#3a8ad6'], stroke: '#123a6a', ts: 'rgba(10,30,70,0.9)', fs: bh * 0.3 });
    by += bh * 0.8 + bh * 0.3;
    button('book', bx, by, bw, bh * 0.8, '🚒  MY CREW  ' + unlockedCrew().length + '/' + Object.keys(CREW).length, { color: ['#ffb07a', '#e0401e'], stroke: '#5a0a0a', ts: 'rgba(90,10,0,0.9)', fs: bh * 0.3 });
    by += bh * 0.8 + bh * 0.3;
    if (!daily.claimed) button('daily', bx, by, bw, bh * 0.75, '🎁  Daily gift +' + dailyAmount(), { color: ['#ffd0f0', '#e060b0'], stroke: '#6a1050', ts: 'rgba(90,10,60,0.9)', fs: bh * 0.28 });
    else if (!daily.doubled) adButton('ad_daily', 'daily_x2', bx, by, bw, bh * 0.75, '▶  Daily gift x2  +' + dailyAmount());
    if (G3 && window.Town3D) { const gl = { auto: 'AUTO', low: 'LOW', med: 'MID', high: 'HIGH' }[window.Town3D.gfx] || 'AUTO'; button('gfx', W - 16 - 44 - 10 - 118, 18, 118, 40, 'Graphics: ' + gl, { color: ['#c8e8ff', '#5a8ad0'], stroke: '#1a3a6a', ts: 'rgba(10,30,70,0.9)', fs: 15 }); }
    const r = 22; iconBtn('mute', W - 16 - r, 16 + r, r, drawMuteIcon);
    coinsLabel(16, 16);
  }
  function renderLevels() {
    renderMenuBg(); overlay(0.55);
    buttons = [];
    const Wd = WORLDS[levelPage];
    let wStars = 0; for (let i = Wd.from; i <= Wd.to; i++) wStars += meta.stars[i - 1] || 0;
    txt('World ' + (levelPage + 1) + ': ' + Wd.name, W / 2, Math.max(36, H * 0.07), Math.min(34, W * 0.065), '#fff6c0');
    txt('★ ' + wStars + ' / ' + (Wd.to - Wd.from + 1) * 3, W / 2, Math.max(36, H * 0.07) + Math.min(34, W * 0.065) * 0.95, Math.min(20, W * 0.045), '#ffe14a', 'center', 'rgba(60,40,0,0.8)');
    const cnt = Wd.to - Wd.from + 1;
    const cols = W > H ? 7 : 4, rows = Math.ceil(cnt / cols);
    const size = Math.min((W - 150) / cols, (H * 0.62) / rows) - 10;
    const ox = (W - cols * (size + 10)) / 2 + 5, oy = H * 0.17;
    if (levelPage > 0) button('wprev', 12, H / 2 - 30, 48, 60, '‹', { color: ['#e0e6f0', '#8a98b0'], stroke: '#3a4458', ts: 'rgba(30,40,60,0.9)', fs: 34 });
    if (levelPage < WORLDS.length - 1) button('wnext', W - 60, H / 2 - 30, 48, 60, '›', { color: ['#e0e6f0', '#8a98b0'], stroke: '#3a4458', ts: 'rgba(30,40,60,0.9)', fs: 34 });
    for (let j = 0; j < cnt; j++) {
      const i = Wd.from - 1 + j;
      const c = j % cols, r = Math.floor(j / cols), x = ox + c * (size + 10), y = oy + r * (size + 10);
      const locked = i + 1 > meta.unlocked;
      const boss = BOSS_LEVELS.includes(i + 1);
      if (locked) { g.fillStyle = 'rgba(0,0,0,0.35)'; rr(x, y, size, size, 14); g.fill(); lockIcon(x + size / 2, y + size / 2, size * 0.14); continue; }
      button('lv' + (i + 1), x, y, size, size, String(i + 1), { color: boss ? ['#ffb07a', '#c8401e'] : ['#9fd8ff', '#3a8ad6'], stroke: boss ? '#5a0a0a' : '#123a6a', ts: boss ? 'rgba(90,10,0,0.9)' : 'rgba(10,30,70,0.9)', fs: size * 0.38 });
      const st = meta.stars[i] || 0;
      for (let k = 0; k < 3; k++) { g.save(); g.translate(x + size / 2 + (k - 1) * size * 0.22, y + size * 0.82); g.fillStyle = k < st ? '#ffe14a' : 'rgba(0,0,0,0.3)'; star(size * 0.09); g.restore(); }
      if (boss) txt('BOSS', x + size / 2, y + size * 0.16, size * 0.14, '#fff', 'center', 'rgba(100,0,0,0.9)');
    }
    button('back', W / 2 - 80, H - 76, 160, 54, 'BACK', { color: ['#e0e6f0', '#8a98b0'], stroke: '#3a4458', ts: 'rgba(30,40,60,0.9)', fs: 22 });
  }
  function squadToggle(k) {
    squadInfo = k;
    if (k === squadTry) return;
    const i = squadSel.indexOf(k), n = slotsFor(squadL);
    if (i >= 0) { squadSel.splice(i, 1); Sound.click(); return; }
    if (squadSel.length >= n) { Sound.deny(); showToast('Team is full — tap someone to take them out'); return; }
    squadSel.push(k); squadSel.sort((a, b) => squadPool.indexOf(a) - squadPool.indexOf(b)); Sound.place();
  }
  function miniCard(k, x, y, s, o = {}) {
    g.save();
    g.fillStyle = 'rgba(0,0,0,0.25)'; rr(x, y + 3, s, s * 1.15, 10); g.fill();
    const gr = g.createLinearGradient(0, y, 0, y + s); gr.addColorStop(0, o.tryIt ? '#f0e0ff' : '#fff4e0'); gr.addColorStop(1, o.tryIt ? '#c8a8ff' : '#f2b88a');
    g.fillStyle = gr; rr(x, y, s, s * 1.15, 10); g.fill();
    g.strokeStyle = o.hi ? '#ffffff' : o.tryIt ? '#5a2ea0' : '#8a2a10'; g.lineWidth = o.hi ? 4 : 2.5; g.stroke();
    g.save(); rr(x, y, s, s * 1.15, 10); g.clip();
    withCell(x + s / 2, y + s * 0.5, s * 0.8, () => drawCrew(k, null, true));
    g.fillStyle = 'rgba(30,50,90,0.8)'; g.fillRect(x, y + s * 0.9, s, s * 0.25);
    txt(String(CREW[k].cost), x + s / 2 + s * 0.06, y + s * 1.03, s * 0.17, '#fff', 'center', null);
    drawDrop(x + s / 2 - s * 0.2 - String(CREW[k].cost).length * s * 0.03, y + s * 1.03, s * 0.06);
    if (o.dim) { g.fillStyle = 'rgba(30,30,40,0.55)'; g.fillRect(x, y, s, s * 1.15); }
    g.restore();
    if (o.check) { g.fillStyle = '#3a8ad6'; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(x + s - 8, y + 8, 10, 0, TAU); g.fill(); g.stroke(); txt('✓', x + s - 8, y + 9, 13, '#fff', 'center', null); }
    g.restore();
  }
  function renderSquad() {
    renderMenuBg(); overlay(0.6);
    buttons = [];
    const L = squadL, Wd = WORLDS[worldOf(L)], n = slotsFor(L);
    const ts = Math.min(30, W * 0.06);
    txt('Level ' + L + ' • ' + Wd.name, W / 2, Math.max(28, H * 0.05), ts, '#fff6c0');
    const en = foesOfLevel(L);
    const erows = (W - 30) / en.length - 8 < 34 ? 2 : 1, perRow = Math.ceil(en.length / erows);
    const es = Math.min(52, H * 0.06, (W - 30) / perRow - 8);
    let y = Math.max(28, H * 0.05) + ts * 0.9;
    txt('Fire critters coming:', W / 2, y + 4, Math.min(16, W * 0.035), '#fff', 'center', null, 800);
    y += 14;
    for (let r = 0; r < erows; r++) {
      const row = en.slice(r * perRow, (r + 1) * perRow);
      row.forEach((k, i) => { const x = W / 2 + (i - (row.length - 1) / 2) * (es + 8); withCell(x, y + es * 0.55, es * 0.85, () => drawFoe({ type: k, seed: i, eating: null, slowT: 0, flash: 0, jump: 0, armor: 100, hp: 1, maxHp: 1, icon: true, shield: 1, shieldMax: 1, boss: worldOf(L), throwT: 5 })); });
      y += es + 4;
    }
    y += 8;
    const total = n + (squadTry ? 1 : 0);
    const ss = Math.min(58, H * 0.072, (W - 30) / total - 6);
    txt('Your crew  ' + squadSel.length + ' / ' + n, W / 2, y + 6, Math.min(18, W * 0.04), '#ffe14a', 'center', 'rgba(60,40,0,0.8)');
    y += 18;
    const sx0 = W / 2 - (total * (ss + 6) - 6) / 2;
    for (let i = 0; i < total; i++) {
      const x = sx0 + i * (ss + 6);
      const k = i < n ? squadSel[i] : squadTry;
      if (!k) { g.fillStyle = 'rgba(255,255,255,0.15)'; rr(x, y, ss, ss * 1.15, 10); g.fill(); g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 2; g.setLineDash([5, 4]); g.stroke(); g.setLineDash([]); continue; }
      miniCard(k, x, y, ss, { tryIt: i >= n });
      if (i < n) buttons.push({ id: 'sq_' + k, x, y, w: ss, h: ss * 1.15 });
    }
    y += ss * 1.15 + 16;
    const nt = nextLocked(L);
    const items = squadPool.slice(); if (nt && !squadTry) items.push('#try');
    const bottomH = 76 + 58 + 40;
    const cols = W > H ? Math.min(11, Math.max(6, Math.floor((W - 40) / 84))) : 5;
    const rows = Math.ceil(items.length / cols);
    const cs = Math.min(76, (W - 30) / cols - 8, (H - y - bottomH) / rows / 1.15 - 8);
    const gx0 = W / 2 - (cols * (cs + 8) - 8) / 2;
    items.forEach((k, i) => {
      const x = gx0 + (i % cols) * (cs + 8), yy = y + Math.floor(i / cols) * (cs * 1.15 + 8);
      if (k === '#try') {
        miniCard(nt, x, yy, cs, { tryIt: true, dim: true });
        txt('🔒 Lv ' + LATE_UNLOCK.find(e => e[0] === nt)[1], x + cs / 2, yy + cs * 0.22, cs * 0.17, '#fff', 'center', 'rgba(40,10,90,0.9)');
        buttons.push({ id: 'sq_info_' + nt, x, y: yy, w: cs, h: cs * 1.15 });
        return;
      }
      const on = squadSel.includes(k);
      miniCard(k, x, yy, cs, { dim: on, check: on, hi: squadInfo === k });
      buttons.push({ id: 'sq_' + k, x, y: yy, w: cs, h: cs * 1.15 });
    });
    y += rows * (cs * 1.15 + 8) + 4;
    const info = squadInfo && CREW[squadInfo] ? squadInfo : null;
    if (info) txt(CREW[info].name + ' — ' + CREW[info].desc, W / 2, Math.min(y + 12, H - bottomH + 18), Math.min(16, W * 0.036), '#fff', 'center', 'rgba(20,30,60,0.9)', 800);
    else txt('Tap crew to add or remove them', W / 2, Math.min(y + 12, H - bottomH + 18), Math.min(15, W * 0.034), 'rgba(255,255,255,0.85)', 'center', null, 700);
    const by = H - 76;
    if (nt && !squadTry) adButton('ad_try', 'try_crew', W / 2 - Math.min(170, W * 0.45), by - 54, Math.min(340, W * 0.9), 44, '▶  Try ' + CREW[nt].name + ' now');
    const bw = Math.min(150, (W - 40) / 3 - 8);
    button('squad_back', W / 2 - bw * 1.5 - 10, by, bw, 54, 'BACK', { color: ['#e0e6f0', '#8a98b0'], stroke: '#3a4458', ts: 'rgba(30,40,60,0.9)', fs: Math.min(20, bw * 0.17) });
    button('squad_rec', W / 2 - bw / 2, by, bw, 54, 'BEST CREW', { color: ['#9fd8ff', '#3a8ad6'], stroke: '#123a6a', ts: 'rgba(10,30,70,0.9)', fs: Math.min(18, bw * 0.13) });
    button('squad_go', W / 2 + bw / 2 + 10, by, bw, 54, 'START!', { color: squadSel.length ? ['#ffb07a', '#e0401e'] : ['#ccc', '#999'], stroke: '#5a0a0a', ts: 'rgba(90,10,0,0.9)', fs: Math.min(22, bw * 0.17) });
  }
  let bookSel = null, bookPop = 0;
  const unlockedCrew = () => crewForLevel(Math.min(meta.unlocked, NLEVELS));
  const unlockAt = (k) => { const i = UNLOCK_ORDER.indexOf(k); if (i >= 0) return Math.max(1, i); const e = LATE_UNLOCK.find(e => e[0] === k); return e ? e[1] : 1; };
  function renderBook() {
    renderMenuBg(); overlay(0.62); buttons = [];
    bookPop = Math.max(0, bookPop - 1 / 60);
    const all = Object.keys(CREW), have = unlockedCrew();
    const portrait = H > W;
    const ty = portrait && W < 560 ? 84 : Math.max(34, H * 0.06);
    txt('My Crew', W / 2, ty, Math.min(36, W * 0.075), '#fff6c0');
    coinsLabel(16, 16);
    const cols = portrait ? 6 : 7, rows = Math.ceil(all.length / cols);
    const gw = portrait ? W - 24 : W * 0.5, gx = portrait ? 12 : 20, gy = Math.max(64, H * 0.12, ty + 26);
    const gh = portrait ? H * (H < 760 ? 0.31 : 0.4) : H - gy - 90;
    const cs = Math.min(70, gw / cols - 6, gh / rows / 1.15 - 6);
    const gx0 = gx + (gw - cols * (cs + 6) + 6) / 2;
    all.forEach((k, i) => {
      const x = gx0 + (i % cols) * (cs + 6), y = gy + Math.floor(i / cols) * (cs * 1.15 + 6);
      if (!have.includes(k)) {
        g.fillStyle = 'rgba(0,0,0,0.35)'; rr(x, y, cs, cs * 1.15, 10); g.fill();
        g.save(); g.globalAlpha = 0.35; withCell(x + cs / 2, y + cs * 0.5, cs * 0.75, () => { g.filter = 'brightness(0)'; drawCrew(k, null, true); }); g.restore(); g.filter = 'none';
        txt('Lv ' + unlockAt(k), x + cs / 2, y + cs * 0.95, cs * 0.2, '#fff', 'center', null, 800);
        buttons.push({ id: 'bk_' + k, x, y, w: cs, h: cs * 1.15 });
        return;
      }
      miniCard(k, x, y, cs, { hi: bookSel === k });
      for (let j = 0; j < plv(k); j++) { g.fillStyle = '#ffe14a'; g.save(); g.translate(x + 7 + j * (cs - 14) / 7, y + 7); star(4); g.restore(); }
      buttons.push({ id: 'bk_' + k, x, y, w: cs, h: cs * 1.15 });
    });
    const k = bookSel || 'hydrant', d = CREW[k], ok = have.includes(k);
    const px = portrait ? 12 : W * 0.53, py = portrait ? gy + rows * (cs * 1.15 + 6) + 8 : gy, pw = portrait ? W - 24 : W * 0.45, ph = portrait ? H - py - 84 : H - gy - 90;
    g.fillStyle = 'rgba(255,250,240,0.96)'; rr(px, py, pw, ph, 20); g.fill(); g.strokeStyle = '#6a0e0e'; g.lineWidth = 3; g.stroke();
    const isz = Math.min(ph * 0.42, pw * 0.34, 130) * (1 + bookPop * 0.3);
    withCell(px + pw * 0.22, py + ph * 0.26, isz, () => drawCrew(k, null, true));
    const fs = Math.min(24, pw * 0.06);
    txt(d.name, px + pw * 0.45, py + ph * 0.13, fs, '#4a1a08', 'left', null);
    txt(d.desc, px + pw * 0.45, py + ph * 0.13 + fs * 1.2, fs * 0.62, '#7a4a28', 'left', null, 700);
    txt('Cost ' + d.cost + ' water', px + pw * 0.45, py + ph * 0.13 + fs * 2.2, fs * 0.6, '#2f7ab0', 'left', null, 800);
    if (!ok) txt('🔒 Joins at level ' + unlockAt(k), px + pw / 2, py + ph * 0.62, fs * 0.8, '#7a4a28', 'center', null, 800);
    else {
      const lv = plv(k);
      txt('Level ' + (lv + 1) + ' / ' + PMAX, px + pw * 0.45, py + ph * 0.13 + fs * 3.4, fs * 0.8, '#2f8ae0', 'left', null);
      const sy = Math.max(py + ph * 0.55, py + ph * 0.13 + fs * 4.4);
      for (let j = 0; j < PMAX; j++) { g.save(); g.translate(px + pw / 2 + (j - (PMAX - 1) / 2) * Math.min(30, pw / 10), sy); g.fillStyle = j <= lv ? '#ffe14a' : 'rgba(0,0,0,0.15)'; g.strokeStyle = '#8a5208'; g.lineWidth = 1.5; star(Math.min(12, pw / 28)); g.stroke(); g.restore(); }
      const pow = Math.round((pMul(k) - 1) * 100);
      const what = (k === 'hydrant' || k === 'tower') ? 'faster drops' : (d.dmg || ['foam', 'truck', 'puddle', 'mat', 'fan'].includes(k)) ? 'power & health' : k === 'medic' ? 'healing & health' : 'health';
      txt('+' + pow + '% ' + what, px + pw / 2, sy + 24, fs * 0.65, '#7a4a28', 'center', null, 800);
      const bw = Math.min(pw * 0.44, 200), bh = Math.min(50, ph * 0.16), by = Math.max(sy + 40, py + ph - bh - 14);
      if (lv >= PMAX - 1) txt('MAX LEVEL!', px + pw / 2, by + bh / 2, fs * 0.9, '#2f8ae0', 'center', null);
      else {
        const c = pCost(k);
        button('pup_lv', px + pw / 2 - bw - 6, by, bw, bh, 'Level up ● ' + c, { color: meta.coins >= c ? ['#ffe36a', '#f2a81a'] : ['#cccccc', '#999999'], stroke: '#7a4a06', ts: 'rgba(100,50,0,0.9)', fs: Math.min(bh * 0.36, bw * 0.1) });
        adButton('ad_pup', 'free_upgrade', px + pw / 2 + 6, by, bw, bh, '▶  Free level');
      }
    }
    button('back', W / 2 - 80, H - 70, 160, 54, 'BACK', { color: ['#e0e6f0', '#8a98b0'], stroke: '#3a4458', ts: 'rgba(30,40,60,0.9)', fs: 22 });
  }
  function lockIcon(x, y, s) {
    g.save(); g.translate(x, y);
    g.strokeStyle = '#ddd'; g.lineWidth = s * 0.35; g.beginPath(); g.arc(0, -s * 0.4, s * 0.7, Math.PI, TAU); g.stroke();
    g.fillStyle = '#ddd'; rr(-s, -s * 0.4, s * 2, s * 1.6, s * 0.3); g.fill();
    g.fillStyle = '#555'; g.beginPath(); g.arc(0, s * 0.3, s * 0.25, 0, TAU); g.fill();
    g.restore();
  }
  function renderShop() {
    renderMenuBg(); overlay(0.6);
    buttons = [];
    txt('Upgrades', W / 2, Math.max(40, H * 0.09), Math.min(40, W * 0.08), '#fff6c0');
    coinsLabel(16, 16);
    const w = Math.min(W * 0.9, 520), h = Math.min(H * 0.112, 80, (H * 0.83 - 140) / 5 - 12), x = (W - w) / 2;
    UPGRADES.forEach((u, i) => {
      const y = H * 0.17 + i * (h + 12);
      g.fillStyle = 'rgba(255,250,240,0.94)'; rr(x, y, w, h, 16); g.fill(); g.strokeStyle = '#6a0e0e'; g.lineWidth = 3; g.stroke();
      const lv = meta.upg[u.id];
      txt(u.name, x + 18, y + h * 0.32, h * 0.26, '#4a1a08', 'left', null);
      txt(u.desc, x + 18, y + h * 0.62, h * 0.19, '#7a4a28', 'left', null, 700);
      for (let k = 0; k < MAXUP; k++) { g.fillStyle = k < lv ? '#3a9ae0' : 'rgba(0,0,0,0.15)'; rr(x + 18 + k * 22, y + h * 0.78, 18, 8, 4); g.fill(); }
      const bw = Math.min(140, w * 0.3);
      if (lv >= MAXUP) txt('MAX', x + w - bw / 2 - 14, y + h / 2, h * 0.28, '#3a8ad6', 'center', null);
      else { const c = upCost(lv); button('up_' + u.id, x + w - bw - 14, y + h * 0.2, bw, h * 0.6, '● ' + c, { color: meta.coins >= c ? ['#ffe36a', '#f2a81a'] : ['#cccccc', '#999999'], stroke: '#7a4a06', ts: 'rgba(100,50,0,0.9)', fs: h * 0.24 }); }
    });
    { // Crew Locker: extra team slots
      const y = H * 0.17 + 4 * (h + 12), n = meta.slotBuy || 0;
      g.fillStyle = 'rgba(240,250,255,0.94)'; rr(x, y, w, h, 16); g.fill(); g.strokeStyle = '#123a6a'; g.lineWidth = 3; g.stroke();
      txt('Crew Locker', x + 18, y + h * 0.32, h * 0.26, '#123a6a', 'left', null);
      txt('+1 crew slot', x + 18, y + h * 0.62, h * 0.19, '#3a5a7a', 'left', null, 700);
      txt('free at Lv 40 & 70', x + 18 + 52, y + h * 0.82, h * 0.14, '#3a5a7a', 'left', null, 700);
      for (let k = 0; k < 2; k++) { g.fillStyle = k < n ? '#3a9ae0' : 'rgba(0,0,0,0.15)'; rr(x + 18 + k * 22, y + h * 0.78, 18, 8, 4); g.fill(); }
      const bw = Math.min(140, w * 0.3);
      if (n >= 2) txt('MAX', x + w - bw / 2 - 14, y + h / 2, h * 0.28, '#3a8ad6', 'center', null);
      else { const c = SLOT_COST[n]; button('buy_slot', x + w - bw - 14, y + h * 0.2, bw, h * 0.6, '● ' + c, { color: meta.coins >= c ? ['#ffe36a', '#f2a81a'] : ['#cccccc', '#999999'], stroke: '#7a4a06', ts: 'rgba(100,50,0,0.9)', fs: h * 0.24 }); }
    }
    adButton('ad_shop', 'shop_coins', W / 2 - Math.min(150, W * 0.4), H * 0.17 + 5 * (h + 12) + 4, Math.min(300, W * 0.8), 50, '▶  Free coins +' + shopAdAmount());
    button('back', W / 2 - 80, H - 76, 160, 54, 'BACK', { color: ['#e0e6f0', '#8a98b0'], stroke: '#3a4458', ts: 'rgba(30,40,60,0.9)', fs: 22 });
  }
  function renderEnd() {
    renderGame(); overlay(0.55);
    buttons = [];
    const won = state === 'win';
    const pw = Math.min(W * 0.88, 460), ph = Math.min(H * 0.88, 500), px = (W - pw) / 2, py = (H - ph) / 2;
    g.fillStyle = 'rgba(255,250,240,0.97)'; rr(px, py, pw, ph, 24); g.fill(); g.strokeStyle = '#6a0e0e'; g.lineWidth = 4; g.stroke();
    txt(won ? 'Town saved!' : 'The fire got through!', W / 2, py + ph * 0.12, Math.min(34, pw * 0.075), won ? '#2f8ae0' : '#e0401e', 'center', 'rgba(255,255,255,0.9)');
    if (won) {
      for (let k = 0; k < 3; k++) { g.save(); g.translate(W / 2 + (k - 1) * 56, py + ph * 0.28 + (k === 1 ? -8 : 0)); g.fillStyle = k < G.stars ? '#ffe14a' : 'rgba(0,0,0,0.15)'; g.strokeStyle = '#8a5208'; g.lineWidth = 3; star(24); g.stroke(); g.restore(); }
      txt('+' + (G.doubled ? G.reward * 2 : G.reward) + ' coins' + (G.doubled ? '  (x2!)' : ''), W / 2, py + ph * 0.38, 22, '#a86a08', 'center', null);
      if (!G.doubled) adButton('ad_win', 'win_x2', W / 2 - pw * 0.32, py + ph * 0.44, pw * 0.64, 44, '▶  x2  +' + G.reward);
      if (G.newCrew) {
        txt('New crew member!', W / 2, py + ph * 0.59, 18, '#4a1a08', 'center', null, 800);
        withCell(W / 2, py + ph * 0.69, Math.min(70, ph * 0.15), () => drawCrew(G.newCrew, null, true));
        txt(CREW[G.newCrew].name + ' — ' + CREW[G.newCrew].desc, W / 2, py + ph * 0.79, 15, '#7a4a28', 'center', null, 700);
      } else if (level >= NLEVELS) txt('You beat every level! Amazing!', W / 2, py + ph * 0.66, 18, '#4a1a08', 'center', null, 800);
    } else {
      withCell(W / 2, py + ph * 0.38, Math.min(110, ph * 0.26), () => drawFoe({ type: 'flicker', seed: 1, eating: {}, slowT: 0, flash: 0, jump: 0, armor: 0, hp: 1, maxHp: 1 }));
      txt('Tip: place Hose Rookies early!', W / 2, py + ph * 0.6, 16, '#7a4a28', 'center', null, 700);
      if (!G.continued) adButton('ad_continue', 'continue', W / 2 - pw * 0.36, py + ph * 0.68, pw * 0.72, 48, '▶  Keep going! +1 ♥');
    }
    const bw = pw * 0.42, bh = 56;
    if (won && level < NLEVELS) button('next', W / 2 - bw - 6, py + ph - bh - 22, bw, bh, 'NEXT');
    else button('retry', W / 2 - bw - 6, py + ph - bh - 22, bw, bh, won ? 'REPLAY' : 'RETRY');
    button('menu', W / 2 + 6, py + ph - bh - 22, bw, bh, 'MENU', { color: ['#9fd8ff', '#3a8ad6'], stroke: '#123a6a', ts: 'rgba(10,30,70,0.9)' });
  }
  function renderPause() {
    renderGame(); overlay(0.5); buttons = [];
    txt('Paused', W / 2, H * 0.3, Math.min(54, W * 0.1), '#fff6c0');
    const bw = Math.min(260, W * 0.6), bx = (W - bw) / 2;
    button('resume', bx, H * 0.42, bw, 60, 'RESUME');
    button('restart', bx, H * 0.42 + 74, bw, 54, 'RESTART', { color: ['#ffe36a', '#f2a81a'], stroke: '#7a4a06', ts: 'rgba(100,50,0,0.9)' });
    button('menu', bx, H * 0.42 + 140, bw, 54, 'MENU', { color: ['#9fd8ff', '#3a8ad6'], stroke: '#123a6a', ts: 'rgba(10,30,70,0.9)' });
    if (G3 && window.Town3D) { const gl = { auto: 'AUTO', low: 'LOW', med: 'MID', high: 'HIGH' }[window.Town3D.gfx] || 'AUTO'; button('gfx', W - 16 - 44 - 10 - 118, 18, 118, 40, 'Graphics: ' + gl, { color: ['#c8e8ff', '#5a8ad0'], stroke: '#1a3a6a', ts: 'rgba(10,30,70,0.9)', fs: 15 }); }
    iconBtn('mute', W - 16 - 22, 16 + 22, 22, drawMuteIcon);
  }

  // ---------- Input ----------
  function ptr(e) { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  cv.addEventListener('pointermove', (e) => { hover = ptr(e); });
  cv.addEventListener('pointerdown', (e) => {
    e.preventDefault(); Sound.ensure();
    const p = ptr(e); hover = p;
    const b = buttons.find(b => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
    if (b) { onButton(b.id); return; }
    if (state !== 'play' || paused) return;
    const c = cards.find(c => p.x >= c.x && p.x <= c.x + c.w && p.y >= c.y && p.y <= c.y + c.h);
    if (c) { pickCard(c.k); return; }
    let best = null, bd = lay.cell * 0.6;
    for (const dr of drops) { if (dr.fly >= 0) continue; const [x, y] = dropPos(dr); const d = Math.hypot(x - p.x, y - p.y); if (d < bd) { bd = d; best = dr; } }
    if (best) { collectDrop(best); return; }
    const cell = cellAt(p.x, p.y);
    if (cell) {
      const f = fireAt(cell.row, cell.col);
      if (f && sel !== 'remove') { douse(f, true); return; }
      if (sel) placeAt(cell.row, cell.col);
    } else sel = null;
  });
  function pickCard(k) {
    if (k === 'remove') { sel = sel === 'remove' ? null : 'remove'; Sound.click(); return; }
    const d = CREW[k];
    if (G.cds[k] > 0) { Sound.deny(); showToast('Getting ready…'); return; }
    if (G.water < d.cost) { Sound.deny(); showToast('Need more water!'); return; }
    sel = sel === k ? null : k; Sound.click();
  }
  function placeAt(row, col) {
    const ex = crewAt(row, col);
    if (sel === 'remove') { if (ex) { crew.splice(crew.indexOf(ex), 1); Sound.whoosh(); for (let i = 0; i < 8; i++) part(row, col + 0.5, { col: '#c8ccd6', sp: 2, size: 0.06 }); sel = null; } return; }
    const d = CREW[sel];
    if (ex && !(sel === 'blanket' && SHELLABLE(ex))) { Sound.deny(); if (sel === 'blanket') showToast('The blanket goes over a teammate or on the street'); return; }
    if (G.water < d.cost || G.cds[sel] > 0) { Sound.deny(); sel = null; return; }
    G.water -= d.cost; G.cds[sel] = d.cd * (1 - meta.upg.cd * 0.1);
    if (ex) putShell(ex); else addCrew(sel, row, col);
    Sound.place();
    sel = null;
  }
  function onButton(id) {
    Sound.click();
    if (id === 'mute') { Sound.toggle(); return; }
    if (id === 'gfx') { const L = ['auto', 'low', 'med', 'high']; window.Town3D.setQ(L[(L.indexOf(window.Town3D.gfx) + 1) % 4]); return; }
    if (id === 'play') { startLevel(Math.min(meta.unlocked, NLEVELS)); return; }
    if (id === 'levels') { levelPage = Math.max(0, worldOf(Math.min(meta.unlocked, NLEVELS))); setState('levels'); return; }
    if (id === 'wprev') { levelPage = Math.max(0, levelPage - 1); return; }
    if (id === 'wnext') { levelPage = Math.min(WORLDS.length - 1, levelPage + 1); return; }
    if (id === 'shop') { setState('shop'); return; }
    if (id === 'book') { bookSel = bookSel || 'hydrant'; setState('book'); return; }
    if (id.startsWith('bk_')) { bookSel = id.slice(3); Sound.click(); return; }
    if (id === 'pup_lv') { const k = bookSel, c = pCost(k); if (plv(k) < PMAX - 1 && meta.coins >= c) { meta.coins -= c; meta.plv[k] = plv(k) + 1; meta.save(); Sound.win(); bookPop = 0.5; } else Sound.deny(); return; }
    if (id === 'ad_pup') { const k = bookSel; if (plv(k) < PMAX - 1) Ads.rewarded('free_upgrade').then(ok => { if (ok && plv(k) < PMAX - 1) { meta.plv[k] = plv(k) + 1; meta.save(); Sound.win(); bookPop = 0.5; showToast(CREW[k].name + ' leveled up!'); } }); return; }
    if (id === 'back' || id === 'menu') { setState('menu'); paused = false; return; }
    if (id.startsWith('lv')) { startLevel(+id.slice(2)); return; }
    if (id.startsWith('sq_info_')) { squadInfo = id.slice(8); return; }
    if (id.startsWith('sq_')) { squadToggle(id.slice(3)); return; }
    if (id === 'squad_rec') { squadSel = recommend(squadL, squadPool, slotsFor(squadL)); squadSel.sort((a, b) => squadPool.indexOf(a) - squadPool.indexOf(b)); showToast('Recommended team!'); return; }
    if (id === 'squad_go') { if (!squadSel.length) { Sound.deny(); return; } meta.squad = squadSel.slice(); meta.save(); newLevel(squadL, squadSel, squadTry); return; }
    if (id === 'squad_back') { setState('menu'); return; }
    if (id === 'ad_try') { const k = nextLocked(squadL); if (k) Ads.rewarded('try_crew').then(ok => { if (ok) { squadTry = k; squadInfo = k; Sound.win(); showToast(CREW[k].name + ' joins for this level!'); } }); return; }
    if (id === 'buy_slot') { const n = meta.slotBuy || 0, c = SLOT_COST[n]; if (n < 2 && meta.coins >= c) { meta.coins -= c; meta.slotBuy = n + 1; meta.save(); Sound.win(); showToast('+1 team slot!'); } else Sound.deny(); return; }
    if (id.startsWith('up_')) { const u = id.slice(3), lv = meta.upg[u], c = upCost(lv); if (lv < MAXUP && meta.coins >= c) { meta.coins -= c; meta.upg[u]++; meta.save(); Sound.win(); } else Sound.deny(); return; }
    if (id === 'intro_ok') { if (G && G.intro) { meta.seen[G.intro.key] = 1; meta.save(); G.intro = null; paused = false; } return; }
    if (id === 'pause') { if (G && G.intro) return; setState('pause'); return; }
    if (id === 'resume') { setState('play'); return; }
    if (id === 'restart') { newLevel(level, lastSquad && lastSquad.squad, lastSquad && lastSquad.tryK); return; }
    if (id === 'retry') { Ads.interstitial('between_levels').then(() => startLevel(level)); return; }
    if (id === 'next') { Ads.interstitial('between_levels').then(() => startLevel(Math.min(level + 1, NLEVELS))); return; }
    if (id === 'daily') { if (!daily.claimed) { daily.claimed = true; meta.coins += dailyAmount(); meta.save(); store.set('daily', daily); Sound.win(); showToast('+' + dailyAmount() + ' coins!'); } return; }
    if (id === 'ad_daily') { Ads.rewarded('daily_x2').then(ok => { if (ok) { daily.doubled = true; meta.coins += dailyAmount(); meta.save(); store.set('daily', daily); Sound.win(); showToast('+' + dailyAmount() + ' bonus coins!'); } }); return; }
    if (id === 'ad_shop') { Ads.rewarded('shop_coins').then(ok => { if (ok) { const a = shopAdAmount(); meta.coins += a; meta.save(); Sound.win(); showToast('+' + a + ' coins!'); } }); return; }
    if (id === 'ad_win') { if (G && !G.doubled) Ads.rewarded('win_x2').then(ok => { if (ok && !G.doubled) { G.doubled = true; meta.coins += G.reward; meta.save(); Sound.win(); } }); return; }
    if (id === 'ad_continue') { if (G && G.lost && !G.continued) Ads.rewarded('continue').then(ok => { if (ok) continueLevel(); }); return; }
    if (id === 'speed') { speed = speed === 1 ? 2 : 1; return; }
  }
  window.addEventListener('keydown', (e) => {
    Sound.ensure();
    if (e.key === 'm' || e.key === 'M') { Sound.toggle(); return; }
    if (state === 'play') {
      if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') { if (sel && e.key === 'Escape') sel = null; else setState('pause'); return; }
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= G.avail.length) pickCard(G.avail[n - 1]);
      if (e.key === '0' || e.key === 'r' || e.key === 'R') pickCard('remove');
    } else if (state === 'pause' && (e.key === 'p' || e.key === 'P' || e.key === 'Escape')) setState('play');
  });
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play') setState('pause'); });

  // ---------- Loop ----------
  function step(dt) { update(dt); updateFireballs(dt); }
  let lastT = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
    menuT += dt;
    if (toast) { toast.t -= dt; if (toast.t <= 0) toast = null; }
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (state === 'play') {
      if (!paused && G && !G.lost) { for (let i = 0; i < speed; i++) step(dt); }
      else if (G && G.lost) { t += dt; }
      renderGame();
    } else if (state === 'menu') renderMenu();
    else if (state === 'levels') renderLevels();
    else if (state === 'squad') renderSquad();
    else if (state === 'book') renderBook();
    else if (state === 'shop') renderShop();
    else if (state === 'win' || state === 'lose') renderEnd();
    else if (state === 'pause') renderPause();
    if (toast && state !== 'play') { g.globalAlpha = clamp(toast.t, 0, 1); g.fillStyle = 'rgba(40,20,10,0.7)'; rr(W / 2 - 170, H * 0.5 - 22, 340, 44, 22); g.fill(); txt(toast.txt, W / 2, H * 0.5, 18, '#fff'); g.globalAlpha = 1; }
    requestAnimationFrame(frame);
  }
  resize();
  Platform.loadingStop();
  requestAnimationFrame(frame);

  // test hooks (harmless)
  window.__hw = {
    get state() { return state; }, WORLDS, NLEVELS, BOSS_LEVELS, setUpg: (n) => { for (const k in meta.upg) meta.upg[k] = n; }, CREW, daily, Ads, press: (id) => onButton(id), get buttons() { return buttons.map(b => b.id); }, get G() { return G; }, crew, foes, fires, meta, start: newLevel,
    spawn: (type, r, x) => addFoe(type, r, x), ignite: (r, c) => ignite(r, c, 1),
    setState, collectAll: () => drops.forEach(collectDrop), douseAll: () => fires.slice().forEach(f => douse(f, true)),
    step: (n) => { for (let i = 0; i < n && state === 'play' && G && !G.lost && !G.won; i++) step(0.05); },
    buy: (type, r, c) => { const d = CREW[type]; const ex = crewAt(r, c); if (G.water >= d.cost && (!ex || (type === 'blanket' && SHELLABLE(ex))) && G.cds[type] <= 0 && !fireAt(r, c)) { G.water -= d.cost; G.cds[type] = d.cd * (1 - meta.upg.cd * 0.1); if (ex) putShell(ex); else addCrew(type, r, c); return true; } return false; },
    pMul, FOES, setBoss: (e, b) => { e.boss = b; }, get bookSel() { return bookSel; }, place: (type, r, c) => { if (!crewAt(r, c)) return addCrew(type, r, c); }, startLevel, recommend, slotsFor, LATE_UNLOCK, crewForLevel, get squad() { return { sel: squadSel, pool: squadPool, tryK: squadTry, L: squadL }; }
  };
})();
