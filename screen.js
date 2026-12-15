// Big screen: phones, match flow, cameras and on-screen UI.
import * as THREE from 'three';
import { WINDOW, sideZ, makeShot, ballAt, createMatch, server, winner } from './logic.js';
import { buildWorld, add, mat } from './world.js';
import { makePlayer } from './character.js';

const $ = id => document.getElementById(id);
const now = () => performance.now() / 1000;
const NAMES = ['Sunny', 'Coral'], HEX = ['#2f8cf0', '#f0468c'];
const LOOKS = [
  { shirt: 0x2f8cf0, trim: 0xffffff, shorts: 0x24344f, skin: 0xffd3ac, hair: 0x6b3a1e, cap: 0xffffff, paddle: 0x22c9bd },
  { shirt: 0xf0468c, trim: 0xffd23f, shorts: 0x3c2f57, skin: 0xc98a5f, hair: 0x241713, cap: null, paddle: 0xffc31f },
];

// ---------- scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
const world = buildWorld(scene);

const players = [0, 1].map(p => {
  const pl = makePlayer(LOOKS[p]);
  pl.root.position.z = sideZ(p) + (p === 0 ? 0.22 : -0.22);
  pl.root.rotation.y = p === 0 ? 0 : Math.PI;
  scene.add(pl.root);
  return pl;
});

const ball = add(scene, new THREE.SphereGeometry(0.04, 20, 14), mat(0xffffff, { emissive: 0x888888 }), 0, 1, 0);

// a fading ribbon, used behind the ball and behind each swinging paddle
function makeTrail(length, width, color) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(length * 6), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(length * 8), 4));
  const index = [];
  for (let i = 0; i < length - 1; i++) { const a = i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  geo.setIndex(index);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
  mesh.frustumCulled = false;
  scene.add(mesh);
  const points = [], tint = new THREE.Color(color);
  return {
    color: c => tint.set(c),
    push(point) {
      if (point) points.unshift(point.clone()); else points.pop();
      points.length = Math.min(points.length, length);
      const pos = geo.attributes.position, col = geo.attributes.color;
      for (let i = 0; i < length; i++) {
        const q = points[Math.min(i, points.length - 1)];
        const fade = points.length > 1 && i < points.length ? (1 - i / length) : 0;
        const w = width * fade;
        pos.setXYZ(i * 2, q?.x ?? 0, (q?.y ?? -9) + w, q?.z ?? 0);
        pos.setXYZ(i * 2 + 1, q?.x ?? 0, (q?.y ?? -9) - w, q?.z ?? 0);
        for (const k of [0, 1]) col.setXYZW(i * 2 + k, tint.r, tint.g, tint.b, fade * 0.75);
      }
      pos.needsUpdate = col.needsUpdate = true;
    },
  };
}
const ballTrail = makeTrail(14, 0.03, 0xffffff);
const swingTrails = LOOKS.map(l => makeTrail(9, 0.09, l.paddle));
const tip = new THREE.Vector3();

const cameras = [0, 1].map(p => {
  const c = new THREE.PerspectiveCamera(46, 1, 0.1, 200);
  const d = p === 0 ? 1 : -1;
  c.position.set(0.25 * d, 2.85, 4.6 * d);
  c.lookAt(0, 0.6, -0.15 * d);
  return c;
});

// ---------- connections ----------
const seats = [null, null];   // { conn, ready, rtt, seen } or { keys: true, ready: true }
const human = p => !!seats[p]?.ready;
const split = () => human(0) && human(1);

function updateMenu() {
  const n = seats.filter((_, p) => human(p)).length;
  const joining = seats.filter(s => s && !s.ready).length;
  $('status').textContent = n === 2 ? 'Two players ready: split screen'
    : joining ? 'Phone connected. Do the two practice swings.'
    : n === 1 ? 'Ready! A second phone can still join.' : 'Scan with your phone';
  $('rival').textContent = human(1) ? NAMES[1] : 'CPU';
  $('strength').style.visibility = split() ? 'hidden' : 'visible';
  $('start').disabled = n === 0;
}

function drop(p, conn) {
  if (seats[p]?.conn !== conn) return;
  seats[p] = null;
  conn.close();
  updateMenu();
  if (match) { popup(`${NAMES[p]} disconnected: CPU takes over`); updateScore(); }
}

