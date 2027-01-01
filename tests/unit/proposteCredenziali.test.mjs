// Quali voci salvate si propongono per un campo e quale valore esce alla scelta (#1762), e gli interruttori chiesti in chat.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const P = require('../../src/main/proposteCredenziali.js');
const QUI = 'https://esempio.it';
const ANNA = { id: '1', origine: QUI, utente: 'anna', password: 'Segreta!2026' };
const BRUNO = { id: '2', origine: QUI, utente: 'bruno', password: 'Altra!2026' };
const CASA = { id: '3', nome: 'Anna', cognome: 'Rossi', via: 'Via Roma 1', citta: 'Forlì', cap: '47121', provincia: 'FC', paese: 'Italia', email: 'anna@x.it', telefono: '0543' };
const VISA = { id: '4', nome: 'Anna Rossi', numero: '4111111111111111', mese: 7, anno: 2031 };
const cassa = {
  accessiPer: (o) => (o === QUI ? [ANNA, BRUNO] : []),
  lista: (t) => ({ indirizzi: [CASA], carte: [VISA] })[t] || [],
  trova: (_t, id) => [ANNA, BRUNO, CASA, VISA].find((x) => x.id === id) || null,
};
const TUTTE = { password: true, indirizzi: true, carte: true, salva: true, porta: true };
const righe = (c, extra = {}) => P.righePer({ valore: '', digitato: false, origine: QUI, ...c }, { cassa, opzioni: TUTTE, ...extra });
const valori = (r, c) => P.valoriDi(r, { origine: QUI, ...c }, { cassa });

test('le password si propongono solo per la loro origine, prima quella dell’utente già scritto, e la riga non la mostra', () => {
  assert.deepEqual(righe({ tipo: 'password', utente: 'BRUNO ' }).map((r) => r.testo), ['bruno', 'anna']);
  assert.equal(JSON.stringify(righe({ tipo: 'password' })).includes('Segreta'), false);
  assert.deepEqual(righe({ tipo: 'password', origine: 'https://altro.it' }), []);
  assert.deepEqual(righe({ tipo: 'password', origine: '' }), [], 'un riquadro di un altro sito');
  assert.deepEqual(righe({ tipo: 'nuova-password' }), [], 'dove se ne sceglie una nuova quella vecchia non serve');
});

test('alla scelta esce solo il valore del campo scelto, e niente se l’origine nel frattempo è un’altra', () => {
  const [r] = righe({ tipo: 'utente' });
  assert.deepEqual(valori(r, { tipo: 'utente' }), ['anna']);
  assert.deepEqual(valori(r, { tipo: 'password' }), ['Segreta!2026']);
  for (const origine of ['https://altro.it', 'http://esempio.it', '']) assert.deepEqual(valori(r, { tipo: 'password', origine }), [], origine);
  assert.deepEqual(valori({ tipo: 'accessi', id: 'via' }, { tipo: 'password' }), [], 'cancellata nel frattempo');
  assert.deepEqual(P.tipiDi(r, { cassa }), ['utente', 'email', 'identificativo', 'password']);
});

test('sul campo del codice cliente si propone il nome salvato, non l’email dell’account', () => {
  assert.deepEqual(righe({ tipo: 'identificativo' }, { email: 'io@x.it' }).map((r) => [r.tipo, r.testo]), [['accessi', 'anna'], ['accessi', 'bruno']]);
});

test('dove il civico ha un campo suo la via si propone senza, e la riga dice ancora quale indirizzo è', () => {
  const [r] = righe({ tipo: 'indirizzo.via', forma: 'via' });
  assert.equal(r.testo, 'Via Roma');
  assert.match(r.dettaglio, /Via Roma 1/);
  assert.deepEqual(valori(r, { tipo: 'indirizzo.civico' }), ['1']);
});

test('una carta solo su https o sul proprio computer, col numero coperto nella riga', () => {
  const [r] = righe({ tipo: 'carta.numero' });
  assert.match(r.testo, /1111$/);
  assert.ok(!JSON.stringify(r).includes('41111111'));
  assert.deepEqual(valori(r, { tipo: 'carta.numero' }).slice(0, 1).map((v) => v.replace(/\D/g, '')), [VISA.numero]);
  assert.deepEqual(righe({ tipo: 'carta.numero', origine: 'http://negozio.it' }), []);
  assert.equal(righe({ tipo: 'carta.numero', origine: 'http://127.0.0.1:8080' }).length, 1);
});

