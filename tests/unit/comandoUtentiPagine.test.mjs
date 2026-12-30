// «/users» della home legge la vista di «Inviti e utenti» (#895, #3148): le persone esistono per pseudonimo, ogni riga
// dice la settimana in percentuale (trattino se ignota) e il limite, nessuna cifra in crediti. «/gift» non c'è più.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..', '..');

require(join(ROOT, 'src', 'shared', 'messages.js'));
require(join(ROOT, 'src', 'shared', 'wallet.js'));
require(join(ROOT, 'src', 'shared', 'numeri.js'));
require(join(ROOT, 'src', 'shared', 'limiteSettimanale.js'));
require(join(ROOT, 'src', 'shared', 'manopoleLimite.js'));
require(join(ROOT, 'src', 'pages', 'dashboard', 'dashboard-comandi.js'));
const MSG = globalThis.SN_MSG.MSG;
const C = globalThis.SN_DASH_COMANDI;

const pseudo = (i) => `${i.toString(16).padStart(4, '0')}c0ffee12abcd`;
// Dalla più nuova: la persona 0 è entrata per ultima. Ogni quinta ha un limite personale da 22 $, ogni quarta (da 1)
// non ha l'uso della settimana letto.
function persone(n) {
  return Array.from({ length: n }, (_, i) => ({
    pseudonym: pseudo(i),
    limiteUsd: i % 5 === 0 ? 22 : 11,
    limitePersonaleUsd: i % 5 === 0 ? 22 : null,
    usoSettimanaUsd: i % 4 === 1 ? null : 5.5,
    attivo: true,
    createdAt: new Date(Date.UTC(2026, 8, 1) + (1000 - i) * 60000).toISOString(),
  }));
}

let tutti = [];
let righe = [];
let richieste = [];
// I contatori della barra (#1473) e la traccia nel filo (#3450) non sono richieste al server: si tengono a parte.
let contati = [];
let vista = null;   // (msg) => risposta di WALLET_OWNER_OVERVIEW

function inizia(n = 120) {
  tutti = persone(n);
  righe = [];
  richieste = [];
  contati = [];
  vista = () => ({ ok: true, overview: { users: tutti.slice().reverse() } });
  C.init({
    send: async (msg) => {
      if (msg.type === MSG.CONTATORI_EVENTO) { contati.push(msg); return { ok: true }; }
      if (msg.type === MSG.FILO_BARRA) return { ok: true };
      richieste.push(msg);
      if (msg.type === MSG.WALLET_OWNER_OVERVIEW) return JSON.parse(JSON.stringify(vista(msg)));
      return { ok: true };
    },
    bubblesEl: null,
    inputEl: { value: '', classList: { toggle() {} } },
    makeBubble: () => null,
    goHome() {}, goThread() {},
    autoGrowInput() {}, refreshLive() {},
    archiviaRiga: (testo) => { righe.push(String(testo)); },
    chatDellaRiga: () => 'chat-1',
    // La chat non è a schermo: la riga si raccoglie dall'archivio, senza DOM.
    inChatAperta: () => false,
  });
}

beforeEach(() => inizia());

async function comando(testo) {
  C.handleSlashCommand(testo);
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
  return righe[righe.length - 1] || '';
}
const di = (tipo) => richieste.filter((r) => r.type === tipo);

test('«/users» mostra pseudonimi, settimana in percentuale e limite, nessuna email né crediti, cinquanta per volta', async () => {
  const riga = await comando('/users');
  assert.match(riga, /^Persone con un posto 1-50 di 120:/);
  assert.ok(riga.includes(`• ${pseudo(0)} — settimana 25%, limite 22 $ personale`), riga);
  assert.ok(riga.includes(`• ${pseudo(1)} — settimana —, limite 11 $\n`), 'uso non letto: trattino, mai zero');
  assert.ok(riga.includes(`• ${pseudo(2)} — settimana 50%, limite 11 $\n`), riga);
  assert.ok(riga.includes(`• ${pseudo(49)}`) && !riga.includes(`• ${pseudo(50)}`));
  assert.ok(!riga.includes('@') && !/credit/i.test(riga));
  assert.match(riga, /\/users altri/, 'chi legge deve sapere come vedere le prossime');
  assert.equal(di(MSG.WALLET_OWNER_OVERVIEW).length, 1);
});

