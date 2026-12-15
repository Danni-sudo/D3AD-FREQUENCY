import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

const T = THREE;
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const rnd = (a, b) => a + Math.random() * (b - a);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const PI = Math.PI;
function angleLerp(a, b, t) {
  const d = ((b - a + PI) % (2 * PI) + 2 * PI) % (2 * PI) - PI;
  return a + d * t;
}

// ---------------------------------------------------------------- renderer
const renderer = new T.WebGLRenderer({ canvas: $('game'), antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);

const scene = new T.Scene();
scene.background = new T.Color(0x04070a);
scene.fog = new T.FogExp2(0x0a1013, 0.021);
const camera = new T.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 300);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const world = new T.Group();
scene.add(world);
const cut = new T.Group();
cut.visible = false;
scene.add(cut);

// moonlit, gloomy lighting
scene.add(new T.HemisphereLight(0x4a5f86, 0x0b0d08, 0.6));
const moon = new T.DirectionalLight(0xa9bde8, 0.5);
moon.position.set(-60, 90, -30);
scene.add(moon);

// flashlight carried by Damon (follows the camera)
const flashlight = new T.SpotLight(0xfff1cc, 140, 70, 0.42, 0.5, 1.5);
scene.add(flashlight);
scene.add(flashlight.target);

const muzzle = new T.PointLight(0xffd28a, 0, 9, 2);
scene.add(muzzle);

// ---------------------------------------------------------------- helpers
const mats = new Map();
function M(color, extra = {}) {
  const key = color + '|' + JSON.stringify(extra);
  let m = mats.get(key);
  if (!m) {
    m = new T.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0.02, flatShading: true, ...extra });
    mats.set(key, m);
  }
  return m;
}
function mk(w, h, d, color, parent = world, x = 0, y = 0, z = 0, extra = {}) {
  const m = new T.Mesh(new T.BoxGeometry(w, h, d), M(color, extra));
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

// solid AABB obstacles (x/z only)
const solids = [];
function wall(x, z, w, d, h, color, parent = world, extra = {}) {
  const mesh = mk(w, h, d, color, parent, x, h / 2, z, extra);
  const s = { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, mesh };
  s.tall = h >= 3;
  solids.push(s);
  return s;
}
function resolve(p, r) {
  for (const s of solids) {
    const cx = clamp(p.x, s.x0, s.x1);
    const cz = clamp(p.z, s.z0, s.z1);
    const dx = p.x - cx, dz = p.z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 < r * r) {
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        const push = (r - d) / d;
        p.x += dx * push;
        p.z += dz * push;
      } else {
        const l = p.x - s.x0, rr = s.x1 - p.x, b = p.z - s.z0, f = s.z1 - p.z;
        const m = Math.min(l, rr, b, f);
        if (m === l) p.x = s.x0 - r;
        else if (m === rr) p.x = s.x1 + r;
        else if (m === b) p.z = s.z0 - r;
        else p.z = s.z1 + r;
      }
    }
  }
}
function blocked(x, z, m) {
  return solids.some((s) => x > s.x0 - m && x < s.x1 + m && z > s.z0 - m && z < s.z1 + m);
}
function onRoad(x, z) {
  return Math.abs(z - 40) < 9 || (Math.abs(x + 60) < 8 && z > -53 && z < 41) ||
    Math.abs(z + 140) < 9 || (Math.abs(x - 100) < 8 && z > -53 && z < 41);
}
function inLab(x, z) { return x > -140 && x < -100 && z > -140 && z < -100; }
function inChurch(x, z) { return x > -67 && x < -53 && z > -73 && z < -51; }
const START = { x: 6, z: 52 };
function freeSpot(avoidRoads, minDistStart, margin = 1.6) {
  for (let i = 0; i < 80; i++) {
    const x = rnd(-170, 165), z = rnd(-165, 165);
    if (avoidRoads && onRoad(x, z)) continue;
    if (inLab(x, z) || inChurch(x, z) || inBuilding(x, z, 1)) continue;
    if (Math.hypot(x - START.x, z - START.z) < minDistStart) continue;
    if (blocked(x, z, margin)) continue;
    return { x, z };
  }
  return null;
}
function road(x, z, w, d) {
  const m = new T.Mesh(new T.PlaneGeometry(w, d), M(0x1c1f22));
  m.rotation.x = -PI / 2;
  m.position.set(x, 0.02, z);
  world.add(m);
}

// ---------------------------------------------------------------- audio (synth)
let actx = null;
function ac() {
  if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
  return actx;
}
function noise(dur, gain, freq) {
  try {
    const a = ac();
    const n = Math.floor(a.sampleRate * dur);
    const b = a.createBuffer(1, n, a.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.5);
    const s = a.createBufferSource();
    s.buffer = b;
    const f = a.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = freq;
    const g = a.createGain();
    g.gain.value = gain;
    s.connect(f).connect(g).connect(a.destination);
    s.start();
  } catch (e) { /* audio unavailable */ }
}
function tone(f1, f2, dur, gain, type = 'sawtooth') {
  try {
    const a = ac();
    const o = a.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f1, a.currentTime);
    o.frequency.exponentialRampToValueAtTime(f2, a.currentTime + dur);
    const g = a.createGain();
    g.gain.setValueAtTime(gain, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + dur);
    o.connect(g).connect(a.destination);
    o.start();
    o.stop(a.currentTime + dur);
  } catch (e) { /* audio unavailable */ }
}
const gunshot = () => noise(0.3, 0.9, 3500);
const groan = () => tone(120, 55, 0.9, 0.12, 'sawtooth');
const hurtSnd = () => tone(220, 90, 0.25, 0.25, 'square');
const pickSnd = () => tone(660, 1320, 0.12, 0.12, 'sine');

// ---------------------------------------------------------------- humanoids
function makeHuman(o = {}) {
  const { skin = 0xc99c76, shirt = 0x3b4b5c, pants = 0x1e232b, hair = 0x20170f, zombie = false, coat = false } = o;
  const group = new T.Group();
  const body = new T.Group();
  group.add(body);
  const top = coat ? 0xe9edf0 : shirt;
  mk(0.56, 0.72, 0.3, top, body, 0, 1.2, 0);
  mk(0.5, 0.26, 0.28, pants, body, 0, 0.8, 0);
  const head = new T.Group();
  head.position.set(0, 1.7, 0);
  body.add(head);
  mk(0.3, 0.34, 0.3, skin, head, 0, 0, 0);
  mk(0.33, 0.12, 0.33, hair, head, 0, 0.19, 0);
  if (zombie) {
    mk(0.07, 0.04, 0.02, 0xff2a1a, head, -0.07, 0.02, 0.16, { emissive: 0xff2a1a, emissiveIntensity: 1 });
    mk(0.07, 0.04, 0.02, 0xff2a1a, head, 0.07, 0.02, 0.16, { emissive: 0xff2a1a, emissiveIntensity: 1 });
  }
  const limb = (x, y) => {
    const p = new T.Group();
    p.position.set(x, y, 0);
    body.add(p);
    return p;
  };
  const legL = limb(-0.14, 0.8);
  mk(0.22, 0.8, 0.24, pants, legL, 0, -0.4, 0);
  const legR = limb(0.14, 0.8);
  mk(0.22, 0.8, 0.24, pants, legR, 0, -0.4, 0);
  const armL = limb(-0.38, 1.5);
  mk(0.18, 0.66, 0.18, top, armL, 0, -0.33, 0);
  mk(0.16, 0.16, 0.16, skin, armL, 0, -0.72, 0);
  const armR = limb(0.38, 1.5);
  mk(0.18, 0.66, 0.18, top, armR, 0, -0.33, 0);
  mk(0.16, 0.16, 0.16, skin, armR, 0, -0.72, 0);
  if (zombie) body.rotation.x = 0.12;
  return { group, body, head, legL, legR, armL, armR, t: Math.random() * 6, zombie };
}
// amt: 0..1 movement amount, mode: walk | reach | aim | sit
function animateHuman(h, amt, dt, mode = 'walk') {
  h.t += dt;
  const f = 5 + amt * 4;
  const s = Math.sin(h.t * f) * amt * 0.9;
  h.legL.rotation.x = s;
  h.legR.rotation.x = -s;
  if (mode === 'aim') {
    h.armR.rotation.x = -1.55;
    h.armL.rotation.x = -1.45;
    h.armR.rotation.z = -0.08;
    h.armL.rotation.z = 0.05;
  } else if (mode === 'reach') {
    h.armL.rotation.x = -1.4 + Math.sin(h.t * 5) * 0.1;
    h.armR.rotation.x = -1.3 + Math.cos(h.t * 4.3) * 0.1;
    h.armL.rotation.z = 0;
    h.armR.rotation.z = 0;
  } else {
    h.armL.rotation.x = -s * 0.8;
    h.armR.rotation.x = s * 0.8;
    h.armL.rotation.z = 0;
    h.armR.rotation.z = 0;
  }
  h.body.position.y = Math.abs(Math.sin(h.t * f)) * 0.04 * amt;
}

function makeCar(color, police, parent) {
  const g = new T.Group();
  parent.add(g);
  mk(2.0, 0.7, 4.2, color, g, 0, 0.65, 0);
  mk(1.8, 0.6, 2.2, 0x10161c, g, 0, 1.2, -0.1, { transparent: true, opacity: 0.6 });
  for (const [wx, wz] of [[-1.0, 1.35], [1.0, 1.35], [-1.0, -1.35], [1.0, -1.35]]) {
    const w = new T.Mesh(new T.CylinderGeometry(0.36, 0.36, 0.26, 10), M(0x111111));
    w.rotation.z = PI / 2;
    w.position.set(wx, 0.36, wz);
    g.add(w);
  }
  mk(0.35, 0.18, 0.1, 0xfff3c8, g, -0.6, 0.75, 2.12, { emissive: 0xfff3c8, emissiveIntensity: 1 });
  mk(0.35, 0.18, 0.1, 0xfff3c8, g, 0.6, 0.75, 2.12, { emissive: 0xfff3c8, emissiveIntensity: 1 });
  mk(0.35, 0.18, 0.1, 0xff3030, g, 0.6, 0.75, -2.12, { emissive: 0xff2020, emissiveIntensity: 0.6 });
  if (police) {
    const red = mk(0.7, 0.18, 0.3, 0xff1a1a, g, -0.3, 1.6, 0, { emissive: 0xff1a1a, emissiveIntensity: 0 });
    const blue = mk(0.7, 0.18, 0.3, 0x1a4dff, g, 0.3, 1.6, 0, { emissive: 0x1a4dff, emissiveIntensity: 0 });
    g.userData.bars = [red, blue];
  }
  return g;
}
function parkedCar(x, z, rot, color, police = false) {
  const g = makeCar(color, police, world);
  g.position.set(x, 0, z);
  g.rotation.y = rot;
  const horiz = Math.abs(Math.sin(rot)) > 0.5;
  const w = horiz ? 4.4 : 2.2, d = horiz ? 2.2 : 4.4;
  solids.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 });
  return g;
}
function lamp(x, z, lit, parent = world, intensity = 16) {
  mk(0.22, 7, 0.22, 0x202428, parent, x, 3.5, z);
  mk(0.9, 0.25, 0.9, 0x2a2a2a, parent, x, 7.1, z);
  mk(0.7, 0.12, 0.7, 0xffd9a0, parent, x, 6.95, z, { emissive: 0xffb060, emissiveIntensity: 1.5 });
  if (lit) {
    const l = new T.PointLight(0xffa860, intensity, 26, 1.8);
    l.position.set(x, 6.4, z);
    parent.add(l);
    lampLights.push(l);
    return l;
  }
  return null;
}
const lampLights = [];

// ---------------------------------------------------------------- virus storm, backdrop, blast site
// distant mountains (GDD: the only beautiful things are the mountains and trees); fog off so they stay visible
function buildBackdrop() {
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * PI * 2 + rnd(-0.05, 0.05);
    const R = rnd(205, 240);
    const h = rnd(55, 110), r = rnd(30, 55);
    const m = new T.Mesh(new T.ConeGeometry(r, h, 6 + Math.floor(rnd(0, 3))), M(i % 3 ? 0x1c2c31 : 0x243a3c, { fog: false }));
    m.position.set(Math.cos(a) * R, h / 2 - 4, Math.sin(a) * R);
    world.add(m);
  }
}

// virus-storm rain that follows Damon, plus occasional lightning
const RAIN_N = 600, RAIN_BOX = 32, RAIN_TOP = 20;
const rainPos = new Float32Array(RAIN_N * 6);
const rainDrops = Array.from({ length: RAIN_N }, () => ({ x: rnd(-RAIN_BOX, RAIN_BOX), y: rnd(0, RAIN_TOP), z: rnd(-RAIN_BOX, RAIN_BOX), v: rnd(16, 24) }));
const rainGeo = new T.BufferGeometry();
rainGeo.setAttribute('position', new T.BufferAttribute(rainPos, 3));
const rain = new T.LineSegments(rainGeo, new T.LineBasicMaterial({ color: 0x9fb4c8, transparent: true, opacity: 0.32 }));
rain.frustumCulled = false;
rain.visible = false;
scene.add(rain);
const lightningLight = new T.HemisphereLight(0xc4d4ff, 0x0b0d08, 0);
scene.add(lightningLight);
let boltT = rnd(8, 14);
let boltFlash = 0;
const wrapBox = (v) => ((((v + RAIN_BOX) % (2 * RAIN_BOX)) + 2 * RAIN_BOX) % (2 * RAIN_BOX)) - RAIN_BOX;
// cold, snowy-grey dusk used behind the main menu; restored as soon as the game starts
const TITLE_SKY = new T.Color(0x586880), GAME_SKY = new T.Color(0x04070a), GAME_FOG = new T.Color(0x0a1013);
let titleLook = null;
function setTitleLook(on) {
  if (titleLook === on) return;
  titleLook = on;
  scene.background.copy(on ? TITLE_SKY : GAME_SKY);
  scene.fog.color.copy(on ? TITLE_SKY : GAME_FOG);
  scene.fog.density = on ? 0.016 : 0.021;
  moon.intensity = on ? 1.6 : 0.5;
}
function updateWeather(dt) {
  rain.visible = state === 'play' || state === 'title';
  if (!rain.visible) { lightningLight.intensity = 0; return; }
  const px = state === 'title' ? camera.position.x : player.pos.x, pz = state === 'title' ? camera.position.z : player.pos.z;
  for (let i = 0; i < RAIN_N; i++) {
    const d = rainDrops[i];
    d.y -= d.v * dt;
    if (d.y < 0) d.y += RAIN_TOP;
    const x = px + wrapBox(d.x - px), z = pz + wrapBox(d.z - pz);
    const o = i * 6;
    rainPos[o] = x; rainPos[o + 1] = d.y + 0.9; rainPos[o + 2] = z;
    rainPos[o + 3] = x - 0.1; rainPos[o + 4] = d.y; rainPos[o + 5] = z - 0.05;
  }
  rainGeo.attributes.position.needsUpdate = true;
  boltT -= dt;
  if (boltT <= 0) { boltT = rnd(9, 18); boltFlash = 1; noise(1.4, 0.5, 260); }
  boltFlash = Math.max(0, boltFlash - dt * 3);
  lightningLight.intensity = boltFlash * 1.6;
}

