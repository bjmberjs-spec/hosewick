/* Hosewick — 3D town under the 2D game (three.js r128). Own low-poly models built in code.
   A tilted orthographic camera maps the ground plane 1:1 onto the 2D screen, so the lawn cells match the game's cells exactly;
   trees, fence, house and the raised lawn get real height, light and shadows. */
(function () {
  'use strict';
  const T = window.THREE; if (!T) { window.Town3D = null; return; }
  const A = 52 * Math.PI / 180, SA = Math.sin(A), CA = Math.cos(A);
  let R = null, scene, cam, sun, hemi, grp, W = 0, H = 0, Q = 2, gfx = 'auto';
  const store = { get(k, d) { try { const v = localStorage.getItem('hosewick_' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('hosewick_' + k, JSON.stringify(v)); } catch (e) {} } };
  function guessQ() { const hc = navigator.hardwareConcurrency || 4, dm = navigator.deviceMemory || 4, mob = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent); if (hc <= 4 || dm <= 2) return 0; if (mob && (hc <= 6 || dm <= 4)) return 1; return 2; }
  const mats = {}; const lam = (c) => mats[c] || (mats[c] = new T.MeshLambertMaterial({ color: c }));
  const G = { box: new T.BoxGeometry(1, 1, 1), cyl: new T.CylinderGeometry(1, 1, 1, 10), cone: new T.ConeGeometry(1, 1, 8), sph: new T.SphereGeometry(1, 12, 9), ico: new T.IcosahedronGeometry(1, 0) };
  // screen (px) -> world ground
  const gx = (sx) => sx, gz = (sy) => sy / SA;
  function m(geo, mat, x, y, z, sx, sy, sz, ry) { const o = new T.Mesh(geo, mat); o.position.set(x, y, z); o.scale.set(sx, sy, sz); if (ry) o.rotation.y = ry; o.castShadow = true; o.receiveShadow = true; grp.add(o); return o; }
  function init(canvas) {
    gfx = store.get('gfx', 'auto'); Q = gfx === 'auto' ? guessQ() : Math.max(0, ['low', 'med', 'high'].indexOf(gfx));
    try { R = new T.WebGLRenderer({ canvas, antialias: Q >= 1, alpha: true }); } catch (e) { R = null; return false; }
    if (!R.getContext()) { R = null; return false; }
    R.setClearColor(0, 0); R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap;
    scene = new T.Scene();
    cam = new T.OrthographicCamera(0, 100, 0, -100, 1, 20000);
    hemi = new T.HemisphereLight(0xffffff, 0x6a8a4a, 0.7); scene.add(hemi);
    sun = new T.DirectionalLight(0xfff3dd, 0.6); scene.add(sun, sun.target);
    grp = new T.Group(); scene.add(grp);
    return true;
  }
  function setQ(v) { gfx = v; store.set('gfx', v); Q = v === 'auto' ? guessQ() : Math.max(0, ['low', 'med', 'high'].indexOf(v)); built = ''; fpsM.done = false; fpsM.n = 0; fpsM.sum = 0; if (R) R.setPixelRatio(1); }
  let built = '';
  // rebuild the whole garden for a layout + world
  function build(o) {
    const { lay, WP, rows, cols, cellRect, world, w, h, dpr } = o;
    W = w; H = h;
    R.setPixelRatio([1, Math.min(dpr, 1.5), Math.min(dpr, 2)][Q]); R.setSize(W, H, false);
    cam.left = 0; cam.right = W; cam.top = 0; cam.bottom = -H; cam.near = 1; cam.far = 20000;
    const D = 5000; cam.position.set(0, D * SA, D * CA); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix();
    while (grp.children.length) grp.remove(grp.children[0]);
    const cl = lay.cell, th = cl * 0.18;
    const night = world === 4, snow = world === 3, desert = world === 2, camp = world === 1, volcano = world === 5;
    // ground
    const gcol = new T.Color(WP.sky[1]).lerp(new T.Color(snow ? '#f4f8fc' : desert ? '#e8c890' : volcano ? '#6a4a40' : '#8ab878'), 0.6).getHex();
    m(G.box, lam(gcol), W / 2, -th - 5, gz(H / 2) + 200, W + 2000, 10, gz(H) + 2400);
    // plaza: raised cobblestone square
    m(G.box, lam(new T.Color(WP.edge).getHex()), gx(lay.bx + lay.bw / 2), -th / 2 - 1, gz(lay.by + lay.bh / 2), lay.bw + 14, th, gz(lay.bh + 14));
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const [x, y] = cellRect(r, c); const even = (r + c) % 2 === 0;
      const t = m(G.box, lam(new T.Color(WP.plaza[even ? 0 : 1]).getHex()), gx(x + cl / 2), -cl * 0.03, gz(y + cl / 2), cl - 2, cl * 0.06, gz(cl - 2)); t.castShadow = false;
    }
    // street where the critters come from
    const pc = new T.Color(WP.path).getHex();
    if (!lay.portrait) { m(G.box, lam(pc), gx(lay.bx + lay.bw + cl * 0.55), -th * 0.6, gz(lay.by + lay.bh / 2), cl * 1.15, th * 0.4, gz(lay.bh + cl * 3)); for (let i = 0; i < 4; i++) m(G.box, lam(0xfff0a0), gx(lay.bx + lay.bw + cl * 0.55), -th * 0.38, gz(lay.by + (i + 0.5) * lay.bh / 4), cl * 0.06, 2, gz(cl * 0.4)).castShadow = false; }
    else { m(G.box, lam(pc), gx(lay.bx + lay.bw / 2), -th * 0.6, gz(lay.by - cl * 0.4), lay.bw + cl * 3, th * 0.4, gz(cl * 1.1)); }
    // red-brick fire station wall on the home side
    const brick = lam(0xc8402e), trim = lam(0xf4e8d8);
    if (!lay.portrait) { m(G.box, brick, gx(lay.bx - cl * 0.3), cl * 0.25 - th, gz(lay.by + lay.bh / 2), cl * 0.3, cl * 0.5, gz(lay.bh + 12)); m(G.box, trim, gx(lay.bx - cl * 0.3), cl * 0.52 - th, gz(lay.by + lay.bh / 2), cl * 0.36, cl * 0.06, gz(lay.bh + 16)); }
    else { m(G.box, brick, gx(lay.bx + lay.bw / 2), cl * 0.25 - th, gz(lay.by + lay.bh + cl * 0.25), lay.bw + 12, cl * 0.5, gz(cl * 0.3)); m(G.box, trim, gx(lay.bx + lay.bw / 2), cl * 0.52 - th, gz(lay.by + lay.bh + cl * 0.25), lay.bw + 16, cl * 0.06, gz(cl * 0.36)); }
    // the fire station
    const hx = lay.portrait ? lay.bx + lay.bw * 0.5 : lay.bx - cl * 1.45, hy = lay.portrait ? lay.by + lay.bh + cl * 1.3 : lay.by + lay.bh * 0.5;
    if ((lay.portrait ? H - (lay.by + lay.bh) : lay.bx) > cl * 1.0) {
      const hs = cl * 1.25, dz = lay.portrait ? 1 : 0;
      m(G.box, brick, gx(hx), hs * 0.45 - th, gz(hy), hs * (dz ? 1.6 : 1), hs * 0.9, gz(hs) * (dz ? 0.8 : 1.4));
      m(G.box, lam(0x5a5a6a), gx(hx), hs * 0.95 - th, gz(hy), hs * (dz ? 1.7 : 1.1), hs * 0.1, gz(hs) * (dz ? 0.9 : 1.5));
      for (const k of [-0.25, 0.25]) { const doorX = dz ? hx + k * hs * 1.2 : hx + hs * 0.51, doorY = dz ? hy - hs * 0.41 : hy + k * hs * 1.1; m(G.box, trim, gx(doorX), hs * 0.3 - th, gz(doorY), dz ? hs * 0.45 : 3, hs * 0.55, dz ? 3 : gz(hs * 0.45)); }
      m(G.cyl, lam(0xffd23a), gx(hx), hs * 1.1 - th, gz(hy), hs * 0.12, hs * 0.2, hs * 0.12); // bell tower light
    }
    // town around: little houses, trees by world, lamps, hydrants
    let s = 4321 + world * 91; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const inBoard = (x, y, pad) => x > lay.bx - pad && x < lay.bx + lay.bw + pad && y > lay.by - pad && y < lay.by + lay.bh + pad;
    const N = Q === 0 ? 22 : 40, hcols = [0xf2c48a, 0xe89a8a, 0xb8d48a, 0xf2e0a0, 0xa8c8e8], winM = new T.MeshBasicMaterial({ color: night ? 0xffe890 : 0xcfe8ff });
    for (let i = 0, tries = 0; i < N && tries < 600; tries++) {
      const x = rnd() * W, y = rnd() * H; if (inBoard(x, y, cl * (lay.portrait ? 0.9 : 1.6))) continue;
      if (!lay.portrait && x > lay.bx + lay.bw - cl * 0.2 && x < lay.bx + lay.bw + cl * 1.4) continue;
      if (lay.portrait && y < lay.by && y > lay.by - cl * 1.2) continue;
      if (Math.abs(x - hx) < cl * 1.4 && Math.abs(y - hy) < cl * 1.4) continue;
      i++; const k = rnd(), sc = cl * (0.4 + rnd() * 0.35);
      if (k < 0.35 * (WP.house || 1)) { // house
        const hw = sc * 1.2, col = hcols[i % hcols.length];
        m(G.box, lam(col), gx(x), hw * 0.4 - th, gz(y), hw, hw * 0.8, gz(hw) * 0.8);
        m(new T.ConeGeometry(1, 1, 4), lam(snow ? 0xffffff : 0xb84a3a), gx(x), hw * 1.05 - th, gz(y), hw * 0.85, hw * 0.5, gz(hw) * 0.6, Math.PI / 4);
        for (const kx of [-0.25, 0.25]) m(G.box, winM, gx(x + kx * hw), hw * 0.45 - th, gz(y) + gz(hw) * 0.4 + 1, hw * 0.2, hw * 0.22, 1).castShadow = false;
      } else if (k < 0.7) { // tree by world
        if (desert) { m(G.cyl, lam(0x5aa04a), gx(x), sc * 0.5 - th, gz(y), sc * 0.14, sc, sc * 0.14); m(G.cyl, lam(0x5aa04a), gx(x + sc * 0.2), sc * 0.55 - th, gz(y), sc * 0.08, sc * 0.4, sc * 0.08); }
        else if (volcano) { m(G.ico, lam(0x4a3a38), gx(x), sc * 0.25 - th, gz(y), sc * 0.45, sc * 0.35, sc * 0.4); m(G.sph, new T.MeshBasicMaterial({ color: 0xff7a2a }), gx(x), sc * 0.5 - th, gz(y), sc * 0.08, sc * 0.08, sc * 0.08).castShadow = false; }
        else {
          m(G.cyl, lam(0x8a5a33), gx(x), sc * 0.5 - th, gz(y), sc * 0.1, sc, sc * 0.1);
          const col = snow ? 0xeaf6ff : [0x3f9a4a, 0x4fb04a, 0x2f8a3a][i % 3];
          if (camp || snow) for (let j = 0; j < 3; j++) m(G.cone, lam(col), gx(x), sc * (1.0 + j * 0.42) - th, gz(y), sc * (0.6 - j * 0.14), sc * 0.7, sc * (0.6 - j * 0.14));
          else m(G.ico, lam(col), gx(x), sc * 1.3 - th, gz(y), sc * 0.6, sc * 0.55, sc * 0.6);
        }
      } else if (k < 0.85) { // street lamp
        m(G.cyl, lam(0x3a3a4a), gx(x), sc * 0.6 - th, gz(y), sc * 0.04, sc * 1.2, sc * 0.04);
        m(G.sph, new T.MeshBasicMaterial({ color: night ? 0xfff0a0 : 0xfff8e0 }), gx(x), sc * 1.25 - th, gz(y), sc * 0.12, sc * 0.12, sc * 0.12).castShadow = false;
      } else { // hydrant / bench
        m(G.cyl, lam(0xe8402a), gx(x), sc * 0.18 - th, gz(y), sc * 0.1, sc * 0.36, sc * 0.1); m(G.sph, lam(0xe8402a), gx(x), sc * 0.36 - th, gz(y), sc * 0.1, sc * 0.08, sc * 0.1);
      }
    }
    // lights
    hemi.intensity = night ? 0.4 : 0.56; sun.intensity = night ? 0.28 : 0.5; sun.color.setHex(night ? 0x9ab0ff : desert || volcano ? 0xffe0b0 : 0xfff3dd);
    sun.castShadow = Q > 0; const ms = [512, 1024, 2048][Q]; if (sun.shadow.mapSize.x !== ms) { sun.shadow.mapSize.set(ms, ms); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
    const cx = W / 2, cz = gz(H / 2), span = Math.max(W, gz(H)) * 0.8;
    sun.position.set(cx - span * 0.5, span * 1.2, cz - span * 0.6); sun.target.position.set(cx, 0, cz);
    const sc2 = sun.shadow.camera; sc2.left = -span * 1.4; sc2.right = span * 1.4; sc2.top = span * 1.4; sc2.bottom = -span * 1.4; sc2.near = 1; sc2.far = span * 5; sc2.updateProjectionMatrix(); sun.shadow.bias = -0.0005;
  }

  // ================= 3D actors: veggies and slimes (own models, built from primitives) =================
  // Unit space: 1 = one lawn cell. Origin = ground point under the actor. +x = toward the slimes (landscape).
  const AG = { root: null, map: new Map(), t: 0 };
  let grad = null;
  function gradTex() {
    if (grad) return grad;
    const d = new Uint8Array([110, 110, 110, 255, 190, 190, 190, 255, 255, 255, 255, 255]);
    grad = new T.DataTexture(d, 3, 1, T.RGBAFormat); grad.minFilter = grad.magFilter = T.NearestFilter; grad.needsUpdate = true; return grad;
  }
  const tm = {}; // toon materials (shared)
  function toon(c) { return tm[c] || (tm[c] = new T.MeshToonMaterial({ color: c, gradientMap: gradTex() })); }
  const INK = new T.MeshBasicMaterial({ color: 0x2a1d10, side: T.BackSide });
  const BLACK = new T.MeshBasicMaterial({ color: 0x1b1410 }), WHITE = new T.MeshBasicMaterial({ color: 0xffffff });
  const CHEEK = new T.MeshBasicMaterial({ color: 0xff8a96, transparent: true, opacity: 0.55 });
  const MOUTH = new T.MeshBasicMaterial({ color: 0x2a1d10 });
  const ICE = new T.MeshPhongMaterial({ color: 0xc8f0ff, transparent: true, opacity: 0.45, shininess: 90, depthWrite: false });
  const g2 = { hemi: new T.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), tor: new T.TorusGeometry(1, 0.18, 6, 14, Math.PI), ring: new T.TorusGeometry(1, 0.12, 6, 18), cap: new T.CylinderGeometry(1, 1, 1, 12), sph2: new T.SphereGeometry(1, 16, 12) };
  let starGeo = null;
  function starG() {
    if (starGeo) return starGeo; const s = new T.Shape();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.45 : 1; const x = Math.cos(a) * r, y = -Math.sin(a) * r; i ? s.lineTo(x, y) : s.moveTo(x, y); }
    starGeo = new T.ExtrudeGeometry(s, { depth: 0.45, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.1, bevelSegments: 2 }); starGeo.center(); return starGeo;
  }
  // add a part to group: geometry, color (number) or material, position, scale, rotation; outline = inverted hull
  function P(grp, geo, col, x, y, z, sx, sy, sz, rx, ry, rz, outline) {
    const mat = typeof col === 'number' ? toon(col) : col;
    const o = new T.Mesh(geo, mat); o.position.set(x, y, z); o.scale.set(sx, sy, sz == null ? sx : sz);
    o.rotation.set(rx || 0, ry || 0, rz || 0); o.castShadow = Q > 0; grp.add(o);
    if (outline !== false && Q >= 1 && typeof col === 'number') { const h = new T.Mesh(geo, INK); h.scale.setScalar(1.08); o.add(h); }
    return o;
  }
  // cartoon face looking along (dx, dz): two eyes, cheeks, smile. returns {eyes:[..], mouth}
  function face(grp, y, z, r, sp, dx, opts) {
    opts = opts || {}; r *= 1.45; sp *= 1.3; const f = new T.Group(); f.position.set(dx * 0.1, y + 0.03, z); f.rotation.set(-0.55, Math.atan2(dx, 1) * 0.5, 0); grp.add(f);
    const eyes = [];
    for (const s of [-1, 1]) {
      const e = new T.Group(); e.position.set(s * sp, 0, 0); f.add(e);
      const w = new T.Mesh(G.sph, WHITE); w.scale.set(r * 0.85, r, r * 0.5); e.add(w);
      const pu = new T.Mesh(G.sph, BLACK); pu.scale.set(r * 0.5, r * 0.55, r * 0.3); pu.position.set(dx * r * 0.3, -r * 0.1, r * 0.32); e.add(pu);
      const hl = new T.Mesh(G.sph, WHITE); hl.scale.setScalar(r * 0.17); hl.position.set(dx * r * 0.3 - r * 0.18, r * 0.1, r * 0.55); e.add(hl);
      if (opts.angry) { const b = new T.Mesh(G.box, BLACK); b.scale.set(r * 1.3, r * 0.22, r * 0.2); b.position.set(-s * r * 0.1, r * 1.15, r * 0.3); b.rotation.z = -s * 0.45; e.add(b); }
      eyes.push(e);
      if (!opts.noCheek) { const c = new T.Mesh(G.sph, CHEEK); c.scale.set(r * 0.55, r * 0.33, r * 0.15); c.position.set(s * (sp + r * 0.55), -r * 1.25, r * 0.05); f.add(c); }
    }
    const m = new T.Mesh(g2.tor, MOUTH); m.scale.setScalar(r * 0.65); m.rotation.z = Math.PI; m.position.set(0, -r * 1.15, r * 0.25); f.add(m);
    return { f, eyes, mouth: m };
  }
  const C = (h) => parseInt(h.slice(1), 16);
  function leaf(grp, col, x, y, z, s, rz, ry) { return P(grp, G.sph, col, x, y, z, s * 0.28, s, s * 0.2, 0, ry || 0, rz || 0); }

  // ---------- crew models ----------
  const HELMET = 0xe8302a, COAT = 0xf2c21a;
  function ff(body, a, fx, o) { // little firefighter: boots, coat, head, helmet
    o = o || {}; const coat = o.coat || COAT, x0 = o.x || 0, s = o.s || 1;
    for (const k of [-1, 1]) P(body, G.cyl, 0x2a2a3a, x0 + k * 0.07 * s, 0.07 * s, 0, 0.055 * s, 0.14 * s);
    P(body, G.cyl, coat, x0, 0.28 * s, 0, 0.15 * s, 0.3 * s);
    P(body, G.box, 0xdedede, x0, 0.26 * s, 0.14 * s, 0.22 * s, 0.03 * s, 0.03 * s, 0, 0, 0, false);
    P(body, G.sph, 0xffd8b8, x0, 0.53 * s, 0, 0.15 * s);
    const hc = o.helmet || HELMET; P(body, g2.hemi, hc, x0, 0.58 * s, -0.01, 0.17 * s, 0.13 * s, 0.17 * s); P(body, G.cyl, hc, x0, 0.58 * s, 0.03 * s, 0.2 * s, 0.02 * s, 0.17 * s);
    if (o.badge !== false) P(body, G.sph, 0xffd23a, x0, 0.66 * s, 0.14 * s, 0.035 * s, 0.035 * s, 0.02 * s, 0, 0, 0, false);
    a.face = face(body, 0.51 * s, 0.13 * s, 0.04 * s, 0.055 * s, fx);
    if (o.hose !== false) { const n = P(body, G.cyl, 0x8a8a9a, x0 + fx * 0.16 * s, 0.3 * s, 0.1 * s, 0.035 * s, 0.22 * s); n.rotation.z = fx ? -Math.PI / 2 * fx : 0; n.rotation.x = fx ? 0 : -Math.PI / 2; }
  }
  function makeCrew(type, fx) {
    const g = new T.Group(), body = new T.Group(); g.add(body); const a = { g, body, parts: {} };
    const F = (y, z, r, sp, o) => (a.face = face(body, y, z, r, sp, fx, o));
    switch (type) {
      case 'hydrant':
        P(body, G.cyl, 0xe8402a, 0, 0.26, 0, 0.17, 0.5); a.parts.cap = P(body, g2.hemi, 0xe8402a, 0, 0.51, 0, 0.18, 0.14);
        P(body, G.cyl, 0xffd23a, 0, 0.66, 0, 0.04, 0.06); for (const k of [-1, 1]) P(body, G.cyl, 0xc8301a, k * 0.2, 0.3, 0, 0.06, 0.1, 0.06, 0, 0, Math.PI / 2);
        P(body, G.cyl, 0xc8301a, 0, 0.03, 0, 0.22, 0.06); F(0.32, 0.16, 0.05, 0.07); break;
      case 'rookie': ff(body, a, fx); break;
      case 'twins': ff(body, a, fx, { x: -0.13, s: 0.8 }); { const f1 = a.face; ff(body, a, fx, { x: 0.13, s: 0.8 }); a.face2 = f1; } break;
      case 'whistle': ff(body, a, fx, { helmet: 0x2a5ad0, hose: false }); P(body, G.cyl, 0xd8d8e0, fx * 0.06 + 0.04, 0.46, 0.15, 0.025, 0.08, 0.025, Math.PI / 2); break;
      case 'medic': ff(body, a, fx, { coat: 0xffffff, helmet: 0xffffff, hose: false, badge: false }); P(body, G.box, 0xe8302a, 0, 0.66, 0.14, 0.08, 0.025, 0.02, 0, 0, 0, false); P(body, G.box, 0xe8302a, 0, 0.66, 0.14, 0.025, 0.08, 0.02, 0, 0, 0, false); break;
      case 'triple': ff(body, a, fx, { helmet: 0xff8a1a }); for (const k of [-1, 1]) { const n = P(body, G.cyl, 0x8a8a9a, fx * 0.14, 0.3, 0.1 + k * 0.08, 0.025, 0.18); n.rotation.z = fx ? -Math.PI / 2 * fx : 0; n.rotation.x = fx ? k * 0.5 : -Math.PI / 2; } break;
      case 'washer': ff(body, a, fx, { helmet: 0x3a9a5a }); P(body, G.box, 0xffd23a, -fx * 0.2 - (fx ? 0 : 0.2), 0.22, -0.1, 0.14, 0.22, 0.14); break;
      case 'sandbag':
        for (const [x, y] of [[-0.15, 0.1], [0.15, 0.1], [0, 0.28], [-0.3, 0.28 - 0.18], [0.3, 0.1]]) P(body, G.sph, 0xd8c08a, x * 0.8, y, 0, 0.18, 0.1, 0.14);
        P(body, G.sph, 0xd8c08a, 0, 0.42, 0, 0.17, 0.1, 0.13); F(0.43, 0.13, 0.04, 0.06); break;
      case 'door':
        P(body, G.box, 0xc8302a, 0, 0.55, 0, 0.5, 1.1, 0.12); P(body, G.box, 0xf4e8d8, 0, 0.82, 0.065, 0.3, 0.2, 0.02, 0, 0, 0, false); P(body, G.sph, 0xffd23a, 0.17, 0.5, 0.07, 0.03);
        F(0.62, 0.08, 0.05, 0.08); break;
      case 'foam':
        a.parts.ball = P(body, g2.cap, 0xe8302a, 0, 0.3, 0, 0.16, 0.52); P(body, G.sph, 0xe8302a, 0, 0.56, 0, 0.16, 0.1);
        P(body, G.cyl, 0x2a2a3a, 0.05, 0.66, 0, 0.03, 0.1); P(body, G.cyl, 0x2a2a3a, 0.12, 0.7, 0, 0.02, 0.14, 0.02, 0, 0, -1.1);
        a.parts.spark = P(body, G.sph, WHITE, 0.2, 0.74, 0, 0.05); F(0.3, 0.16, 0.05, 0.07, { angry: true }); break;
      case 'sprinkler':
        P(body, G.cyl, 0x8a8a9a, 0, 0.2, 0, 0.05, 0.4); P(body, G.cyl, 0x3a9a5a, 0, 0.03, 0, 0.22, 0.06);
        { const hd = new T.Group(); hd.position.y = 0.44; body.add(hd); a.parts.spin = hd; P(hd, G.cyl, 0x5ab0f0, 0, 0, 0, 0.16, 0.08); for (let i = 0; i < 3; i++) P(hd, G.box, 0x8a8a9a, Math.cos(i * 2.1) * 0.2, 0, Math.sin(i * 2.1) * 0.2, 0.12, 0.04, 0.04, 0, -i * 2.1, 0); }
        F(0.24, 0.06, 0.04, 0.055); break;
      case 'pup':
        P(body, G.sph, 0xc8955a, 0, 0.2, -0.04, 0.2, 0.17, 0.26); P(body, G.sph, 0xd8a56a, fx * 0.05, 0.42, 0.12, 0.17);
        for (const k of [-1, 1]) P(body, G.sph, 0x8a5a33, fx * 0.05 + k * 0.15, 0.42, 0.1, 0.05, 0.12, 0.06, 0, 0, k * 0.3);
        P(body, g2.hemi, HELMET, fx * 0.05, 0.53, 0.1, 0.14, 0.1); P(body, G.sph, 0x2a1d10, fx * 0.08, 0.38, 0.28, 0.035);
        a.face = face(body, 0.45, 0.25, 0.04, 0.06, fx); break;
      case 'cannon':
        for (const k of [-1, 1]) P(body, G.cyl, 0x4a3a2a, 0, 0.12, k * 0.16, 0.12, 0.05, 0.12, Math.PI / 2);
        { const n = P(body, G.cyl, 0x3a7ad6, fx * 0.05, 0.28, 0, 0.13, 0.5); n.rotation.z = fx ? -Math.PI / 2 * fx + 0.25 * fx : 0; n.rotation.x = fx ? 0 : -1.2; }
        F(0.3, 0.14, 0.045, 0.06); break;
      case 'tower':
        for (const [x, z] of [[-0.14, -0.1], [0.14, -0.1], [-0.14, 0.12], [0.14, 0.12]]) P(body, G.cyl, 0x8a5a33, x, 0.25, z, 0.025, 0.5);
        P(body, G.cyl, 0x5ab0f0, 0, 0.66, 0, 0.24, 0.32); P(body, G.cone, 0x3a7ad6, 0, 0.9, 0, 0.27, 0.16); F(0.66, 0.24, 0.05, 0.08); break;
      case 'puddle':
        a.parts.pot = P(body, G.cyl, 0x5ab0f0, 0, 0.02, 0, 0.36, 0.03, 0.3); a.parts.light = P(body, G.sph, new T.MeshBasicMaterial({ color: 0xffffff }), 0.1, 0.06, 0.05, 0.05);
        F(0.06, 0.12, 0.045, 0.07); break;
      case 'truck':
        a.parts.ball = P(body, G.box, 0xe8302a, 0, 0.24, 0, 0.6, 0.26, 0.36); P(body, G.box, 0xe8302a, fx * 0.22 + (fx ? 0 : 0), 0.44, 0, 0.2, 0.18, 0.34);
        P(body, G.box, new T.MeshBasicMaterial({ color: 0xcfe8ff }), fx * 0.27, 0.46, 0.17, 0.12, 0.1, 0.01); P(body, G.box, 0xc8c8d0, -fx * 0.08, 0.4, 0, 0.36, 0.04, 0.3);
        for (const [x, z] of [[-0.2, -0.18], [0.2, -0.18], [-0.2, 0.18], [0.2, 0.18]]) P(body, G.cyl, 0x2a2a3a, x, 0.09, z, 0.09, 0.05, 0.09, Math.PI / 2);
        a.parts.spark = P(body, G.sph, new T.MeshBasicMaterial({ color: 0x5ab0ff }), fx * 0.1, 0.55, 0, 0.05); F(0.27, 0.19, 0.045, 0.1); break;
      case 'mat':
        P(body, G.box, 0x3a7ad6, 0, 0.03, 0, 0.78, 0.05, 0.72); for (let i = 0; i < 6; i++) P(body, G.sph, 0x9fd8ff, (i % 3 - 1) * 0.22, 0.07, (Math.floor(i / 3) - 0.5) * 0.3, 0.05, 0.03, 0.05, 0, 0, 0, false); break;
      case 'fan':
        P(body, G.cyl, 0x8a8a9a, 0, 0.2, 0, 0.04, 0.4); P(body, G.cyl, 0x8a8a9a, 0, 0.02, 0, 0.18, 0.04);
        { const hd = new T.Group(); hd.position.set(0, 0.5, 0); hd.rotation.y = fx * Math.PI / 2; body.add(hd); P(hd, g2.ring, 0x5ab0f0, 0, 0, 0, 0.28, 0.28, 0.28); const bl = new T.Group(); hd.add(bl); a.parts.spin = bl; for (let i = 0; i < 4; i++) P(bl, G.box, 0xf4f4f8, 0, 0, 0, 0.08, 0.24, 0.02, 0, 0, i * Math.PI / 2).position.set(Math.cos(i * Math.PI / 2 + Math.PI / 2) * 0.12, Math.sin(i * Math.PI / 2 + Math.PI / 2) * 0.12, 0); P(hd, G.sph, 0x3a7ad6, 0, 0, 0.02, 0.06); }
        F(0.22, 0.05, 0.035, 0.05); break;
      case 'drone':
        a.parts.hover = new T.Group(); body.add(a.parts.hover); { const d = a.parts.hover; P(d, G.sph, 0xf2f2f8, 0, 0.6, 0, 0.18, 0.1, 0.18); for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { P(d, G.cyl, 0x8a8a9a, x * 0.16, 0.64, z * 0.16, 0.012, 0.06); const r = P(d, G.box, 0x2a2a3a, x * 0.16, 0.67, z * 0.16, 0.16, 0.01, 0.03, 0, 0, 0, false); (a.parts.rot = a.parts.rot || []).push(r); } a.face = face(d, 0.6, 0.16, 0.035, 0.05, fx); }
        break;
      case 'bomber':
        a.parts.hover = new T.Group(); body.add(a.parts.hover); { const d = a.parts.hover; const b = P(d, G.sph, 0x3a7ad6, 0, 0.6, 0, 0.32, 0.12, 0.12); b.rotation.y = fx ? 0 : Math.PI / 2; P(d, G.box, 0x5ab0f0, 0, 0.62, 0, 0.12, 0.02, 0.6); P(d, G.box, 0x5ab0f0, -fx * 0.26, 0.7, 0, 0.08, 0.14, 0.02); a.face = face(d, 0.62, 0.11, 0.035, 0.05, fx); }
        break;
      default: ff(body, a, fx);
    }
    return a;
  }
  // ---------- fire critter models ----------
  const FIRE_O = new T.MeshBasicMaterial({ color: 0xff6a1a }), FIRE_I = new T.MeshBasicMaterial({ color: 0xffd84a });
  function flame(grp, x, y, z, s, outer, inner) {
    const f = new T.Group(); f.position.set(x, y, z); f.scale.setScalar(s); grp.add(f);
    const o = new T.Mesh(G.sph, outer || FIRE_O); o.scale.set(0.3, 0.32, 0.3); o.position.y = 0.3; f.add(o);
    const tip = new T.Mesh(G.cone, outer || FIRE_O); tip.scale.set(0.22, 0.42, 0.22); tip.position.y = 0.72; f.add(tip);
    const i = new T.Mesh(G.sph, inner || FIRE_I); i.scale.set(0.17, 0.24, 0.17); i.position.set(0, 0.34, 0.12); f.add(i);
    const it = new T.Mesh(G.cone, inner || FIRE_I); it.scale.set(0.11, 0.24, 0.11); it.position.set(0, 0.6, 0.1); f.add(it);
    return f;
  }
  const BOSSF = [[0xff5a1a, 0xffd84a], [0x3fbf5a, 0xd8ff8a], [0xff8a1a, 0xffe08a], [0xd8e8f8, 0xffffff], [0xc05aff, 0xffb8ff], [0xff3a1a, 0xffe14a]];
  function makeFoe(e, fx) {
    const g = new T.Group(), body = new T.Group(); g.add(body); const a = { g, body, parts: {} };
    const ty = e.type;
    a.mo = new T.MeshBasicMaterial({ color: 0xff6a1a, transparent: true, opacity: 0.96 }); a.mi = new T.MeshBasicMaterial({ color: 0xffd84a });
    a.co = a.mo.color.clone(); a.ci = a.mi.color.clone();
    const setC = (o, i) => { a.mo.color.setHex(o); a.mi.color.setHex(i); a.co.setHex(o); a.ci.setHex(i); };
    if (ty === 'magmo') { const c = BOSSF[e.boss || 0]; setC(c[0], c[1]); }
    if (ty === 'lava') setC(0xff4a1a, 0xffa84a);
    if (ty === 'puff' || ty === 'wisp' || ty === 'popcorn' || ty === 'kettle') {
      const col = ty === 'popcorn' ? 0xfff6dc : ty === 'kettle' ? 0x9aa8b8 : 0xb8b8c8;
      a.mat = new T.MeshPhongMaterial({ color: col, transparent: true, opacity: ty === 'wisp' ? 0.7 : 0.97, shininess: ty === 'kettle' ? 80 : 10 }); a.col = new T.Color(col);
      if (ty === 'kettle') { P(body, G.sph, a.mat, 0, 0.3, 0, 0.3, 0.26, 0.3, 0, 0, 0, false); P(body, G.cyl, 0x5a6a7a, 0, 0.56, 0, 0.12, 0.05); P(body, G.sph, 0x2a2a3a, 0, 0.62, 0, 0.04); const sp = P(body, G.cyl, a.mat, fx * 0.32 + (fx ? 0 : 0), 0.38, fx ? 0 : 0.2, 0.04, 0.22, 0.04, 0, 0, 0, false); sp.rotation.z = fx * 1.0; for (let i = 0; i < 3; i++) (a.parts.steam = a.parts.steam || []).push(P(body, G.sph, new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 }), fx * 0.42, 0.5 + i * 0.12, 0, 0.06 + i * 0.02, 0.06 + i * 0.02, 0.06 + i * 0.02, 0, 0, 0, false)); a.face = face(body, 0.32, 0.27, 0.06, 0.09, fx); }
      else { const pts = ty === 'popcorn' ? [[0, 0.3, 0, 0.26], [-0.17, 0.24, 0.05, 0.17], [0.18, 0.26, 0.02, 0.18], [0, 0.48, -0.02, 0.17], [-0.1, 0.18, -0.12, 0.15]] : [[0, 0.32, 0, 0.26], [-0.2, 0.26, 0, 0.18], [0.2, 0.27, 0, 0.19], [0.05, 0.48, -0.03, 0.17]]; for (const [x, y, z, r] of pts) P(body, G.sph, a.mat, x, y, z, r, r * 0.9, r, 0, 0, 0, false); a.face = face(body, 0.33, 0.24, 0.06, 0.09, fx); if (ty === 'popcorn') P(body, G.sph, 0xffd23a, 0.12, 0.42, 0.14, 0.05); }
    } else {
      const big = ty === 'magmo' ? 1 : 0;
      if (ty === 'campfire' || ty === 'bonfire') { const logs = new T.Group(); body.add(logs); a.parts.acorn = logs; for (let i = 0; i < 3; i++) P(logs, G.cyl, 0x8a5a33, 0, 0.07, 0, 0.06, 0.55, 0.06, Math.PI / 2, i * 1.05, 0); if (ty === 'bonfire') for (let i = 0; i < 6; i++) { const an = i / 6 * Math.PI * 2; P(body, G.ico, 0x8a8a90, Math.cos(an) * 0.3, 0.05, Math.sin(an) * 0.3, 0.07); } }
      if (ty === 'ember' || ty === 'magmo' || ty === 'lava') { const rock = P(body, ty === 'lava' ? g2.sph2 : G.ico, ty === 'lava' ? a.mo : 0x5a2a20, 0, 0.26, 0, 0.32, 0.26, 0.3, 0, 0, 0, ty !== 'lava'); if (ty !== 'lava') for (let i = 0; i < 4; i++) P(body, G.box, a.mi, Math.cos(i * 1.6) * 0.2, 0.3, Math.sin(i * 1.6) * 0.2 + 0.08, 0.14, 0.02, 0.03, 0, i * 1.6, 0.6, false); }
      if (ty !== 'lava') a.parts.fl = flame(body, 0, ty === 'ember' || ty === 'magmo' ? 0.3 : ty === 'campfire' || ty === 'bonfire' ? 0.08 : 0.04, 0, ty === 'flicker' || ty === 'kite' ? 0.95 : ty === 'lantern' ? 0.8 : 0.75, a.mo, a.mi);
      if (ty === 'flicker') for (const k of [-1, 1]) P(body, G.sph, 0xc8320a, k * 0.12, 0.03, 0.05, 0.08, 0.04, 0.1, 0, 0, 0, false);
      const fy = ty === 'ember' || ty === 'magmo' ? 0.3 : ty === 'lava' ? 0.3 : ty === 'campfire' || ty === 'bonfire' ? 0.36 : 0.32;
      a.face = face(body, fy, ty === 'lava' || ty === 'ember' || ty === 'magmo' ? 0.27 : 0.25, 0.06, 0.08, fx, { angry: ty === 'magmo', noCheek: true });
      if (ty === 'lantern') { const gl = new T.Group(); body.add(gl); a.parts.shield = gl; P(gl, G.box, new T.MeshPhongMaterial({ color: 0xd8f0ff, transparent: true, opacity: 0.3, shininess: 100, depthWrite: false }), 0, 0.42, 0, 0.6, 0.8, 0.6, 0, 0, 0, false); P(gl, G.box, 0x3a3a4a, 0, 0.84, 0, 0.62, 0.05, 0.62); P(gl, G.box, 0x3a3a4a, 0, 0.02, 0, 0.62, 0.04, 0.62); }
      if (ty === 'kite') { const b = new T.Group(); body.add(b); a.parts.balloon = b; P(b, G.cyl, 0x7a5a5a, 0, 0.85, 0, 0.008, 0.3, 0.008, 0, 0, 0, false); P(b, g2.cap, 0xff5a4a, 0, 1.15, 0, 0.18, 0.32); P(b, G.cyl, 0xffd23a, 0, 1.32, 0, 0.19, 0.03); P(b, G.cyl, 0xffd23a, 0, 0.98, 0, 0.19, 0.03); }
      if (ty === 'magmo') { const h = new T.Group(); h.position.y = 0.95; body.add(h); const b = e.boss || 0;
        if (b === 0 || b === 5) { const c = b === 0 ? 0xf2b01a : 0xffd23a; P(h, G.cyl, c, 0, 0.05, 0, 0.2, 0.1); for (let i = 0; i < 5; i++) { const an = i / 5 * Math.PI * 2; P(h, G.cone, c, Math.cos(an) * 0.17, 0.17, Math.sin(an) * 0.17, 0.05, 0.16); } }
        else if (b === 1) { for (let j = 0; j < 3; j++) P(h, G.cone, 0x2f8a3a, 0, 0.05 + j * 0.14, 0, 0.25 - j * 0.06, 0.2); }
        else if (b === 2) { P(h, G.cyl, 0x8a5a33, 0, 0.06, 0, 0.26, 0.04); P(h, G.cyl, 0x8a5a33, 0, 0.16, 0, 0.14, 0.2); }
        else if (b === 3) { P(h, G.cyl, 0x5a5a6a, 0, 0.12, 0, 0.08, 0.3); P(h, G.sph, new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 }), 0, 0.36, 0, 0.1); }
        else if (b === 4) { P(h, G.ico, new T.MeshBasicMaterial({ color: 0xff8aff }), 0, 0.12, 0, 0.12); }
      }
    }
    a.parts.frost = P(body, G.sph, ICE, 0, 0.32, 0, 0.42, 0.42, 0.4, 0, 0, 0, false); a.parts.frost.castShadow = false; a.parts.frost.visible = false;
    return a;
  }
  function disposeA(a) { if (a.mat) a.mat.dispose(); if (a.mo) { a.mo.dispose(); a.mi.dispose(); } }
  const blinkOf = (t, seed) => ((t * 0.37 + seed * 7.3) % 4.2) < 0.12;
  const FIREPATCH = new T.MeshBasicMaterial({ color: 0x3c1e14, transparent: true, opacity: 0.4, depthWrite: false });
  function actors(o) {
    if (!R) return false;
    if (!AG.root) { AG.root = new T.Group(); scene.add(AG.root); }
    const { plants, enemies, fires, scr, t, cl, portrait } = o; const seen = new Set();
    const fxP = portrait ? 0 : 1, fxE = portrait ? 0 : -1;
    const S = cl * 1.18;
    for (const p of plants) {
      seen.add(p); let a = AG.map.get(p);
      if (!a) { a = makeCrew(p.type, fxP); AG.map.set(p, a); AG.root.add(a.g); a.g.scale.setScalar(S); }
      const [x, y] = scr(p.row, p.x); a.g.position.set(gx(x), -cl * 0.02, gz(y) + cl * 0.3);
      const br = Math.sin(t * 2.6 + p.seed * 9) * 0.035, sq = p.kick > 0 ? p.kick : 0, pop = p.pop > 0 ? p.pop * 0.6 * Math.sin(p.pop * 20) : 0;
      a.body.scale.set(1 + sq * 0.12 - br * 0.5 + pop, 1 - sq * 0.12 + br + pop, 1 + sq * 0.12 - br * 0.5 + pop);
      a.body.position.x = p.hurtT > 0 ? Math.sin(t * 60) * 0.03 : 0;
      const bl = blinkOf(t, p.seed) || p.frozenT > 0 || (p.type === 'puddle' && p.arm > 0);
      for (const f of [a.face, a.face2]) if (f) for (const e of f.eyes) e.scale.y = bl ? 0.12 : 1;
      if (p.type === 'foam' || p.type === 'truck') { const sw = p.fuse >= 0 ? (1 - p.fuse / 0.9) * 0.3 + Math.sin(t * 40) * 0.03 : 0; a.body.scale.multiplyScalar(1 + sw); if (a.parts.spark) a.parts.spark.visible = Math.sin(t * 30) > 0; }
      if (p.type === 'puddle') { const armed = p.arm <= 0; a.parts.light.visible = armed && Math.sin(t * 8) > 0; a.parts.pot.scale.y = armed ? 0.06 : 0.03; }
      if (a.parts.spin) a.parts.spin.rotation[p.type === 'fan' ? 'z' : 'y'] = (p.spin || 0) + t * (p.type === 'fan' ? 9 : 2);
      if (a.parts.hover) a.parts.hover.position.y = Math.sin(t * 3 + p.seed * 5) * 0.04;
      if (a.parts.rot) a.parts.rot.forEach((r, i) => r.rotation.y = t * 30 + i);
      if (p.type === 'hydrant' && a.parts.cap) a.parts.cap.scale.y = 0.14 * (1 + Math.max(0, 1 - p.timer / 1.2) * 0.25);
      const shelled = p.shell > 0;
      if (shelled && !a.shell) { a.shell = new T.Group(); P(a.shell, g2.hemi, new T.MeshLambertMaterial({ color: 0xff8a3a, transparent: true, opacity: 0.55 }), 0, 0, 0, 0.42, 0.8, 0.42, 0, 0, 0, false); a.g.add(a.shell); }
      if (a.shell) a.shell.visible = shelled;
      if (p.frozenT > 0 && !a.ice) { a.ice = new T.Mesh(G.sph, new T.MeshBasicMaterial({ color: 0xf0f4fa, transparent: true, opacity: 0.55, depthWrite: false })); a.ice.scale.set(0.45, 0.5, 0.4); a.ice.position.y = 0.4; a.g.add(a.ice); }
      if (a.ice) a.ice.visible = p.frozenT > 0;
    }
    for (const f of (fires || [])) {
      seen.add(f); let a = AG.map.get(f);
      if (!a) { a = { g: new T.Group(), fl: [] }; const pad = new T.Mesh(G.cyl, FIREPATCH); pad.scale.set(0.42, 0.01, 0.3); pad.position.y = 0.01; a.g.add(pad); for (const k of [-1, 0, 1]) a.fl.push(flame(a.g, k * 0.2, 0, k ? -0.05 : 0.04, k ? 0.42 : 0.6)); AG.map.set(f, a); AG.root.add(a.g); a.g.scale.setScalar(S); }
      const [x, y] = scr(f.row, f.col + 0.5); a.g.position.set(gx(x), -cl * 0.02, gz(y) + cl * 0.2);
      const s = 0.55 + Math.min(1.2, f.int) * 0.45; a.fl.forEach((fl, i) => { const k = (i === 1 ? 0.6 : 0.42) * s; fl.scale.set(k * (1 + Math.sin(t * 9 + i * 2 + f.seed * 5) * 0.06), k * (1 + Math.sin(t * 11 + i + f.seed * 3) * 0.12), k); });
    }
    for (const e of enemies) {
      seen.add(e); let a = AG.map.get(e);
      if (!a) { a = makeFoe(e, fxE); AG.map.set(e, a); AG.root.add(a.g); }
      const sc = e.type === 'magmo' ? 1.75 : e.small ? 0.68 : e.type === 'ember' ? 1.15 : e.type === 'bonfire' ? 1.3 : e.type === 'popcorn' ? 0.85 : 1;
      const hpK = e.type === 'flicker' || e.type === 'ember' ? 0.78 + 0.22 * Math.max(0, Math.min(1, e.hp / e.maxHp)) : 1;
      a.g.scale.setScalar(S * sc * hpK * (e.spawnT > 0 ? 0.6 : 1));
      const [x, y] = scr(e.vr == null ? e.row : e.vr, e.x);
      const flying = e.type === 'kite' && e.fly !== false;
      let hop = 0;
      if (e.type === 'puff' || e.type === 'wisp') hop = 0.12 + Math.sin(t * 3 + e.seed * 4) * 0.05;
      if (e.type === 'popcorn') hop = Math.abs(Math.sin(t * 6 + e.seed)) * 0.16;
      if (flying) hop = 0.46 + Math.sin(t * 2 + e.seed * 3) * 0.05;
      if (e.jump > 0) hop = Math.sin((1 - e.jump / 0.8) * Math.PI) * 0.6 + 0.12;
      a.g.position.set(gx(x), -cl * 0.02 + hop * S * sc * 0.9, gz(y) + cl * 0.3);
      const wob = Math.sin(t * 7 + e.seed * 5); let sx = 1 + wob * 0.05, sy = 1 - wob * 0.05;
      if (e.eating) { const k = Math.abs(Math.sin(t * 9)); sx += k * 0.1; sy -= k * 0.1; }
      a.body.scale.set(sx, sy, sx);
      if (a.parts.fl) a.parts.fl.scale.y = a.parts.fl.scale.x * (1 + Math.sin(t * 12 + e.seed * 7) * 0.1);
      if (a.parts.balloon) a.parts.balloon.visible = flying;
      if (a.parts.shield) a.parts.shield.visible = e.shield > 0;
      if (a.parts.acorn) a.parts.acorn.visible = !(e.armor <= 0) || e.type === 'bonfire';
      if (a.parts.steam) a.parts.steam.forEach((s, i) => { s.position.y = 0.5 + ((t * 0.6 + i / 3) % 1) * 0.4; });
      const damp = e.slowT > 0; a.parts.frost.visible = damp;
      if (a.mo) { if (e.flash > 0) { a.mo.color.setHex(0xffffff); a.mi.color.setHex(0xffffff); } else if (damp) { a.mo.color.setHex(0xff9a6a); a.mi.color.setHex(0xfff0c0); } else { a.mo.color.copy(a.co); a.mi.color.copy(a.ci); } }
      const ghosty = (e.type === 'wisp' && (e.x == null || e.x > 6.5)) || e.ghostT > 0;
      if (a.mat) { if (e.flash > 0) a.mat.color.setHex(0xffffff); else a.mat.color.copy(a.col); a.mat.opacity = ghosty ? 0.3 + Math.sin(t * 4 + e.seed) * 0.1 : e.type === 'wisp' ? 0.7 : 0.97; }
      if (a.mo) a.mo.opacity = ghosty ? 0.35 : 0.96;
      if (a.face) { const bl = blinkOf(t, e.seed); for (const ey of a.face.eyes) ey.scale.y = bl ? 0.12 : 1; a.face.mouth.scale.y = (e.eating ? 1.6 : 1) * a.face.mouth.scale.x; }
    }
    for (const [k, a] of AG.map) if (!seen.has(k)) { AG.root.remove(a.g); disposeA(a); AG.map.delete(k); }
    return true;
  }
  function clearActors() { if (!AG.root) return; for (const [k, a] of AG.map) { AG.root.remove(a.g); disposeA(a); } AG.map.clear(); }
  // shadows flag follows quality: rebuild actors when quality changes
  let lastQ = -1;
  function syncQ() { if (lastQ !== Q) { lastQ = Q; clearActors(); } }
  // automatic quality: measure frame time for the first seconds of play
  const fpsM = { n: 0, sum: 0, last: 0, done: false };
  function autoTune() {
    if (gfx !== 'auto' || fpsM.done) return; const now = performance.now();
    if (fpsM.last) { const dt = now - fpsM.last; if (dt < 250) { fpsM.sum += dt; fpsM.n++; } }
    fpsM.last = now;
    if (fpsM.n >= 150) { const avg = fpsM.sum / fpsM.n; if (avg > 22 && Q > 0) { Q--; built = ''; fpsM.n = 0; fpsM.sum = 0; } else fpsM.done = true; }
  }

  function frame(o) {
    if (!R) return false;
    syncQ(); autoTune();
    const key = o.w + 'x' + o.h + ':' + o.lay.cell.toFixed(2) + ':' + o.lay.portrait + ':' + o.world + ':' + Q;
    if (key !== built) { built = key; build(o); }
    let act = false; if (o.plants) act = actors(o); else if (AG.root) clearActors();
    R.render(scene, cam); return act;
  }
  window.Town3D = { init, frame, setQ, get q() { return Q; }, get gfx() { return gfx; }, get ok() { return !!R; } };
})();
