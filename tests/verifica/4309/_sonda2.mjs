import { casa, BUONA } from './giro2-banco.mjs';
for (const persi of [0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4]) {
  let cambiate = 0; const frasi = {}; const dopo = [];
  for (let seme = 1; seme <= 20; seme++) {
    const c = casa({ seme: seme * 7919 }); await c.passa(60);
    c.reti.Casa = { ...BUONA, persi };
    let s = 0; while (s < 1200 && !c.cambi.length) { await c.passa(10); s += 10; }
    if (c.cambi.length) { cambiate++; dopo.push(s); }
    else { const f = c.regia.perLaHome('Casa').frase; frasi[f] = (frasi[f] || 0) + 1; }
  }
  console.log(persi, 'cambia', cambiate, '/20 in 20 min, dopo s', dopo.sort((a, b) => a - b).join(','), JSON.stringify(frasi));
}
