import assert from 'node:assert/strict';
import { createDetector, makeRef, classify, makeShot, ballAt, createMatch, server, winner, TABLE } from './logic.js';

// detector: one swing fires once, just after the peak; slow moves never fire
const d = createDetector();
const fired = [100, 400, 900, 600, 200, 100].map((m, i) => d(m, 0, 0, i * 16)).filter(Boolean);
assert.equal(fired.length, 1);
assert.equal(fired[0].peak, 900);
assert.equal(createDetector()(200, 0, 0, 0), null);

// calibration and reading a swing: forehand/backhand, topspin/slice, curve
assert.equal(makeRef([1, 0, 0], [1, 0, 0]), null);
const ref = makeRef([1, 0, 0], [0.2, 0.98, 0]);
const read = vec => classify({ peak: 900, vec }, ref);
assert.equal(read([1, 0, 0]).side, 1);
assert.equal(read([-1, 0, 0]).side, -1);
assert.deepEqual([read([1, 0, 0]).top, read([1, 0, 0]).curve], [0, 0]);
assert.ok(read([0.6, 0.8, 0]).top > 0.9 && read([0.6, -0.8, 0]).top < -0.9);
assert.ok(read([0.6, 0, 0.8]).curve > 0.9 && read([0.6, 0, -0.8]).curve < -0.9);

// every shot clears the net and lands on the opponent's half
for (const p of [0, 1]) for (const side of [1, -1]) for (const speed of [0, 1])
  for (const off of [-0.22, 0, 0.22]) for (const top of [-1, 0, 1]) for (const curve of [-1, 0, 1]) {
    const z = p === 0 ? 1.7 : -1.7;
    const s = makeShot(p, { x: 0.5, y: 1, z }, { side, speed, top, curve }, off);
    assert.ok(Math.abs(s.bounce.x) < TABLE.halfW && Math.abs(s.bounce.z) < TABLE.halfL);
    assert.ok(Math.sign(s.bounce.z) === -Math.sign(z));
    assert.ok(ballAt(s, s.t1 * z / (z - s.bounce.z)).y > TABLE.h + 0.15, 'net');
  }

// curve bends the path mid-flight toward the hitter's right
const flat = makeShot(0, { x: 0, y: 1, z: 1.7 }, { side: 1, speed: 0.5 }, 0);
const hook = makeShot(0, { x: 0, y: 1, z: 1.7 }, { side: 1, speed: 0.5, curve: 1 }, 0);
assert.ok(ballAt(hook, hook.t1 / 2).x < ballAt(flat, flat.t1 / 2).x);
assert.ok(hook.to.x > flat.to.x);

// scoring: serve swaps every 2, every 1 at deuce, win by 2
const m = createMatch(6);
const at = (a, b) => ({ ...m, score: [a, b] });
assert.deepEqual([at(0, 0), at(1, 0), at(1, 1), at(2, 2)].map(server), [0, 0, 1, 0]);
assert.deepEqual([at(5, 5), at(6, 5), at(6, 6)].map(server), [1, 0, 1]);
assert.equal(winner(at(6, 5)), null);
assert.equal(winner(at(7, 5)), 0);
assert.equal(winner(at(4, 6)), 1);
console.log('all tests passed');
