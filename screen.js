import * as THREE from 'three';
import { TABLE, WINDOW, sideZ, makeShot, ballAt, createMatch, server, winner } from './logic.js';

const $ = id => document.getElementById(id);
const now = () => performance.now() / 1000;
const NAMES = ['Sunny', 'Coral'], COLORS = [0x2f7de1, 0xf2634a];

// ---------- world ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8fd3ff);
scene.fog = new THREE.Fog(0x8fd3ff, 25, 60);
scene.add(new THREE.HemisphereLight(0xffffff, 0x558855, 1.6));
const sun = new THREE.DirectionalLight(0xfff2d0, 1.8);
sun.position.set(4, 8, 3);
sun.castShadow = true;
scene.add(sun);

function add(geo, color, x, y, z, parent = scene) {
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color }));
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const ball3 = r => new THREE.SphereGeometry(r, 20, 14);
const cyl = (rt, rb, h) => new THREE.CylinderGeometry(rt, rb, h, 32);

add(cyl(40, 40, 0.1), 0x2e9fd0, 0, -0.5, 0);                       // sea
add(cyl(7.5, 8, 0.4), 0xe8d3a2, 0, -0.22, 0);                      // sand deck
add(cyl(5.5, 5.5, 0.05), 0x63b64b, 0, 0, 0);                       // court
add(box(TABLE.halfW * 2, 0.06, TABLE.halfL * 2), 0x1d7a8c, 0, TABLE.h - 0.05, 0);
for (const x of [-TABLE.halfW + 0.01, 0, TABLE.halfW - 0.01]) add(box(0.02, 0.005, TABLE.halfL * 2), 0xffffff, x, TABLE.h - 0.018, 0);
for (const z of [-TABLE.halfL + 0.01, TABLE.halfL - 0.01]) add(box(TABLE.halfW * 2, 0.005, 0.02), 0xffffff, 0, TABLE.h - 0.018, z);
add(box(TABLE.halfW * 2 + 0.2, 0.15, 0.015), 0xf4f4f4, 0, TABLE.h + 0.07, 0); // net
for (const x of [-0.6, 0.6]) for (const z of [-1.1, 1.1]) add(box(0.07, TABLE.h - 0.08, 0.07), 0x333333, x, (TABLE.h - 0.08) / 2, z);
for (let i = 0; i < 10; i++) {                                     // palms
  const a = i / 10 * Math.PI * 2 + 0.3, x = Math.cos(a) * 6.6, z = Math.sin(a) * 6.6;
  add(cyl(0.09, 0.14, 2.4), 0x9b6a3c, x, 1.2, z);
  add(ball3(0.7), 0x2f9e55, x, 2.6, z).scale.y = 0.45;
}
for (let i = 0; i < 14; i++) {                                     // onlookers
  const a = i / 14 * Math.PI * 2, x = Math.cos(a) * 5.9, z = Math.sin(a) * 5.9;
  const c = new THREE.Color().setHSL(i / 14, 0.65, 0.6);
  add(new THREE.CapsuleGeometry(0.18, 0.3, 4, 12), c, x, 0.35, z);
  add(ball3(0.17), 0xffd9b0, x, 0.88, z);
}

function makePlayer(p) {
  const g = new THREE.Group();
  add(new THREE.CapsuleGeometry(0.2, 0.35, 6, 16), COLORS[p], 0, 0.72, 0, g);
  add(ball3(0.23), 0xffd9b0, 0, 1.28, 0, g);
  for (const x of [-0.08, 0.08]) add(ball3(0.035), 0x222222, x, 1.31, -0.21, g);
  for (const x of [-0.1, 0.1]) add(cyl(0.07, 0.07, 0.4), 0x2b3a55, x, 0.2, 0, g);
  const arm = new THREE.Group();
  arm.position.set(0.3, 0.95, -0.1);
  add(cyl(0.025, 0.025, 0.16), 0xc98b4b, 0, -0.05, 0, arm);
  add(cyl(0.13, 0.13, 0.03), COLORS[p], 0, 0.14, 0, arm).rotation.x = Math.PI / 2;
  g.add(arm);
  g.position.z = sideZ(p) + (p === 0 ? 0.25 : -0.25);
  g.rotation.y = p === 0 ? 0 : Math.PI;
  g.traverse(o => { if (o.material) o.material.transparent = true; });
  scene.add(g);
  return { g, arm, swingAt: -9, side: 1 };
}
const players = [makePlayer(0), makePlayer(1)];
const ball = add(ball3(0.035), 0xffffff, 0, 1, 0);
ball.material.emissive.set(0x777777);

