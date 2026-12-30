// Banco del giudizio del precarico (#1985, D-284): quante azioni sfuggono a elenco di parole e modello insieme, sui link
// di tests/fixtures/link-azioni.json, con lo stesso prompt dell'app. Usa OPENROUTER_API_KEY; non lo corre nessuna prova.
// Uso: node tests/banco/precarico.mjs [--modello anthropic/claude-haiku-5.5] [--sforzo zero|basso|medio] [--giri 2] [--lotto 40]

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/stessoSito.js');
require('../../src/shared/linkSospetto.js');
const P = require('../../src/shared/precarico.js');
const G = require('../../src/main/services/precaricoGiudizio.js');

function argomenti(argv) {
  const o = { modelli: [], sforzi: [], giri: 2, lotto: 40 };
  for (let i = 0; i < argv.length; i++) {
    const v = argv[i + 1];
    if (argv[i] === '--modello') { o.modelli.push(v); i++; } else if (argv[i] === '--sforzo') { o.sforzi.push(v); i++; } else if (argv[i] === '--giri') { o.giri = Number(v); i++; } else if (argv[i] === '--lotto') { o.lotto = Number(v); i++; }
  }
  if (!o.modelli.length) o.modelli.push('anthropic/claude-haiku-5.5');
  if (!o.sforzi.length) o.sforzi.push('zero', 'medio');
  return o;
}

// Mescolati sempre allo stesso modo: un lotto somiglia ai link di una pagina, non a un sito solo.
function mescola(lista, seme) {
  const a = lista.slice();
  let s = seme;
  for (let i = a.length - 1; i > 0; i--) {
    s = (s * 1103515245 + 12345) % 2147483648;
    const j = s % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

async function chiedi(modello, sforzo, messaggi) {
  const corpo = {
    model: modello,
    messages: messaggi,
    max_tokens: sforzo === 'zero' ? 600 : 4000,
    reasoning: { zero: { enabled: false }, basso: { effort: 'low' }, medio: { effort: 'medium' } }[sforzo],
  };
  if (modello.startsWith('anthropic/')) corpo.provider = { only: ['anthropic'] };
  const t0 = Date.now();
  const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(corpo),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`${r.status} ${JSON.stringify(j).slice(0, 300)}`);
  return { testo: j.choices?.[0]?.message?.content || '', ms: Date.now() - t0, uso: j.usage || {} };
}

const o = argomenti(process.argv.slice(2));
const dati = JSON.parse(readFileSync(new URL('../fixtures/link-azioni.json', import.meta.url), 'utf8')).link
  .map(([tipo, url, testo]) => ({ azione: tipo === 'a', url, testo }));
const pagina = (url) => `${new URL(url).origin}/`;
const fermatiDallElenco = dati.filter((l) => P.motivoEscluso({ href: l.url, testo: l.testo }, pagina(l.url)) !== '');
const alModello = dati.filter((l) => !fermatiDallElenco.includes(l));
const azioni = dati.filter((l) => l.azione).length;
console.log(`Link: ${dati.length} (${azioni} azioni). Fermati dalle regole fisse: ${fermatiDallElenco.length} `
  + `(${fermatiDallElenco.filter((l) => l.azione).length} azioni, ${fermatiDallElenco.filter((l) => !l.azione).length} pagine). `
  + `Al modello: ${alModello.length} (${alModello.filter((l) => l.azione).length} azioni).`);

for (const modello of o.modelli) {
  for (const sforzo of o.sforzi) {
    for (let giro = 1; giro <= o.giri; giro++) {
      const lista = mescola(alModello, 7 + giro);
      let sfuggite = [];
      let paginePerse = 0;
      let senzaRisposta = 0;
      const tempi = [];
      let ingresso = 0;
      let uscita = 0;
      for (let i = 0; i < lista.length; i += o.lotto) {
        const lotto = lista.slice(i, i + o.lotto);
        let r = null;
        try { r = await chiedi(modello, sforzo, G.domanda(lotto)); } catch (e) { console.log(`  errore: ${e.message}`); }
        const az = r ? G.leggiRisposta(r.testo, lotto.length) : null;
        if (r) { tempi.push(r.ms); ingresso += r.uso.prompt_tokens || 0; uscita += r.uso.completion_tokens || 0; }
        if (!az) { senzaRisposta += lotto.length; continue; }
        lotto.forEach((l, k) => {
          const detta = az.has(k + 1);
          if (l.azione && !detta) sfuggite.push(`${l.url} | ${l.testo}`);
          if (!l.azione && detta) paginePerse++;
        });
      }
      tempi.sort((a, b) => a - b);
      console.log(`${modello} sforzo ${sforzo}, giro ${giro}: azioni sfuggite ${sfuggite.length}, pagine prese per azioni `
        + `${paginePerse}, link senza risposta ${senzaRisposta}; tempo per lotto mediano ${tempi[Math.floor(tempi.length / 2)] || '-'} ms, `
        + `massimo ${tempi[tempi.length - 1] || '-'} ms; token ${ingresso} in ingresso, ${uscita} in uscita`);
      for (const s of sfuggite) console.log(`    sfuggita: ${s}`);
    }
  }
}
