// «Sta leggendo?» (src/content/spiegaPagina.js): la chiamata parte solo dopo tempo davanti e scorrimenti dell'utente, una
// volta per indirizzo; una parola pronta vale solo nella frase che il modello ha letto.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/constants.js');
require('../../src/shared/messages.js');
const { ACTIONS } = globalThis.SN_CONST;

const FRASE = 'La fotosintesi avviene nelle foglie.';
let chieste = [];
let risposta = { ok: true, voci: [{ t: 'fotosintesi', s: 'Come le piante fanno zuccheri.' }, { t: 'Colle dell’Agnello', s: 'Un valico.' }] };
let gesto = true;
let testo = '';
const ascolta = {};
let ora = 0;
Object.defineProperty(globalThis, 'performance', { value: { now: () => ora }, configurable: true });
globalThis.window = { addEventListener: (t, f) => { ascolta[t] = f; } };
globalThis.document = { hidden: false, title: 'Piante', addEventListener: (t, f) => { ascolta[t] = f; } };
globalThis.location = { href: 'https://sito.it/a' };
globalThis.chrome = { runtime: { sendMessage: async (m) => { chieste.push(m); return risposta; } } };
globalThis.SN_EXTRACT = { extractMainTextNodes: () => testo.split('\n').map((text) => ({ text })) };
globalThis.SN_SCORRIMENTO_DA_GESTO = { daGesto: () => gesto };
require('../../src/content/spiegaPagina.js');
const S = globalThis.SN_SPIEGA_PAGINA;

const stato = { accesa: true, bloccata: false, incognito: false };
S.avvia({ spiegaPagina: () => stato.accesa, isBlocked: () => stato.bloccata, isIncognito: () => stato.incognito }, { target: globalThis.document });

let pagina = 0;
beforeEach(() => {
  Object.assign(stato, { accesa: true, bloccata: false, incognito: false });
  chieste = []; gesto = true; globalThis.document.hidden = false;
  testo = `${FRASE}\nIl Colle dell’Agnello è alto.\n${'Altro testo della pagina. '.repeat(80)}`;
  pagina += 1;
  globalThis.location.href = `https://sito.it/pagina-${pagina}`;
});
const giro = () => new Promise((ok) => setImmediate(ok));
// L'orologio della pagina e quello dei timer avanzano insieme.
function passa(t, ms) { for (let i = 0; i < ms; i += 100) { ora += 100; t.mock.timers.tick(100); } }
const scorri = () => ascolta.scroll({ target: globalThis.document });
async function leggi(t) { scorri(); passa(t, 3000); scorri(); passa(t, S.LETTURA_MS); await giro(); }

test('lo scorrimento che ha caricato il modulo conta: ne basta un altro', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  globalThis.location.href = 'https://sito.it/a';
  passa(t, 3000); scorri(); passa(t, S.LETTURA_MS);
  assert.equal(chieste.length, 1);
});

test('chi legge fa partire una chiamata, una sola per indirizzo; un indirizzo nuovo è un’altra lettura', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  scorri(); passa(t, 3000); scorri();
  passa(t, S.LETTURA_MS - 3500);
  assert.equal(chieste.length, 0, 'prima del tempo no');
  passa(t, 1000);
  assert.equal(chieste.length, 1);
  assert.equal(chieste[0].action, ACTIONS.EXPLAIN_PAGE);
  assert.equal(chieste[0].payload.titolo, 'Piante');
  assert.ok(chieste[0].payload.testo.startsWith(FRASE));
  await leggi(t);
  globalThis.location.href += '#sezione';
  await leggi(t);
  assert.equal(chieste.length, 1);
  globalThis.location.href = 'https://sito.it/seconda';
  await leggi(t);
  assert.equal(chieste.length, 2);
});

test('uno scorrimento solo, quelli di uno script e il tempo in un’altra scheda non sono lettura', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  scorri(); passa(t, 60_000);
  scorri();
  globalThis.document.hidden = true; ascolta.visibilitychange();
  passa(t, 60_000);
  assert.equal(chieste.length, 1, 'tempo già passato davanti: parte allo scorrimento');
  globalThis.location.href = 'https://sito.it/dietro';
  globalThis.document.hidden = false; ascolta.visibilitychange();
  scorri(); passa(t, 3000); scorri();
  globalThis.document.hidden = true; ascolta.visibilitychange();
  passa(t, 120_000);
  assert.equal(chieste.length, 1, 'dietro il tempo non passa');
  globalThis.document.hidden = false; ascolta.visibilitychange();
  passa(t, S.LETTURA_MS);
  assert.equal(chieste.length, 2, 'tornati davanti riprende');
  globalThis.location.href = 'https://sito.it/script';
  gesto = false;
  await leggi(t);
  assert.equal(chieste.length, 2);
});

test('spenta, dove Filo è spento, in incognito e su una pagina corta non parte niente', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const cambio of [{ accesa: false }, { bloccata: true }, { incognito: true }]) {
    Object.assign(stato, { accesa: true, bloccata: false, incognito: false }, cambio);
    await leggi(t);
    assert.equal(chieste.length, 0, JSON.stringify(cambio));
  }
  Object.assign(stato, { accesa: true, bloccata: false, incognito: false });
  globalThis.location.href = 'https://sito.it/corta';
  testo = FRASE;
  await leggi(t);
  assert.equal(chieste.length, 0);
});

test('una parola pronta si dà com’è stata selezionata, ma solo nella frase che il modello ha letto', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  assert.equal(S.per({ selection: 'fotosintesi', sentence: FRASE }), '');
  await leggi(t);
  for (const selection of ['fotosintesi', 'Fotosintesi ', '«fotosintesi»,']) {
    assert.equal(S.per({ selection, sentence: FRASE }), 'Come le piante fanno zuccheri.', selection);
  }
  assert.equal(S.per({ selection: 'colle  dell’Agnello', sentence: 'Il Colle dell’Agnello\nè alto.' }), 'Un valico.');
  assert.equal(S.per({ selection: 'fotosintesi', sentence: 'Un’altra fotosintesi, arrivata dopo.' }), '');
  assert.equal(S.per({ selection: 'foglie', sentence: FRASE }), '');
  stato.accesa = false;
  assert.equal(S.per({ selection: 'fotosintesi', sentence: FRASE }), '', 'spenta vale subito');
  stato.accesa = true;
  globalThis.location.href = 'https://sito.it/altra';
  assert.equal(S.per({ selection: 'fotosintesi', sentence: FRASE }), '', 'un’altra pagina');
});

test('una risposta fallita non si ritenta sulla stessa pagina e non lascia voci', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const buona = risposta;
  risposta = { ok: false, code: 'CHIEDI_PRIMA' };
  await leggi(t);
  await leggi(t);
  risposta = buona;
  assert.equal(chieste.length, 1);
  assert.equal(S.per({ selection: 'fotosintesi', sentence: FRASE }), '');
});
