// Home Day engine: the whole model runs here, in the visitor's browser. No server, no API.
export const BINS = [[0, 0.5], [0.5, 7.5], [7.5, 30.5], [30.5, 90.5]]; // days covered by the four "went home" answers
export const SETTLE = 14; // days between going home and any card being charged
const sig = z => 1 / (1 + Math.exp(-z));
const logit = p => Math.log(p / (1 - p));
const clip = (v, a, b) => Math.min(b, Math.max(a, v));

export function rng(seed) { // mulberry32, so every simulated run can be repeated
  let a = seed >>> 0;
  const u = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  u.normal = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
  return u;
}

// Same limits as training. Anything missing or out of range is pulled back to what the model has seen.
export function features(pet) {
  const n = (v, d) => Number.isFinite(+v) && v !== '' && v !== null ? +v : d;
  const age = clip(n(pet.age, 3), 0, 120), fee = clip(n(pet.fee, 0), 0, 500);
  return {
    age, log_age: Math.log1p(age), photos: clip(n(pet.photos, 1), 0, 10), fee, log_fee: Math.log1p(fee),
    qty: clip(n(pet.qty, 1), 1, 10), desc_len: Math.log1p(clip(n(pet.desc, 0), 0, 7000)),
    has_name: (pet.name || '').trim().length > 1 ? 1 : 0, has_video: pet.video ? 1 : 0,
    type: n(pet.type, 1), gender: n(pet.gender, 1), size: n(pet.size, 2), fur: n(pet.fur, 1), vacc: n(pet.vacc, 3),
    deworm: n(pet.deworm, 3), steril: n(pet.steril, 3), health: n(pet.health, 1), breed_kind: n(pet.breed_kind, 0), state_grp: n(pet.state_grp, 0)
  };
}

export class Model {
  constructor(j) { this.j = j; this.sd = j.rescuer_sd; }
  design(f) {
    return this.j.features.map(k => {
      if (k in f) return f[k];
      let m;
      if ((m = k.match(/^age_gt(\d+)$/))) return f.age > +m[1] ? 1 : 0;
      if (k === 'photo0') return f.photos === 0 ? 1 : 0;
      if (k === 'photo1') return f.photos === 1 ? 1 : 0;
      if (k.startsWith('dog_x_')) return f.type === 1 ? f[k.slice(6)] : 0;
      m = k.match(/^(.*)_(\d+)$/);
      return f[m[1]] === +m[2] ? 1 : 0;
    });
  }
  probs(pet) { // chance of: same day, 1-7, 8-30, 31-90 days, longer than that
    const v = this.design(features(pet));
    const z = this.j.coef.map((c, i) => c.reduce((s, w, j) => s + w * v[j], this.j.intercept[i]));
    const top = Math.max(...z), e = z.map(q => Math.exp(q - top)), t = e.reduce((a, b) => a + b);
    return e.map(q => q / t);
  }
  shifted(h, u) {
    const out = []; let s = 1;
    for (const hz of h) { const q = sig(logit(hz) + u); out.push(s * q); s *= 1 - q; }
    out.push(s); return out;
  }
  hazards(p) { // step chances that give back p once averaged over how much rescuers differ
    const tail = p.map((_, i) => p.slice(i).reduce((a, b) => a + b));
    const target = p.slice(0, 4).map((q, i) => clip(q / tail[i], 1e-6, 1 - 1e-6));
    let lo = target.map(logit);
    for (let it = 0; it < 25; it++) {
      const m = [0, 0, 0, 0, 0], h = lo.map(sig);
      this.j.nodes.forEach((x, i) => this.shifted(h, x * this.sd).forEach((q, k) => { m[k] += q * this.j.weights[i]; }));
      let s = 1;
      lo = lo.map((l, k) => { const hm = clip(m[k] / s, 1e-6, 1 - 1e-6); s -= m[k]; return l + logit(target[k]) - logit(hm); });
    }
    return lo.map(sig);
  }
}

export const homeBy = (p, day) => p.slice(0, 4).reduce((s, q, i) => s + q * clip((day - BINS[i][0]) / (BINS[i][1] - BINS[i][0]), 0, 1), 0);

// One possible future: a day each pet goes home (null = still waiting after 90 days). Pets of one rescuer share luck.
export function drawHomeDays(model, pets, haz, random) {
  const luck = {};
  return pets.map((pet, i) => {
    const u = luck[pet.shelter] ??= random.normal() * model.sd;
    const p = model.shifted(haz[i], u); let r = random();
    for (let k = 0; k < 4; k++) { if (r < p[k]) { const [a, b] = BINS[k]; return Math.max(0, Math.round(a + (b - a) * random())); } r -= p[k]; }
    return null;
  });
}

// How many pets, longest expected wait first, can share one match budget? K = homecomings the budget pays for.
export function planMatch(model, pets, K, { runs = 400, keep = 0.95, seed = 9 } = {}) {
  const rows = pets.map(pet => { const p = model.probs(pet); return { pet, p, q: 1 - p[4] }; }).sort((a, b) => a.q - b.q);
  const haz = rows.map(r => model.hazards(r.p)), R = rng(seed), Q = rng(seed + 1), n = rows.length;
  const okShared = new Float64Array(n), okAlone = new Float64Array(n);
  for (let b = 0; b < runs; b++) {
    const luck = {}; let c = 0, d = 0;
    for (let i = 0; i < n; i++) {
      const u = luck[rows[i].pet.shelter] ??= R.normal() * model.sd;
      if (R() < 1 - model.shifted(haz[i], u)[4]) c++;
      if (Q() < rows[i].q) d++;
      if (c <= K) okShared[i]++; if (d <= K) okAlone[i]++;
    }
  }
  const last = a => { let k = 0; while (k < n && a[k] / runs >= keep) k++; return k; };
  let sum = 0, avg = 0; while (avg < n && sum + rows[avg].q <= K) sum += rows[avg++].q;
  return { rows, model: last(okShared), alone: last(okAlone), average: avg, reserve: Math.min(K, n), keepAt: k => (k ? okShared[k - 1] / runs : 1) };
}
