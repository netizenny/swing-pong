// Original cartoon players with bent limbs and full-body swings.
// Local space: the player faces -z, +x is their right hand side.
import * as THREE from 'three';
import { add } from './world.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

// hand position, torso turn (+ is to the left), paddle direction
const pose = (hand, turn, aim) => ({ hand: V(...hand), turn, aim: V(...aim).normalize() });
const READY = pose([0.3, 0.98, -0.34], 0, [0.25, 0.7, -0.65]);
const FOREHAND = [
  pose([0.66, 0.82, 0.22], -0.85, [0.9, -0.1, 0.45]),   // backswing
  pose([0.52, 1.0, -0.46], 0.05, [0.95, 0.25, -0.2]),   // contact
  pose([-0.28, 1.45, -0.3], 0.85, [-0.55, 0.75, -0.35]), // follow through
];
const BACKHAND = [
  pose([-0.3, 0.92, -0.1], 0.75, [-0.9, -0.1, 0.35]),
  pose([0.02, 1.02, -0.52], 0, [-0.8, 0.45, -0.4]),
  pose([0.7, 1.35, -0.26], -0.7, [0.75, 0.65, -0.1]),
];

const blend = (a, b, u) => ({
  hand: a.hand.clone().lerp(b.hand, u),
  turn: a.turn + (b.turn - a.turn) * u,
  aim: a.aim.clone().lerp(b.aim, u).normalize(),
});
const ease = u => u * u * (3 - 2 * u);

// topspin brushes low to high, slice chops high to low
function shaped(keys, top) {
  return keys.map((k, i) => {
    const lift = i === 0 ? -0.32 * top : i === 2 ? 0.32 * top : 0;
    return { ...k, hand: k.hand.clone().add(V(0, lift, 0)) };
  });
}

function swingPose(from, side, top, t) {
  const [back, contact, follow] = shaped(side > 0 ? FOREHAND : BACKHAND, top);
  if (t < 0.05) return blend(from, back, t / 0.05);
  if (t < 0.11) return blend(back, contact, (t - 0.05) / 0.06);
  if (t < 0.24) return blend(contact, follow, ease((t - 0.11) / 0.13));
  if (t < 0.45) return follow;
  return blend(follow, READY, ease(Math.min(1, (t - 0.45) / 0.3)));
}

// stretch a unit cylinder between two points
function bone(mesh, a, b) {
  const d = b.clone().sub(a);
  mesh.position.copy(a).addScaledVector(d, 0.5);
  mesh.scale.set(1, d.length(), 1);
  mesh.quaternion.setFromUnitVectors(UP, d.normalize());
}

// two-bone limb: find the elbow or knee, bent toward `pole`
function joint(root, target, a, b, pole) {
  const d = target.clone().sub(root);
  const len = Math.min(d.length(), a + b - 0.001);
  d.normalize();
  const along = (a * a - b * b + len * len) / (2 * len);
  const side = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
  const mid = root.clone().addScaledVector(d, along).addScaledVector(side, Math.sqrt(Math.max(0, a * a - along * along)));
  return [mid, root.clone().addScaledVector(d, len)];
}