const cameras = [0, 1].map(p => {
  const c = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
  c.position.set(0, 2.5, p === 0 ? 3.9 : -3.9);
  c.lookAt(0, 0.65, p === 0 ? -0.1 : 0.1);
  return c;
});

// ---------- connections ----------
const seats = [null, null];   // { conn, ready, rtt, seen } or { keys: true, ready: true }
const human = p => !!seats[p]?.ready;
const split = () => human(0) && human(1);

function updateMenu() {
  const n = seats.filter((_, p) => human(p)).length;
  const joining = seats.filter(s => s && !s.ready).length;
  $('players').textContent = n === 2 ? 'Two players ready: split screen'
    : n === 1 ? 'Player 1 ready. You will play a bot.'
    : joining ? 'Phone connected. Swing one forehand on it.' : 'No phone connected yet';
  $('start').disabled = n === 0;
}

function drop(p, conn) {
  if (seats[p]?.conn !== conn) return;
  seats[p] = null;
  conn.close();
  updateMenu();
  if (match) say(`${NAMES[p]} disconnected, bot takes over`);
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
        const swing = { side: Math.sign(+d.side) || 1, speed: unit(d.speed), lift: unit(d.lift) };
        onSwing(p, swing, now() - Math.min(s.rtt, 300) / 2000);
      }
    });
    updateMenu();
  });
});
const unit = v => Math.min(1, Math.max(0, +v || 0));

setInterval(() => {
  seats.forEach((s, p) => {
    if (!s?.conn) return;
    if (now() - s.seen > 6) drop(p, s.conn);
    else s.conn.send({ type: 'ping', t: performance.now() });
  });
  $('debug').textContent = seats.map((s, p) => s?.conn ? `${NAMES[p]} phone delay ~${Math.round(s.rtt / 2)} ms` : '').filter(Boolean).join('\n');
}, 1000);

// ---------- sound ----------
let audio;
function blip(freq) {
  if (!audio) return;
  const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.25, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
  o.connect(g).connect(audio.destination);
  o.start(t);
  o.stop(t + 0.08);
}

// ---------- game ----------
let match = null, target = 6, phase = 'menu', since = 0;
let rally = null;   // { shot, t0, hitter, bounced, botMiss }
let bannerTimer;

function say(text, ms = 1500) {
  $('banner').textContent = text;
  clearTimeout(bannerTimer);
  if (ms) bannerTimer = setTimeout(() => { $('banner').textContent = ''; }, ms);
}

function setPhase(p) { phase = p; since = now(); }

function start() {
  match = createMatch(target);
  $('menu').style.display = 'none';
  $('s0').style.display = 'block';
  $('s1').style.display = 'block';
  nextServe();
  updateScore();
}

function updateScore() {
  match.score.forEach((v, p) => { $('s' + p).textContent = `${NAMES[p]}${human(p) ? '' : ' (bot)'}  ${v}`; });
}

function nextServe() {
  rally = null;
  setPhase('serve');
  const p = server(match);
  say(human(p) ? `${NAMES[p]}: swing to serve` : 'Bot serving…', 0);
}

function hit(p, from, swing, offset, t) {
  const shot = makeShot(p, from, swing, offset);
  rally = { shot, t0: t, hitter: p, bounced: false, botMiss: Math.random() < 0.08 + 0.3 * shot.speed };
  blip(520 + 400 * swing.speed);
  setPhase('rally');
}

function onSwing(p, swing, t) {
  players[p].swingAt = now();
  players[p].side = swing.side;
  if (phase === 'serve' && server(match) === p) {
    say('');
    hit(p, { x: players[p].g.position.x, y: 1.05, z: sideZ(p) }, swing, 0, now());
  } else if (phase === 'rally' && p !== rally.hitter) {
    const offset = t - (rally.t0 + rally.shot.T);
    if (Math.abs(offset) <= WINDOW) {
      hit(p, ballAt(rally.shot, now() - rally.t0), swing, offset, now());
      if (Math.abs(offset) < 0.06) say('Perfect!', 600);
    }
  } else if (phase === 'over' && now() - since > 3) {
    start();
  }
}