// virus blast site (GDD hazard): touching it infects Damon until a medkit cures him
const BLAST = { x: 150, z: 92, r: 9 };
function buildBlastSite() {
  const pit = new T.Mesh(new T.CircleGeometry(BLAST.r, 28), M(0x1a3a14, { emissive: 0x3aff3a, emissiveIntensity: 0.35 }));
  pit.rotation.x = -PI / 2;
  pit.position.set(BLAST.x, 0.06, BLAST.z);
  world.add(pit);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * PI * 2;
    mk(rnd(1.2, 2.2), rnd(0.4, 1.0), rnd(1.0, 1.8), 0x2b2a26, world, BLAST.x + Math.cos(a) * 9.5, 0.3, BLAST.z + Math.sin(a) * 9.5);
  }
  mk(1.2, 1.6, 1.2, 0x5a6a3a, world, BLAST.x, 0.8, BLAST.z, { emissive: 0x3aff3a, emissiveIntensity: 0.6 });
}
// Route 9 radio tower: the signal source, shown on the map
const TOWER = { x: 62, z: -124 };
function buildRadioTower() {
  wall(TOWER.x, TOWER.z, 2.4, 2.4, 1, 0x4a4f55);
  for (const [dx, dz] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) {
    mk(0.18, 22, 0.18, 0x8a9096, world, TOWER.x + dx, 11, TOWER.z + dz);
  }
  for (const y of [6, 12, 18]) mk(2.2, 0.12, 2.2, 0x8a9096, world, TOWER.x, y, TOWER.z);
  mk(0.28, 0.28, 0.28, 0xff3030, world, TOWER.x, 22.3, TOWER.z, { emissive: 0xff2020, emissiveIntensity: 1.5 });
}
function blastZone() {
  if (S.infected) return false;
  S.infected = true;
  tone(90, 40, 0.8, 0.4, 'sawtooth');
  toast('You touched the blast site. You are infected. A medkit (Q) cures it.', 6000);
  return true;
}

// ---------------------------------------------------------------- enterable buildings
// Every house, shop and civic building is a shell with one door, facing a street.
// side = +1 puts the door on the +z face, -1 on the -z face. Local frame used by lbox():
// p runs along x (building width); q runs from the back wall toward the door, scaled by side,
// so q = LB/2 is the front face that holds the door.
const buildings = [];
const DOOR_W = 1.6, DOOR_H = 2.45, WALL_T = 0.45;
const SOLID = { solid: true, tall: true };  // shell walls: block movement, shots and the camera
const FURN = { solid: true };               // furniture: blocks movement and shots only
let indoorB = null;    // building the player is inside, or null
let indoorCeil = 0;    // ceiling height while inside (camera clamp)
let doorBusy = false;  // true while a door fade transition runs
const interiorLight = new T.PointLight(0xffd7a0, 0, 18, 1.6);
scene.add(interiorLight);
const HOUSE_NAMES = ['Tanner', 'Greer', 'Voss', 'Mabry', 'Okafor', 'Lind', 'Hale', 'Reyes', 'Cole', 'Ashby', 'Doyle', 'Whitlock', 'Pruitt'];
const NORTH_NAMES = ['Hardware', 'Pharmacy', 'Diner', 'Laundromat', 'Video Store', 'Barber', 'Post Office', 'Bakery'];
const SOUTH_NAMES = ['Pawn Shop', 'Grocery', 'Bait & Tackle', 'Florist', 'Motel Office', 'Bank'];
const LOOT_TYPES = ['ammo', 'ammo', 'food', 'med', 'shells', 'food'];
const LOOT_LABEL = { ammo: 'Take ammo', shells: 'Take shotgun shells', food: 'Take canned food', med: 'Take medkit' };

// furniture and room rules per building layout
const LAYOUTS = {
  house: {
    partition: true, loot: [1, 2], zombies: [0, 1],
    specs: [
      { w: 2.4, d: 1.0, h: 0.85, c: 0x4a3a2e }, { w: 1.5, d: 1.5, h: 0.8, c: 0x6b4f35 },
      { w: 2.2, d: 0.7, h: 1.8, c: 0x3e2e22 }, { w: 2.0, d: 1.4, h: 0.6, c: 0x7a6e5c },
      { w: 0.8, d: 0.8, h: 1.9, c: 0xc8c8c4 }, { w: 1.2, d: 0.6, h: 0.9, c: 0x5a4a3a }
    ]
  },
  shop: {
    partition: false, loot: [2, 3], zombies: [0, 2],
    specs: [
      { w: 4.5, d: 1.1, h: 1.1, c: 0x5a4a38 },
      { w: 4.0, d: 0.6, h: 2.1, c: 0x4a3e30 }, { w: 4.0, d: 0.6, h: 2.1, c: 0x4a3e30 }, { w: 4.0, d: 0.6, h: 2.1, c: 0x4a3e30 },
      { w: 1.2, d: 1.2, h: 0.9, c: 0x6a5a3a }, { w: 1.2, d: 1.2, h: 0.9, c: 0x6a5a3a }
    ]
  },
  station: {
    partition: false, loot: [2, 2], zombies: [0, 1],
    specs: [
      { w: 6.0, d: 1.2, h: 1.1, c: 0x5a4a38 }, { w: 1.2, d: 1.0, h: 2.0, c: 0xc8c8c4 },
      { w: 1.2, d: 1.0, h: 2.0, c: 0xc8c8c4 }, { w: 4.0, d: 0.6, h: 2.2, c: 0x4a3e30 }
    ]
  },
  office: {
    partition: true, loot: [1, 2], zombies: [0, 1],
    specs: [
      { w: 2.4, d: 1.2, h: 0.9, c: 0x5a4a3a }, { w: 2.4, d: 1.2, h: 0.9, c: 0x5a4a3a },
      { w: 2.4, d: 1.2, h: 0.9, c: 0x5a4a3a }, { w: 1.0, d: 0.6, h: 1.8, c: 0x6a6e74 },
      { w: 1.0, d: 0.6, h: 1.8, c: 0x6a6e74 }, { w: 2.0, d: 1.0, h: 0.8, c: 0x4a3a2a }
    ]
  },
  plant: {
    partition: false, loot: [1, 1], zombies: [1, 2],
    specs: [
      { w: 2.4, d: 2.4, h: 2.6, c: 0x5b6670 }, { w: 2.4, d: 2.4, h: 2.6, c: 0x5b6670 },
      { w: 2.4, d: 2.4, h: 2.2, c: 0x6b7580 }, { w: 2.2, d: 1.0, h: 1.0, c: 0x3a4248 }
    ]
  }
};

const randInt = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
function inBuilding(x, z, m = 0.5) {
  return buildings.some((b) => x > b.x0 - m && x < b.x1 + m && z > b.z0 - m && z < b.z1 + m);
}
// box in building-local coordinates; solid boxes block movement, shots and (if tall) the camera
function lbox(b, p0, p1, q0, q1, y0, y1, color, o = {}) {
  const x0 = b.cx + Math.min(p0, p1), x1 = b.cx + Math.max(p0, p1);
  const qa = b.side * q0, qb = b.side * q1;
  const z0 = b.cz + Math.min(qa, qb), z1 = b.cz + Math.max(qa, qb);
  const m = mk(x1 - x0, y1 - y0, z1 - z0, color, world, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, o.extra || {});
  if (o.solid) solids.push({ x0, x1, z0, z1, mesh: m, tall: !!o.tall });
  return m;
}
const rectHits = (a, c, m) => a.p0 < c.p1 + m && a.p1 > c.p0 - m && a.q0 < c.q1 + m && a.q1 > c.q0 - m;

// one building: shell, closed door, interior furniture, loot and any zombies inside
function makeBuilding(o) {
  const LA = o.w, LB = o.d, h = o.h, s = o.side, WT = WALL_T, hd = DOOR_W / 2;
  const L = LAYOUTS[o.layout];
  const b = {
    name: o.name, kind: o.kind, cx: o.x, cz: o.z, LA, LB, h, side: s,
    x0: o.x - LA / 2, x1: o.x + LA / 2, z0: o.z - LB / 2, z1: o.z + LB / 2,
    open: false, door: null, doorSolid: null, rects: []
  };
  buildings.push(b);
  const col = o.color, pa = LA / 2 - WT, qa = LB / 2 - WT;

  // floor, roof, and the four walls; the front wall has the doorway
  lbox(b, -LA / 2, LA / 2, -LB / 2, LB / 2, 0, 0.08, o.floor || 0x3a2c20);
  mk(LA + 0.6, 0.35, LB + 0.6, 0x2a211c, world, o.x, h + 0.18, o.z);
  lbox(b, -LA / 2, -hd, LB / 2 - WT, LB / 2, 0, h, col, SOLID);
  lbox(b, hd, LA / 2, LB / 2 - WT, LB / 2, 0, h, col, SOLID);
  lbox(b, -hd, hd, LB / 2 - WT, LB / 2, DOOR_H, h, col);            // lintel over the doorway
  lbox(b, -LA / 2, LA / 2, -LB / 2, -LB / 2 + WT, 0, h, col, SOLID); // back wall
  lbox(b, -LA / 2, -LA / 2 + WT, -LB / 2 + WT, LB / 2 - WT, 0, h, col, SOLID);
  lbox(b, LA / 2 - WT, LA / 2, -LB / 2 + WT, LB / 2 - WT, 0, h, col, SOLID);
  lbox(b, -hd - 0.12, -hd, LB / 2 - 0.02, LB / 2 + 0.06, 0, DOOR_H + 0.05, 0x1a1410);  // door frame
  lbox(b, hd, hd + 0.12, LB / 2 - 0.02, LB / 2 + 0.06, 0, DOOR_H + 0.05, 0x1a1410);

  // the closed door fills the doorway and is solid until it is opened
  const zA = b.cz + s * (LB / 2 - WT), zB = b.cz + s * (LB / 2);
  b.doorSolid = { x0: b.cx - hd, x1: b.cx + hd, z0: Math.min(zA, zB), z1: Math.max(zA, zB), tall: true };
  solids.push(b.doorSolid);
  // the door panel hinges on its left edge; rotation is animated in updateDoors()
  b.door = new T.Group();
  b.door.position.set(b.cx - hd, 0, b.cz + s * (LB / 2 - WT / 2));
  world.add(b.door);
  const panel = new T.Mesh(new T.BoxGeometry(DOOR_W, DOOR_H, 0.12), M(0x4a2c18));
  panel.position.set(hd, DOOR_H / 2, 0);
  b.door.add(panel);
  mk(0.1, 0.1, 0.1, 0xc8b060, b.door, DOOR_W * 0.8, 1.1, 0.1);  // knob

  // facade details
  if (o.kind === 'house') {
    for (const [p0, p1] of [[-LA / 2 + 1.0, -hd - 0.6], [hd + 0.6, LA / 2 - 1.0]]) {
      const c = (p0 + p1) / 2;
      const lit = Math.random() < 0.35;
      lbox(b, c - 0.55, c + 0.55, LB / 2, LB / 2 + 0.05, h * 0.45, h * 0.45 + 1.3, 0x0d141a,
        { extra: { emissive: lit ? 0xffb35a : 0x000000, emissiveIntensity: lit ? 0.9 : 0 } });
    }
  }
  if (o.kind === 'shop') {
    for (const [p0, p1] of [[-LA / 2 + 0.5, -hd - 0.15], [hd + 0.15, LA / 2 - 0.5]]) {
      lbox(b, p0, p1, LB / 2, LB / 2 + 0.05, 0.4, 2.1, 0x18242e, { extra: { emissive: 0x0a1822, emissiveIntensity: 0.4 } });
    }
    lbox(b, -hd - 0.6, hd + 0.6, LB / 2, LB / 2 + 1.3, 2.75, 2.9, 0x3a1e18);  // awning
  }
  if (o.sign) {
    const sw = o.sign.w || LA * 0.5;
    lbox(b, -sw / 2, sw / 2, LB / 2, LB / 2 + 0.15, o.sign.y - 0.4, o.sign.y + 0.4, o.sign.color,
      { extra: { emissive: o.sign.color, emissiveIntensity: 0.9 } });
  }

  // interior: a clear path from the door, an optional partition with a gap, furniture, a ceiling lamp
  b.rects.push({ p0: -hd - 0.8, p1: hd + 0.8, q0: qa - 2.4, q1: qa + 0.5 });
  if (L.partition) {
    const gapLeft = Math.random() < 0.5;
    const gp0 = gapLeft ? -pa : pa - 1.8, gp1 = gp0 + 1.8;
    const wp0 = gapLeft ? gp1 : -pa, wp1 = gapLeft ? pa : gp0;
    lbox(b, wp0, wp1, -0.12, 0.12, 0, h - 0.2, 0xcfc7b5, SOLID);
    b.rects.push({ p0: wp0, p1: wp1, q0: -0.12, q1: 0.12 });
    b.rects.push({ p0: gp0, p1: gp1, q0: -1.4, q1: 1.4 });  // keep the gap clear
  }
  for (const sp of L.specs) {
    const swap = Math.random() < 0.5;
    const sw = swap ? sp.d : sp.w, sd = swap ? sp.w : sp.d;
    for (let t = 0; t < 40; t++) {
      const p = rnd(-pa + sw / 2, pa - sw / 2), q = rnd(-qa + sd / 2, qa - sd / 2);
      const r = { p0: p - sw / 2, p1: p + sw / 2, q0: q - sd / 2, q1: q + sd / 2 };
      if (b.rects.some((c) => rectHits(r, c, 0.6))) continue;
      lbox(b, r.p0, r.p1, r.q0, r.q1, 0, sp.h, sp.c, FURN);
      b.rects.push(r);
      break;
    }
  }
  lbox(b, -0.45, 0.45, -0.45, 0.45, h - 0.32, h - 0.22, 0xfff0c0, { extra: { emissive: 0xfff0c0, emissiveIntensity: 1.2 } });

  // loot and zombies inside
  const nLoot = randInt(L.loot[0], L.loot[1]);
  for (let i = 0; i < nLoot; i++) {
    const sp = innerSpot(b);
    if (!sp) break;
    const type = LOOT_TYPES[Math.floor(Math.random() * LOOT_TYPES.length)];
    const it = addPickup(sp.x, sp.z, type, LOOT_LABEL[type], () => grantLoot(type));
    it.cond = () => indoorB === b;
    it.indoor = b;
  }
  const nZ = randInt(L.zombies[0], L.zombies[1]);
  for (let i = 0; i < nZ; i++) {
    const sp = innerSpot(b);
    if (sp) spawnZombie(sp.x, sp.z, false, Math.random() < 0.3 ? 'crawler' : 'walker');
  }

  // the outside door, and the leave point used from inside
  const doorZ = b.cz + s * (LB / 2 - WT / 2);
  interact(b.cx, doorZ, () => (b.open ? `Enter ${b.name}` : `Open the ${b.name} door`), () => {
    if (doorBusy) return;
    if (!b.open) openDoor(b);
    else enterBuilding(b);
  }, { range: 2.6, cond: () => indoorB !== b, priority: true });
  interact(b.cx, b.cz + s * (LB / 2 - 1.2), () => `Leave ${b.name}`, () => exitBuilding(b),
    { range: 2.2, cond: () => indoorB === b, priority: true });
  return b;
}
// a random free point inside a building (used for loot and zombies)
function inFootprint(b, x, z) {
  return x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1;
}
// set the indoor state from the player's position: walking through an open door counts too
function setIndoor(b) {
  if (b === indoorB) return;
  indoorB = b;
  if (b) {
    indoorCeil = b.h - 0.5;
    interiorLight.position.set(b.cx, b.h - 1.5, b.cz);
    interiorLight.intensity = 5;
    toast(`Inside: ${b.name}.`);
  } else {
    interiorLight.intensity = 0;
    indoorCeil = 0;
  }
}
function updateIndoor() {
  const here = buildings.find((b) => b.open && inFootprint(b, player.pos.x, player.pos.z)) || null;
  setIndoor(here);
}
function innerSpot(b) {
  const pa = b.LA / 2 - WALL_T - 0.6, qa = b.LB / 2 - WALL_T - 0.6;
  for (let i = 0; i < 60; i++) {
    const p = rnd(-pa, pa), q = rnd(-qa, qa);
    const r = { p0: p - 0.3, p1: p + 0.3, q0: q - 0.3, q1: q + 0.3 };
    if (b.rects.some((c) => rectHits(r, c, 0.2))) continue;
    return { x: b.cx + p, z: b.cz + b.side * q };
  }
  return null;
}
function grantLoot(type) {
  if (type === 'ammo') return addAmmo(12) !== false;
  if (type === 'shells') return addShells(6) !== false;
  if (!bagRoom()) return false;
  if (type === 'food') { S.food++; toast('Canned food acquired'); }
  else { S.medkits++; toast('Medkit acquired'); }
  return true;
}
function openDoor(b) {
  b.open = true;
  const i = solids.indexOf(b.doorSolid);
  if (i >= 0) solids.splice(i, 1);
  tone(140, 70, 0.35, 0.35, 'square');
  noise(0.2, 0.3, 900);
  toast(`The ${b.name} door swings open.`);
}
function updateDoors(dt) {
  for (const b of buildings) {
    if (!b.door) continue;
    const target = b.open ? b.side * PI / 2 : 0;
    b.door.rotation.y = angleLerp(b.door.rotation.y, target, 5 * dt);
  }
}
// fade out, move the player inside, fade back in
function enterBuilding(b) {
  if (doorBusy || state !== 'play') return;
  doorBusy = true;
  fade(true);
  setTimeout(() => {
    player.pos.set(b.cx, 0, b.cz + b.side * (b.LB / 2 - 1.3));
    player.yaw = Math.atan2(0, b.side);       // face into the room
    player.vy = 0;
    setIndoor(b);
    setTimeout(() => { fade(false); doorBusy = false; }, 120);
  }, 600);
}
// fade out, move the player back outside the door, fade in
function exitBuilding(b) {
  if (doorBusy || indoorB !== b) return;
  doorBusy = true;
  fade(true);
  setTimeout(() => {
    setIndoor(null);
    player.pos.set(b.cx, 0, b.cz + b.side * (b.LB / 2 + 1.3));
    resolve(player.pos, 0.38);
    player.vy = 0;
    player.yaw = Math.atan2(0, -b.side);      // face out of the door
    setTimeout(() => { fade(false); doorBusy = false; }, 120);
  }, 600);
}
// houses face the nearest street: north of Main St face +z, south of it face -z, far north faces Route 9
function house(x, z, w, d, h, color, name) {
  const side = z < -40 ? -1 : z < 33 ? 1 : -1;
  makeBuilding({ kind: 'house', layout: 'house', name: `${name} house`, x, z, w, d, h, color, side });
}
function tree(x, z) {
  const g = new T.Group();
  g.position.set(x, 0, z);
  world.add(g);
  const trunk = new T.Mesh(new T.CylinderGeometry(0.22, 0.32, 2.6, 6), M(0x2b1d12));
  trunk.position.y = 1.3;
  g.add(trunk);
  const top = new T.Mesh(new T.ConeGeometry(1.9, 4.2, 7), M(0x12271a));
  top.position.y = 4.2;
  g.add(top);
  solids.push({ x0: x - 0.45, x1: x + 0.45, z0: z - 0.45, z1: z + 0.45 });
}

