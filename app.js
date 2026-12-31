import { Model, homeBy, drawHomeDays, planMatch, rng, SETTLE } from './engine.js';

const $ = (s, r = document) => r.querySelector(s), main = $('#main'), dlg = $('#dlg');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const rm = n => 'RM' + Math.round(n).toLocaleString('en-US');
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const [json, basePets, results] = await Promise.all(['model.json', 'pets.json', 'results.json'].map(f => fetch(f).then(r => r.json())));
const model = new Model(json);
const TERM = 90, DEFAULT_MATCH = { budget: 300, cap: 50 };

// ---- state: this browser only
const KEY = 'homeday-v1';
const fresh = () => ({ day: 0, seed: 7, added: [], promises: [], food: {}, match: DEFAULT_MATCH });
let S = fresh();
try { const o = JSON.parse(localStorage.getItem(KEY)); if (o && Array.isArray(o.promises) && Array.isArray(o.added)) S = { ...fresh(), ...o }; } catch { /* start clean */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* private mode: keep going without saving */ } };
let sayTimer; const say = t => { $('#say').textContent = t; clearTimeout(sayTimer); sayTimer = setTimeout(() => { $('#say').textContent = ''; }, 3200); };

const pets = () => [...basePets, ...S.added];
const info = new Map();
const look = pet => { const k = JSON.stringify(pet); if (!info.has(k)) { const p = model.probs(pet); info.set(k, { p, h: model.hazards(p) }); } return info.get(k); };
const homeDay = () => { const l = pets(), d = drawHomeDays(model, l, l.map(p => look(p).h), rng(S.seed)); return Object.fromEntries(l.map((p, i) => [p.id, d[i]])); };
const matched = () => { const l = pets(), plan = planMatch(model, l, Math.floor(S.match.budget / S.match.cap)); return new Set(plan.rows.slice(0, plan.model).map(r => r.pet.id)); };

const ageText = m => m < 12 ? plural(m, 'month') : plural(Math.floor(m / 12), 'year') + (m % 12 && m < 36 ? ` ${m % 12} mo` : '');
const kind = p => p.type === 1 ? 'dog' : 'cat';
const tenths = q => Math.max(1, Math.min(9, Math.round(q * 10)));
function waitLine(pet) {
  const { p } = look(pet), m1 = homeBy(p, 30), m3 = 1 - p[4], group = pet.qty > 1 ? 'listings' : kind(pet) + 's';
  if (m3 < .5) return `Most ${group} like this wait more than 3 months.`;
  if (m1 >= .5) return `About ${tenths(m1)} in 10 ${group} like this go home within a month.`;
  return `About ${tenths(m3)} in 10 ${group} like this go home within 3 months.`;
}
const pic = (p, cls = 'pic') => p.photo || basePets.includes(p) ? `<img class="${cls}" src="${p.photo ? esc(p.photo) : `pets/${p.id}.jpg`}" alt="${esc(p.name)}, ${ageText(p.age)} old ${kind(p)}" loading="lazy" width="640" height="640">` : `<svg class="${cls}" viewBox="0 0 100 100" role="img" aria-label="No photo yet"><rect width="100" height="100" fill="#dfe8ea"/><text x="50" y="54" text-anchor="middle" font-size="9">No photo yet</text></svg>`;

function statusOf(pr, days = homeDay()) {
  const d = days[pr.pet], since = S.day;
  if (d === null || d === undefined || d > TERM) return since >= TERM ? { k: 'end', t: 'Promise ended. You paid nothing.' } : { k: 'wait', t: 'Still waiting for a home' };
  if (since < d) return { k: 'wait', t: 'Still waiting for a home' };
  if (since < d + SETTLE) return { k: 'home', t: `Went home on day ${d}. Settling in until day ${d + SETTLE}.` };
  return { k: 'paid', t: `Home for good. ${rm(pr.amount)} charged on day ${d + SETTLE}.` };
}