test('«/users altri» sfoglia la stessa vista fino all’ultima persona, senza rileggerla', async () => {
  await comando('/users');
  const seconda = await comando('/users altri');
  assert.match(seconda, /^Persone con un posto 51-100 di 120:/);
  assert.ok(seconda.includes(pseudo(50)));
  const terza = await comando('/users altri');
  assert.match(terza, /^Persone con un posto 101-120 di 120:/);
  assert.ok(terza.includes(pseudo(119)), 'l’ultima persona deve poter essere vista');
  assert.ok(!/\/users altri/.test(terza), 'finite le persone non si offre una pagina che non c’è');
  assert.equal(di(MSG.WALLET_OWNER_OVERVIEW).length, 1);
  assert.match(await comando('/users altri'), /Non ho altre persone/);
});

test('«/users» riparte da capo e rilegge la vista', async () => {
  await comando('/users');
  await comando('/users altri');
  const riga = await comando('/users');
  assert.match(riga, /^Persone con un posto 1-50 di 120:/);
  assert.equal(di(MSG.WALLET_OWNER_OVERVIEW).length, 2);
});

test('«/users altri» senza aver chiesto niente non lascia a mani vuote', async () => {
  const riga = await comando('/users altri');
  assert.match(riga, /\/users/);
  assert.equal(richieste.length, 0);
  assert.deepEqual(contati.map((m) => [m.misura, m.cosa]), [['comando-home', '/users']], 'si conta il comando, non quello che lo segue');
});

test('«/users» resta un comando riconosciuto; «/gift» non è più un comando', () => {
  assert.equal(C.classifyInput('/users'), 'filo');
  assert.equal(C.classifyInput('/users altri'), 'filo');
  globalThis.self = globalThis.self || globalThis;
  assert.equal(C.classifyInput('/gift 500 0063'), 'unknown');
});

test('con esattamente cinquanta persone non si offre una pagina che non c’è', async () => {
  inizia(50);
  const riga = await comando('/users');
  assert.match(riga, /1-50 di 50:/);
  assert.ok(!/\/users altri/.test(riga));
});

test('«/users INIZIO» cerca per inizio dello pseudonimo, in qualunque maiuscola', async () => {
  const una = await comando(`/users ${pseudo(98)}`);
  assert.equal(una, `Trovata:\n• ${pseudo(98)} — settimana 50%, limite 11 $`);
  const sedici = await comando('/users 006E');
  assert.equal(sedici, `Trovata:\n• ${pseudo(0x6e)} — settimana 25%, limite 22 $ personale`);
  const gruppo = await comando('/users «006»');
  assert.match(gruppo, /^Persone con uno pseudonimo che comincia per «006» 1-16 di 16:/);
  assert.ok(!gruppo.includes(pseudo(0x70)));
});

test('una ricerca senza risultati lo dice e indica come vederle tutte', async () => {
  const riga = await comando('/users zz');
  assert.match(riga, /Non trovo uno pseudonimo che comincia per «zz»/);
  assert.match(riga, /\/users/);
  assert.match(await comando('/users altri'), /Non ho altre persone/);
});

test('«/users» con un’email dice che si cerca per pseudonimo, senza chiedere niente al server', async () => {
  const riga = await comando('/users mario@esempio.it');
  assert.match(riga, /pseudonimo/);
  assert.equal(richieste.length, 0);
});

test('«/users tutti» e «/users» a vuoto non filtrano; dopo una ricerca «/users» torna a tutti', async () => {
  assert.match(await comando('/users tutti'), /1-50 di 120:/);
  assert.match(await comando('/users   '), /1-50 di 120:/);
  await comando('/users 006');
  assert.match(await comando('/users'), /^Persone con un posto 1-50 di 120:/);
});

test('un secondo «/users» dato mentre il primo viaggia vale al suo posto', async () => {
  C.handleSlashCommand('/users');
  const riga = await comando(`/users ${pseudo(5)}`);
  assert.match(riga, /^Trovata:/);
  assert.equal(righe.filter((r) => /Persone con un posto 1-50/.test(r)).length, 0);
});

test('chi non è il proprietario si sente dire che il comando è riservato', async () => {
  vista = () => ({ ok: false, error: 'not_admin' });
  assert.match(await comando('/users'), /riservato al proprietario/);
});