// ---------------------------------------------------------------- church + city builders
let churchDoorSolid = null;
let churchCutGroup = null, churchEli = null, churchCrawlC = null, churchWalkerC = null, churchCop = null;
let churchOpened = false, churchT = 0, churchEvents = [];

// St. Brigid's Church, hollow. withSolids=true for the real town, false for the cutscene copy.
function buildChurch(parent, withSolids) {
  const slab = (x, z, w, d, h, color, extra = {}) => {
    const m = mk(w, h, d, color, parent, x, h / 2, z, extra);
    if (!withSolids) return null;
    const s = { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, mesh: m, tall: h >= 3 };
    solids.push(s);
    return s;
  };
  const wallCol = 0xd8d2c4;
  mk(14, 0.1, 22, 0x3a3228, parent, -60, 0.05, -62);     // floor
  mk(15, 0.6, 23, 0x2a2a2e, parent, -60, 16.3, -62);     // roof
  slab(-66.5, -62, 1, 22, 16, wallCol);                   // west wall
  slab(-53.5, -62, 1, 22, 16, wallCol);                   // east wall
  slab(-60, -72.5, 14, 1, 16, wallCol);                   // north wall behind the altar
  slab(-64, -51.5, 6, 1, 16, wallCol);                    // south wall, west of the door
  slab(-56, -51.5, 6, 1, 16, wallCol);                    // south wall, east of the door
  mk(2, 12.5, 1, wallCol, parent, -60, 9.75, -51.5);     // lintel above the door (visual)
  for (const z of [-58, -66]) {
    mk(0.1, 4, 2, 0x7a9ae0, parent, -67.05, 9, z, { emissive: 0x3a5ab0, emissiveIntensity: 0.8 });
    mk(0.1, 4, 2, 0x7a9ae0, parent, -52.95, 9, z, { emissive: 0x3a5ab0, emissiveIntensity: 0.8 });
  }
  for (const z of [-68, -64, -60, -56]) {
    slab(-63.5, z, 3.5, 0.9, 1, 0x4a2e1a);
    slab(-56.5, z, 3.5, 0.9, 1, 0x4a2e1a);
  }
  slab(-60, -70, 3, 1.4, 1.2, 0x8a7a5a);                  // altar
  mk(3.1, 0.1, 1.5, 0xe8e0d0, parent, -60, 1.25, -70);    // altar cloth
  mk(0.2, 1.6, 0.2, 0xc8b060, parent, -60, 2.0, -72.2);   // cross
  mk(0.9, 0.2, 0.2, 0xc8b060, parent, -60, 2.3, -72.2);
  mk(0.12, 0.5, 0.12, 0xf0e8d0, parent, -61.4, 1.6, -69.6, { emissive: 0xffb060, emissiveIntensity: 1 });
  mk(0.12, 0.5, 0.12, 0xf0e8d0, parent, -58.6, 1.6, -69.6, { emissive: 0xffb060, emissiveIntensity: 1 });
  mk(0.4, 0.02, 0.3, 0xe6dcb8, parent, -59.6, 1.32, -70.4); // torn note
  const light = new T.PointLight(0xffc070, 18, 20, 1.6);
  light.position.set(-60, 5, -63);
  parent.add(light);
  if (withSolids) churchDoorSolid = slab(-60, -51.5, 2, 1, 3.2, 0x3a2414); // the locked door
  return churchDoorSolid;
}

// Cutscene copy of the church and its yard
function buildChurchCut() {
  const g = new T.Group();
  g.visible = false;
  scene.add(g);
  mk(200, 0.1, 200, 0x17231a, g, -60, -0.06, -60);      // ground
  mk(12, 0.04, 60, 0x1c1f22, g, -60, 0.02, -22);        // Church Lane
  mk(16, 0.05, 6, 0x2b2e2d, g, -60, 0.03, -48.5);       // sidewalk
  buildChurch(g, false);
  lamp(-56, -46, false, g);
  const outside = new T.PointLight(0xffa860, 30, 26, 1.6);
  outside.position.set(-56, 6.4, -46);
  g.add(outside);
  churchEli = makeHuman({ shirt: 0x6a6a70, pants: 0x2a2d33, skin: 0xc99c76, hair: 0x1a1310 });
  churchEli.group.position.set(-60, 0, -46);
  g.add(churchEli.group);
  churchCrawlC = makeZombie('crawler');
  churchCrawlC.group.position.set(-63.5, 0, -64.5);
  churchCrawlC.group.visible = false;
  g.add(churchCrawlC.group);
  churchWalkerC = makeZombie('walker');
  churchWalkerC.group.position.set(-56.5, 0, -62);
  churchWalkerC.group.visible = false;
  g.add(churchWalkerC.group);
  churchCop = makeZombie('cop');
  churchCop.group.position.set(-60, 0, -68.6);
  churchCop.group.visible = false;
  g.add(churchCop.group);
  churchCutGroup = g;
}

// ---------------------------------------------------------------- church door cutscene
// camera keyframes: [time, camX, camY, camZ, lookX, lookY, lookZ]
const CHURCH_KF = [
  [0, -60, 1.7, -38, -60, 1.3, -60],
  [3.5, -62, 1.6, -46, -60, 1.3, -62],
  [7, -66, 1.7, -56, -60, 1.3, -70],
  [9.5, -54, 1.5, -58, -62, 1.3, -66],
  [13.5, -58, 1.6, -50, -62, 1.2, -66]
];
function churchCam(t) {
  for (let i = 0; i < CHURCH_KF.length - 1; i++) {
    const a = CHURCH_KF[i], b = CHURCH_KF[i + 1];
    if (t <= b[0]) {
      const k = smooth(clamp((t - a[0]) / (b[0] - a[0]), 0, 1));
      return {
        p: [lerp(a[1], b[1], k), lerp(a[2], b[2], k), lerp(a[3], b[3], k)],
        l: [lerp(a[4], b[4], k), lerp(a[5], b[5], k), lerp(a[6], b[6], k)]
      };
    }
  }
  const e = CHURCH_KF[CHURCH_KF.length - 1];
  return { p: [e[1], e[2], e[3]], l: [e[4], e[5], e[6]] };
}
function startChurchCut() {
  state = 'churchcut';
  if (document.pointerLockElement) document.exitPointerLock();
  world.visible = false;
  cut.visible = false;
  churchCutGroup.visible = true;
  churchT = 0;
  churchEli.group.position.z = -46;
  churchCrawlC.group.visible = false;
  churchWalkerC.group.visible = false;
  churchCop.group.visible = false;
  $('cut-ui').hidden = false;
  $('hud').hidden = true;
  $('prompt').hidden = true;
  clearSub();
  fade(false);
  churchEvents = [
    { t: 0.2, fn: () => sub('Damon Cross', 'The door gives. Hello? Anybody in here?') },
    { t: 4.3, fn: () => sub('Damon Cross', 'The pews are shoved over. There is blood on the hymnals.') },
    { t: 7.2, fn: () => sub('Damon Cross', `Someone scratched into the altar cloth: 'Do not let it sing.'`) },
    { t: 9.0, fn: () => { noise(0.5, 0.4, 1500); sub('Damon Cross', 'Something moved under that pew...'); } },
    { t: 9.6, fn: () => { churchCrawlC.group.visible = true; tone(300, 900, 0.3, 0.3, 'square'); sub('Damon Cross', 'Oh God, it is FAST! Get back!'); } },
    { t: 10.8, fn: () => { churchWalkerC.group.visible = true; churchCop.group.visible = true; sub('Damon Cross', `That one is wearing a deputy's uniform. They are all over the church!`); } },
    { t: 12.3, fn: () => sub('Damon Cross', 'I have to shoot them. Now!') },
    { t: 13.5, fn: () => endChurchCut() }
  ];
}
function updateChurchCut(dt) {
  churchT += dt;
  const t = churchT;
  for (const ev of churchEvents) {
    if (!ev.done && t >= ev.t) { ev.done = true; ev.fn(); }
  }
  // Damon walks through the doorway, then stands still
  const walk = clamp((t - 0.5) / 3.5, 0, 1);
  churchEli.group.position.z = lerp(-46, -56, walk);
  animateHuman(churchEli, walk < 1 && t > 0.5 ? 0.8 : 0, dt, 'walk');
  for (const z of [churchCrawlC, churchWalkerC, churchCop]) {
    if (z.group.visible) animateHuman(z, 0, dt, 'reach');
  }
  const cam = churchCam(t);
  camera.position.set(cam.p[0], cam.p[1], cam.p[2]);
  if (t > 9.5 && t < 10.8) {
    camera.position.x += rnd(-1, 1) * 0.06;
    camera.position.y += rnd(-1, 1) * 0.05;
  }
  camera.lookAt(cam.l[0], cam.l[1], cam.l[2]);
}
function skipCut() {
  if (state === 'cut') endCut();
  else if (state === 'churchcut') endChurchCut();
}
// the cutscene ends and the church zombies are released into the room
function endChurchCut() {
  if (state !== 'churchcut') return;
  state = 'transition';
  clearSub();
  fade(true);
  setTimeout(() => {
    churchCutGroup.visible = false;
    $('cut-ui').hidden = true;
    world.visible = true;
    player.pos.set(-60, 0, -54);
    player.yaw = 0;
    player.pitch = 0.28;
    spawnZombie(-60.5, -64.5, true, 'crawler');
    spawnZombie(-59.5, -62, true, 'walker');
    spawnZombie(-60, -68.6, true, 'cop');
    spawnZombie(-63.5, -57, true, 'walker');
    state = 'play';
    $('hud').hidden = false;
    if (S.stage === 0) S.stage = 1;
    toast('Clear the church. Left click shoots, right click aims.');
    setTimeout(() => fade(false), 120);
    refreshPause();
  }, 900);
}

// a shop: an enterable building with a glass front, awning and lit sign
function shopFront(x, z, w, d, h, color, sign, side, name) {
  makeBuilding({ kind: 'shop', layout: 'shop', name, x, z, w, d, h, color, side,
    sign: { color: sign, y: h * 0.8, w: w * 0.7 } });
}