// ---- pages
const page = {};
page.pets = () => {
  const m = matched(), sums = {}; S.promises.forEach(p => { (sums[p.pet] ??= { n: 0, t: 0 }).n++; sums[p.pet].t += p.amount; });
  const list = pets().slice().sort((a, b) => look(b).p[4] - look(a).p[4]);
  main.innerHTML = `<h1>Promise now.<br>Pay the day they go home.</h1>
  <p class="lead">Choose an animal and an amount. You are charged only after it has been adopted and has had ${SETTLE} days to settle in. If it isn't adopted within ${TERM} days, you pay nothing.</p>
  <section><h2>Waiting for a home</h2><p class="soft">The ones we expect to wait longest come first.</p>
  <div class="grid">${list.map(p => `<article class="pet">${pic(p)}<div><h3>${esc(p.name)}</h3><p class="soft small">${ageText(p.age)} · ${esc(p.shelter)}</p><p>${esc(p.blurb)}</p><p class="wait small">${waitLine(p)}</p>
  ${m.has(p.id) ? `<p><span class="tag">Doubled by a sponsor, up to ${rm(S.match.cap)}</span></p>` : ''}${sums[p.id] ? `<p class="small">You promised ${rm(sums[p.id].t)}</p>` : ''}
  <button data-promise="${esc(p.id)}">Promise for ${esc(p.name)}</button></div></article>`).join('')}</div></section>`;
};

function openPromise(id) {
  const pet = pets().find(p => p.id === id); if (!pet) return;
  const { p } = look(pet), on = matched().has(id);
  dlg.innerHTML = `<form method="dialog"><div class="top">${pic(pet, '')}<div><h2 id="dlgt">A promise for ${esc(pet.name)}</h2><p class="soft small">${ageText(pet.age)} · ${esc(pet.shelter)}</p></div></div>
  <fieldset><legend>On the day they go home I'll give</legend><div class="pick">${[10, 25, 50, 100].map(a => `<label><input type="radio" name="a" value="${a}" ${a === 25 ? 'checked' : ''}><b>${rm(a)}</b></label>`).join('')}</div></fieldset>
  <fieldset><legend>And for food while they wait, today</legend><div class="pick">${[0, 5, 15].map(a => `<label><input type="radio" name="f" value="${a}" ${a === 0 ? 'checked' : ''}><b>${a ? rm(a) : 'Nothing now'}</b></label>`).join('')}</div></fieldset>
  <h3>When would I be charged?</h3><div class="chance">${[30, 60, 90].map(d => { const q = Math.round(homeBy(p, d) * 100); return `<span>Home within ${d} days</span><span class="bar"><i style="width:${q}%"></i></span><b>${q} in 100</b>`; }).join('')}</div>
  <p class="small soft">Estimated from past listings of similar animals. The charge follows ${SETTLE} days after they go home.</p>
  ${on ? `<p><span class="tag">A sponsor doubles the first ${rm(S.match.cap)}</span></p>` : ''}
  <p class="mock">Practice card ending 4242. This demo never asks for real card details.</p>
  <div class="row" style="margin-top:16px"><button value="ok">Make the promise</button><button class="alt" value="no">Not now</button></div></form>`;
  dlg.returnValue = ''; dlg.showModal();
  dlg.onclose = () => {
    if (dlg.returnValue !== 'ok') return;
    const f = new FormData($('form', dlg)), amount = +f.get('a'), food = +f.get('f');
    const old = S.promises.find(x => x.pet === id && statusOf(x).k === 'wait');
    if (old) old.amount += amount; else S.promises.push({ pet: id, amount, match: on ? Math.min(amount, S.match.cap) : 0, made: S.day });
    if (old && on) old.match = Math.min(old.amount, S.match.cap);
    if (food) S.food[id] = (S.food[id] || 0) + food;
    save(); render(); say(`${rm(amount)} promised for ${pet.name}${food ? `, ${rm(food)} sent for food` : ''}.`);
  };
}