const peer = new Peer();
peer.on('open', id => {
  const url = new URL('phone.html?s=' + id, location.href).href;
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  $('qr').innerHTML = qr.createImgTag(6);
  $('url').textContent = url;
});
peer.on('error', e => { $('qr').textContent = 'Connection service error (' + e.type + '). Reload the page.'; });
peer.on('disconnected', () => peer.reconnect());
peer.on('connection', conn => {
  conn.on('open', () => {
    const p = seats.findIndex(s => !s || s.keys);
    if (p < 0) return conn.send({ type: 'full' });
    seats[p] = { conn, ready: false, rtt: 0, seen: now() };
    conn.on('close', () => drop(p, conn));
    conn.on('data', d => {
      const s = seats[p];
      if (s?.conn !== conn) return;
      s.seen = now();
      if (d.type === 'pong') s.rtt = performance.now() - d.t;
      if (d.type === 'ready') { s.ready = true; updateMenu(); if (match) start(); }
      if (d.type === 'swing' && s.ready) {
        const swing = { side: Math.sign(+d.side) || 1, speed: range(d.speed, 0), top: range(d.top, -1), curve: range(d.curve, -1) };
        onSwing(p, swing, now() - Math.min(s.rtt, 300) / 2000);
      }
    });
    updateMenu();
  });
});
const range = (v, min) => Math.min(1, Math.max(min, +v || 0));

setInterval(() => {
  seats.forEach((s, p) => {
    if (!s?.conn) return;
    if (now() - s.seen > 6) drop(p, s.conn);
    else s.conn.send({ type: 'ping', t: performance.now() });
  });
  $('debug').textContent = seats.map((s, p) => (s?.conn ? `${NAMES[p]} phone delay ~${Math.round(s.rtt / 2)} ms` : '')).filter(Boolean).join('\n');
}, 1000);

// ---------- sound ----------
let audio;
function tone(freq, length = 0.08, volume = 0.3, type = 'sine', delay = 0) {
  if (!audio) return;
  const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + delay;
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(freq * 0.6, t + length);
  g.gain.setValueAtTime(volume, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + length);
  o.connect(g).connect(audio.destination);
  o.start(t);
  o.stop(t + length);
}
function cheer() {
  if (!audio) return;
  const n = audio.sampleRate * 1.4, buffer = audio.createBuffer(1, n, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * i / n);
  const src = audio.createBufferSource(), filter = audio.createBiquadFilter(), g = audio.createGain();
  src.buffer = buffer;
  filter.type = 'bandpass';
  filter.frequency.value = 1100;
  g.gain.value = 0.18;
  src.connect(filter).connect(g).connect(audio.destination);
  src.start();
  [660, 880, 1320].forEach((f, i) => tone(f, 0.18, 0.15, 'triangle', i * 0.09));
}

// ---------- game ----------
const CPU = {
  normal:     { miss: 0.12, speed: 0.45, spin: 0.25 },
  strong:     { miss: 0.06, speed: 0.65, spin: 0.55 },
  powerhouse: { miss: 0.025, speed: 0.9, spin: 0.9 },
};
let match = null, target = 6, level = 'normal', phase = 'menu', since = 0;
let rally = null;   // { shot, t0, hitter, from, offset, bounced, botMiss }

function popup(text, color = '#fff') {
  const el = $('popup');
  el.textContent = text;
  el.style.color = color;
  el.classList.remove('show');
  void el.offsetWidth;           // restart the pop animation
  el.classList.add('show');
}
const banner = text => { $('banner').textContent = text; $('banner').hidden = !text; };
function setPhase(p) { phase = p; since = now(); }

function start() {
  match = createMatch(target);
  rally = null;
  $('menu').hidden = true;
  $('hud').hidden = false;
  $('board').hidden = true;
  banner('');
  $('vsB').textContent = human(1) ? NAMES[1] : NAMES[1] + ' (CPU)';
  $('vs').hidden = false;
  updateScore();
  setPhase('intro');
  cheer();
}

function updateScore() {
  match.score.forEach((v, p) => {
    $('n' + p).textContent = v;
    $('who' + p).textContent = human(p) ? NAMES[p] : NAMES[p] + ' (CPU)';
  });
}

function nextServe() {
  rally = null;
  $('board').hidden = true;
  setPhase('serve');
  const p = server(match);
  banner(human(p) ? `${NAMES[p]}, swing to serve` : '');
}

const spinName = s => [s.side > 0 ? 'Forehand' : 'Backhand',
  s.top > 0.4 ? 'Topspin' : s.top < -0.4 ? 'Slice' : '',
  Math.abs(s.curve) > 0.4 ? 'Curve' : ''].filter(Boolean).join(' · ');