export function makePlayer(look) {
  const root = new THREE.Group();
  const own = new Map();   // per-player materials so one player can be see-through
  const m = color => {
    if (!own.has(color)) own.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.75, transparent: true }));
    return own.get(color);
  };
  const ball = (r, color, parent, x = 0, y = 0, z = 0) => add(parent, new THREE.SphereGeometry(r, 20, 14), m(color), x, y, z);
  const limb = (r1, r2, color) => add(root, new THREE.CylinderGeometry(r2, r1, 1, 12), m(color));

  const torso = new THREE.Group();
  torso.position.y = 0.64;
  root.add(torso);
  add(torso, new THREE.CapsuleGeometry(0.17, 0.24, 6, 18), m(look.shirt), 0, 0.2, 0);
  add(torso, new THREE.CylinderGeometry(0.176, 0.176, 0.07, 18), m(look.trim), 0, 0.22, 0);
  add(torso, new THREE.CylinderGeometry(0.172, 0.16, 0.14, 18), m(look.shorts), 0, 0, 0);

  const head = new THREE.Group();
  head.position.y = 0.73;
  torso.add(head);
  ball(0.235, look.skin, head);
  for (const x of [-0.082, 0.082]) {
    ball(0.047, 0xffffff, head, x, 0.015, -0.2).scale.set(1, 1.25, 0.5);
    ball(0.026, 0x23150f, head, x, 0.012, -0.225).scale.set(1, 1.3, 0.5);
    add(head, new THREE.BoxGeometry(0.085, 0.018, 0.02), m(look.hair), x, 0.095, -0.215).rotation.z = x > 0 ? 0.12 : -0.12;
    ball(0.045, look.skin, head, x * 2.85, -0.01, 0);
  }
  ball(0.028, look.skin, head, 0, -0.045, -0.232);
  add(head, new THREE.TorusGeometry(0.05, 0.011, 8, 16, Math.PI), m(0x8f3b30), 0, -0.095, -0.213).rotation.z = Math.PI;
  add(head, new THREE.SphereGeometry(0.247, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.55), m(look.hair), 0, 0.012, 0.012).rotation.x = 0.5;
  if (look.cap) {
    add(head, new THREE.SphereGeometry(0.256, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.36), m(look.cap), 0, 0.022, 0);
    add(head, new THREE.BoxGeometry(0.2, 0.025, 0.14), m(look.cap), 0, 0.125, -0.27).rotation.x = 0.12;
  } else {
    ball(0.11, look.hair, head, 0, 0.13, 0.2);   // ponytail bun
  }

  const arms = [limb(0.062, 0.05, look.shirt), limb(0.046, 0.038, look.skin), limb(0.062, 0.05, look.shirt), limb(0.046, 0.038, look.skin)];
  const hands = [ball(0.058, look.skin, root), ball(0.058, look.skin, root)];
  const legs = [limb(0.085, 0.065, look.shorts), limb(0.056, 0.045, look.skin), limb(0.085, 0.065, look.shorts), limb(0.056, 0.045, look.skin)];
  const shoes = [ball(0.095, 0xffffff, root), ball(0.095, 0xffffff, root)];
  shoes.forEach(s => s.scale.set(0.85, 0.6, 1.45));

  const paddle = new THREE.Group();
  add(paddle, new THREE.CylinderGeometry(0.022, 0.026, 0.13, 10), m(0xc58a4c), 0, 0.02, 0);
  const blade = add(paddle, new THREE.CylinderGeometry(0.135, 0.135, 0.024, 36), m(look.paddle), 0, 0.2, 0);
  blade.rotation.x = Math.PI / 2;
  add(blade, new THREE.TorusGeometry(0.135, 0.012, 8, 36), m(0x23262e)).rotation.x = Math.PI / 2;
  root.add(paddle);

  let swing = null;           // { at, side, top, from }
  let current = READY;
  let stride = 0;

  return {
    root,
    hit(side, top, now) { swing = { at: now - 0.07, side, top, from: current }; },
    tip(target) { return paddle.localToWorld(target.set(0, 0.32, 0)); },
    swinging: now => swing && now - swing.at < 0.4,
    fade(opacity) {
      own.forEach(mt => { mt.opacity = opacity; mt.depthWrite = opacity === 1; });
    },
    // ready: {side, amount} winds up before the ball arrives. speed: sideways movement this frame.
    update(now, ready, speed) {
      let p;
      if (swing && now - swing.at < 0.75) p = swingPose(swing.from, swing.side, swing.top, now - swing.at);
      else if (ready) p = blend(READY, (ready.side > 0 ? FOREHAND : BACKHAND)[0], ready.amount * 0.75);
      else p = READY;
      current = p = blend(current, p, swing && now - swing.at < 0.3 ? 1 : 0.3);

      stride += Math.abs(speed) * 14;
      const bounce = Math.sin(now * 5) * 0.012 + Math.abs(Math.sin(stride)) * Math.min(0.05, Math.abs(speed) * 2);
      const hipY = 0.64 + bounce - 0.035;
      torso.position.y = hipY;
      torso.rotation.set(-0.2, p.turn, -p.turn * 0.1);
      head.rotation.set(0.16, -p.turn * 0.7, 0);
      torso.updateMatrix();

      const at = v => v.applyMatrix4(torso.matrix);
      const sr = at(V(0.2, 0.36, 0)), sl = at(V(-0.2, 0.36, 0));
      const offhand = V(-0.36, 0.95 + p.turn * 0.12, -0.24 + p.turn * 0.18);
      [[sr, p.hand, V(0.6, -1, 0.5), 0], [sl, offhand, V(-0.8, -1, 0.3), 1]].forEach(([s, h, pole, i]) => {
        const [elbow, hand] = joint(s, h, 0.27, 0.28, pole);
        bone(arms[i * 2], s, elbow);
        bone(arms[i * 2 + 1], elbow, hand);
        hands[i].position.copy(hand);
      });
      [1, -1].forEach((sign, i) => {
        const step = Math.sin(stride + (i ? Math.PI : 0)) * Math.min(0.16, Math.abs(speed) * 6);
        const foot = V(sign * 0.23 + step * Math.sign(speed), 0.07 + Math.max(0, step) * 0.5, sign * -0.05);
        const hip = V(sign * 0.1, hipY, 0);
        const [knee, ankle] = joint(hip, foot, 0.31, 0.32, V(sign * 0.3, 0, -1));
        bone(legs[i * 2], hip, knee);
        bone(legs[i * 2 + 1], knee, ankle);
        shoes[i].position.set(ankle.x, ankle.y - 0.015, ankle.z - 0.04);
      });

      paddle.position.copy(hands[0].position);
      paddle.quaternion.setFromUnitVectors(UP, p.aim);
    },
  };
}