// downtown blocks on both sides of Main Street, plus street details
function buildCity() {
  const north = [
    [-100, 18, 14, 9, 7, 0x5c6670, 0x2a7ad0], [-80, 18, 14, 9, 8, 0x7a6a58, 0xe0a020],
    [-30, 18, 14, 9, 7, 0x5a5448, 0x3ab070], [-10, 18, 14, 9, 8, 0x6a6258, 0x9a3ad0],
    [10, 18, 14, 9, 7, 0x655a4c, 0xd04040], [30, 18, 14, 9, 8, 0x5f6268, 0x40b0d0],
    [50, 18, 14, 9, 7, 0x6e5f50, 0xe05a9a], [70, 18, 14, 9, 8, 0x5a5f5e, 0xc8c040]
  ];
  north.forEach(([x, z, w, d, h, c, s], i) => shopFront(x, z, w, d, h, c, s, 1, NORTH_NAMES[i % NORTH_NAMES.length]));
  const south = [
    [-120, 62, 14, 10, 7, 0x5a5448, 0x7a3ad0], [-100, 62, 14, 10, 8, 0x6a5c4a, 0x3a9ad0],
    [-80, 62, 12, 10, 7, 0x4f5a5e, 0xd06020], [0, 62, 14, 10, 7, 0x6a6050, 0x30a050],
    [30, 62, 12, 10, 7, 0x5e5a50, 0xf0e070], [86, 62, 12, 10, 7, 0x4a5058, 0xe04040]
  ];
  south.forEach(([x, z, w, d, h, c, s], i) => shopFront(x, z, w, d, h, c, s, -1, SOUTH_NAMES[i % SOUTH_NAMES.length]));
  // traffic signals at the Main Street corners
  for (const [x, z] of [[-67, 31.5], [-53, 48.5], [93, 31.5], [107, 48.5]]) {
    wall(x, z, 0.4, 0.4, 5, 0x222426);
    mk(0.9, 1.4, 0.5, 0x151515, world, x, 5.6, z);
    mk(0.3, 0.3, 0.1, 0xff3030, world, x, 5.9, z + 0.3, { emissive: 0xff2020, emissiveIntensity: 1.2 });
  }
  // zebra crossings across Church Lane and the Water Plant road
  for (const cx of [-60, 100]) {
    for (let i = 0; i < 7; i++) mk(11, 0.03, 0.7, 0xb8b8b8, world, cx, 0.05, 34.5 + i * 1.7);
  }
  // bus stop and bench on the north sidewalk
  wall(-40, 30.8, 3.2, 1.2, 2.4, 0x6f8c9c);
  mk(3.6, 0.2, 1.8, 0x2a3440, world, -40, 2.55, 30.8);
  wall(-34, 30.4, 1.6, 0.5, 0.6, 0x6a4a2a);
  // dumpsters and bins
  for (const [x, z] of [[-95, 25.5], [-40, 25.5], [20, 26], [45, 26], [-125, 28], [-55, 53.5]]) wall(x, z, 2.2, 1.2, 1.3, 0x2f5a3a);
  for (const [x, z] of [[-70, 25], [12, 24.5], [-150, 25]]) wall(x, z, 0.6, 0.6, 1.1, 0x3a3a40);
  // abandoned cars blocking the streets
  parkedCar(-40, 40, 0, 0x7a6a20);
  parkedCar(30, 36, 0, 0x5a6a7a);
  parkedCar(125, 40, PI / 2, 0x4a3a2a);
  parkedCar(-140, 38, 0, 0x6a2a2a);
  // street lamps for the new blocks
  for (const [x, z, lit] of [[-110, 27, true], [-74, 27, false], [-20, 27, true], [20, 27, true], [60, 27, false], [110, 27, true], [-120, 53, false], [-8, 53, true], [62, 53, false]]) lamp(x, z, lit);
}

// ---------------------------------------------------------------- build the town
function buildTown() {
  // ground
  const ground = new T.Mesh(new T.PlaneGeometry(700, 700), M(0x17231a));
  ground.rotation.x = -PI / 2;
  world.add(ground);
  // roads and sidewalks
  road(0, 40, 420, 14);
  road(-60, -6, 12, 92);
  road(100, -6, 12, 92);
  road(0, -140, 420, 14);
  mk(420, 0.04, 6, 0x2b2e2d, world, 0, 0.03, 53.5);
  mk(420, 0.04, 6, 0x2b2e2d, world, 0, 0.03, 26.5);

  // church: St. Brigid (hollow, entered through the south door)
  churchDoorSolid = buildChurch(world, true);
  mk(4, 9, 4, 0xd8d2c4, world, -60, 20.5, -62);
  const spire = new T.Mesh(new T.ConeGeometry(2.6, 4, 4), M(0x5a5f66));
  spire.position.set(-60, 25, -62);
  world.add(spire);

  // sheriff's office (enterable, door on the Main Street side)
  makeBuilding({ kind: 'office', layout: 'office', name: "Sheriff's Office", x: -30, z: 62, w: 16, d: 12, h: 8,
    color: 0x3c4a5c, side: -1, sign: { color: 0x1a3f8a, y: 6.5, w: 6 } });
  // gas station (enterable)
  makeBuilding({ kind: 'station', layout: 'station', name: 'Gas Station', x: 60, z: 68, w: 20, d: 12, h: 6,
    color: 0x8a2e24, side: -1, sign: { color: 0xdb3b2a, y: 4.6, w: 5 } });
  mk(3, 0.4, 3, 0xdb3b2a, world, 50, 4.4, 56, { emissive: 0xdb3b2a, emissiveIntensity: 0.3 });
  mk(0.5, 1.6, 0.5, 0x333333, world, 50, 0.8, 50); // pump
  mk(0.5, 1.6, 0.5, 0x333333, world, 56, 0.8, 50);
  // water plant (enterable, door on the Water Plant road)
  makeBuilding({ kind: 'plant', layout: 'plant', name: 'Water Plant', x: 100, z: -60, w: 18, d: 14, h: 9,
    color: 0x5a6470, side: 1 });
  const tank = new T.Mesh(new T.CylinderGeometry(4, 4, 10, 10), M(0x6b7580));
  tank.position.set(118, 5, -62);
  world.add(tank);

  // Halvorsen lab (hollow compound, door on the north side)
  wall(-129.5, -132, 11, 1.5, 4, 0x555d66);
  wall(-110.5, -132, 11, 1.5, 4, 0x555d66);
  wall(-135.5, -120, 1.5, 24, 4, 0x555d66);
  wall(-104.5, -120, 1.5, 24, 4, 0x555d66);
  wall(-120, -107.5, 30, 1.5, 4, 0x555d66);
  mk(30, 0.1, 24, 0x2a2f33, world, -120, 0.05, -120);
  wall(-127, -114, 4, 2, 1.2, 0x7a8a8a);
  wall(-112, -126, 3, 2, 1.2, 0x7a8a8a);
  lampLights.push(lampInterior());
  labDoor = wall(-120, -132, 8, 1.5, 4, 0x3a4048, world, { emissive: 0x0a1a2a, emissiveIntensity: 0.4 });
  mk(0.4, 0.8, 0.2, 0x3ee08a, world, -116.5, 2.2, -131.2, { emissive: 0x3ee08a, emissiveIntensity: 1 });

  buildRadioTower();
  // abandoned houses on the south edge: buffer buildings between the town and the blast site (GDD)
  [[-150, 92], [-100, 95], [-40, 92], [15, 95], [110, 94]].forEach(([x, z], i) => {
    house(x, z, 12, 10, 7, 0x5f5a50, HOUSE_NAMES[i % HOUSE_NAMES.length]);
  });
  // houses
  const houses = [
    [-130, 15, 14, 12, 7, 0x6b5c4c], [-150, 55, 12, 12, 8, 0x7a6a5a],
    [-175, -10, 14, 12, 7, 0x6a5a4a], [-150, -40, 12, 10, 6, 0x5b5f6a], [-20, -20, 12, 12, 7, 0x6b5c4c],
    [15, -25, 12, 14, 7, 0x7a6e5e], [25, -95, 14, 12, 7, 0x5a6a5a], [-25, -100, 12, 12, 8, 0x6b5c4c],
    [150, 30, 14, 12, 7, 0x6a5a4a], [165, -40, 12, 14, 7, 0x5a6070], [140, -75, 14, 12, 6, 0x735f4c],
    [-175, -95, 12, 12, 7, 0x6a5a4a], [-80, -110, 12, 10, 6, 0x5f5a4a]
  ];
  houses.forEach((h, i) => house(...h, HOUSE_NAMES[i % HOUSE_NAMES.length]));
  buildCity();

  // street lamps along Main St and Route 9
  const lampPos = [[-90, 33, true], [-30, 33, true], [30, 33, true], [90, 33, true],
    [-90, 47, false], [-30, 47, false], [30, 47, false], [90, 47, false],
    [-100, -133, true], [40, -133, true], [-150, -133, false]];
  for (const [x, z, lit] of lampPos) lamp(x, z, lit);

  // parked / wrecked cars
  parkedCar(-100, 36, 0, 0x2b3a55);
  parkedCar(70, 44, 0, 0x7a2a25);
  parkedCar(20, -136, PI / 2, 0x505a63);
  parkedCar(46, 40, PI / 2, 0x3b3f44); // barricade by the gas station
  const wreck = parkedCar(8, 40, PI / 2, 0xf1f1f1, true);
  wreck.userData.isWreck = true;

  // trees
  let placed = 0;
  for (let i = 0; i < 260 && placed < 70; i++) {
    const p = freeSpot(true, 12, 2.2);
    if (!p) break;
    tree(p.x, p.z);
    placed++;
  }

  // Station Four on Route 9: the escape point (GDD goal object)
  mk(12, 0.05, 12, 0x2d6b3a, world, 130, 0.03, -140, { emissive: 0x1a4a22, emissiveIntensity: 0.6 });
  mk(7, 3.4, 5, 0x4a4f55, world, 130, 1.7, -137);         // Station Four shelter
  mk(5.6, 0.7, 0.12, 0x1d6b3a, world, 130, 3.8, -134.4, { emissive: 0x3ec070, emissiveIntensity: 0.7 }); // sign
  const evacLight = new T.PointLight(0x9fffb0, 10, 30, 2);
  evacLight.position.set(130, 6, -140);
  world.add(evacLight);
}
let labDoor = null;
function lampInterior() {
  const l = new T.PointLight(0xc9f2ff, 10, 22, 1.8);
  l.position.set(-120, 3.2, -120);
  world.add(l);
  return l;
}

// ---------------------------------------------------------------- cutscene set
const cutLights = {};
let carCut, hale, eli, zCut, headCut;
function buildCutscene() {
  mk(400, 0.2, 400, 0x161c17, cut, 0, -0.1, 0);
  mk(400, 0.02, 14, 0x1f2123, cut, 0, 0.01, 40);
  mk(400, 0.04, 6, 0x2c2f2e, cut, 0, 0.03, 53.5);
  mk(400, 0.04, 6, 0x2c2f2e, cut, 0, 0.03, 26.5);
  mk(160, 16, 6, 0x2b2c36, cut, 0, 8, 62);
  for (let i = -6; i <= 6; i++) {
    mk(3, 3, 0.2, 0x0c1218, cut, i * 9, 10, 58.8, { emissive: i % 3 === 0 ? 0xffb35a : 0x000000, emissiveIntensity: 0.8 });
  }
  lamp(-8, 31, false, cut);
  lamp(14, 31, false, cut);
  cutLights.lamp = new T.PointLight(0xffa860, 40, 34, 1.6);
  cutLights.lamp.position.set(-8, 6.4, 31);
  cut.add(cutLights.lamp);
  headCut = new T.SpotLight(0xfff3d0, 180, 60, 0.5, 0.4, 1.4);
  cut.add(headCut);
  cut.add(headCut.target);

  carCut = makeCar(0xf1f1f1, true, cut);
  carCut.rotation.y = PI / 2;
  hale = makeHuman({ shirt: 0x1d2a44, pants: 0x1b1f28, skin: 0xc69a74, hair: 0x2a2220 });
  hale.group.position.set(-0.45, 0, 0.3);
  carCut.add(hale.group);
  eli = makeHuman({ shirt: 0x6a6a70, pants: 0x2a2d33, skin: 0xc99c76, hair: 0x1a1310 });
  eli.group.position.set(0.45, 0, -0.5);
  carCut.add(eli.group);
  for (const h of [hale, eli]) {
    h.body.position.y = -0.45;
    h.legL.rotation.x = -1.55;
    h.legR.rotation.x = -1.55;
  }
  eli.armL.rotation.x = 0.6;
  eli.armR.rotation.x = 0.6;
  // handcuffs on both wrists
  mk(0.2, 0.06, 0.2, 0xc4cad2, eli.armL, 0, -0.62, 0, { metalness: 0.8, roughness: 0.3 });
  mk(0.2, 0.06, 0.2, 0xc4cad2, eli.armR, 0, -0.62, 0, { metalness: 0.8, roughness: 0.3 });

  zCut = makeHuman({ zombie: true, skin: 0x6d8a57, shirt: 0x4a3a2c, pants: 0x222a33 });
  zCut.group.position.set(24, 0, 52);
  cut.add(zCut.group);
}

// car drives slowly, then hits the zombie at x~10
function carX(t) {
  return t < 13.6 ? -22 + 2.2 * t : 7.92 + 0.6 * Math.min(1, (t - 13.6) / 0.8);
}
function carRot(t) {
  return PI / 2 + 0.7 * Math.min(1, Math.max(0, (t - 13.6) / 0.8));
}

const cutShots = [
  { from: 0, to: 5.5, pos: () => [-32, 2.4, 30], look: (t) => [carX(t) + 1, 1.1, 40] },
  { from: 5.5, to: 9.5, pos: (t) => [carX(t) - 0.2, 1.5, 33.2], look: (t) => [carX(t) - 0.5, 1.2, 40] },
  { from: 9.5, to: 13.4, pos: (t) => [carX(t) - 0.3, 1.25, 40], look: (t) => [carX(t) + 12, 0.7, 40] },
  { from: 13.4, to: 15.2, pos: (t) => [carX(t) - 3.5, 2.0, 30], look: () => [9, 0.6, 40], shake: 0.35 },
  { from: 15.2, to: 20.0, pos: (t) => [carX(t) - 0.5, 1.1, 36], look: (t) => [carX(t) + 2, 1.4, 42] }
];

let cutT = 0;
let cutEvents = [];
function sub(name, text) {
  $('sub-name').textContent = name;
  $('sub-text').textContent = text;
}
function clearSub() { sub('', ''); }
function impact() {
  tone(180, 60, 0.4, 0.4, 'square');
  noise(0.5, 0.9, 900);
  burst(10, 1, 40.2, 0xffaa33, 14, 6);
  shakeT = 0.4;
}
function buildCutEvents() {
  cutEvents = [
    { t: 0.3, fn: () => sub('Officer Hale', "Sit back, Carter. You're sleeping this off at the station.") },
    { t: 2.5, fn: () => noise(0.6, 0.25, 1800) },
    { t: 4.0, fn: () => sub('Dispatch (radio)', 'Unit 14, copy. 5150 in transport.') },
    { t: 5.4, fn: () => sub('Damon Cross', "You don't understand! They're in the water tower, in the church, in Halvorsen's lab... they don't sleep, Hale!") },
    { t: 8.0, fn: () => sub('Officer Hale', 'Sure they are, Carter. Keep your mouth shut.') },
    { t: 10.2, fn: () => sub('Damon Cross', "Hale... there's something standing in the road.") },
    { t: 12.4, fn: () => sub('Damon Cross', 'HALE! LOOK OUT!') },
    { t: 13.6, fn: () => { impact(); sub('', '[ IMPACT ]'); } },
    { t: 15.4, fn: () => sub('Damon Cross', '...Hale? Hale, say something.') },
    { t: 17.6, fn: () => sub('Damon Cross', 'That radio... the signal never stopped. Can anyone hear me?') },
    { t: 19.6, fn: () => { fade(true); clearSub(); } },
    { t: 20.6, fn: () => $('title-card').classList.add('show') },
    { t: 23.6, fn: () => endCut() }
  ];
}
function updateCut(dt) {
  cutT += dt;
  const t = cutT;
  for (const ev of cutEvents) {
    if (!ev.done && t >= ev.t) { ev.done = true; ev.fn(); }
  }
  // car
  carCut.position.set(carX(t), 0, 40);
  carCut.rotation.y = carRot(t);
  cutLights.lamp.intensity = t > 12 ? 40 * (Math.random() > 0.15 ? 1 : 0.2) : 40;
  headCut.position.set(carX(t) + 2.3, 0.8, 40);
  headCut.target.position.set(carX(t) + 25, 0.6, 40);
  // police light bar
  const flash = Math.floor(t * 4) % 2 === 0;
  const bars = carCut.userData.bars;
  if (bars && t < 13.6) {
    bars[0].material.emissiveIntensity = flash ? 2 : 0;
    bars[1].material.emissiveIntensity = flash ? 0 : 2;
  }
  // zombie walks into the road, then gets hit
  if (t < 8) {
    zCut.group.position.set(24, 0, 52);
  } else if (t < 12) {
    const u = (t - 8) / 4;
    zCut.group.position.set(lerp(24, 10, u), 0, lerp(52, 40.5, u));
    animateHuman(zCut, 0.8, dt, 'reach');
  } else if (t < 13.6) {
    zCut.group.position.set(10, 0, 40.5);
    animateHuman(zCut, 0, dt, 'reach');
  } else {
    const k = Math.min(1, (t - 13.6) / 0.5);
    zCut.group.position.set(10 + 2.5 * k, 0, 40.5);
    zCut.group.rotation.z = -k * PI / 2;
  }
  // camera
  const sh = cutShots.find((s) => t >= s.from && t < s.to) || cutShots[cutShots.length - 1];
  const p = sh.pos(t);
  const l = sh.look(t);
  camera.position.set(p[0], p[1], p[2]);
  if (t > 13.4 && t < 15.2) {
    const amt = (sh.shake || 0.25) * (1 - (t - 13.4) / 1.8);
    camera.position.x += rnd(-1, 1) * amt * 0.15;
    camera.position.y += rnd(-1, 1) * amt * 0.1;
  }
  camera.lookAt(l[0], l[1], l[2]);
}