function setShot(p, swing, from, offset, animate = true) {
  const shot = makeShot(p, from, swing, offset);
  const color = Math.abs(shot.curve) > 0.4 ? '#b77bff' : shot.top > 0.4 ? '#ff9a2b' : shot.top < -0.4 ? '#3fd2ff' : '#ffffff';
  ballTrail.color(color);
  if (animate) players[p].hit(swing.side, swing.top, now());
  if (human(p)) popup((Math.abs(offset) < 0.06 && phase === 'rally' ? 'Perfect! ' : '') + spinName(swing), color);
  return shot;
}

function hit(p, from, swing, offset, animate) {
  const shot = setShot(p, swing, from, offset, animate);
  const risk = CPU[level].miss + 0.25 * shot.speed * shot.speed + 0.12 * Math.abs(shot.curve) + 0.08 * Math.abs(shot.top);
  rally = { shot, t0: now(), hitter: p, from, offset, bounced: false, botMiss: Math.random() < risk * (level === 'powerhouse' ? 0.5 : 1), plan: botSwing(), swung: false };
  banner('');
  tone(720 + 500 * swing.speed, 0.07, 0.35, 'triangle');
  setPhase('rally');
}

function onSwing(p, swing, t) {
  if (phase === 'serve' && server(match) === p) {
    hit(p, { x: players[p].root.position.x + (p === 0 ? 0.35 : -0.35), y: 1.05, z: sideZ(p) }, swing, 0);
  } else if (phase === 'rally' && p !== rally.hitter) {
    const offset = t - (rally.t0 + rally.shot.T);
    if (Math.abs(offset) <= WINDOW) hit(p, ballAt(rally.shot, now() - rally.t0), swing, offset);
    else players[p].hit(swing.side, swing.top, now());
  } else if (phase === 'rally' && human(p) && now() - rally.t0 < 0.3 && swing.speed > rally.shot.speed + 0.05) {
    // the first swing was only the backswing: re-aim with the real, faster one
    rally.shot = setShot(p, swing, rally.from, rally.offset);
  } else if (phase === 'over' && now() - since > 3) {
    start();
  } else {
    players[p].hit(swing.side, swing.top, now());   // practice swing
  }
}

function point(p, why) {
  match.score[p]++;
  updateScore();
  const w = winner(match);
  popup(why, HEX[p]);
  cheer();
  $('boardTitle').textContent = w === null ? `${match.target}-Point Match` : `${NAMES[w]} wins!`;
  $('b0').textContent = match.score[0];
  $('b1').textContent = match.score[1];
  $('again').hidden = w === null;
  $('board').hidden = false;
  setPhase(w === null ? 'point' : 'over');
}

function botSwing() {
  const c = CPU[level];
  const spin = () => (Math.random() < c.spin ? (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.5) : 0);
  return { side: Math.random() < 0.6 ? 1 : -1, speed: c.speed * (0.5 + Math.random() * 0.5), top: spin(), curve: spin() * 0.8 };
}

const incoming = p => phase === 'rally' && rally.hitter !== p;

function update(t) {
  if (phase === 'intro') {
    if (t - since > 2.6) { $('vs').hidden = true; nextServe(); }
  } else if (phase === 'serve') {
    const p = server(match), d = p === 0 ? 1 : -1;
    ball.position.set(players[p].root.position.x + 0.35 * d, 1.05 + Math.abs(Math.sin((t - since) * 3)) * 0.25, sideZ(p));
    ballTrail.push(null);
    if (!human(p) && t - since > 1.3) onSwing(p, botSwing(), t);
  } else if (phase === 'rally') {
    const { shot, hitter } = rally, age = t - rally.t0, other = 1 - hitter;
    const b = ballAt(shot, age);
    ball.position.set(b.x, Math.max(0.05, b.y), b.z);
    ballTrail.push(ball.position);
    if (!rally.bounced && age >= shot.t1) { rally.bounced = true; tone(300, 0.05, 0.3); }
    const cpu = !human(other) && !rally.botMiss;
    if (cpu && !rally.swung && age >= shot.T - 0.05) { rally.swung = true; players[other].hit(rally.plan.side, rally.plan.top, t); }
    if (cpu && age >= shot.T) hit(other, ballAt(shot, age), rally.plan, 0, false);
    else if (age > shot.T + WINDOW + 0.15) point(hitter, Math.abs(shot.curve) > 0.4 ? 'Nice curve!' : shot.speed > 0.7 ? 'Smash!' : 'Point!');
  } else {
    ballTrail.push(null);
    if (phase === 'point' && t - since > 2) nextServe();
  }

  players.forEach((pl, p) => {
    const d = p === 0 ? 1 : -1;
    let goal = -0.6 * d, ready = null;
    if (match && incoming(p)) {
      const local = (rally.shot.to.x - pl.root.position.x) * d;
      // the CPU knows its stroke in advance; a person could use either, so stand between them
      const reach = human(p) ? 0.27 : rally.plan.side > 0 ? 0.48 : 0.05;
      goal = rally.shot.to.x - reach * d;
      const left = rally.t0 + rally.shot.T - t;
      if (left < 0.55) ready = { side: human(p) ? (local > 0.05 ? 1 : -1) : rally.plan.side, amount: Math.min(1, (0.55 - left) / 0.35) };
    }
    const step = Math.max(-0.035, Math.min(0.035, (goal - pl.root.position.x) * 0.12));
    pl.root.position.x += step;
    pl.update(t, ready, step * d);
    pl.root.updateMatrixWorld(true);
    swingTrails[p].push(pl.swinging(t) ? pl.tip(tip) : null);
  });
  world.update(t, phase === 'point' || phase === 'over' || phase === 'intro');
}