page.promises = () => {
  const days = homeDay(), by = Object.fromEntries(pets().map(p => [p.id, p])), rows = S.promises.filter(p => by[p.pet]).map(p => ({ ...p, pet: by[p.pet], s: statusOf(p, days) }));
  const paid = rows.filter(r => r.s.k === 'paid').reduce((a, r) => a + r.amount, 0), mt = rows.filter(r => r.s.k === 'paid').reduce((a, r) => a + r.match, 0);
  const open = rows.filter(r => r.s.k === 'wait' || r.s.k === 'home').reduce((a, r) => a + r.amount, 0), food = Object.values(S.food).reduce((a, b) => a + b, 0);
  main.innerHTML = `<h1>My promises</h1>${rows.length ? `<div class="nums"><div><div class="big">${rm(open)}</div><p>still promised</p></div><div><div class="big">${rm(paid)}</div><p>charged after going home</p></div><div><div class="big">${rm(mt)}</div><p>added by a sponsor</p></div><div><div class="big">${rm(food)}</div><p>sent for food</p></div></div>
  <div class="panel"><div class="row"><h2 style="margin-right:auto">Day ${S.day}</h2><button id="skip" ${S.day >= 120 ? 'disabled' : ''}>Skip ahead 15 days</button><button class="alt" id="again">Start over</button></div><p class="small soft">Nobody wants to wait 90 days to test a demo. Skipping plays out one possible future, drawn from the same estimates.</p>
  ${rows.some(r => r.s.k === 'home') ? `<div class="homes">${rows.filter(r => r.s.k === 'home').map(r => `<div>${pic(r.pet, 'thumb')}<b>${esc(r.pet.name)} has gone home!</b></div>`).join('')}</div>` : ''}
  <div class="scroll"><table><thead><tr><th>Animal</th><th class="n">Promise</th><th>What happened</th></tr></thead><tbody>${rows.map(r => `<tr><td><div class="who">${pic(r.pet, 'thumb')}<span><b>${esc(r.pet.name)}</b><br><span class="small soft">${esc(r.pet.shelter)}</span></span></div></td><td class="n">${rm(r.amount)}</td><td><span class="st ${r.s.k}">${r.s.t}</span></td></tr>`).join('')}</tbody></table></div></div>` : `<p class="lead">Nothing here yet. Choose an animal and make a promise. You can then skip ahead in time and watch what happens.</p><a class="btn" href="#pets">See the animals</a>`}`;
};