// ---------------------------------------------------------------- particles
const particles = [];
function burst(x, y, z, color, n = 8, speed = 3) {
  for (let i = 0; i < n; i++) {
    const m = new T.Mesh(new T.BoxGeometry(0.08, 0.08, 0.08), M(color, { emissive: color, emissiveIntensity: 0.8 }));
    m.position.set(x, y, z);
    scene.add(m);
    particles.push({
      m,
      v: new T.Vector3(rnd(-1, 1) * speed, rnd(0.5, 1.5) * speed, rnd(-1, 1) * speed),
      life: 0.6 + Math.random() * 0.4
    });
  }
}
function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    p.v.y -= 12 * dt;
    p.m.position.addScaledVector(p.v, dt);
    if (p.life <= 0) {
      scene.remove(p.m);
      particles.splice(i, 1);
    }
  }
}

// ---------------------------------------------------------------- game state
const S = {
  stage: 0, hasKey: false, hasFuse: false, survivors: 0, kills: 0,
  ammo: 0, reserve: 0, hp: 100, hunger: 100, stamina: 100,
  medkits: 1, food: 2, reloading: 0, alive: true,
  hasGun: false, hasBackpack: false,
  weapon: null, hasShotgun: false, sgClip: 0, shells: 0,
  hasKnife: false, infected: false, busterT: 0, clues: 0
};
// clue notes: how the infection spread (GDD collectible)
const CLUES = [
  'Lab memo: "NOCTURNE pulse trials. Subjects report no sleep for 72 hours. Keep the 03:00 runs quiet."',
  'Torn page: "The containment vent failed at 03:12. The fog came in off the reservoir before anyone sealed it."',
  'Shift log: "Subject 7 bit a guard at the water plant. The guard stood back up. Nobody wrote the next line."',
  'Scratched note: "It did not start in the lab. It started at the blast site. Ask for the wind logs."'
];
const SHELLS_CAP = 24;
// the deputy's backpack: 10 inventory slots and 120 rounds; without it 4 slots and 36 rounds
const slotCap = () => (S.hasBackpack ? 10 : 4);
const slotsUsed = () => S.medkits + S.food + (S.hasShotgun ? 1 : 0);
const WEAPONS = {
  pistol: { name: 'PISTOL', clip: 'ammo', res: 'reserve', clipMax: 12, cool: 0.3, pellets: 1, spread: 0.03, aimSpread: 0.004, body: 30, head: 80, reloadT: 1.2 },
  shotgun: { name: 'SHOTGUN', clip: 'sgClip', res: 'shells', clipMax: 6, cool: 0.9, pellets: 8, spread: 0.09, aimSpread: 0.045, body: 22, head: 60, reloadT: 1.8 },
  knife: { name: 'KNIFE', melee: true, cool: 0.55, range: 2.1, dmg: 50 }
};
const ammoCap = () => (S.hasBackpack ? 120 : 36);
const P = START;
const player = {
  pos: new T.Vector3(START.x, 0, START.z), vy: 0, onGround: true,
  yaw: 0, pitch: 0.28, cool: 0, moving: 0, aiming: false, aimDir: new T.Vector3(0, 0, -1),
  aimPoint: new T.Vector3(), model: null
};
let state = 'title'; // title | cut | transition | play | over | win
let locked = false;
let paused = false;
let dlgActive = false;
let dlgQueue = [];
let dlgOnEnd = null;
let dmgFlash = 0;
let shakeT = 0;
let evacHinted = false;
let stationArrived = false;
let labOpen = false;
let respawnT = 0;
let aimHeld = false;
const queue = new Set();
const keys = {};
const zombies = [];
const pickups = [];
const interactables = [];
const zones = [];

player.model = makeHuman({ shirt: 0x3c4a3d, pants: 0x1d222a, skin: 0xc99c76, hair: 0x2a1d14, coat: false });
player.gunMesh = mk(0.09, 0.12, 0.42, 0x161616, player.model.armR, 0, -0.66, 0.2);
player.gunMesh.visible = false;
player.shotMesh = mk(0.12, 0.14, 0.9, 0x3a2a1a, player.model.armR, 0, -0.66, 0.3);
player.shotMesh.visible = false;
player.knifeMesh = mk(0.05, 0.02, 0.3, 0xc8ced4, player.model.armR, 0, -0.66, 0.2);
player.knifeMesh.visible = false;
world.add(player.model.group);

// ---------------------------------------------------------------- UI helpers
function toast(msg, ms = 3500) {
  const d = document.createElement('div');
  d.className = 'toast';
  d.textContent = msg;
  $('toasts').appendChild(d);
  setTimeout(() => d.remove(), ms);
}
function say(lines, onEnd) {
  dlgQueue = lines.slice();
  dlgOnEnd = onEnd || null;
  dlgActive = true;
  $('dialogue').hidden = false;
  nextLine();
}
function nextLine() {
  if (!dlgQueue.length) {
    dlgActive = false;
    $('dialogue').hidden = true;
    const f = dlgOnEnd;
    dlgOnEnd = null;
    if (f) f();
    return;
  }
  const [name, text] = dlgQueue.shift();
  $('dlg-name').textContent = name;
  $('dlg-text').textContent = text;
}
function fade(on) { $('fade').style.opacity = on ? '1' : '0'; }
function addSurvivor(name) {
  S.survivors++;
  toast(`Survivor joined: ${name}`);
}

const OBJ = {
  church: { x: -60, z: -48 }, sheriff: { x: -24, z: 52 }, water: { x: 110, z: -48 },
  lab: { x: -120, z: -132 }, station: { x: 130, z: -140 }
};
function objective() {
  switch (S.stage) {
    case 0: return { text: "Find shelter: St. Brigid's Church, north-west down Church Lane.", target: OBJ.church };
    case 1: {
      const k = S.hasKey ? '[done]' : '[ ]';
      const f = S.hasFuse ? '[done]' : '[ ]';
      return {
        text: `Get the Halvorsen keycard ${k} (Sheriff's evidence crate, north of Main St) and the generator fuse ${f} (Water Plant, east).`,
        target: S.hasKey ? OBJ.water : OBJ.sheriff
      };
    }
    case 2: return { text: 'Break into the Halvorsen Lab on Route 9 (west) and find out what they did.', target: OBJ.lab };
    default: return { text: 'Get to Station Four at the far end of Route 9 before the signal reaches the county.', target: OBJ.station };
  }
}
function setStageObjective() { /* objective text is refreshed each frame */ }

function updateHUD() {
  $('hp-fill').style.width = clamp(S.hp, 0, 100) + '%';
  $('hunger-fill').style.width = clamp(S.hunger, 0, 100) + '%';
  $('stam-fill').style.width = clamp(S.stamina, 0, 100) + '%';
  const wp = WEAPONS[S.weapon];
  $('wpn-name').textContent = wp ? wp.name : 'NO WEAPON';
  const gun = wp && !wp.melee;
  $('ammo-clip').textContent = gun ? S[wp.clip] : '--';
  $('ammo-res').textContent = gun ? S[wp.res] : '--';
  $('ammo').style.opacity = wp ? '1' : '0.4';
  $('inv-slots').textContent = `${slotsUsed()}/${slotCap()}`;
  $('inv-gun').textContent = wp ? wp.name : 'NONE';
  $('inv-bag').textContent = S.hasBackpack ? 'YES' : 'NO';
  $('inv-med').textContent = S.medkits;
  $('inv-food').textContent = S.food;
  $('inv-key').textContent = S.hasKey ? 'YES' : 'NO';
  $('inv-fuse').textContent = S.hasFuse ? 'YES' : 'NO';
  $('inv-clues').textContent = `${S.clues}/${CLUES.length}`;
  $('infect-tag').hidden = !S.infected;
  $('boost-tag').hidden = S.busterT <= 0;
  $('boost-tag').textContent = `ENERGY BUSTER ${Math.ceil(S.busterT)}s`;
  $('surv-n').textContent = S.survivors;
  const o = objective();
  const d = Math.round(Math.hypot(o.target.x - player.pos.x, o.target.z - player.pos.z));
  $('objective-text').textContent = `${o.text} (${d} m)`;
  $('dialogue').hidden = !dlgActive;
  $('hud').classList.toggle('reloading', S.reloading > 0);
  $('fx-damage').style.opacity = clamp(dmgFlash + (S.hp < 35 ? 0.2 : 0), 0, 0.9);
  drawMinimap();
}