const tag = new THREE.Vector3();
function draw() {
  const views = split() ? [0, 1] : [human(1) && !human(0) ? 1 : 0];
  const w = innerWidth / views.length, h = innerHeight;
  $('server').hidden = phase !== 'serve';
  $('divider').hidden = views.length < 2;
  renderer.setScissorTest(true);
  views.forEach((p, i) => {
    const cam = cameras[p];
    cam.aspect = w / h;
    cam.fov = cam.aspect < 0.95 ? 62 : 46;
    cam.updateProjectionMatrix();
    renderer.setViewport(i * w, 0, w, h);
    renderer.setScissor(i * w, 0, w, h);
    players[p].fade(0.3);       // your own player is see-through so it never hides the ball
    players[1 - p].fade(1);
    renderer.render(scene, cam);
    if (phase === 'serve' && (i === 0 || server(match) === p)) {
      tag.copy(players[server(match)].root.position).setY(1.75).project(cam);
      $('server').style.left = (i * w + (tag.x + 1) / 2 * w) + 'px';
      $('server').style.top = ((1 - tag.y) / 2 * h) + 'px';
    }
  });
}

function resize() { renderer.setSize(innerWidth, innerHeight); }
addEventListener('resize', resize);
resize();
renderer.setAnimationLoop(() => { update(now()); draw(); });

// ---------- menu and keyboard ----------
function unlockAudio() { audio ??= new AudioContext(); audio.resume(); }

function choose(attr, set) {
  document.querySelectorAll(`[data-${attr}]`).forEach(b => b.onclick = () => {
    set(b.dataset[attr]);
    document.querySelectorAll(`[data-${attr}]`).forEach(x => x.setAttribute('aria-pressed', x === b));
  });
}
choose('t', v => { target = +v; });
choose('cpu', v => { level = v; });
$('start').onclick = () => { unlockAudio(); start(); };
$('keys').onclick = () => { unlockAudio(); seats[0] ??= { keys: true, ready: true }; updateMenu(); start(); };

// player 1: F/D swing, hold W/S for spin and A/G to curve. player 2: J/K, I/M, H/L.
const SWINGS = { f: [0, 1], d: [0, -1], j: [1, 1], k: [1, -1] };
const HOLD = [{ up: 'w', down: 's', left: 'a', right: 'g' }, { up: 'i', down: 'm', left: 'h', right: 'l' }];
const held = new Set();
addEventListener('keyup', e => held.delete(e.key.toLowerCase()));
addEventListener('blur', () => held.clear());
addEventListener('keydown', e => {
  const key = e.key.toLowerCase();
  held.add(key);
  const k = SWINGS[key];
  if (!k || e.repeat || !match) return;
  const [p, side] = k;
  if (seats[p]?.conn) return;
  if (!seats[p]) { seats[p] = { keys: true, ready: true }; updateScore(); }
  const axis = (plus, minus) => (held.has(plus) ? 1 : 0) - (held.has(minus) ? 1 : 0);
  onSwing(p, { side, speed: 0.45, top: axis(HOLD[p].up, HOLD[p].down), curve: axis(HOLD[p].right, HOLD[p].left) }, now());
});
