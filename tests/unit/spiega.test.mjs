// Le spiegazioni della selezione (src/content/spiega.js): a pezzi, tenute per la pagina con la loro frase, mai vecchie.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/constants.js');
require('../../src/shared/messages.js');
const { MSG } = globalThis.SN_MSG;

let ascoltatore = null;
let mandati = [];
let conte = [];
let selezione = null;
let gestoBuono = true;
globalThis.chrome = {
  runtime: {
    onMessage: { addListener: (fn) => { ascoltatore = fn; } },
    sendMessage: (m) => new Promise((ok, no) => { mandati.push({ ...m, ok, no }); }),
  },
};
globalThis.location = { href: 'https://sito.it/articolo' };
globalThis.document = { hidden: false };
globalThis.SN_EXTRACT = { getSelectionWithSentence: () => selezione };
globalThis.SN_GESTO = { SELEZIONA: 'seleziona', recente: () => gestoBuono, prendi: () => gestoBuono, sullaSelezione: () => true };
globalThis.SN_POPUP = { conta: (m) => conte.push(m) };
require('../../src/content/spiega.js');
const S = globalThis.SN_SPIEGA;

const richieste = () => mandati.filter((m) => m.type === MSG.AI_REQUEST);
const stati = () => conte.filter((c) => c.cosa === 'anticipo_al_gesto').map((c) => c.stato);
const giro = () => new Promise((ok) => setImmediate(ok));
const sel = (selection, sentence = `La ${selection} qui.`) => ({ selection, sentence });
const pronta = (text, altro = {}) => ({ ok: true, text, ...altro });
let bloccata = false;

beforeEach(() => {
  mandati = []; conte = []; selezione = null; gestoBuono = true; bloccata = false;
  globalThis.location.href = 'https://sito.it/articolo';
  S.dimentica();
  S.init({ isBlocked: () => bloccata, isIncognito: () => false, spiegaAnticipata: () => true });
});

test('la risposta si legge mentre arriva, e chi apre a metà trova quello che c’è già', async () => {
  const primo = [];
  const p = S.spiegazione(sel('foglia'), { suPezzi: (t) => primo.push(t) });
  const [r] = richieste();
  assert.match(r.pezzi, /^[\w-]+$/);
  ascoltatore({ type: MSG.SPIEGA_PEZZO, id: r.pezzi, testo: 'Parte ' });
  ascoltatore({ type: MSG.SPIEGA_PEZZO, id: 'di-un-altro', testo: 'ALTRO' });
  const secondo = [];
  const q = S.spiegazione(sel('foglia'), { suPezzi: (t) => secondo.push(t) });
  assert.deepEqual(secondo, ['Parte ']);
  ascoltatore({ type: MSG.SPIEGA_PEZZO, id: r.pezzi, testo: 'verde' });
  assert.deepEqual(primo, ['Parte ', 'Parte verde']);
  // Un altro fornitore ricomincia da capo.
  ascoltatore({ type: MSG.SPIEGA_PEZZO, id: r.pezzi, reset: true });
  ascoltatore({ type: MSG.SPIEGA_PEZZO, id: r.pezzi, testo: 'Nuova' });
  assert.equal(primo.at(-1), 'Nuova');
  r.ok(pronta('Nuova risposta'));
  assert.equal((await p).text, 'Nuova risposta');
  assert.equal((await q).text, 'Nuova risposta');
  // Un pezzo arrivato dopo la risposta intera non la riscrive.
  ascoltatore({ type: MSG.SPIEGA_PEZZO, id: r.pezzi, testo: ' tardi' });
  assert.equal(primo.at(-1), 'Nuova');
  assert.equal(richieste().length, 1);
});

test('la rinuncia non lampeggia mentre si scrive; il resto si vede dalla prima parola', () => {
  const P = S.parzialeDaMostrare;
  for (const t of ['', 'N', 'NESSUNA', 'nessuna ', '**NESSUNA SPIEG', 'NESSUNA SPIEGAZIONE', 'NESSUNA SPIEGAZIONE (3000 rupie']) assert.equal(P(t), '', t);
  for (const t of ['Nes è', 'Nessun problema', 'La foglia', '[[calc: 3']) assert.equal(P(t), t);
});

test('una spiegazione già data resta per la pagina; la stessa parola in un’altra frase si richiede', async () => {
  for (const [i, s] of [sel('banco', 'Il banco di scuola.'), sel('pesci'), sel('banco', 'Un banco di pesci.')].entries()) {
    const p = S.spiegazione(s);
    assert.equal(richieste().length, i + 1);
    richieste()[i].ok(pronta(`r${i}`));
    await p;
  }
  assert.equal((await S.spiegazione(sel('banco', 'Il banco di scuola.'))).text, 'r0');
  assert.equal((await S.spiegazione(sel('banco', 'Un banco di pesci.'))).text, 'r2');
  assert.equal(richieste().length, 3);
});

