// Pure game rules, shared by the screen, the phone and the tests.
export const TABLE = { halfW: 0.7625, halfL: 1.37, h: 0.76 };
export const END_Z = 1.7;    // where players stand
export const WINDOW = 0.22;  // seconds either side of the perfect hit; tune on real phones

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, u) => a + (b - a) * u;

// Feed gyro samples (deg/s). Returns a swing just after its peak, else null.
export function createDetector({ start = 300, cooldown = 200 } = {}) {
  let peak = 0, vec = null, last = -1e9;
  return (a, b, g, ms) => {
    const m = Math.hypot(a, b, g);
    if (!peak) {
      if (m > start && ms - last > cooldown) { peak = m; vec = [a, b, g]; }
      return null;
    }
    if (m > peak) { peak = m; vec = [a, b, g]; return null; }
    if (m > peak * 0.8) return null;
    const out = { peak, vec: vec.map(v => v / peak) };
    peak = 0; last = ms;
    return out;
  };
}

// ref is the player's own calibration forehand, so grip and phone model do not matter.
export function classify({ peak, vec }, ref) {
  const dot = vec[0] * ref[0] + vec[1] * ref[1] + vec[2] * ref[2];
  return {
    side: dot >= 0 ? 1 : -1,                  // 1 forehand, -1 backhand
    speed: clamp((peak - 300) / 900, 0, 1),
    lift: clamp(1 - Math.abs(dot), 0, 1),
  };
}

export const sideZ = p => (p === 0 ? END_Z : -END_Z);

// offset: seconds early (<0) or late (>0). Early pulls the ball further across.
export function makeShot(p, from, swing, offset) {
  const own = sideZ(p), dir = p === 0 ? 1 : -1;
  const aim = clamp(-swing.side * (0.25 - 0.45 * offset / WINDOW), -0.65, 0.65);
  const bounce = { x: aim * dir, z: -own * 0.45 };
  const reach = Math.abs(-own - bounce.z) / Math.max(0.1, Math.abs(bounce.z - from.z));
  const to = { x: clamp(bounce.x + (bounce.x - from.x) * reach, -1, 1), y: 1, z: -own };
  const T = 1.15 - 0.55 * swing.speed;
  return { from, bounce, to, t1: T * 0.65, t2: T * 0.35, T, arc: 0.25 + 0.45 * swing.lift, speed: swing.speed };
}

export function ballAt(s, t) {
  const first = t < s.t1;
  const u = first ? t / s.t1 : (t - s.t1) / s.t2;
  const a = first ? s.from : s.bounce, b = first ? s.bounce : s.to;
  const ya = first ? s.from.y : TABLE.h, yb = first ? TABLE.h : s.to.y;
  return {
    x: lerp(a.x, b.x, u),
    y: lerp(ya, yb, u) + (first ? s.arc : 0.2) * 4 * u * (1 - u),
    z: lerp(a.z, b.z, u),
  };
}

export const createMatch = target => ({ target, score: [0, 0] });

export function server({ target, score: [a, b] }) {
  const total = a + b, deuceAt = 2 * (target - 1);
  const deuce = a >= target - 1 && b >= target - 1;
  return (deuce ? target - 1 + total - deuceAt : Math.floor(total / 2)) % 2;
}

export function winner({ target, score }) {
  const i = score[0] > score[1] ? 0 : 1;
  return score[i] >= target && score[i] - score[1 - i] >= 2 ? i : null;
}