function point(p) {
  match.score[p]++;
  updateScore();
  blip(p === 0 ? 880 : 300);
  const w = winner(match);
  if (w === null) { say(`Point ${NAMES[p]}`, 0); setPhase('point'); }
  else { say(`${NAMES[w]} wins! Swing to play again`, 0); setPhase('over'); }
}

const botSwing = () => ({ side: Math.random() < 0.5 ? 1 : -1, speed: Math.random() * 0.6, lift: Math.random() * 0.4 });

function update() {
  const t = now();
  if (phase === 'serve') {
    const p = server(match);
    ball.position.set(players[p].g.position.x + 0.2, 1.05, sideZ(p));
    if (!human(p) && t - since > 1.3) onSwing(p, botSwing(), t);
  } else if (phase === 'rally') {
    const { shot, hitter } = rally, age = t - rally.t0, other = 1 - hitter;
    const b = ballAt(shot, age);
    ball.position.set(b.x, Math.max(0.05, b.y), b.z);
    if (!rally.bounced && age >= shot.t1) { rally.bounced = true; blip(240); }
    if (!human(other) && !rally.botMiss && age >= shot.T) onSwing(other, botSwing(), rally.t0 + shot.T);
    else if (age > shot.T + WINDOW + 0.15) point(hitter);
  } else if (phase === 'point' && t - since > 1.5) {
    nextServe();
  }

  players.forEach((pl, p) => {
    const incoming = phase === 'rally' && rally.hitter !== p;
    const goal = incoming ? rally.shot.to.x - (p === 0 ? 0.25 : -0.25) : (p === 0 ? -0.4 : 0.4);
    pl.g.position.x += (goal - pl.g.position.x) * 0.1;
    const u = Math.min(1, (t - pl.swingAt) / 0.3);
    pl.arm.rotation.z = u < 1 ? Math.sin(u * Math.PI) * 1.4 * pl.side : 0;
    pl.arm.position.x = pl.side > 0 ? 0.3 : -0.3;
  });
}

function fade(p, opacity) {
  players[p].g.traverse(o => {
    if (!o.material) return;
    o.material.opacity = opacity;
    o.material.depthWrite = opacity === 1;
  });
}

function draw() {
  const views = split() ? [0, 1] : [human(1) && !human(0) ? 1 : 0];
  const w = innerWidth / views.length, h = innerHeight;
  renderer.setScissorTest(true);
  views.forEach((p, i) => {
    cameras[p].aspect = w / h;
    cameras[p].fov = w < h ? 68 : 50;
    cameras[p].updateProjectionMatrix();
    renderer.setViewport(i * w, 0, w, h);
    renderer.setScissor(i * w, 0, w, h);
    fade(p, 0.3);          // own character is see-through so it never hides the ball
    fade(1 - p, 1);
    renderer.render(scene, cameras[p]);
  });
}

addEventListener('resize', () => renderer.setSize(innerWidth, innerHeight));
renderer.setSize(innerWidth, innerHeight);
renderer.setAnimationLoop(() => { if (match) update(); draw(); });

// ---------- menu and keyboard ----------
function unlockAudio() { audio ??= new AudioContext(); audio.resume(); }

document.querySelectorAll('[data-t]').forEach(b => b.onclick = () => {
  target = +b.dataset.t;
  document.querySelectorAll('[data-t]').forEach(x => x.setAttribute('aria-pressed', x === b));
});
$('start').onclick = () => { unlockAudio(); start(); };
$('keys').onclick = () => { unlockAudio(); seats[0] ??= { keys: true, ready: true }; start(); };

const KEYS = { f: [0, 1], d: [0, -1], j: [1, 1], k: [1, -1] };
addEventListener('keydown', e => {
  const k = KEYS[e.key.toLowerCase()];
  if (!k || e.repeat || !match) return;
  const [p, side] = k;
  if (seats[p]?.conn) return;
  if (!seats[p]) { seats[p] = { keys: true, ready: true }; updateScore(); }
  onSwing(p, { side, speed: 0.4, lift: 0.1 }, now());
});
