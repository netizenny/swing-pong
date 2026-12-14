// The resort arena: court, table, scenery and crowd.
import * as THREE from 'three';
import { TABLE } from './logic.js';

const materials = new Map();
export function mat(color, extra) {
  if (extra) return new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra });
  if (!materials.has(color)) materials.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.8 }));
  return materials.get(color);
}

export function add(parent, geo, color, x = 0, y = 0, z = 0, shadow = true) {
  const mesh = new THREE.Mesh(geo, color.isMaterial ? color : mat(color));
  mesh.position.set(x, y, z);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const sphere = r => new THREE.SphereGeometry(r, 16, 12);
const cyl = (rt, rb, h, n = 48) => new THREE.CylinderGeometry(rt, rb, h, n);

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function buildWorld(scene) {
  scene.background = canvasTexture(8, 256, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#3f9bea');
    sky.addColorStop(0.55, '#a9defc');
    sky.addColorStop(1, '#e8f7ff');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
  });
  scene.fog = new THREE.Fog(0xbfe6fb, 30, 85);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x7fa35a, 1.5));
  const sun = new THREE.DirectionalLight(0xfff0cc, 2.1);
  sun.position.set(5, 10, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
  scene.add(sun);

  // sea, beach, boardwalk
  add(scene, cyl(80, 80, 0.1), mat(0x1f9fcf, { roughness: 0.3 }), 0, -0.9, 0, false);
  add(scene, cyl(12, 13, 0.5), 0xf0dcae, 0, -0.55, 0, false);
  add(scene, cyl(8, 8.2, 0.4), 0xd9a56c, 0, -0.24, 0, false);

  // striped round court
  const grass = canvasTexture(1024, 1024, (g, w) => {
    g.fillStyle = '#62b83f';
    g.fillRect(0, 0, w, w);
    g.fillStyle = '#71c84a';
    for (let x = 0; x < w; x += 170) g.fillRect(x, 0, 85, w);
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = i % 2 ? '#ffffff12' : '#00000010';
      g.fillRect(Math.random() * w, Math.random() * w, 3, 7);
    }
  });
  const court = add(scene, new THREE.CircleGeometry(5.3, 72), mat(0xffffff, { map: grass }), 0, 0.005, 0, false);
  court.rotation.x = -Math.PI / 2;
  const ring = (inner, outer, color, y) => {
    const m = add(scene, new THREE.RingGeometry(inner, outer, 96), color, 0, y, 0, false);
    m.rotation.x = -Math.PI / 2;
  };
  ring(5.3, 5.42, 0xffffff, 0.008);
  ring(5.42, 6.3, 0x2c4d78, 0.006);
  ring(6.3, 6.42, 0xffffff, 0.008);

  const lettering = canvasTexture(1024, 128, (g, w, h) => {
    g.font = '900 84px "M PLUS Rounded 1c", system-ui';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#ffffffd0';
    g.fillText('SWING  PONG', w / 2, h / 2);
  });
  for (const a of [-0.55, 0.55, Math.PI - 0.55, Math.PI + 0.55]) {
    const sign = add(scene, new THREE.PlaneGeometry(3.4, 0.42),
      new THREE.MeshBasicMaterial({ map: lettering, transparent: true, depthWrite: false }),
      Math.sin(a) * -5.86, 0.012, Math.cos(a) * -5.86, false);
    sign.rotation.set(-Math.PI / 2, 0, a);
  }

  buildTable(scene);
  buildRailing(scene);
  const crowd = buildCrowd(scene);
  buildScenery(scene);

  return {
    update(t, excited) {
      crowd.forEach((person, i) => {
        person.position.y = excited ? Math.abs(Math.sin(t * 9 + i)) * 0.18 : Math.sin(t * 1.5 + i) * 0.012;
      });
    },
  };
}

function buildTable(scene) {
  const { halfW, halfL, h } = TABLE;
  add(scene, box(halfW * 2, 0.04, halfL * 2), mat(0xd9452f, { roughness: 0.45 }), 0, h - 0.04, 0);
  add(scene, box(halfW * 2 + 0.06, 0.09, halfL * 2 + 0.06), 0x252a33, 0, h - 0.11, 0);
  const line = (w, d, x, z) => add(scene, box(w, 0.004, d), 0xffffff, x, h - 0.018, z, false);
  for (const x of [-halfW + 0.012, halfW - 0.012]) line(0.024, halfL * 2, x, 0);
  line(0.008, halfL * 2, 0, 0);
  for (const z of [-halfL + 0.012, halfL - 0.012]) line(halfW * 2, 0.024, 0, z);

  const mesh = canvasTexture(512, 48, (g, w, ht) => {
    g.strokeStyle = '#ffffffc0';
    g.lineWidth = 2;
    for (let x = 0; x < w; x += 9) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, ht); g.stroke(); }
    for (let y = 0; y < ht; y += 9) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  });
  add(scene, new THREE.PlaneGeometry(halfW * 2 + 0.2, 0.14),
    new THREE.MeshBasicMaterial({ map: mesh, transparent: true, side: THREE.DoubleSide, depthWrite: false }),
    0, h + 0.05, 0, false);
  add(scene, box(halfW * 2 + 0.2, 0.022, 0.012), 0xffffff, 0, h + 0.125, 0);
  for (const x of [-halfW - 0.1, halfW + 0.1]) add(scene, box(0.035, 0.18, 0.035), 0x20242c, x, h + 0.05, 0);

  for (const x of [-halfW + 0.12, halfW - 0.12]) for (const z of [-halfL + 0.28, halfL - 0.28]) {
    add(scene, box(0.1, h - 0.14, 0.12), 0x2e3440, x, (h - 0.14) / 2, z).rotation.x = z > 0 ? -0.22 : 0.22;
    add(scene, box(0.2, 0.05, 0.26), 0x14171c, x, 0.03, z * 1.07);
  }
  for (const z of [-halfL + 0.35, halfL - 0.35]) add(scene, box(halfW * 2 - 0.2, 0.06, 0.07), 0x2e3440, 0, 0.3, z);
}

