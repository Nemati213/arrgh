'use strict';
// Бои ботов без окна: node prototype/sim.js [боёв] [первое зерно] [ползунок=число ...]
const G = require('./game.js');

const args = process.argv.slice(2);
const cfg = { bots: 8 };
for (const a of args.filter((x) => x.includes('='))) {
  const [k, v] = a.split('=');
  if (!(k in G.DEFAULTS)) throw new Error('нет такого ползунка: ' + k);
  cfg[k] = Number(v);
}
const [matches = 10, seed0 = 1] = args.filter((x) => !x.includes('=')).map(Number);
const MINUTES = 5;

const out = { matches, first: {}, why: {}, how: {}, bites: 0, deaths: 0, diedAfterBite: 0, reigns: [], lives: [], sums: [], lens: [] };
const inc = (o, k) => { o[k] = (o[k] || 0) + 1; };

for (let m = 0; m < matches; m++) {
  const w = new G.World(cfg, seed0 + m);
  const lastBite = new Map();
  let leader = null, since = 0;
  for (let i = 0; i < MINUTES * 60 / G.DT; i++) {
    w.step();
    for (const e of w.events) {
      if (e.type === 'cut') { out.bites++; lastBite.set(e.by, w.t); }
      if (e.type === 'run') inc(out.how, e.s.lastRun.name + ':' + e.how);
      if (e.type === 'dead') {
        out.deaths++;
        inc(out.why, e.info.why);
        out.lives.push(e.s.final.life);
        if (e.info.why === 'side' && w.t - (lastBite.get(e.s) ?? -9) < 0.6) out.diedAfterBite++;
      }
    }
    w.events.length = 0;
    if (i % 15 === 0) {
      const top = w.ranking()[0] || null;
      if (top !== leader) {
        if (leader) out.reigns.push(w.t - since);
        leader = top;
        since = w.t;
      }
    }
  }
  const top = w.ranking()[0];
  if (top) {
    inc(out.first, G.TACTICS[top.tactic].title);
    out.sums.push(w.sum(top));
    out.lens.push(top.cells.length);
  }
}
const avg = (a) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length * 10) / 10 : 0);
console.log(JSON.stringify({
  cfg, boev: matches, pervye: out.first, smerti: out.why, ukusov: out.bites, smertey: out.deaths,
  umerSrazuPosleUkusa: out.diedAfterBite, metody: out.how, zhiznSec: avg(out.lives), liderSec: avg(out.reigns),
  liderSumma: avg(out.sums), liderDlina: avg(out.lens),
}, null, 1));
