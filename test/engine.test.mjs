import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {Model,homeBy,planMatch,drawHomeDays,rng,features} from '../site/engine.js';
const m=new Model(JSON.parse(fs.readFileSync(new URL('../site/model.json',import.meta.url))));
const pets=JSON.parse(fs.readFileSync(new URL('../site/pets.json',import.meta.url)));
const pf=new URL('../model/parity.json',import.meta.url);
test('browser matches Python on 40 listings',{skip:!fs.existsSync(pf)&&'needs local data'},()=>{
  const d=JSON.parse(fs.readFileSync(pf));
  d.x.forEach((x,i)=>{const f=()=>({...x});const v=m.design(x);const z=m.j.coef.map((c,k)=>c.reduce((s,w,j)=>s+w*v[j],m.j.intercept[k]));const e=z.map(Math.exp),t=e.reduce((a,b)=>a+b);
    e.forEach((q,k)=>assert.ok(Math.abs(q/t-d.p[i][k])<1e-4));m.hazards(d.p[i]).forEach((q,k)=>assert.ok(Math.abs(q-d.h[i][k])<1e-4))})});
test('probabilities sum to one, even for junk input',()=>{for(const p of[...pets,{},{age:-5,photos:999,fee:'abc',qty:0,type:2},{age:1e9}]){const q=m.probs(p);assert.ok(Math.abs(q.reduce((a,b)=>a+b)-1)<1e-9);assert.ok(q.every(v=>v>0&&v<1))}});
test('homeBy grows and stops at 90 days',()=>{const p=m.probs(pets[0]);let l=-1;for(const d of[0,3,7,30,60,90,200]){const v=homeBy(p,d);assert.ok(v>=l);l=v}assert.ok(Math.abs(l-(1-p[4]))<1e-9)});
test('simulated futures agree with the forecast',()=>{const h=pets.map(p=>m.hazards(m.probs(p)));let c=0,e=pets.reduce((s,p)=>s+1-m.probs(p)[4],0);for(let i=0;i<4000;i++)c+=drawHomeDays(m,pets,h,rng(i)).filter(d=>d!==null).length;assert.ok(Math.abs(c/4000-e)<.15,`${c/4000} vs ${e}`)});
test('match plan: safe rules promise fewer pets than the average rule',()=>{const many=Array.from({length:120},(_,i)=>({...pets[i%12],shelter:'s'+i%15,age:(i*7)%90}));const r=planMatch(m,many,20);assert.ok(r.reserve<=r.model&&r.model<=r.average);assert.ok(r.keepAt(r.model)>=.95)});
