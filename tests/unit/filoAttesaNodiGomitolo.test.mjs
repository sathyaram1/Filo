// #1873 (#1374, #1394) — il tipo dei nodi del filo dell'attesa e il carico del gomitolo trascinato. Logica pura.
// Regole: patterns/il-filo-dell-attesa.md.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);

function sandbox(...file) {
  const s = {};
  vm.createContext(s);
  for (const f of file) vm.runInContext(readFileSync(join(ROOT, f), 'utf8'), s, { filename: f });
  return s;
}
const F = sandbox('src/shared/esitoAzione.js', 'src/pages/dashboard/filo-attesa.js').SN_FILO_ATTESA;
const G = sandbox('src/shared/riferimentiChat.js', 'src/shared/gomitolo.js').SN_GOMITOLO;
const MAX = sandbox('src/shared/riferimentiChat.js').SN_RIFERIMENTI_CHAT.MAX;
require(join(ROOT, 'src', 'shared', 'actionLevels.js'));
const L = globalThis.SN_ACTION_LEVELS;

test('tipo del nodo: ricciolo per le letture, fiocco per i cambi, fili annodati per ciò che esce, puntino il resto', () => {
  assert.equal(F.tipoNodo([{ esito: 'ok', natura: 'lettura' }, { esito: 'ok', natura: 'lettura' }]), 'ricciolo');
  assert.equal(F.tipoNodo([{ esito: 'ok', natura: '', cambi: true }]), 'fiocco');
  assert.equal(F.tipoNodo([{ esito: 'ok', natura: 'esterno' }]), 'fili');
  assert.equal(F.tipoNodo([{ esito: 'ok', natura: '' }]), '');
  // Una lettura insieme a un cambio annullabile: il fiocco, perché si può tirare.
  assert.equal(F.tipoNodo([{ esito: 'ok', natura: 'lettura' }, { esito: 'ok', natura: '', cambi: true }]), 'fiocco');
  // Quello che è uscito non torna indietro col fiocco: vince il segno dell'esterno.
  assert.equal(F.tipoNodo([{ esito: 'ok', natura: 'esterno' }, { esito: 'ok', natura: '', cambi: true }]), 'fili');
  // Le fallite non contano: un cambio non riuscito non ha niente da annullare.
  assert.equal(F.tipoNodo([{ esito: 'fallita', natura: '', cambi: true }, { esito: 'ok', natura: 'lettura' }]), 'ricciolo');
  assert.equal(F.tipoNodo([{ esito: 'fallita', natura: 'lettura' }]), '');
  assert.equal(F.tipoNodo([]), '');
  for (const t of ['ricciolo', 'fiocco', 'fili']) assert.ok(F.NOMI_TIPO[t] && F.NOMI_TIPO[t].split(' ').length <= 3, t);
});

test('natura di un\'azione dal registro: lettura, verso l\'esterno coi suoi argomenti, o nessuna', () => {
  assert.equal(L.natura({ type: 'LEGGI_IMPOSTAZIONI' }), 'lettura');
  assert.equal(L.natura({ type: 'CERCA_WEB', query: 'meteo' }), 'lettura');
  assert.equal(L.natura({ type: 'NAVIGA', url: 'https://esempio.example/pagina' }), 'esterno');
  assert.equal(L.natura({ type: 'IMPOSTA_PREFERENZA', chiave: 'tema', valore: 'scuro' }), '');
  assert.equal(L.natura({ type: 'TIMER', secondi: 60 }), '');
  assert.equal(L.natura(null), '');
});

const CHAT = [
  { ruolo: 'utente', testo: 'Metti il tema scuro e salvami la pagina degli orari' },
  { ruolo: 'filo', testo: 'Fatto.', azioni: [{ testo: 'Tema scuro', esito: 'fatta' }, { testo: 'Pagina salvata · orari', esito: 'fatta' }] },
  { ruolo: 'utente', testo: 'e un timer' },
  { ruolo: 'filo', testo: '', azioni: [{ testo: 'Timer non partito', esito: 'fallita' }, { testo: 'Mail a Giulia', esito: 'proposta' }] },
];

test('carico del gomitolo: la conversazione intera, coi conti nel titolo e gli esiti delle azioni', () => {
  const c = G.carico(CHAT);
  assert.equal(c.messaggi, 4);
  assert.equal(c.azioni, 4);
  assert.equal(c.tolti, 0);
  // Il nome nel titolo è corto perché i conti si vedano nel gettone; intero sta nel testo.
  assert.equal(c.titolo, 'Metti il tema scuro e salvami… · 4 messaggi · 4 azioni');
  assert.match(c.testo, /^Conversazione «Metti il tema scuro e salvami la pagina degli orari»/);
  assert.match(c.testo, /non rifarle/);
  assert.match(c.testo, /Utente: Metti il tema scuro/);
  assert.match(c.testo, /Utente: e un timer/);
  assert.match(c.testo, / {2}- Tema scuro \(fatta\)/);
  assert.match(c.testo, / {2}- Timer non partito \(non riuscita\)/);
  assert.match(c.testo, / {2}- Mail a Giulia \(proposta, non ancora fatta\)/);
  // Nell'ordine della chat.
  assert.ok(c.testo.indexOf('Metti il tema') < c.testo.indexOf('Tema scuro') && c.testo.indexOf('Tema scuro') < c.testo.indexOf('e un timer'));
  // Il riferimento lo porta intero: sta sotto il tetto dei riferimenti, che altrimenti lo taglierebbe.
  assert.ok(c.testo.length <= MAX);
});

