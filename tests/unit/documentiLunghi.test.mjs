// Una frase in fondo a un contratto lungo si trova, e un documento letto solo in parte lo dice (#4313).

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { mkdirSync, writeFileSync, readFileSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { cartellaDellaProva, BOLLETTA_MARZO, pdf } from '../helpers/documentiFinti.mjs';

const require = createRequire(import.meta.url);
require('../../src/shared/contenutoEsterno.js');
const { PROMPTS } = require('../../src/shared/constants.js') && globalThis.SN_CONST;
const Indice = require('../../src/main/services/documentiIndice.js');
const Testo = require('../../src/main/services/documentiTesto.js');

const CHIESTA = 'dove dice che i danni del tetto li paga l\'impresa?';
const CLAUSOLA = 'I danni causati dal tetto sono pagati dalla impresa esecutrice';
let CASA;
let DOC;
let DATI;
const fileIndice = () => join(DATI, 'documenti', 'indice.jsonl');
const interi = () => readdirSync(join(DATI, 'documenti', 'testi'));

function contratto(pagine, doveLaClausola) {
  const p = Array.from({ length: pagine }, (_, i) => Array.from({ length: 30 }, (_x, r) => `Articolo ${i}.${r}: le parti convengono che la fornitura prosegua secondo il capitolato`));
  if (doveLaClausola) p[doveLaClausola - 1][15] = CLAUSOLA;
  return pdf(p);
}

before(() => {
  CASA = cartellaTemporanea('filo-lunghi-');
  DOC = join(CASA, 'Documenti');
  DATI = join(CASA, 'dati');
  mkdirSync(DOC, { recursive: true });
  cartellaDellaProva(DOC);
  writeFileSync(join(DOC, 'Capitolato.pdf'), contratto(80, 60));
  Indice._azzera();
  Indice.configura({ impostazioni: async () => ({ documenti: { cartelle: [DOC] } }), cartellaDati: () => DATI, estrai: (p) => Testo.estrai(p) });
});
after(() => { if (CASA) togliCartella(CASA); });

test('una frase a pagina 60 si trova, con le parole vere e la pagina; e il contratto lungo non passa davanti alla bolletta', async () => {
  const r = await Indice.cerca(CHIESTA);
  assert.equal(r.risultati[0].nome, 'Capitolato.pdf');
  assert.match(r.risultati[0].squarcio, new RegExp(CLAUSOLA));
  assert.equal(r.risultati[0].pagina, 60);
  assert.equal(r.risultati[0].parziale, null);
  assert.match(PROMPTS.documentiTrovati({ cercato: CHIESTA, ...r }), /\(pagina 60\): .*danni causati dal tetto/);
  assert.equal((await Indice.cerca('mi serve la bolletta della luce di marzo')).risultati[0].nome, BOLLETTA_MARZO);
});

test('un documento già nell\'indice col tetto di prima si rilegge da sé', async () => {
  const p = join(DOC, 'Capitolato.pdf');
  const st = statSync(p);
  const vecchia = { n: 'Capitolato.pdf', m: Math.round(st.mtimeMs), s: st.size, k: 'pdf', t: 'Articolo 0.0: le parti convengono '.repeat(700).slice(0, 20000), pg: 80, vuoto: false, e: '', p };
  writeFileSync(fileIndice(), `${JSON.stringify(vecchia)}\n`);
  Indice._azzera();
  const r = await Indice.cerca(CHIESTA);
  assert.equal(r.risultati[0].nome, 'Capitolato.pdf');
  assert.equal(r.risultati[0].pagina, 60);
});

test('oltre il tetto non si dice «non c\'è»: si dice quale documento è letto in parte, e fin dove', async () => {
  writeFileSync(join(DOC, 'Enciclopedia.pdf'), contratto(620, 610));
  const r = await Indice.cerca('zafferano');
  assert.equal(r.risultati.length, 0);
  assert.deepEqual(r.indice.parziali, { quanti: 1, primi: [{ nome: 'Enciclopedia.pdf', lette: 500, pagine: 620 }] });
  const detto = /Enciclopedia\.pdf» \(fino a pagina 500 di 620\).*mai che non c'è/;
  assert.match(PROMPTS.documentiTrovati({ cercato: 'zafferano', ...r }), detto);
  // Un altro documento che combacia per una parola non lo nasconde.
  const conAltro = await Indice.cerca('zafferano bolletta');
  assert.ok(conAltro.risultati.length && !conAltro.risultati.some((x) => x.nome === 'Enciclopedia.pdf'));
  assert.match(PROMPTS.documentiTrovati({ cercato: 'zafferano bolletta', ...conAltro }), detto);
});

test('il testo intero se ne va col documento, e con tutto l\'indice', async () => {
  assert.equal(interi().length, 2);
  unlinkSync(join(DOC, 'Enciclopedia.pdf'));
  await Indice.cerca(CHIESTA);
  await Indice.aggiorna();
  assert.equal(interi().length, 1);
  assert.match(readFileSync(join(DATI, 'documenti', 'testi', interi()[0]), 'utf8'), /danni causati dal tetto/);
  await Indice.elimina();
  assert.throws(interi);
});