function buildRailing(scene) {
  const glass = new THREE.MeshStandardMaterial({ color: 0xcfefff, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false });
  add(scene, new THREE.CylinderGeometry(7.8, 7.8, 0.6, 72, 1, true), glass, 0, 0.3, 0, false);
  const rail = add(scene, new THREE.TorusGeometry(7.8, 0.045, 8, 96), 0xf3f6f8, 0, 0.64, 0, false);
  rail.rotation.x = Math.PI / 2;
  for (let i = 0; i < 40; i++) {
    const a = i / 40 * Math.PI * 2;
    add(scene, cyl(0.04, 0.04, 0.65, 8), 0x8c99a6, Math.cos(a) * 7.8, 0.32, Math.sin(a) * 7.8, false);
  }
}

function buildCrowd(scene) {
  const people = [];
  const shirts = [0xf2634a, 0x2f7de1, 0xffd23f, 0x7b61d9, 0x2fb67c, 0xf28fb4, 0xffffff, 0x35475f];
  const skins = [0xffd9b8, 0xe8b48a, 0xc68a5e, 0x8d5b3c];
  const hairs = [0x2a1c14, 0x6b3f22, 0xd9a441, 0x1b1b22, 0xb55233];
  const geo = { body: new THREE.CapsuleGeometry(0.13, 0.28, 3, 10), head: sphere(0.15), hair: new THREE.SphereGeometry(0.16, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), leg: cyl(0.045, 0.045, 0.3, 8) };
  for (let i = 0; i < 40; i++) {
    const a = i / 40 * Math.PI * 2 + (i % 3) * 0.03;
    const r = 6.75 + (i % 4) * 0.22;
    const g = new THREE.Group();
    g.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    g.lookAt(0, 0, 0);
    const person = new THREE.Group();
    add(person, geo.body, shirts[i % shirts.length], 0, 0.52, 0, false);
    add(person, geo.head, skins[i % skins.length], 0, 0.94, 0, false);
    add(person, geo.hair, hairs[i % hairs.length], 0, 0.96, -0.012, false).rotation.x = -0.35;
    for (const x of [-0.07, 0.07]) add(person, geo.leg, 0x39465c, x, 0.16, 0, false);
    g.add(person);
    scene.add(g);
    people.push(person);
  }
  return people;
}

function buildScenery(scene) {
  const leaf = new THREE.ConeGeometry(0.34, 1.7, 5);
  leaf.translate(0, 0.85, 0);
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * Math.PI * 2 + 0.2, r = 9.4 + (i % 3) * 0.9;
    const palm = new THREE.Group();
    palm.position.set(Math.cos(a) * r, -0.3, Math.sin(a) * r);
    const lean = (i % 2 ? 1 : -1) * 0.09;
    for (let s = 0; s < 6; s++) add(palm, cyl(0.1 - s * 0.007, 0.13 - s * 0.007, 0.52, 10), s % 2 ? 0x9a6a3e : 0x8a5c34, lean * s * s * 0.18, 0.26 + s * 0.5, 0);
    const top = new THREE.Group();
    top.position.set(lean * 6, 3.15, 0);
    for (let k = 0; k < 7; k++) {
      const holder = new THREE.Group();
      holder.rotation.y = k / 7 * Math.PI * 2;
      const blade = add(holder, leaf, k % 2 ? 0x2f9e4c : 0x43b85a);
      blade.scale.z = 0.18;
      blade.rotation.z = -1.9;
      top.add(holder);
    }
    palm.add(top);
    scene.add(palm);
  }
  const far = (geo, color, a, r, y) => add(scene, geo, color, Math.cos(a) * r, y, Math.sin(a) * r, false);
  for (let i = 0; i < 18; i++) {
    const a = i / 18 * Math.PI * 2, h = 5 + (i * 7) % 6;
    far(new THREE.ConeGeometry(6 + (i % 4) * 2, h, 7), i % 2 ? 0x4f9b78 : 0x5fae86, a, 42, h / 2 - 1.2);
  }
  for (let i = 0; i < 10; i++) {                       // white resort huts with coral roofs
    const a = i / 10 * Math.PI * 2 + 0.55;
    const hut = far(box(1.8, 1.1, 1.4), 0xfbf3e4, a, 15.5, 0.2);
    hut.lookAt(0, 0.2, 0);
    const roof = far(new THREE.ConeGeometry(1.45, 0.8, 4), i % 2 ? 0xf2634a : 0x2f7de1, a, 15.5, 1.15);
    roof.rotation.y = hut.rotation.y + Math.PI / 4;
  }
  const puff = sphere(1);
  const white = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2 + 0.1, y = 8 + (i % 3) * 2.5;
    for (let k = 0; k < 4; k++) far(puff, white, a + k * 0.035, 55, y + (k % 2) * 0.5).scale.set(2.2, 1.1 + (k % 2) * 0.5, 2.2);
  }
}
