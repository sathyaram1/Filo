// Banco del giudizio delle schede aperte dalle pagine (#3254): pubblicità passate, volute fermate e tempo, sulle aperture
// di tests/fixtures/schede-aperte.json con la domanda dell'app. Usa OPENROUTER_API_KEY; non lo corre nessuna prova.
// Uso: node tests/banco/schede-giudizio.mjs [--modello anthropic/claude-haiku-5.5] [--giri 3] [--insieme 4]

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const G = require('../../src/main/services/schedeGiudizio.js');

const o = { modelli: [], giri: 3, insieme: 4 };
for (let i = 2; i < process.argv.length; i += 2) {
  const [nome, v] = [process.argv[i], process.argv[i + 1]];
  if (nome === '--modello') o.modelli.push(v); else if (nome === '--giri') o.giri = Number(v); else if (nome === '--insieme') o.insieme = Number(v);
}
if (!o.modelli.length) o.modelli.push('anthropic/claude-haiku-5.5');

const casi = JSON.parse(readFileSync(new URL('../fixtures/schede-aperte.json', import.meta.url), 'utf8')).aperture
  .map(([tipo, gesto, testo, pagina, titolo, url, , riquadro = '']) => ({ attesa: tipo === 'p' ? G.PUBBLICITA : G.VOLUTA, dati: { pagina, titolo, gesto: { tipo: gesto, testo, riquadro }, url } }));

async function chiedi(modello, messages) {
  const corpo = { model: modello, messages, max_tokens: 60, reasoning: { enabled: false } };
  if (modello.startsWith('anthropic/')) corpo.provider = { only: ['anthropic'] };
  const t0 = Date.now();
  const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(corpo),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`${r.status} ${JSON.stringify(j).slice(0, 200)}`);
  return { testo: j.choices?.[0]?.message?.content || '', ms: Date.now() - t0, uso: j.usage || {} };
}

const pub = casi.filter((c) => c.attesa === G.PUBBLICITA).length;
console.log(`Aperture: ${casi.length} (${pub} pubblicità, ${casi.length - pub} volute)`);
const quantile = (a, q) => a[Math.min(a.length - 1, Math.floor(a.length * q))];

for (const modello of o.modelli) {
  const errate = new Map();
  for (let giro = 1; giro <= o.giri; giro++) {
    let passate = 0; let fermate = 0; let senza = 0; let ingresso = 0; let uscita = 0; let costo = 0;
    const tempi = [];
    const coda = casi.slice();
    await Promise.all(Array.from({ length: o.insieme }, async () => {
      for (let c = coda.shift(); c; c = coda.shift()) {
        let r = null;
        try { r = await chiedi(modello, G.domanda(c.dati)); } catch (e) { console.log(`  errore: ${e.message}`); }
        const esito = r ? G.leggiRisposta(r.testo) : null;
        if (r) { tempi.push(r.ms); ingresso += r.uso.prompt_tokens || 0; uscita += r.uso.completion_tokens || 0; costo += r.uso.cost || r.uso.cost_details?.upstream_inference_cost || 0; }
        if (!esito) { senza++; if (r) console.log(`  risposta non letta: ${r.testo.slice(0, 80)}`); continue; }
        if (esito === c.attesa) continue;
        if (c.attesa === G.PUBBLICITA) passate++; else fermate++;
        const k = `${c.attesa === G.PUBBLICITA ? 'passata ' : 'fermata '} ${c.dati.gesto.tipo} «${c.dati.gesto.testo}» ${c.dati.pagina} -> ${c.dati.url.slice(0, 90)}`;
        errate.set(k, (errate.get(k) || 0) + 1);
      }
    }));
    tempi.sort((a, b) => a - b);
    console.log(`${modello}, giro ${giro}: pubblicità passate ${passate}, volute fermate ${fermate}, senza risposta ${senza}; tempo mediano `
      + `${quantile(tempi, 0.5)} ms, novanta su cento entro ${quantile(tempi, 0.9)} ms, oltre l'attesa ${tempi.filter((t) => t > G.LIMITI.ATTESA_MS).length}; `
      + `token per giudizio ${Math.round(ingresso / tempi.length)} + ${Math.round(uscita / tempi.length)}, costo di 300 giudizi ${(300 * costo / tempi.length).toFixed(4)} $`);
  }
  for (const [k, n] of [...errate].sort((a, b) => b[1] - a[1])) console.log(`    ${n}/${o.giri} ${k}`);
}
