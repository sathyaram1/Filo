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

// I tetti della funzione d'invio, che sta in un altro repo: un campo oltre il suo tetto fa rifiutare il feedback intero.
const TETTI_SERVER = { diagnosi: 130_000, url: 33_000, title: 500, name: 200 };

test('i campi che non sceglie chi scrive, i più lunghi che l’app manda, stanno sotto i tetti del server', async () => {
  const ing = ingressoFinto();
  try {
    // Tre byte per carattere, ben oltre i tetti dell'app: partono tagliati, e quanto parte deve passare.
    await FB.submit({
      text: 'lunga', diagnosi: '€'.repeat(200_000), url: '€'.repeat(50_000), title: '€'.repeat(5000), name: 'n'.repeat(900),
      submissionId: 'diagnosi-tetto-aaaaaaaa',
    });
  } finally { ing.restore(); }
  for (const [campo, tetto] of Object.entries(TETTI_SERVER)) {
    const n = ing.ricevuti[0][campo].length;
    assert.ok(n > 0 && n <= tetto, `${campo}: ${n} caratteri, il server ne ammette ${tetto}`);
  }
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
