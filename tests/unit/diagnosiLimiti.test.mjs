// #2117 — i limiti di versione ed errori stanno in più posti (il codice che compone, il tetto dell'invio, le regole del
// database, la pagina sulla privacy): queste prove li tengono insieme, così un tetto alzato da una parte sola è rosso
// qui invece di far partire ogni feedback senza diagnosi, in silenzio.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'feedbackPublicKey.js'));
require(join(ROOT, 'src', 'shared', 'feedbackCrypto.js'));
require(join(ROOT, 'src', 'shared', 'feedback.js'));
require.cache[require.resolve(join(ROOT, 'src', 'main', 'services', 'porteUscita.js'))] = {
  exports: { segretiCustoditi: async () => [] },
};
const D = require(join(ROOT, 'src', 'main', 'services', 'diagnosiFeedback.js'));
const FB = globalThis.SN_FEEDBACK;

const REGOLE = readFileSync(join(ROOT, 'firestore.rules'), 'utf8');
// Il blocco della create anonima dei feedback: dalla lista dei campi ammessi fino al tetto della diagnosi.
const CREATE = REGOLE.slice(REGOLE.indexOf("['text', 'url', 'title', 'name', 'userAgent'"));

test('le regole del database ammettono il campo della diagnosi alla create anonima', () => {
  const ammessi = CREATE.slice(0, CREATE.indexOf(']\n'));
  assert.match(ammessi, /'diagnosi'/, 'senza, ogni feedback riparte senza versione né errori');
});

test('la diagnosi più lunga che l’app manda, coi caratteri più larghi e cifrata, sta sotto il tetto delle regole', async () => {
  const tetto = Number((CREATE.match(/get\('diagnosi', ''\)\.size\(\) <= (\d+)/) || [])[1]);
  assert.ok(tetto > 0, 'il tetto della diagnosi nelle regole non si legge');
  const prev = globalThis.fetch;
  const scritte = [];
  globalThis.fetch = async (url, opts) => {
    if (String(url).includes('/counters/')) return { ok: false, status: 404, json: async () => ({}) };
    scritte.push(JSON.parse(opts.body).writes[0].update.fields);
    return { ok: true, status: 200, json: async () => ({ writeResults: [{}] }) };
  };
  try {
    // Tre byte per carattere, ben oltre il tetto dell'app: parte tagliata, e quanto parte deve passare le regole.
    await FB.submit({ text: 'lunga', diagnosi: '€'.repeat(200_000), submissionId: 'diagnosi-tetto-aaaaaaaa' });
  } finally { globalThis.fetch = prev; }
  const cifrata = scritte[0].diagnosi.stringValue;
  assert.ok(cifrata.length <= tetto, `diagnosi cifrata di ${cifrata.length} caratteri, le regole ne ammettono ${tetto}`);
});

test('quello che l’app compone al massimo sta sotto il suo tetto d’invio, senza tagli', async () => {
  D.azzera();
  const pagina = {};
  for (let i = 0; i < D.MAX_ERRORI + 5; i++) {
    D.erroreDelPrincipale(`${i} ${'x'.repeat(D.MAX_CARATTERI * 3)}`);
    D.erroreDellaPagina(pagina, { message: `${i} ${'y'.repeat(D.MAX_CARATTERI * 3)}`, sourceId: `https://sito.example/${'z'.repeat(500)}.js`, lineNumber: 99999 });
  }
  const d = await D.componi({ wc: pagina }, { pulisci: async (t) => t });
  const prev = globalThis.fetch;
  const scritte = [];
  const inChiaro = [];
  const C = globalThis.SN_FEEDBACK_CRYPTO;
  const cifra = C.encryptForOwner;
  C.encryptForOwner = async (t, ...resto) => { inChiaro.push(String(t)); return cifra.call(C, t, ...resto); };
  globalThis.fetch = async (url, opts) => {
    if (String(url).includes('/counters/')) return { ok: false, status: 404, json: async () => ({}) };
    scritte.push(opts.body);
    return { ok: true, status: 200, json: async () => ({ writeResults: [{}] }) };
  };
  try {
    await FB.submit({ text: 'piena', diagnosi: d.testo, submissionId: 'diagnosi-piena-aaaaaaa' });
  } finally { globalThis.fetch = prev; C.encryptForOwner = cifra; }
  assert.ok(inChiaro.includes(d.testo), 'la diagnosi più piena che l’app compone parte intera, non tagliata dal tetto d’invio');
});

// I numeri che la pagina sulla privacy promette sono quelli del codice.
const PAROLE = { 5: 'cinque', 10: 'dieci', 15: 'quindici', 20: 'venti', 25: 'venticinque', 30: 'trenta' };
test('la pagina sulla privacy dice quanti errori partono e quanto lunghi, coi numeri del codice', () => {
  for (const file of [join(ROOT, 'transparency', 'privacy-completa.md'), join(ROOT, 'src', 'shared', 'transparency.js')]) {
    const testo = readFileSync(file, 'utf8');
    const n = PAROLE[D.MAX_ERRORI] || String(D.MAX_ERRORI);
    assert.match(testo, new RegExp(`fino a ${n} del suo processo principale`), `${file}: il numero di errori per lato`);
    assert.match(testo, new RegExp(`fino a ${n} di quella pagina`), `${file}: il numero di errori della pagina`);
    assert.match(testo, new RegExp(`tagliato a ${D.MAX_CARATTERI} caratteri`), `${file}: la lunghezza di un errore`);
  }
});