test('un interruttore spento toglie solo le sue righe; l’email dell’account resta nello stesso menu, senza doppioni', () => {
  const spente = (k) => ({ opzioni: { ...TUTTE, [k]: false } });
  assert.deepEqual(righe({ tipo: 'password' }, spente('password')), []);
  assert.deepEqual(righe({ tipo: 'indirizzo.cap' }, spente('indirizzi')), []);
  assert.deepEqual(righe({ tipo: 'carta.numero' }, spente('carte')), []);
  assert.deepEqual(righe({ tipo: 'indirizzo.cap' }).map((r) => r.testo), ['47121']);
  assert.deepEqual(righe({ tipo: 'email' }, { email: 'io@x.it' }).map((r) => [r.tipo, r.testo]), [['accessi', 'anna'], ['accessi', 'bruno'], ['email', 'io@x.it']]);
  assert.deepEqual(righe({ tipo: 'utente' }, { email: 'ANNA' }).map((r) => r.tipo), ['accessi', 'accessi']);
});

test('le password di un altro browser si offrono nei campi di accesso solo finché l’elenco è vuoto e non le si è rifiutate', () => {
  const vuota = { accessiPer: () => [], lista: () => [], trova: () => null };
  const offre = (c, extra = {}) => righe(c, { porta: 'Porta qui', cassa: vuota, ...extra }).map((r) => r.tipo);
  assert.deepEqual(offre({ tipo: 'password' }), ['porta']);
  assert.deepEqual(offre({ tipo: 'utente' }, { email: 'io@x.it' }), ['email', 'porta']);
  assert.deepEqual(offre({ tipo: 'password' }, { opzioni: { ...TUTTE, porta: false } }), [], 'rifiutata');
  assert.deepEqual(offre({ tipo: 'password' }, { opzioni: { ...TUTTE, password: false } }), [], 'proposte spente');
  assert.deepEqual(offre({ tipo: 'password', origine: '' }), [], 'un riquadro di un altro sito');
  assert.deepEqual(offre({ tipo: 'nuova-password' }), []);
  assert.deepEqual(offre({ tipo: 'password' }, { cassa: { ...vuota, lista: () => [ANNA] } }), [], 'una password c’è già');
});

test('l’origine ammessa vuole tutti i frame della stessa origine', () => {
  const su = { origin: QUI, parent: null };
  assert.equal(P.origineAmmessa(su), QUI);
  assert.equal(P.origineAmmessa({ origin: QUI, parent: su }), QUI);
  assert.equal(P.origineAmmessa({ origin: QUI, parent: { origin: 'https://altro.it', parent: null } }), '');
  assert.equal(P.origineAmmessa({ origin: QUI, parent: { origin: 'https://altro.it', parent: su } }), '');
  for (const o of ['filo://password', 'file://', 'null', '']) assert.equal(P.origineAmmessa({ origin: o, parent: null }), '', o);
});

test('in chat ognuno dei quattro interruttori si spegne e si riaccende; di serie sono accesi', () => {
  globalThis.self = globalThis;
  for (const m of ['tabColor', 'constants', 'contenutoEsterno', 'preferences']) require(`../../src/shared/${m}.js`);
  const { buildPreferencePartial } = globalThis.SN_PREF;
  for (const [chiave, k] of [['compilazione_password', 'password'], ['gestore di password', 'password'], ['compilazione_indirizzi', 'indirizzi'], ['compilazione_carte', 'carte'], ['salva le password', 'salva'], ['proponi di portare le password', 'porta']]) {
    assert.deepEqual(buildPreferencePartial(chiave, 'no').partial, { compilazione: { [k]: false } }, chiave);
    assert.deepEqual(buildPreferencePartial(chiave, 'sì').partial, { compilazione: { [k]: true } }, chiave);
  }
  assert.deepEqual(globalThis.SN_CONST.DEFAULT_SETTINGS.compilazione, TUTTE);
});
