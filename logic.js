// Pure game rules, shared by the screen, the phone and the tests.
export const TABLE = { halfW: 0.7625, halfL: 1.37, h: 0.76 };
export const END_Z = 1.7;    // where players stand
export const WINDOW = 0.22;  // seconds either side of the perfect hit; tune on real phones

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, u) => a + (b - a) * u;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const spinAmount = v => (Math.abs(v) < 0.15 ? 0 : clamp(v * 1.6, -1, 1));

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

// Two calibration swings (forehand, upward brush) give the player's own axes, so grip and
// phone model do not matter. The third axis (wrist twist) is at right angles to both.
// Returns null when the two swings were too alike to tell apart.
export function makeRef(f, upward) {
  const k = dot(upward, f);
  const raw = upward.map((x, i) => x - k * f[i]);
  const len = Math.hypot(...raw);
  if (len < 0.35) return null;
  const u = raw.map(x => x / len);
  const r = [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]];
  return { f, u, r };
}

export function classify({ peak, vec }, { f, u, r }) {
  return {
    side: dot(vec, f) >= 0 ? 1 : -1,          // 1 forehand, -1 backhand
    speed: clamp((peak - 300) / 900, 0, 1),
    top: spinAmount(dot(vec, u)),             // + topspin, - slice
    curve: spinAmount(dot(vec, r)),           // + curves to the hitter's right
  };
}

export const sideZ = p => (p === 0 ? END_Z : -END_Z);

// offset: seconds early (<0) or late (>0). Early pulls the ball further across.
export function makeShot(p, from, swing, offset) {
  const { side, speed, top = 0, curve = 0 } = swing;
  const own = sideZ(p), dir = p === 0 ? 1 : -1;
  const aim = clamp(-side * (0.25 - 0.45 * offset / WINDOW), -0.65, 0.65);
  const bounce = { x: aim * dir, z: -own * (0.45 + 0.12 * top) };
  const reach = Math.abs(-own - bounce.z) / Math.max(0.1, Math.abs(bounce.z - from.z));
  const to = {
    x: clamp(bounce.x + (bounce.x - from.x) * reach + curve * dir * 0.35, -1.1, 1.1),
    y: 1 + 0.12 * top,
    z: -own,
  };
  const flight = 1.15 - 0.55 * speed;
  const t1 = flight * 0.65, t2 = flight * 0.35 * (1 - 0.3 * top);
  return {
    from, bounce, to, t1, t2, T: t1 + t2,
    arc: 0.27 + 0.22 * Math.max(top, 0),
    bend: curve * dir * 0.4,
    speed, top, curve,
  };
}

export function ballAt(s, t) {
  const first = t < s.t1;
  const u = first ? t / s.t1 : (t - s.t1) / s.t2;
  const a = first ? s.from : s.bounce, b = first ? s.bounce : s.to;
  const ya = first ? s.from.y : TABLE.h, yb = first ? TABLE.h : s.to.y;
  return {
    x: lerp(a.x, b.x, u) - (first ? s.bend * 4 * u * (1 - u) : 0),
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