const OPT = { type: [['1', 'Dog'], ['2', 'Cat']], gender: [['1', 'Male'], ['2', 'Female'], ['3', 'Mixed group']], size: [['1', 'Small'], ['2', 'Medium'], ['3', 'Large'], ['4', 'Extra large']], fur: [['1', 'Short'], ['2', 'Medium'], ['3', 'Long']], yn: [['1', 'Yes'], ['2', 'No'], ['3', 'Not sure']], health: [['1', 'Healthy'], ['2', 'Minor injury or illness'], ['3', 'Serious injury or illness']], breed_kind: [['0', 'Mixed breed'], ['1', 'Domestic cat, no breed'], ['2', 'Named breed']] };
const draft = { name: 'Lada', type: 1, age: 20, gender: 2, size: 2, fur: 1, vacc: 1, deworm: 1, steril: 1, health: 1, breed_kind: 0, state_grp: 0, photos: 2, fee: 0, qty: 1, desc: 0, shelter: 'Rumah Kedua', blurb: 'Quiet with strangers, silly with friends.' };
page.rescuers = () => {
  const sel = (k, t, o) => `<label>${t}<select name="${k}">${o.map(([v, n]) => `<option value="${v}" ${String(draft[k]) === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`;
  const num = (k, t, a, b) => `<label>${t}<input name="${k}" type="number" inputmode="numeric" min="${a}" max="${b}" value="${draft[k]}" required></label>`;
  main.innerHTML = `<h1>For rescuers</h1><p class="lead">List an animal the way you already do. You'll see how long the wait may be and when promised money is likely to reach you.</p>
  <div class="two"><form class="panel form" id="f"><h2 class="wide">New animal</h2><label class="wide">Name<input name="name" maxlength="30" value="${esc(draft.name)}"></label><label class="wide">One line about them<input name="blurb" maxlength="110" value="${esc(draft.blurb)}"></label>
  ${sel('type', 'Animal', OPT.type)}${num('age', 'Age <span>in months</span>', 0, 240)}${sel('breed_kind', 'Breed', OPT.breed_kind)}${sel('gender', 'Sex', OPT.gender)}${sel('size', 'Grown size', OPT.size)}${sel('fur', 'Coat', OPT.fur)}${sel('health', 'Health', OPT.health)}${sel('vacc', 'Vaccinated', OPT.yn)}${sel('deworm', 'Dewormed', OPT.yn)}${sel('steril', 'Neutered', OPT.yn)}${num('photos', 'Photos', 0, 30)}${num('fee', 'Adoption fee <span>in RM</span>', 0, 3000)}${num('qty', 'Animals in this listing', 1, 20)}
  <div class="wide row"><button>Add to the demo</button><span class="small soft">Saved in this browser only.</span></div></form>
  <div><div class="panel" id="out" aria-live="polite"></div><div class="panel" id="cash" style="margin-top:22px"></div></div></div>`;
  const f = $('#f'), read = () => { for (const [k, v] of new FormData(f)) draft[k] = ['name', 'blurb'].includes(k) ? v : v === '' ? '' : +v; draft.desc = String(draft.blurb).length; return { ...draft }; };
  const upd = () => { const pet = read(), { p } = look(pet); $('#out').innerHTML = `<h2>${esc(pet.name) || 'This animal'}</h2><p class="lead">${waitLine(pet)}</p><div class="chance">${[7, 30, 90].map(d => { const q = Math.round(homeBy(p, d) * 100); return `<span>Home within ${d} days</span><span class="bar"><i style="width:${q}%"></i></span><b>${q} in 100</b>`; }).join('')}</div><p class="small soft">This describes past listings that looked similar. It can't see temperament, photo quality or how busy your page is, and changing a box here won't by itself change how soon someone adopts.</p>`; };
  f.oninput = upd; f.onsubmit = e => { e.preventDefault(); const pet = read(); pet.id = 'n' + Date.now(); pet.name = pet.name.trim() || 'No name yet'; S.added.push(pet); save(); say(`${pet.name} is on the Pets page.`); location.hash = 'pets'; };
  upd(); cash();
};

function cash() { // promised money for one shelter, with the shelter's own luck included
  const shelter = 'Paws of Bangi', l = pets().filter(p => p.shelter === shelter), per = 120, B = 2000, R = rng(21), h = l.map(p => look(p).h);
  const t = { 30: [], 60: [], 90: [] };
  for (let b = 0; b < B; b++) { const d = drawHomeDays(model, l, h, R); for (const k in t) t[k].push(d.filter(x => x !== null && x + SETTLE <= +k + SETTLE).length * per); }
  const q = (a, z) => a.slice().sort((x, y) => x - y)[Math.floor(z * (a.length - 1))];
  $('#cash').innerHTML = `<h2>Money on its way</h2><p>${shelter} has ${plural(l.length, 'listing')} with ${rm(per)} promised on each.</p><div class="scroll"><table><thead><tr><th>Homecomings by</th><th class="n">Expect</th><th class="n">Plan for between</th></tr></thead><tbody>${Object.entries(t).map(([k, a]) => `<tr><td>day ${k}</td><td class="n">${rm(a.reduce((x, y) => x + y) / B)}</td><td class="n">${rm(q(a, .05))} and ${rm(q(a, .95))}</td></tr>`).join('')}</tbody></table></div><p class="small soft">The range is wide because it is honest. Two shelters with the same animals can have very different months. Money lands ${SETTLE} days after each homecoming.</p>`;
}

// a made-up pool for the sponsor page: jittered copies of the demo animals spread over 40 invented shelters
const pool = (() => { const R = rng(33); return Array.from({ length: 320 }, (_, i) => { const b = basePets[Math.floor(R() * basePets.length)]; return { ...b, id: 'p' + i, age: Math.max(1, Math.round(b.age * (.5 + R()))), photos: 1 + Math.floor(R() * 6), shelter: 'shelter ' + Math.floor(R() ** 1.6 * 40) }; }); })();
let sp = { budget: 2500, cap: 50 };
page.sponsors = () => {
  main.innerHTML = `<h1>For sponsors</h1><p class="lead">You double each promise, up to a limit per animal, and pay only for animals that go home. Not all of them will within ${TERM} days, so one budget can safely stand behind more animals than it could pay for at once.</p>
  <div class="two"><form class="panel" id="sf"><label>Budget for the next ${TERM} days <span id="bv"></span><input type="range" name="budget" min="500" max="5000" step="250" value="${sp.budget}"></label><br><label>Most you'd add per animal <span id="cv"></span><input type="range" name="cap" min="25" max="100" step="25" value="${sp.cap}"></label><p class="small soft">The pool here is ${pool.length} made-up listings from 40 made-up shelters.</p></form><div class="panel" id="so" aria-live="polite"></div></div>
  <section class="panel" id="hist"></section>
  <section class="panel"><h2>Did this hold up on real listings?</h2><p>We tried it 300 times on real past listings from rescuers the model had not seen, with a budget for 50 homecomings.</p><div class="scroll"><table><thead><tr><th>How animals are chosen</th><th class="n">Animals covered</th><th class="n">Budget used</th><th class="n">Ran out of money</th></tr></thead><tbody>${results.match.map(r => `<tr class="${r.rule === 'rescuer' ? 'on' : ''}"><td>${({ reserve: 'Set aside the full amount for every animal', average: 'Go by the average forecast', indep: 'Allow for luck, animal by animal', rescuer: 'Home Day: also allow for differences between rescuers' })[r.rule]}</td><td class="n">${Math.round(r.pets)}</td><td class="n">${Math.round(r.used * 100)}%</td><td class="n">${Math.round(r.broken * 100)}%</td></tr>`).join('')}</tbody></table></div><p class="small soft">We aimed for 5% and got 7%. If a budget does run short, late homecomings are paid first from the next sponsor budget, and donors' own promises are never affected.</p></section>`;
  const f = $('#sf'); let timer;
  const upd = () => {
    sp = { budget: +f.budget.value, cap: +f.cap.value }; $('#bv').textContent = rm(sp.budget); $('#cv').textContent = rm(sp.cap);
    const K = Math.floor(sp.budget / sp.cap), plan = planMatch(model, pool, K), chosen = plan.rows.slice(0, plan.model), h = chosen.map(r => model.hazards(r.p)), R = rng(77), N = 500;
    const c = Array.from({ length: N }, () => drawHomeDays(model, chosen.map(r => r.pet), h, R).filter(d => d !== null).length), over = c.filter(x => x > K).length;
    $('#so').innerHTML = `<div class="big">${plural(plan.model, 'animal')}</div><p>get a doubled promise. Setting aside the full ${rm(sp.cap)} for each would cover only ${plan.reserve}.</p><p>We expect to spend about <b>${rm(c.reduce((a, b) => a + b, 0) / N * sp.cap)}</b> of your ${rm(sp.budget)}. The rest rolls into the next ${TERM} days.</p><button id="use">Use this on the Pets page</button>`;
    $('#use').onclick = () => { S.match = { budget: Math.max(sp.cap, Math.round(sp.budget * pets().length / pool.length / sp.cap) * sp.cap), cap: sp.cap }; save(); say(`Set for the ${pets().length} animals in this demo, scaled to ${rm(S.match.budget)}.`); };
    $('#hist').innerHTML = `<h2>500 possible seasons</h2><p>Each bar counts how often that many matched animals went home. In ${over} of ${N} seasons, more went home than the budget pays for.</p>${hist(c, K)}`;
  };
  f.oninput = () => { clearTimeout(timer); $('#bv').textContent = rm(f.budget.value); $('#cv').textContent = rm(f.cap.value); timer = setTimeout(upd, 120); }; f.onsubmit = e => e.preventDefault(); upd();
};
function hist(c, K) {
  const a = Math.min(...c), b = Math.max(...c, K + 2), w = Math.max(1, Math.ceil((b - a + 1) / 36)), n = Math.ceil((b - a + 1) / w), v = Array(n).fill(0); c.forEach(x => v[Math.floor((x - a) / w)]++);
  const W = 900, H = 250, m = Math.max(...v), bw = W / n, y = q => 200 - q / m * 165, X = (K + 1 - a) / w * bw;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Homecomings per season, from ${a} to ${Math.max(...c)}, budget pays for ${K}">${v.map((q, i) => q ? `<rect x="${i * bw + 1}" y="${y(q)}" width="${bw - 2}" height="${200 - y(q)}" rx="3" fill="${a + i * w > K ? '#a3361f' : '#0b5c5c'}"><title>${a + i * w}${w > 1 ? ' to ' + (a + i * w + w - 1) : ''} homecomings: ${q} seasons</title></rect>` : '').join('')}<line x1="0" x2="${W}" y1="200.5" y2="200.5" stroke="#8b9ca3"/><line x1="${X}" x2="${X}" y1="14" y2="206" stroke="#14262e" stroke-width="2"/><text x="${X - 8}" y="26" text-anchor="end" font-size="17" font-weight="700">Budget pays for ${K}</text><text x="0" y="224" font-size="16">${a}</text><text x="${W}" y="224" font-size="16" text-anchor="end">${b}</text><text x="${W / 2}" y="242" font-size="16" text-anchor="middle">Matched animals that went home within 90 days</text></svg>`;
}

page.proof = () => {
  const r = results, cal = r.calibration, P = 360, x = q => 40 + q * 300, y = q => 320 - q * 300;
  main.innerHTML = `<h1>How we know</h1><p class="lead">The estimates come from 14,993 past PetFinder.my listings by 5,595 rescuers. Every number here was measured on rescuers the model had never seen.</p>
  <div class="two"><section class="panel" style="margin:0"><h2>When it says 7 in 10, is it 7 in 10?</h2><svg viewBox="0 0 ${P} 366" role="img" aria-label="Estimated against actual share home within 90 days, ten groups, close to the diagonal"><line x1="${x(0)}" y1="${y(0)}" x2="${x(1)}" y2="${y(1)}" stroke="#b4c1c6" stroke-width="2" stroke-dasharray="5 5"/>${[0, .5, 1].map(q => `<text x="${x(q)}" y="340" font-size="13" text-anchor="middle">${q * 100}%</text><text x="34" y="${y(q) + 4}" font-size="13" text-anchor="end">${q * 100}%</text>`).join('')}${cal.map(([a, b]) => `<circle cx="${x(a)}" cy="${y(b)}" r="7" fill="#0b5c5c" stroke="#fff" stroke-width="2"><title>Estimated ${(a * 100).toFixed(0)}%, actual ${(b * 100).toFixed(0)}%</title></circle>`).join('')}<text x="${x(.5)}" y="360" font-size="14" text-anchor="middle">Estimated share home in 90 days</text><text x="52" y="34" font-size="14">Actual share</text></svg><p class="small soft">Listings sorted into ten equal groups by estimate. On the dashed line, estimate and outcome agree.</p></section>
  <section class="panel" style="margin:0"><h2>Two rescuers, two very different months</h2><p>We forecast 90-day homecomings for ${r.shelters} rescuers with 20 or more listings, giving each a range meant to be right 9 times in 10.</p><div class="nums"><div><div class="big" style="color:var(--soft)">${Math.round(r.cover.indep * 100)}%</div><p>were inside the range if animals are treated one by one</p></div><div><div class="big" style="color:var(--door)">${Math.round(r.cover.rescuer * 100)}%</div><p>were inside the range once each rescuer can run fast or slow</p></div></div><p>The second range is about three times as wide. A shelter planning its food bill needs the wide one.</p></section></div>
  <div class="two"><section class="panel" style="margin:0"><h2>What stops cheating?</h2><p>Paying on adoption could tempt someone to report a homecoming that never happened. In a live service three things would stand in the way: the adopter confirms with their own code, nothing is charged for ${SETTLE} days, and each animal's payout is capped. This demo shows the wait and the sponsor cap, but not the code.</p><p>A speed check also flags rescuers whose animals go home implausibly fast. It is a weak helper, and we would rather say so. With 20 or more listings it caught ${Math.round(r.fraud['20-500']['60% faked'].caught_at_2pct_false_alarm * 100)}% of rescuers faking 6 in 10 homecomings, but only ${Math.round(r.fraud['20-500']['30% faked'].caught_at_2pct_false_alarm * 100)}% of those faking 3 in 10, while wrongly flagging 2% of real rescuers.</p></section>
  <section class="panel" style="margin:0"><h2>What we don't know</h2><p>We have not tested this with real donors, so we can't say that more people would promise than give today. The listings are several years old and from Malaysia. They record how soon an animal was adopted, not whether it stayed. For people who list a single animal, our estimates run about 11 points too hopeful. Listings by the same rescuer share habits we can't see, which is exactly why the ranges are wide.</p><p class="small soft">Adoption data: PetFinder.my Adoption Prediction, via Kaggle. No listing or photo from it appears on this site. The animals pictured were generated.</p></section></div>
  <section class="panel"><h2>What it costs, what it brings in</h2><form class="form" id="ec"><label>People visiting in a month<input name="n" type="number" min="100" max="1000000" value="1000"></label><label>Who make a promise <span>%</span><input name="c" type="number" step="0.1" min="0" max="100" value="1.1"></label><label>Average promise <span>RM</span><input name="g" type="number" min="1" max="1000" value="30"></label><label>Go home in ${TERM} days <span>%</span><input name="h" type="number" min="0" max="100" value="${r.homeShare}"></label><label>Card fails later <span>%</span><input name="x" type="number" min="0" max="100" value="3"></label><label>Doubled by a sponsor <span>%</span><input name="s" type="number" min="0" max="100" value="50"></label></form><div id="eo" aria-live="polite"></div><p class="small soft">1.1% is the share of visitors who give on animal welfare sites in the <a href="https://www.2025.mrbenchmarks.com/">M+R Benchmarks 2025</a> study of large, mostly US nonprofits. The RM30 promise and the sponsored half are our assumptions. BackerKit <a href="https://blog.backerkit.com/guides/post-campaign-guide/dealing-with-failed-payments/">estimates</a> that 1% to 5% of crowdfunding pledges fail when charged.</p></section>
`;
  const f = $('#ec'), upd = () => { const v = k => Math.max(0, +f[k].value || 0), pledged = v('n') * v('c') / 100 * v('g'), keep = v('h') / 100 * (1 - v('x') / 100), own = pledged * keep, got = own * (1 + Math.min(100, v('s')) / 100); $('#eo').innerHTML = `<div class="nums"><div><div class="big">${rm(got)}</div><p>reaches rescuers from a month of visits, ${rm(got - own)} of it from sponsors</p></div><div><div class="big">RM0</div><p>hosting and model cost: static files, estimates run on the visitor's device</p></div><div><div class="big">${keep ? (1 / keep).toFixed(1) + '×' : 'n/a'}</div><p>as many promises needed to match giving on the spot</p></div></div><p>Some promises never come due, so Home Day has to win more people than a donate button does. A sponsor match, or food money given today, lowers that bar.</p>`; };
  f.oninput = upd; f.onsubmit = e => e.preventDefault(); upd();
};

function render() {
  const h = location.hash.slice(1), k = page[h] ? h : 'pets';
  document.querySelectorAll('nav a').forEach(a => a.getAttribute('href') === '#' + k ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  const c = $('#count'); c.textContent = S.promises.length; c.hidden = !S.promises.length;
  page[k]();
}
addEventListener('hashchange', () => { if (!$('#say').textContent.includes('Pets page')) $('#say').textContent = ''; render(); scrollTo(0, 0); main.focus({ preventScroll: true }); });
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.promise) openPromise(b.dataset.promise);
  if (b.id === 'skip') { S.day += 15; save(); render(); $('#skip')?.focus(); }
  if (b.id === 'again') { S = { ...fresh(), seed: S.seed + 1, added: S.added, match: S.match }; save(); render(); say('Started over. The next future will be different.'); }
});
render();