test('carico: un messaggio di Filo vuoto e senza azioni non conta; i conti al singolare', () => {
  const c = G.carico([{ ruolo: 'utente', testo: 'ciao' }, { ruolo: 'filo', testo: '  ' }, { ruolo: 'filo', testo: 'ok', azioni: [{ testo: 'Letto', esito: 'fatta' }] }]);
  assert.equal(c.messaggi, 2);
  assert.match(c.titolo, /· 2 messaggi · 1 azione$/);
});

test('carico oltre il tetto: restano fuori i messaggi più vecchi, e titolo e testo lo dicono col numero', () => {
  const lungo = [];
  for (let i = 0; i < 40; i++) lungo.push({ ruolo: i % 2 ? 'filo' : 'utente', testo: `messaggio ${i} ${'x'.repeat(5000)}` });
  const c = G.carico(lungo);
  assert.ok(c.testo.length <= MAX, `${c.testo.length}`);
  assert.ok(c.tolti > 0);
  assert.equal(c.messaggi, 40);
  assert.match(c.titolo, new RegExp(`senza i primi ${c.tolti}$`));
  assert.match(c.testo, new RegExp(`I primi ${c.tolti} messaggi della conversazione non entrano`));
  // L'ultimo c'è, il primo no.
  assert.ok(c.testo.includes('Filo: messaggio 39 '));
  assert.ok(!c.testo.includes('Utente: messaggio 0 '));
});

test('carico: un messaggio solo più grande del tetto tiene la parte finale e scrive il taglio', () => {
  const c = G.carico([{ ruolo: 'utente', testo: `inizio ${'y'.repeat(200000)} fine` }]);
  assert.ok(c.testo.length <= MAX);
  assert.match(c.testo, /tagliati qui i primi \d+ caratteri/);
  assert.match(c.testo, /fine$/);
});

test('gomitolo di una conversazione riaperta: le azioni vengono dagli esiti archiviati, con com\'è andata', () => {
  const D = sandbox('src/shared/esitoAzione.js', 'src/pages/dashboard/dashboard-gomitolo.js');
  const ms = D.SN_DASH_GOMITOLO.messaggi([
    { role: 'user', text: 'metti il tema scuro' },
    { role: 'user', text: 'riga interna', interno: true },
    { role: 'filo', text: 'Fatto.', actions: [{ type: 'IMPOSTA_PREFERENZA' }, { type: 'TIMER' }, { type: 'INVIA_EMAIL' }],
      esiti: [{ type: 'IMPOSTA_PREFERENZA', esito: 'fatto', riga: 'Impostato · tema: scuro' },
        { type: 'TIMER', esito: 'fallito', motivo: 'niente secondi' }, { type: 'INVIA_EMAIL', esito: 'chiesto', riga: 'Mail a Giulia' }] },
  ]);
  assert.equal(ms.length, 2);
  assert.deepEqual(ms[1].azioni.map((a) => a.esito), ['fatta', 'fallita', 'proposta']);
  assert.equal(ms[1].azioni[0].testo, 'Impostato · tema: scuro');
  assert.ok(ms[1].azioni.every((a) => a.testo.trim()));
});

test('titolo: la prima richiesta, tagliata coi puntini quando è lunga; HTML ed emoji restano testo', () => {
  const c = G.carico([{ ruolo: 'utente', testo: `<b>ciao</b> 🎉 ${'parola '.repeat(40)}` }]);
  assert.ok(c.titolo.startsWith('<b>ciao</b> 🎉 parola'));
  assert.match(c.titolo, /… · 1 messaggio · 0 azioni$/);
  assert.equal(G.carico([]).titolo, 'Conversazione · 0 messaggi · 0 azioni');
});

test('resoconto per l\'Editor: una riga per azione, con l\'esito quando non è andata', () => {
  const r = G.resoconto(CHAT);
  assert.equal(r.split('\n')[0], 'Cosa ha fatto Filo in «Metti il tema scuro e salvami la pagina degli orari»:');
  assert.match(r, /^- Tema scuro$/m);
  assert.match(r, /^- Pagina salvata · orari$/m);
  assert.match(r, /^- Timer non partito \(non riuscita\)$/m);
  assert.match(r, /^- Mail a Giulia \(proposta, non ancora fatta\)$/m);
  assert.equal(G.resoconto([{ ruolo: 'utente', testo: 'ciao' }]), 'In «ciao» Filo non ha fatto azioni.');
});