test('pagina cambiata, impostazioni cambiate, errore, ore passate: si richiede', async (t) => {
  const chiede = async (risposta) => {
    const n = richieste().length;
    const p = S.spiegazione(sel('foglia'));
    if (richieste().length === n) return (await p) && false;
    richieste()[n].ok(risposta);
    await p;
    return true;
  };
  assert.equal(await chiede(pronta('a')), true);
  globalThis.location.href = 'https://sito.it/articolo#sezione';
  assert.equal(await chiede(pronta('a')), false, 'un’ancora è la stessa pagina');
  globalThis.location.href = 'https://sito.it/altro';
  assert.equal(await chiede(pronta('b')), true, 'un’app di una pagina sola che cambia indirizzo');
  ascoltatore({ type: MSG.SETTINGS_UPDATED, settings: {} });
  assert.equal(await chiede({ ok: false, error: 'rotto' }), true, 'modello o lingua diversi');
  const dopo = S.spiegazione(sel('foglia'));
  await giro();
  richieste().at(-1).ok(pronta('c'));
  assert.equal((await dopo).text, 'c', 'un errore non resta');
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  t.mock.timers.tick(7 * 60 * 60 * 1000);
  assert.equal(await chiede(pronta('d')), true, 'il cambio del giorno');
});

test('il tetto è ampio e toglie quella usata meno di recente', async () => {
  assert.ok(S.TENUTE_MAX >= 300);
  const chiedi = async (n) => { const k = richieste().length; const p = S.spiegazione(sel(`parola${n}`)); if (richieste().length > k) richieste()[k].ok(pronta('x')); await p; };
  for (let i = 0; i < S.TENUTE_MAX; i++) await chiedi(i);
  await chiedi(0);
  await chiedi(S.TENUTE_MAX);
  const n = richieste().length;
  await chiedi(0);
  assert.equal(richieste().length, n);
  await chiedi(1);
  assert.equal(richieste().length, n + 1);
});

test('l’anticipo parte solo col gesto, dove Filo è acceso, una volta per selezione; pronto, l’apertura lo usa', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const seleziona = (s) => { selezione = s; S.programma(); t.mock.timers.tick(1000); };
  gestoBuono = false; seleziona(sel('foglia'));
  gestoBuono = true; bloccata = true; seleziona(sel('foglia'));
  bloccata = false; seleziona({ ...sel('foglia'), segreto: true });
  assert.equal(richieste().length, 0);
  seleziona(sel('foglia')); seleziona(sel('foglia'));
  assert.equal(richieste().length, 1);
  assert.equal(richieste()[0].anticipo, true);
  assert.equal(richieste()[0].suRichiesta, undefined);
  richieste()[0].ok(pronta('La foglia.'));
  await giro();
  const r = await S.spiegazione(sel('foglia'), { anticipata: true });
  assert.deepEqual([r.text, r.giaChiesta, r.anticipata], ['La foglia.', true, true]);
  assert.deepEqual(stati(), ['pronto']);
  // Tornati sulla prima dopo un'altra: è ancora qui, e non riparte da sola.
  seleziona(sel('radice'));
  seleziona(sel('foglia'));
  assert.equal(richieste().length, 2);
  // La stessa parola nella frase nuova si chiede, e i contatori sanno perché.
  await giro();
  S.spiegazione(sel('radice', 'Un’altra radice.'));
  assert.deepEqual(stati(), ['pronto', 'contesto_cambiato']);
});

test('un anticipo fermato aspetta il tasto destro; dopo un’altra selezione si ritenta', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const seleziona = async (s, risposta) => {
    const n = richieste().length;
    selezione = s; S.programma(); t.mock.timers.tick(1000);
    if (richieste().length > n) richieste()[n].ok(risposta);
    await giro();
  };
  const ferma = { ok: false, code: 'TROPPE_AUTOMATICHE' };
  await seleziona(sel('foglia'), ferma);
  await seleziona(sel('foglia'), ferma);
  assert.equal(richieste().length, 1, 'la stessa selezione non insiste');
  await seleziona(sel('radice'), pronta('r'));
  await seleziona(sel('foglia'), ferma);
  assert.equal(richieste().length, 3);
  const p = S.spiegazione(sel('foglia'));
  assert.equal(richieste()[3].suRichiesta, true);
  richieste()[3].ok(pronta('ora sì'));
  assert.equal((await p).text, 'ora sì');
  assert.deepEqual(stati(), ['fermato_tetto']);
});