// ---------------------------------------------------------------- interactions
// energy buster: blue battery cell with dark metal caps and a blue glow (GDD page 14 reference)
let busterTex = null;
function busterHaloTex() {
  if (busterTex) return busterTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.35)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  busterTex = new T.CanvasTexture(c);
  return busterTex;
}
function buildBusterVisual(g) {
  g.rotation.z = 0.35;
  g.add(new T.Mesh(new T.CylinderGeometry(0.11, 0.11, 0.3, 14), M(0x2f7bff, { emissive: 0x1a5cff, emissiveIntensity: 1.6, transparent: true, opacity: 0.9 })));
  for (const y of [0.2, -0.2]) {
    const cap = new T.Mesh(new T.CylinderGeometry(0.14, 0.14, 0.08, 14), M(0x2a2e33, { metalness: 0.6 }));
    cap.position.y = y;
    g.add(cap);
  }
  const halo = new T.Sprite(new T.SpriteMaterial({ map: busterHaloTex(), color: 0x3c8cff, transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
  halo.scale.set(1.3, 1.3, 1);
  g.add(halo);
}
function interact(x, z, label, use, opts = {}) {
  const it = { x, z, label, use, range: opts.range || 2.2, done: false, cond: opts.cond || null, priority: !!opts.priority };
  interactables.push(it);
  return it;
}
function pickupVisual(x, z, type, y = 0.5) {
  const g = new T.Group();
  g.position.set(x, y, z);
  world.add(g);
  if (type === 'med') {
    mk(0.42, 0.26, 0.26, 0xf2f2f2, g, 0, 0, 0);
    mk(0.08, 0.2, 0.27, 0xc0201a, g, 0, 0, 0);
    mk(0.2, 0.08, 0.27, 0xc0201a, g, 0, 0, 0);
  } else if (type === 'food') {
    g.add(new T.Mesh(new T.CylinderGeometry(0.16, 0.16, 0.32, 8), M(0x3aa35a, { emissive: 0x0c3a18, emissiveIntensity: 0.6 })));
  } else if (type === 'bag') {
    mk(0.5, 0.6, 0.3, 0x3c5a2c, g, 0, 0, 0, { emissive: 0x3c5a2c, emissiveIntensity: 0.5 });
    mk(0.3, 0.14, 0.06, 0x7a8a5a, g, 0, 0.15, 0.18);
  } else if (type === 'buster') {
    buildBusterVisual(g);
  } else if (type === 'note') {
    mk(0.36, 0.02, 0.44, 0xe8e0c8, g, 0, 0, 0, { emissive: 0xe8e0c8, emissiveIntensity: 0.3 });
  } else if (type === 'knife') {
    mk(0.06, 0.03, 0.36, 0xc8ced4, g, 0, 0, 0, { emissive: 0xc8ced4, emissiveIntensity: 0.4 });
    mk(0.08, 0.05, 0.12, 0x2a2a2a, g, 0, 0, -0.22);
  } else if (type === 'gun') {
    mk(0.5, 0.14, 0.2, 0x9aa3ad, g, 0, 0, 0, { emissive: 0x9aa3ad, emissiveIntensity: 0.4 });
    mk(0.14, 0.26, 0.14, 0x2a2a2a, g, 0.12, -0.18, 0);
  } else {
    const col = { ammo: 0xd9b84a, shells: 0xb8323a, key: 0x3b7bd8, fuse: 0xe07a2a }[type];
    mk(0.4, 0.2, 0.3, col, g, 0, 0, 0, { emissive: col, emissiveIntensity: 0.6 });
  }
  pickups.push({ g, base: y, type, seen: false });
  return g;
}
// onGet may return false to leave the pickup on the ground (e.g. bag is full)
function addPickup(x, z, type, label, onGet, y = 0.5) {
  const g = pickupVisual(x, z, type, y);
  const it = interact(x, z, () => label, () => {
    if (onGet() === false) return;
    it.done = true;
    g.visible = false;
    pickSnd();
  }, { range: 2 });
  pickups[pickups.length - 1].it = it;
  return it;
}
// the interaction E would trigger: door and exit prompts first, then the nearest in range
function pickInteract() {
  let best = null, bd = Infinity;
  for (const it of interactables) {
    if (it.done || (it.cond && !it.cond())) continue;
    const d = Math.hypot(it.x - player.pos.x, it.z - player.pos.z);
    if (d >= it.range) continue;
    const score = it.priority ? d - 100 : d;
    if (score < bd) { bd = score; best = it; }
  }
  return best;
}
function useNearest() {
  const best = pickInteract();
  if (best) best.use();
}
function nearestLabel() {
  return pickInteract();
}

function setupInteractions() {
  // story items
  addPickup(-24, 52.5, 'key', 'Take Halvorsen keycard', () => {
    S.hasKey = true; toast('Picked up: Halvorsen keycard');
    if (S.stage === 1 && S.hasFuse) S.stage = 2;
  }, 1.3);
  wall(-24, 52.5, 1.4, 1.2, 1, 0x4a3520);
  addPickup(110, -44, 'fuse', 'Take generator fuse', () => {
    S.hasFuse = true; toast('Picked up: generator fuse');
    if (S.stage === 1 && S.hasKey) S.stage = 2;
  });
  // Ray at the gas station
  interact(56, 50, () => 'Talk to Ray Dunn', () => {
    it.done = true;
    say([
      ['Ray Dunn', "Hey! Over here, behind the pumps! Those things came up out of the storm drain. You're Damon, right?"],
      ['Damon Cross', "Let's get you out of here. Take this medkit."],
      ['Ray Dunn', "Truck's out of gas. I'll follow you to the church. Go, go!"]
    ], () => { S.medkits++; S.reserve += 12; addSurvivor('Ray Dunn'); });
  });
  const it = interactables[interactables.length - 1];
  // lab door
  const doorIt = interact(-120, -130, () => {
    if (labOpen) return 'Lab door (open)';
    return S.hasKey && S.hasFuse ? 'Use keycard on lab door' : 'Sealed. Needs keycard and power (fuse)';
  }, () => {
    if (labOpen) return;
    if (S.hasKey && S.hasFuse) {
      labOpen = true;
      const idx = solids.indexOf(labDoor);
      if (idx >= 0) solids.splice(idx, 1);
      labDoor.mesh.visible = false;
      tone(200, 400, 0.3, 0.2, 'square');
      toast('Lab door unlocked');
    } else {
      toast('The keypad is dead. Keycard and power fuse needed.');
    }
  }, { range: 3 });
  void it; void doorIt;
  // the first weapon and the first backpack both come from the crash site
  addPickup(4, 44.5, 'gun', "Take Officer Hale's pistol", () => {
    S.hasGun = true;
    S.ammo = 12;
    S.reserve = 24;
    switchWeapon('pistol');
    toast('Left click to shoot, hold right click to aim.');
  }, 0.4);
  // random ammo, shells, medkits and food
  for (let i = 0; i < 4; i++) { const p = freeSpot(true, 15); if (p) addPickup(p.x, p.z, 'shells', 'Take shotgun shells', () => addShells(6)); }
  for (let i = 0; i < 6; i++) { const p = freeSpot(true, 15); if (p) addPickup(p.x, p.z, 'ammo', 'Take ammo', () => addAmmo(12)); }
  for (let i = 0; i < 4; i++) { const p = freeSpot(true, 15); if (p) addPickup(p.x, p.z, 'med', 'Take medkit', () => { if (!bagRoom()) return false; S.medkits++; toast('Medkit acquired'); }); }
  for (let i = 0; i < 5; i++) { const p = freeSpot(true, 15); if (p) addPickup(p.x, p.z, 'food', 'Take canned food', () => { if (!bagRoom()) return false; S.food++; toast('Canned food acquired'); }); }

  // the knife: short-range melee weapon
  addPickup(-3, 46, 'knife', 'Take the knife', () => {
    S.hasKnife = true;
    switchWeapon('knife');
    toast('Knife found. Press 3 to equip. Left click to stab.');
  }, 0.4);
  // clue notes: how the infection spread
  for (let i = 0; i < CLUES.length; i++) {
    const p = freeSpot(true, 30);
    if (p) addPickup(p.x, p.z, 'note', 'Read clue', () => {
      S.clues++;
      toast(`Clue ${S.clues}/${CLUES.length}: ${CLUES[i]}`, 9000);
    }, 0.3);
  }
  // energy busters: stamina refill and speed for 12 seconds
  for (let i = 0; i < 2; i++) {
    const p = freeSpot(true, 15);
    if (p) addPickup(p.x, p.z, 'buster', 'Take energy buster', () => {
      S.busterT = 12;
      S.stamina = 100;
      toast('Energy buster: stamina full, faster for 12 seconds.');
    });
  }
  // zones
  // trigger just outside the church's south door (the wall itself is solid)
  // the church door: Damon forces it and the scene plays out inside
  const churchDoorIt = interact(-60, -49.5, () => 'Force the church door open', () => {
    if (churchOpened) return;
    churchOpened = true;
    churchDoorIt.done = true;
    const idx = solids.indexOf(churchDoorSolid);
    if (idx >= 0) solids.splice(idx, 1);
    churchDoorSolid.mesh.visible = false;
    tone(120, 60, 0.4, 0.5, 'square');
    noise(0.3, 0.6, 1200);
    startChurchCut();
  }, { range: 3 });
  zones.push({ x: -120, z: -122, r: 4, once: true, fn: labScene });
  zones.push({ x: OBJ.station.x, z: OBJ.station.z, r: 6, once: false, fn: evacZone });
  zones.push({ x: BLAST.x, z: BLAST.z, r: BLAST.r, once: false, fn: blastZone });
}

function labScene() {
  if (S.stage !== 2 || !labOpen) return false;
  S.stage = 3;
  for (const [x, z] of [[-114, -112], [-126, -112], [-114, -128], [-126, -126], [-132, -120], [-108, -120]]) {
    spawnZombie(x, z, true);
  }
  say([
    ['Dr. Anna Kwon', "Don't shoot! ...Oh. You're not one of them. I'm Dr. Anna Kwon. I was Halvorsen's lead on Project NOCTURNE."],
    ['Damon Cross', 'The radio in the church. What did you people do?'],
    ['Dr. Anna Kwon', "We were trying to make sleep a weapon. Pulse the brainstem, keep people calm under stress. The frequency woke the dead instead. It's broadcasting from the Route 9 relay tower, and it'll cover the county by dawn."],
    ['Dr. Anna Kwon', "Station Four is at the far end of Route 9, past the radio tower. Get there before the signal does. I'll hold the lab. Go, Damon. Don't stop."]
  ], () => addSurvivor('Dr. Anna Kwon'));
  return true;
}
// the deputy's backpack, dropped where the cop zombie fell
function dropCopBag(z) {
  addPickup(z.g.position.x, z.g.position.z, 'bag', `Take the deputy's backpack`, () => {
    S.hasBackpack = true;
    S.hasShotgun = true;
    S.sgClip = 6;
    S.shells = 12;
    toast('Deputy backpack found: 10 slots, a shotgun and 12 shells.');
    switchWeapon('shotgun');
  }, 0.4);
}
function evacZone() {
  if (S.stage < 3) {
    if (!evacHinted) {
      evacHinted = true;
      toast('Station Four is still dark. Dr. Kwon said to find her first.');
    }
    return false;
  }
  if (stationArrived) return false;
  stationArrived = true;
  // GDD Phase Two twist: the enemies belong to another experiment, learned on arrival
  say([
    ['Damon Cross', 'Station Four. The lights are on. Someone is still running this place.'],
    ['Recorded Voice', 'Phase One was containment. If you are hearing this, the blast was never the end of the test.'],
    ['Recorded Voice', 'The masked ones were not an accident. They are the second group, the control. Phase Two is already in the county.'],
    ['Damon Cross', 'They were testing all of us. The whole town.'],
    ['Recorded Voice', 'Phase Two begins at dawn.']
  ], () => win());
  return true;
}

// ---------------------------------------------------------------- zombies
// zombie kinds: walker (shambler), crawler (fast, low, 40 hp), cop (walker carrying the deputy's backpack)
function makeZombie(kind) {
  if (kind === 'insane') {
    // masked, cleaver-wielding human (GDD: insane people)
    const i = makeHuman({ zombie: true, skin: 0xb9a48a, shirt: 0x2a2a2e, pants: 0x1a1a1e, hair: 0x101010 });
    mk(0.3, 0.36, 0.04, 0xe6e2d6, i.head, 0, 0, 0.17);      // pale mask
    mk(0.05, 0.3, 0.16, 0xc3c9d0, i.armR, 0, -0.92, 0.12);  // cleaver
    i.kind = kind;
    return i;
  }
  if (kind === 'crawler') {
    const c = makeHuman({ zombie: true, skin: 0x7d8f5e, shirt: 0x3a2e28, pants: 0x1b1f25, hair: 0x101010 });
    c.body.rotation.x = 1.2;            // hunched forward, running low
    c.group.scale.set(1.15, 0.9, 1.15);
    c.kind = kind;
    return c;
  }
  const cop = kind === 'cop';
  const h = makeHuman(cop
    ? { zombie: true, skin: 0x6d8a57, shirt: 0x1d2a44, pants: 0x1b1f28, hair: 0x15110d }
    : { zombie: true, skin: 0x6d8a57, shirt: 0x4a3a2c, pants: 0x222a33, hair: 0x15110d });
  if (cop) {
    mk(0.38, 0.1, 0.38, 0x111418, h.head, 0, 0.27, 0.02);            // police cap
    mk(0.1, 0.1, 0.02, 0xd9b84a, h.body, 0.14, 1.36, 0.16);          // badge
    h.pack = mk(0.5, 0.62, 0.26, 0x3c5a2c, h.body, 0, 1.22, -0.24);  // backpack
  }
  h.kind = kind;
  return h;
}
function spawnZombie(x, z, aggro = false, kind = 'walker') {
  const h = makeZombie(kind);
  h.group.position.set(x, 0, z);
  world.add(h.group);
  const crawl = kind === 'crawler', insane = kind === 'insane';
  zombies.push({
    ...h, g: h.group, hp: crawl ? 40 : insane ? 90 : 60, aggro, cool: rnd(0, 0.8), stagger: 0, dead: false, deadT: 0, gone: false,
    speed: crawl ? rnd(1.8, 2.3) : insane ? rnd(2.3, 2.7) : rnd(1.1, 1.7), dmg: crawl ? 8 : insane ? 14 : 6, wanderT: rnd(0, 3), wdir: rnd(0, 6.28),
    loot: kind === 'cop',
    // crawlers only crawl out of cover (pews, furniture): crawl briefly, stand up, then walk like every other zombie
    phase: crawl ? 'crawl' : 'walk', crawlT: rnd(1.8, 2.6), riseT: 0, walkSpeed: rnd(1.1, 1.7)
  });
  return zombies[zombies.length - 1];
}
function hurtPlayer(dmg) {
  if (!S.alive) return;
  S.hp -= dmg;
  dmgFlash = 1;
  shakeT = 0.25;
  hurtSnd();
  if (S.hp <= 0) die();
}
function updateZombies(dt) {
  for (const z of zombies) {
    if (z.gone) continue;
    if (z.dead) {
      z.deadT += dt;
      const k = Math.min(1, z.deadT * 3);
      z.g.rotation.x = k * PI / 2;
      z.g.position.y = -k * 0.35;
      if (z.deadT > 12) { world.remove(z.g); z.gone = true; }
      continue;
    }
    z.stagger = Math.max(0, z.stagger - dt);
    z.cool -= dt;
    const pos = z.g.position;
    const dx = player.pos.x - pos.x, dz = player.pos.z - pos.z;
    const d = Math.hypot(dx, dz);
    if (!z.aggro && d < (z.kind === 'insane' ? 26 : 17)) z.aggro = true;
    if (z.aggro && d > 55) z.aggro = false;
    let amt = 0, reach = false;
    if (dlgActive || !S.alive) {
      animateHuman(z, 0, dt, 'walk');
      continue;
    }
    if (z.phase === 'crawl' && z.aggro) {
      z.crawlT -= dt;
      if (z.crawlT <= 0) { z.phase = 'rise'; z.riseT = 0; }
    }
    if (z.phase === 'rise') {
      // standing up: stays put, can't attack, then becomes a normal walker for good
      z.riseT += dt;
      const k = Math.min(1, z.riseT / 1.2), e = k * k * (3 - 2 * k);
      z.body.rotation.x = 1.2 * (1 - e);
      z.g.scale.set(lerp(1.15, 1, e), lerp(0.9, 1, e), lerp(1.15, 1, e));
      z.g.rotation.y = angleLerp(z.g.rotation.y, Math.atan2(dx, dz), 6 * dt);
      animateHuman(z, 0, dt, 'walk');
      if (k >= 1) {
        z.phase = 'walk';
        z.kind = 'walker';
        z.speed = z.walkSpeed;
        z.dmg = 6;
        z.body.rotation.x = 0;
        z.g.scale.set(1, 1, 1);
      }
      continue;
    }
    if (z.aggro) {
      if (d > 1.05) {
        const sp = z.speed * (z.stagger > 0 ? 0.3 : 1);
        pos.x += (dx / d) * sp * dt;
        pos.z += (dz / d) * sp * dt;
        amt = 0.8;
        z.g.rotation.y = angleLerp(z.g.rotation.y, Math.atan2(dx, dz), 8 * dt);
        reach = true;
      } else {
        reach = true;
        z.g.rotation.y = angleLerp(z.g.rotation.y, Math.atan2(dx, dz), 10 * dt);
        if (z.cool <= 0) {
          z.cool = 1.2;
          hurtPlayer(z.dmg);
        }
      }
      if (d < 25 && Math.random() < dt * 0.08) groan();
    } else if (z.phase !== 'crawl') {
      z.wanderT -= dt;
      if (z.wanderT <= 0) { z.wdir = rnd(0, 6.28); z.wanderT = rnd(2, 5); }
      pos.x += Math.sin(z.wdir) * 0.5 * dt;
      pos.z += Math.cos(z.wdir) * 0.5 * dt;
      amt = 0.3;
      z.g.rotation.y = angleLerp(z.g.rotation.y, z.wdir, 4 * dt);
    }
    resolve(pos, 0.35);
    animateHuman(z, amt, dt, reach ? 'reach' : 'walk');
  }
  for (let i = zombies.length - 1; i >= 0; i--) if (zombies[i].gone) zombies.splice(i, 1);
}
function aliveZombies() { return zombies.filter((z) => !z.dead && !z.gone).length; }

// ---------------------------------------------------------------- shooting
function raySphere(o, d, c, r) {
  const lx = c.x - o.x, ly = c.y - o.y, lz = c.z - o.z;
  const tca = lx * d.x + ly * d.y + lz * d.z;
  if (tca < 0) return null;
  const d2 = lx * lx + ly * ly + lz * lz - tca * tca;
  if (d2 > r * r) return null;
  return tca - Math.sqrt(r * r - d2);
}
function raySlab(o, d, s) {
  let tmin = -Infinity, tmax = Infinity;
  const axes = [[o.x, d.x, s.x0, s.x1], [o.z, d.z, s.z0, s.z1]];
  for (const [oo, dd, lo, hi] of axes) {
    if (Math.abs(dd) < 1e-9) {
      if (oo < lo || oo > hi) return null;
    } else {
      const t1 = (lo - oo) / dd, t2 = (hi - oo) / dd;
      tmin = Math.max(tmin, Math.min(t1, t2));
      tmax = Math.min(tmax, Math.max(t1, t2));
    }
  }
  if (tmax >= tmin && tmax > 0) return tmin > 0 ? tmin : null;
  return null;
}
const tmpC = new T.Vector3();
// one ray: walls block it, otherwise the nearest zombie takes damage (head shots use the head sphere)
function shootRay(o, dir, bodyDmg, headDmg) {
  let wallT = 90;
  for (const s of solids) {
    const t = raySlab(o, dir, s);
    if (t !== null && t < wallT) wallT = t;
  }
  let best = null, bestT = wallT;
  for (const z of zombies) {
    if (z.dead || z.gone) continue;
    const base = z.g.position;
    tmpC.set(base.x, 1.72, base.z);
    const th = raySphere(o, dir, tmpC, 0.28);
    if (th !== null && th < bestT) { best = { z, head: true }; bestT = th; }
    tmpC.set(base.x, 1.0, base.z);
    const tb = raySphere(o, dir, tmpC, 0.55);
    if (tb !== null && tb < bestT) { best = { z, head: false }; bestT = tb; }
  }
  if (!best) return;
  const z = best.z;
  z.hp -= best.head ? headDmg : bodyDmg;
  z.stagger = 0.2;
  z.aggro = true;
  burst(o.x + dir.x * bestT, o.y + dir.y * bestT, o.z + dir.z * bestT, 0x7a0a08, 8, 2.5);
  if (z.hp <= 0 && !z.dead) {
    z.dead = true;
    z.deadT = 0;
    S.kills++;
    if (best.head) toast('Headshot!');
    if (z.loot) dropCopBag(z);
  }
}
function fire() {
  if (state !== 'play' || paused || dlgActive || !S.alive || player.cool > 0 || S.reloading > 0) return;
  const w = WEAPONS[S.weapon];
  if (!w) {
    player.cool = 0.5;
    toast('You have no weapon. Find one.');
    return;
  }
  if (w.melee) { meleeSwing(w); return; }
  if (S[w.clip] <= 0) {
    player.cool = 0.4;
    tone(900, 800, 0.05, 0.05, 'square');
    toast('Click. Empty. Press R to reload.');
    return;
  }
  S[w.clip]--;
  player.cool = w.cool;
  if (w.pellets > 1) noise(0.4, 1.0, 2200);
  else gunshot();
  muzzle.intensity = 6;
  muzzle.position.copy(camera.position).addScaledVector(player.aimDir, 0.8);
  shakeT = w.pellets > 1 ? 0.25 : 0.12;
  // gunfire draws zombies in
  for (const z of zombies) {
    if (!z.dead && Math.hypot(z.g.position.x - player.pos.x, z.g.position.z - player.pos.z) < 40) z.aggro = true;
  }
  const o = camera.position.clone();
  const spread = player.aiming ? w.aimSpread : w.spread;
  for (let i = 0; i < w.pellets; i++) {
    const dir = player.aimDir.clone().add(new T.Vector3(rnd(-spread, spread), rnd(-spread, spread), rnd(-spread, spread))).normalize();
    shootRay(o, dir, w.body, w.head);
  }
}
// knife: hits the nearest zombie in a short arc in front of Damon
function meleeSwing(w) {
  player.cool = w.cool;
  noise(0.15, 0.4, 2600);
  shakeT = 0.06;
  const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
  let best = null, bd = Infinity;
  for (const z of zombies) {
    if (z.dead || z.gone) continue;
    const dx = z.g.position.x - player.pos.x, dz = z.g.position.z - player.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > w.range || d < 1e-3) continue;
    if ((dx * fx + dz * fz) / d < 0.5) continue; // outside the ~60 degree arc
    if (d < bd) { bd = d; best = z; }
  }
  if (!best) return;
  best.hp -= w.dmg;
  best.stagger = 0.4;
  best.aggro = true;
  burst(best.g.position.x, 1.2, best.g.position.z, 0x7a0a08, 10, 2.5);
  if (best.hp <= 0) {
    best.dead = true;
    best.deadT = 0;
    S.kills++;
    if (best.loot) dropCopBag(best);
  }
}
function reload() {
  const w = WEAPONS[S.weapon];
  if (w && w.melee) return;
  if (!w || S.reloading > 0 || S[w.clip] >= w.clipMax || S[w.res] <= 0) return;
  S.reloading = w.reloadT;
  tone(400, 700, 0.15, 0.1, 'square');
}
function switchWeapon(name) {
  if (name === 'pistol' && !S.hasGun) { toast('You have no pistol yet.'); return; }
  if (name === 'shotgun' && !S.hasShotgun) { toast('You have no shotgun yet.'); return; }
  if (name === 'knife' && !S.hasKnife) { toast('You have no knife yet.'); return; }
  if (S.weapon !== name) S.reloading = 0;
  S.weapon = name;
  player.gunMesh.visible = name === 'pistol';
  player.shotMesh.visible = name === 'shotgun';
  player.knifeMesh.visible = name === 'knife';
  toast(`Equipped: ${WEAPONS[name].name}`);
}

// ---------------------------------------------------------------- player movement + camera
function updatePlayer(dt) {
  const fwdIn = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
  const strIn = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  const yaw = player.yaw;
  const f = { x: -Math.sin(yaw), z: -Math.cos(yaw) };
  const r = { x: Math.cos(yaw), z: -Math.sin(yaw) };
  let mx = f.x * fwdIn + r.x * strIn;
  let mz = f.z * fwdIn + r.z * strIn;
  const len = Math.hypot(mx, mz);
  const moving = len > 0.01;
  if (moving) { mx /= len; mz /= len; }
  player.aiming = aimHeld;
  // exhaustion latch: once stamina runs out, no sprinting until it has recovered (stops the sprint/walk flicker)
  if (S.stamina <= 1) player.exhausted = true;
  else if (player.exhausted && S.stamina >= 25) player.exhausted = false;
  const sprinting = moving && keys.ShiftLeft && !player.aiming && !player.exhausted && S.stamina > 1;
  const boost = S.busterT > 0;
  const speed = player.aiming ? 1.3 : sprinting ? (boost ? 8.4 : 6.2) : (boost ? 4.2 : 3.1);
  if (moving) {
    player.pos.x += mx * speed * dt;
    player.pos.z += mz * speed * dt;
  }
  if (sprinting) { if (!boost) S.stamina -= 13 * dt; }
  else S.stamina += (player.aiming ? 16 : player.exhausted ? 18 : 24) * dt;
  S.stamina = clamp(S.stamina, 0, 100);

  // jump / gravity
  player.vy -= 22 * dt;
  player.pos.y += player.vy * dt;
  if (player.pos.y <= 0) { player.pos.y = 0; player.vy = 0; player.onGround = true; }

  resolve(player.pos, 0.38);
  player.pos.x = clamp(player.pos.x, -185, 180);
  player.pos.z = clamp(player.pos.z, -180, 180);

  // model facing
  let target = player.model.group.rotation.y;
  if (player.aiming) target = yaw + PI;
  else if (moving) target = Math.atan2(mx, mz);
  player.model.group.rotation.y = angleLerp(player.model.group.rotation.y, target, 12 * dt);
  player.model.group.position.copy(player.pos);

  player.moving = lerp(player.moving, moving ? (sprinting ? 1 : 0.7) : 0, 10 * dt);
  animateHuman(player.model, player.moving, dt, player.aiming ? 'aim' : 'walk');
}
function updateCamera(dt) {
  const yaw = player.yaw;
  const dist = player.aiming ? 2.1 : 3.7;
  const sh = player.aiming ? 0.7 : 0.45;
  const back = { x: Math.sin(yaw), z: Math.cos(yaw) };
  const right = { x: Math.cos(yaw), z: -Math.sin(yaw) };
  const p = player.pitch;
  const tx = player.pos.x + right.x * sh;
  const ty = player.pos.y + 1.5;
  const tz = player.pos.z + right.z * sh;
  // offset from the look target to the ideal camera spot
  const ox = back.x * dist * Math.cos(p), oy = dist * Math.sin(p), oz = back.z * dist * Math.cos(p);
  // pull the camera in when a tall wall is between Damon and the camera (raySlab returns a fraction of the offset)
  let f = 1;
  for (const s of solids) {
    if (!s.tall) continue;
    const t = raySlab({ x: tx, z: tz }, { x: ox, z: oz }, s);
    if (t !== null && t < f) f = t;
  }
  if (f < 1) f = Math.max(0.12, f - 0.04);
  let cx = tx + ox * f, cy = ty + oy * f, cz = tz + oz * f;
  if (indoorB) cy = Math.min(cy, indoorCeil - 0.2);
  camera.position.set(cx, cy, cz);
  if (shakeT > 0) {
    shakeT = Math.max(0, shakeT - dt);
    camera.position.x += rnd(-1, 1) * 0.08;
    camera.position.y += rnd(-1, 1) * 0.06;
  }
  const dir = new T.Vector3(tx - cx, ty - cy, tz - cz).normalize();
  player.aimDir.copy(dir);
  player.aimPoint.set(tx, ty, tz).addScaledVector(dir, 25);
  camera.lookAt(tx + dir.x * 40, ty + dir.y * 40, tz + dir.z * 40);
  flashlight.position.copy(camera.position);
  flashlight.target.position.copy(player.aimPoint);
}

// ---------------------------------------------------------------- game loop logic
function updateGame(dt) {
  if (!S.alive) return;
  player.cool -= dt;
  if (S.reloading > 0) {
    S.reloading -= dt;
    const wp = WEAPONS[S.weapon];
    if (S.reloading <= 0 && wp) {
      const take = Math.min(wp.clipMax - S[wp.clip], S[wp.res]);
      S[wp.clip] += take;
      S[wp.res] -= take;
    }
  }

  if (queue.has('KeyE')) {
    if (dlgActive) nextLine();
    else useNearest();
  }
  if (queue.has('KeyQ') && !dlgActive) {
    if (S.medkits > 0 && (S.hp < 100 || S.infected)) {
      S.medkits--;
      S.hp = Math.min(100, S.hp + 50);
      if (S.infected) { S.infected = false; toast('Medkit used: infection cured, +50 health'); }
      else toast('Used medkit: +50 health');
    } else if (S.hp >= 100) toast('Health is already full.');
    else toast('No medkits.');
  }
  if (queue.has('KeyF') && !dlgActive) {
    if (S.food > 0 && S.hunger < 100) {
      S.food--;
      S.hunger = Math.min(100, S.hunger + 35);
      S.hp = Math.min(100, S.hp + 5);
      toast('Ate canned food: +35 hunger');
    } else if (S.food <= 0) toast('No food.');
  }
  if (queue.has('KeyR') && !dlgActive) reload();
  if (queue.has('Space') && !dlgActive && player.onGround) {
    player.vy = 7.2;
    player.onGround = false;
  }
  if (queue.has('fire')) fire();
  queue.clear();

  updateDoors(dt);
  if (!dlgActive) {
    updatePlayer(dt);
    updateIndoor();
  } else {
    animateHuman(player.model, 0, dt, 'walk');
  }
  updateCamera(dt);

  // hunger and starvation
  S.hunger = Math.max(0, S.hunger - 0.22 * dt);
  if (S.hunger <= 0) hurtPlayer(1.5 * dt);
  S.busterT = Math.max(0, S.busterT - dt);
  if (S.infected && S.alive) { S.hp = Math.max(0, S.hp - 1.5 * dt); if (S.hp <= 0) die(); }
  dmgFlash = Math.max(0, dmgFlash - dt * 1.5);

  if (!dlgActive) {
    updateZombies(dt);
    // respawn pressure
    respawnT -= dt;
    if (respawnT <= 0) {
      respawnT = 20;
      if (aliveZombies() < 24) {
        for (let i = 0; i < 10; i++) {
          const a = rnd(0, 2 * PI), R = rnd(40, 70);
          const x = player.pos.x + Math.cos(a) * R, z = player.pos.z + Math.sin(a) * R;
          if (Math.abs(x) < 185 && Math.abs(z) < 180 && !blocked(x, z, 1.2) && !inLab(x, z) && !inChurch(x, z) && !inBuilding(x, z, 1)) {
            const r = Math.random();
            spawnZombie(x, z, false, r < 0.15 ? 'insane' : 'walker');
            break;
          }
        }
      }
    }
  }

  // zones (story triggers): fn returns true when it actually fired
  if (!dlgActive) {
    for (const zn of zones) {
      if (zn.done) continue;
      if (Math.hypot(zn.x - player.pos.x, zn.z - player.pos.z) < zn.r) {
        const fired = zn.fn();
        if (fired && zn.once) zn.done = true;
        if (dlgActive) break;
      }
    }
  }

  // nearest interaction prompt
  const near = nearestLabel();
  const prompt = $('prompt');
  if (near && !dlgActive) {
    prompt.textContent = `[E] ${near.label()}`;
    prompt.hidden = false;
  } else {
    prompt.hidden = true;
  }
}

function die() {
  if (!S.alive) return;
  S.alive = false;
  state = 'over';
  $('hud').hidden = true;
  $('over').hidden = false;
  if (document.pointerLockElement) document.exitPointerLock();
}
function win() {
  if (state !== 'play') return;
  state = 'win';
  $('hud').hidden = true;
  $('win-kills').textContent = S.kills;
  $('win-surv').textContent = S.survivors;
  $('win').hidden = false;
  if (document.pointerLockElement) document.exitPointerLock();
}

// ---------------------------------------------------------------- cutscene flow
function startCut() {
  state = 'cut';
  world.visible = false;
  cut.visible = true;
  $('cut-ui').hidden = false;
  cutT = 0;
  buildCutEvents();
  fade(false);
}
function endCut() {
  if (state !== 'cut') return;
  state = 'transition';
  clearSub();
  fade(true);
  setTimeout(() => {
    $('cut-ui').hidden = true;
    $('title-card').classList.remove('show');
    cut.visible = false;
    startGameplay();
    setTimeout(() => fade(false), 120);
  }, 900);
}
function startGameplay() {
  state = 'play';
  world.visible = true;
  $('hud').hidden = false;
  player.pos.set(START.x, 0, START.z);
  player.yaw = 0;
  player.pitch = 0.28;
  toast('Blackridge, 2003. Find shelter.');
  refreshPause();
}

// ---------------------------------------------------------------- backpack, bag screen, world map
let uiMode = null; // null | 'map' | 'bag'

function refreshPause() {
  if (state !== 'play') return;
  paused = !locked || !!uiMode;
  $('pause').hidden = locked || !!uiMode;
}
function openUI(mode) {
  uiMode = mode;
  $('worldmap').hidden = mode !== 'map';
  $('bag').hidden = mode !== 'bag';
  if (mode === 'bag') renderBag();
  if (mode === 'map') renderFullMap();
  if (document.pointerLockElement) document.exitPointerLock();
  refreshPause();
}
function closeUI() {
  if (!uiMode) return;
  uiMode = null;
  $('worldmap').hidden = true;
  $('bag').hidden = true;
  refreshPause();
}
function toggleUI(mode) {
  if (uiMode === mode) closeUI();
  else openUI(mode);
}
$('worldmap').addEventListener('click', closeUI);
$('bag').addEventListener('click', closeUI);

function addAmmo(n) {
  const room = ammoCap() - S.reserve;
  if (room <= 0) { toast('Ammo pouch is full.'); return false; }
  const add = Math.min(n, room);
  S.reserve += add;
  toast(`+${add} ammo`);
}
function addShells(n) {
  const room = SHELLS_CAP - S.shells;
  if (room <= 0) { toast('Shell pouch is full.'); return false; }
  const add = Math.min(n, room);
  S.shells += add;
  toast(`+${add} shotgun shells`);
}
function bagRoom() {
  if (slotsUsed() < slotCap()) return true;
  toast('Your bag is full. Use or eat something, or find a backpack.');
  return false;
}

function renderBag() {
  const cap = slotCap(), used = slotsUsed();
  let slots = '';
  for (let i = 0; i < cap; i++) slots += `<div class="slot${i < used ? ' on' : ''}"></div>`;
  $('bag-slots').innerHTML = slots;
  const row = (a, b) => `<div class="bag-row"><span>${a}</span><span>${b}</span></div>`;
  $('bag-list').innerHTML =
    row('Backpack', S.hasBackpack ? 'Equipped (10 slots, 120 rounds)' : 'Not found (4 slots, 36 rounds)') +
    row('Shotgun', S.hasShotgun ? `${S.sgClip} in clip / ${S.shells} shells` : 'None') +
    row(`Medkit x${S.medkits}`, '[Q] heals 50') +
    row(`Canned food x${S.food}`, '[F] +35 hunger') +
    row('Pistol', S.hasGun ? `${S.ammo} in clip / ${S.reserve} reserve` : 'None') +
    row('Halvorsen keycard', S.hasKey ? 'Yes' : 'No') +
    row('Generator fuse', S.hasFuse ? 'Yes' : 'No') +
    row('Survivors with you', S.survivors);
}

// ---- world map data
const WORLD_HALF = 190;
// base layer: 2 canvas pixels per world unit, drawn once
const baseCanvas = document.createElement('canvas');
baseCanvas.width = baseCanvas.height = WORLD_HALF * 4;
function baseX(x) { return (x + WORLD_HALF) * 2; }
function baseZ(z) { return (z + WORLD_HALF) * 2; }
function rectWorld(g, x0, x1, z0, z1, color) {
  g.fillStyle = color;
  g.fillRect(baseX(x0), baseZ(z0), (x1 - x0) * 2, (z1 - z0) * 2);
}
function drawBase() {
  const g = baseCanvas.getContext('2d');
  rectWorld(g, -WORLD_HALF, WORLD_HALF, -WORLD_HALF, WORLD_HALF, '#17231a');
  for (const b of buildings) rectWorld(g, b.x0, b.x1, b.z0, b.z1, '#2e271e'); // building floors
  // roads
  rectWorld(g, -WORLD_HALF, WORLD_HALF, 33, 47, '#2a2d30');   // Main Street
  rectWorld(g, -66, -54, -52, 40, '#2a2d30');                 // Church Lane
  rectWorld(g, 94, 106, -52, 40, '#2a2d30');                  // Water Plant road
  rectWorld(g, -WORLD_HALF, WORLD_HALF, -147, -133, '#2a2d30'); // Route 9
  // Halvorsen compound
  rectWorld(g, -135, -105, -132, -108, '#262b2f');
  // buildings, walls, cars, trees
  for (const s of solids) {
    const w = s.x1 - s.x0, d = s.z1 - s.z0;
    if (w < 1.2 && d < 1.2) {
      g.fillStyle = '#12301a';
      g.beginPath();
      g.arc(baseX((s.x0 + s.x1) / 2), baseZ((s.z0 + s.z1) / 2), 3, 0, Math.PI * 2);
      g.fill();
    } else if (w > 5 && d > 5) {
      rectWorld(g, s.x0, s.x1, s.z0, s.z1, '#5a4c3c');
    } else {
      rectWorld(g, s.x0, s.x1, s.z0, s.z1, '#3c434b');
    }
  }
}
// points of interest, shown on both maps; the objective matches by coordinates
const POIS = [
  { name: 'Crash site (pistol)', x: 6, z: 42, color: '#c8c8c8' },
  { name: 'Virus blast site (hazard)', x: BLAST.x, z: BLAST.z, color: '#7dff5a' },
  { name: 'Radio tower (signal)', x: TOWER.x, z: TOWER.z, color: '#ff6a5a' },
  { name: "St. Brigid's Church (shelter)", x: OBJ.church.x, z: OBJ.church.z, color: '#e8e2d0' },
  { name: "Sheriff's Office (keycard)", x: OBJ.sheriff.x, z: OBJ.sheriff.z, color: '#4a7ad8' },
  { name: 'Water Plant (fuse)', x: OBJ.water.x, z: OBJ.water.z, color: '#5fd0d8' },
  { name: 'Gas Station (Ray)', x: 56, z: 50, color: '#db5a3a' },
  { name: 'Halvorsen Lab (Route 9)', x: OBJ.lab.x, z: OBJ.lab.z, color: '#7ad08a' },
  { name: 'Station Four (escape)', x: OBJ.station.x, z: OBJ.station.z, color: '#9fffb0' }
];

// ---- full world map (M)
const mapCanvas = $('map-canvas');
const MAP_PX = 900;
const MAP_S = MAP_PX / (WORLD_HALF * 2);
const toMapX = (x) => (x + WORLD_HALF) * MAP_S;
const toMapZ = (z) => (z + WORLD_HALF) * MAP_S;
function renderFullMap() {
  const g = mapCanvas.getContext('2d');
  const now = performance.now();
  const obj = objective();
  const tx = obj.target.x, tz = obj.target.z;
  $('map-objective').textContent = `Objective: ${obj.text}`;
  g.clearRect(0, 0, MAP_PX, MAP_PX);
  g.drawImage(baseCanvas, 0, 0, MAP_PX, MAP_PX);
  // grid every 50 units
  g.strokeStyle = 'rgba(160,200,160,0.14)';
  g.lineWidth = 1;
  for (let v = -150; v <= 150; v += 50) {
    g.beginPath(); g.moveTo(toMapX(v), 0); g.lineTo(toMapX(v), MAP_PX); g.stroke();
    g.beginPath(); g.moveTo(0, toMapZ(v)); g.lineTo(MAP_PX, toMapZ(v)); g.stroke();
  }
  g.fillStyle = '#e0b040';
  g.font = 'bold 22px monospace';
  g.textAlign = 'center';
  g.fillText('N', MAP_PX / 2, 26);
  // suggested route from you to the objective
  g.setLineDash([12, 9]);
  g.strokeStyle = 'rgba(255,211,77,0.85)';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(toMapX(player.pos.x), toMapZ(player.pos.z));
  g.lineTo(toMapX(tx), toMapZ(tz));
  g.stroke();
  g.setLineDash([]);
  // points of interest
  g.font = 'bold 15px monospace';
  g.textAlign = 'left';
  for (const p of POIS) {
    const isObj = p.x === tx && p.z === tz;
    const px = toMapX(p.x), pz = toMapZ(p.z);
    g.fillStyle = p.color;
    g.beginPath(); g.arc(px, pz, 8, 0, Math.PI * 2); g.fill();
    if (isObj) {
      g.strokeStyle = '#ffd34d';
      g.lineWidth = 3;
      g.beginPath(); g.arc(px, pz, 16 + 5 * Math.sin(now / 180), 0, Math.PI * 2); g.stroke();
    }
    g.fillStyle = isObj ? '#ffd34d' : '#eaf6ea';
    g.shadowColor = '#000';
    g.shadowBlur = 4;
    g.fillText(p.name, px + 16, pz + 5);
    g.shadowBlur = 0;
  }
  // supplies Damon has spotted, outdoor only
  const SPOT = { med: '#ff7a7a', food: '#7ee08a', ammo: '#e8c860', shells: '#e88a6a', buster: '#4f8cff', note: '#f0ecd0', knife: '#c8ced4', gun: '#c8c8c8' };
  for (const p of pickups) {
    if (!p.seen || !p.it || p.it.done || p.it.indoor || !SPOT[p.type]) continue;
    g.fillStyle = SPOT[p.type];
    g.beginPath(); g.arc(toMapX(p.g.position.x), toMapZ(p.g.position.z), 4, 0, Math.PI * 2); g.fill();
  }
  // zombies sensed nearby
  g.fillStyle = '#ff3b2e';
  for (const z of zombies) {
    if (z.dead || z.gone) continue;
    if (Math.hypot(z.g.position.x - player.pos.x, z.g.position.z - player.pos.z) > 45) continue;
    g.beginPath(); g.arc(toMapX(z.g.position.x), toMapZ(z.g.position.z), 4, 0, Math.PI * 2); g.fill();
  }
  // you, drawn as an arrow in the direction you face
  const px = toMapX(player.pos.x), pz = toMapZ(player.pos.z);
  g.save();
  g.translate(px, pz);
  g.rotate(Math.atan2(-Math.cos(player.yaw), -Math.sin(player.yaw)) + Math.PI / 2);
  g.beginPath();
  g.moveTo(0, -14); g.lineTo(-9, 9); g.lineTo(9, 9); g.closePath();
  g.fillStyle = '#ffffff';
  g.strokeStyle = '#000';
  g.lineWidth = 2;
  g.fill(); g.stroke();
  g.restore();
  g.fillStyle = '#ffffff';
  g.font = 'bold 13px monospace';
  g.fillText('YOU', px + 14, pz - 10);
}

// ---- minimap (always on, rotates with your facing)
const miniCanvas = $('minimap');
const MINI = 210;
const MINI_PX_PER_UNIT = 1.9;
function drawMinimap() {
  const g = miniCanvas.getContext('2d');
  const c = MINI / 2;
  const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
  const a = -Math.PI / 2 - Math.atan2(fz, fx); // rotate so your facing points up
  const ca = Math.cos(a), sa = Math.sin(a);
  const k = MINI_PX_PER_UNIT / 2; // base layer has 2 px per unit
  g.clearRect(0, 0, MINI, MINI);
  g.save();
  g.beginPath();
  g.arc(c, c, c - 2, 0, Math.PI * 2);
  g.clip();
  g.fillStyle = '#0a110c';
  g.fillRect(0, 0, MINI, MINI);
  g.translate(c, c);
  g.rotate(a);
  g.scale(k, k);
  g.translate(-baseX(player.pos.x), -baseZ(player.pos.z));
  g.drawImage(baseCanvas, 0, 0);
  g.fillStyle = '#ff3b2e';
  for (const z of zombies) {
    if (z.dead || z.gone) continue;
    if (Math.hypot(z.g.position.x - player.pos.x, z.g.position.z - player.pos.z) > 50) continue;
    g.beginPath();
    g.arc(baseX(z.g.position.x), baseZ(z.g.position.z), 4, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
  // rim
  g.strokeStyle = '#4d7a52';
  g.lineWidth = 2;
  g.beginPath(); g.arc(c, c, c - 2, 0, Math.PI * 2); g.stroke();
  // objective: a diamond on the rim when it is off the minimap
  const o = objective().target;
  const dx = o.x - player.pos.x, dz = o.z - player.pos.z;
  if (Math.hypot(dx, dz) > 0.1) {
    let sx = (dx * ca - dz * sa) * MINI_PX_PER_UNIT;
    let sy = (dx * sa + dz * ca) * MINI_PX_PER_UNIT;
    const maxR = c - 14;
    const len = Math.hypot(sx, sy);
    if (len > maxR) { sx *= maxR / len; sy *= maxR / len; }
    const ox = c + sx, oy = c + sy;
    const s = 6 + Math.sin(performance.now() / 200);
    g.fillStyle = '#ffd34d';
    g.beginPath();
    g.moveTo(ox, oy - s - 1); g.lineTo(ox + s, oy); g.lineTo(ox, oy + s + 1); g.lineTo(ox - s, oy);
    g.closePath(); g.fill();
  }
  // north marker on the rim
  g.fillStyle = '#e0b040';
  g.font = 'bold 13px monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('N', c + sa * (c - 12), c - ca * (c - 12));
  g.textBaseline = 'alphabetic';
  // you
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.moveTo(c, c - 9); g.lineTo(c - 6, c + 6); g.lineTo(c + 6, c + 6); g.closePath();
  g.fill();
}

// ---------------------------------------------------------------- input
window.addEventListener('keydown', (e) => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
  if ((state === 'cut' || state === 'churchcut') && (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape')) { skipCut(); return; }
  if (state === 'play' && !e.repeat) {
    if (e.code === 'Digit1') { switchWeapon('pistol'); return; }
    if (e.code === 'Digit2') { switchWeapon('shotgun'); return; }
    if (e.code === 'Digit3') { switchWeapon('knife'); return; }
    if (e.code === 'KeyM') { toggleUI('map'); return; }
    if (e.code === 'Tab') { toggleUI('bag'); return; }
    if (e.code === 'Escape' && uiMode) { closeUI(); return; }
  }
  keys[e.code] = true;
  if (e.repeat) return;
  if (['KeyE', 'KeyQ', 'KeyF', 'KeyR', 'Space'].includes(e.code)) queue.add(e.code);
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

const canvas = $('game');
canvas.addEventListener('mousedown', (e) => {
  if (state !== 'play' || uiMode) return;
  if (!locked) { canvas.requestPointerLock(); return; }
  if (e.button === 0) queue.add('fire');
  if (e.button === 2) aimHeld = true;
});
window.addEventListener('mouseup', (e) => { if (e.button === 2) aimHeld = false; });
window.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('mousemove', (e) => {
  if (!locked || state !== 'play') return;
  player.yaw -= e.movementX * 0.0025;
  player.pitch = clamp(player.pitch + e.movementY * 0.0016, -0.15, 0.7);
});
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === canvas;
  if (state !== 'play') return;
  refreshPause();
});
$('pause').addEventListener('click', () => canvas.requestPointerLock());
// title menu: hint line + controls panel
for (const b of document.querySelectorAll('#title .menu-item[data-hint]')) {
  const show = () => { $('menu-hint').textContent = b.dataset.hint; };
  b.addEventListener('mouseenter', show);
  b.addEventListener('focus', show);
}
$('btn-controls').addEventListener('click', () => { $('controls-panel').hidden = false; $('title-menu').hidden = true; $('menu-hint').hidden = true; });
$('btn-controls-back').addEventListener('click', () => { $('controls-panel').hidden = true; $('title-menu').hidden = false; $('menu-hint').hidden = false; });
$('btn-start').addEventListener('click', () => {
  ac();
  $('title').hidden = true;
  startCut();
});
$('skip-btn').addEventListener('click', () => skipCut());
$('btn-retry').addEventListener('click', () => location.reload());
$('btn-again').addEventListener('click', () => location.reload());

// ---------------------------------------------------------------- setup + loop
buildBackdrop();
buildBlastSite();
buildTown();
buildCutscene();
buildChurchCut();
setupInteractions();
for (let i = 0; i < 22; i++) {
  const p = freeSpot(false, 30);
  if (p) spawnZombie(p.x, p.z, false, i < 5 ? 'insane' : 'walker');
}
// gas station horde
for (const [x, z] of [[46, 47], [54, 44], [60, 46], [42, 52]]) spawnZombie(x, z, false);
drawBase();
respawnT = 20;

// read-only test handle (no gameplay effect)
window.__df = {
  get state() { return state; },
  get indoor() { return indoorB ? indoorB.name : null; },
  get paused() { return paused; },
  get busy() { return doorBusy; },
  player, S, buildings, zombies, pickups,
  useNearest, nearestLabel, interactables, fire, setPaused: (v) => { paused = v; }
};

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  flashlight.visible = state === 'play';
  if (state === 'title') {
    // slow, low push-in toward St. Brigid's Church through the mist, like a cold opening shot
    const k = Math.sin(now / 24000) * 0.5 + 0.5;
    camera.position.set(-44 + k * 5 + Math.sin(now / 7000) * 0.6, 2.6 + Math.sin(now / 5200) * 0.12, -12 - k * 14);
    camera.lookAt(-60, 6.5, -58);
    setTitleLook(true);
  } else if (state === 'cut') {
    setTitleLook(false);
    updateCut(dt);
  } else if (state === 'churchcut') {
    updateChurchCut(dt);
  } else if (state === 'play') {
    if (paused) queue.clear();
    if (!paused) updateGame(dt);
    else updateCamera(dt);
    // keep the flashlight and pickups alive while paused
    for (const p of pickups) {
      if (!p.seen && Math.hypot(p.g.position.x - player.pos.x, p.g.position.z - player.pos.z) < 25) p.seen = true;
      p.g.position.y = p.base + Math.sin(now / 300 + p.base * 7) * 0.08;
      if (p.it) p.g.visible = !p.it.done && (!p.it.indoor || indoorB === p.it.indoor);
    }
  }
  if (state === 'play' || state === 'cut' || state === 'churchcut') updateParticles(dt);
  updateWeather(dt);
  if (state === 'play') {
    // muzzle flash decay
    muzzle.intensity = Math.max(0, muzzle.intensity - dt * 40);
    // lamp flicker on one light
    if (lampLights[1]) lampLights[1].intensity = 16 + (Math.random() > 0.97 ? -10 : 0);
    updateHUD();
    if (uiMode === 'map') renderFullMap();
  }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
