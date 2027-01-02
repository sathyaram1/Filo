// #678.1 — un voto o una riapertura che non passano lo DICONO, con la frase
// giusta per la causa: rete assente, sessione chiusa, fix tornato in
// lavorazione. Prima la pagina riceveva il messaggio grezzo (o niente) e il
// conteggio tornava indietro senza spiegazioni. Stesso harness di
// boardReopenRace.test.mjs: handler registrato con `on`/`ctx` finti. Dal #1076
// vota e riapre chi ha il posto, con l'identità dell'installazione, e la
// riapertura la fa il server.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const SHARED = join(__dirname, '..', '..', 'src', 'shared');

require(join(SHARED, 'constants.js'));
require(join(SHARED, 'messages.js'));
require(join(SHARED, 'chatErrors.js'));

const { MSG } = globalThis.SN_MSG;

const auth = require(join(__dirname, '..', '..', 'src', 'main', 'auth', 'google-auth.js'));
let signedIn;
let tokenGuasto; // null | Error lanciato dal rinnovo del token
auth.isSignedIn = () => signedIn;
auth.getIdToken = async () => { if (tokenGuasto) throw tokenGuasto; return signedIn ? 'tok' : null; };
auth.getUid = async () => (signedIn ? 'uid-1' : null);
let owner;
auth.isAdmin = () => owner;
const identita = require(join(__dirname, '..', '..', 'src', 'main', 'auth', 'anon-auth.js'));
identita.getIdToken = async () => { if (tokenGuasto) throw tokenGuasto; return 'tok-installazione'; };
identita.getUid = async () => 'uid-installazione';

// La Bacheca aperta a tutti (#1592): qui si provano i gesti; la pausa ha la sua prova in fondo.
const Defaults = require(join(__dirname, '..', '..', 'src', 'main', 'services', 'defaultsStore.js'));
const InPausa = require(join(__dirname, '..', '..', 'src', 'main', 'services', 'inPausa.js'));
let bachecaAperta = true;
Defaults.getApertoATutti = async () => ({ risposto: true, aperto: bachecaAperta });

let scheda;       // la scheda pubblica come la vede il server (null = tolta)
let schedaGuasto; // Error lanciato dalla lettura della scheda
let votoGuasto;   // Error lanciato dalla scrittura del voto
let riaperture;   // chiamate al server per riaprire

beforeEach(() => {
  signedIn = true;
  owner = false;
  tokenGuasto = null;
  scheda = { _id: 'fb-1', seq: 7, status: 'done', votes: {} };
  schedaGuasto = null;
  votoGuasto = null;
  riaperture = 0;
});

globalThis.SN_WALLET_MAIN = {
  haPortafoglio: () => true,
  // Come la callable vera: il token dell'installazione si chiede lì dentro.
  chiama: async () => { if (tokenGuasto) throw tokenGuasto; riaperture += 1; return { ok: true, feedbackId: 'fb-figlio', num: '#8' }; },
};
globalThis.SN_FEEDBACK = {
  castVote: async () => { if (votoGuasto) throw votoGuasto; return {}; },
  clearVote: async () => { if (votoGuasto) throw votoGuasto; return true; },
  castReopenRequest: async () => ({}),
  clearReopenRequest: async () => true,
  submit: async () => ({ id: 'fb-figlio' }),
  getPublic: async () => { if (schedaGuasto) throw schedaGuasto; return scheda; },
  rest: { FIRESTORE_BASE: 'https://example.invalid/v1', API_KEY: 'k', VIEW_COLLECTION: 'feedback-public' },
  fsDocToObject: (d) => d,
};
globalThis.SN_MANAGE_REVIEW = {
  hasReopenRequest: (fb) => !!(fb && fb.reopenRequests && Object.keys(fb.reopenRequests).length),
  canReopen: (fb) => !!fb && !(fb.reopenRequests && Object.keys(fb.reopenRequests).length),
  listBoardTab: (list) => list.filter((f) => f && f.status === 'done'
    && !(f.reopenRequests && Object.keys(f.reopenRequests).length)),
};
globalThis.fetch = async () => ({ ok: true, json: async () => ({ votes: {} }) });

const handlers = new Map();
const detti = []; // ciò che il main dice alle pagine aperte
require(join(__dirname, '..', '..', 'src', 'main', 'services', 'handlers', 'board.js'))(
  (type, fn) => handlers.set(type, fn), { MSG, broadcastToFiloPages: (m) => detti.push(m) });
const BACHECA = 'filo://board/board.html';
const vota = () => handlers.get(MSG.BOARD_CAST_VOTE)({ id: 'fb-1', vote: 'works' }, null, BACHECA);
const ritira = () => handlers.get(MSG.BOARD_CLEAR_VOTE)({ id: 'fb-1' }, null, BACHECA);
const riapri = () => handlers.get(MSG.BOARD_REOPEN)({ id: 'fb-1', text: 'Ancora rotto.' }, null, BACHECA);

const retePersa = () => Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } });

test('voto senza rete: frase sulla connessione, mai il messaggio grezzo', async () => {
  votoGuasto = retePersa();
  const r = await vota();
  assert.equal(r.ok, false);
  assert.equal(r.code, 'offline');
  assert.match(r.error, /connessione/);
  assert.doesNotMatch(r.error, /fetch failed/);
});

test('rinnovo del token senza rete: è la rete, non una sessione scaduta', async () => {
  tokenGuasto = retePersa();
  for (const r of [await vota(), await ritira(), await riapri()]) {
    assert.equal(r.code, 'offline');
    assert.doesNotMatch(r.error, /sessione/i);
  }
});

test('rinnovo rifiutato (sessione chiusa dal server): sessione scaduta', async () => {
  tokenGuasto = new Error('refresh sessione fallito (400)');
  signedIn = false; // google-auth chiude la sessione quando il rinnovo è rifiutato
  const r = await handlers.get(MSG.BOARD_CAST_VOTE)({ id: 'fb-1', vote: 'works' }, null, BACHECA);
  assert.equal(r.code, 'auth');
});

test('token rifiutato dal database (401): per l\'owner è la sessione, per l\'installazione no', async () => {
  votoGuasto = new Error('firestore castVote fallito (401): UNAUTHENTICATED');
  owner = true;
  const r = await vota();
  assert.equal(r.code, 'auth');
  assert.match(r.error, /accesso/);
  // Rifare l'accesso Google non cambia il token dell'installazione: niente invito a rifarlo.
  owner = false;
  const r2 = await vota();
  assert.notEqual(r2.code, 'auth');
  assert.match(r2.error, /voto non è stato registrato/i);
  const r3 = await ritira();
  assert.match(r3.error, /voto non è stato ritirato/i);
});

test('voto su un fix tornato in lavorazione: lo dice, per il voto e per il ritiro', async () => {
  votoGuasto = new Error('firestore castVote fallito (403): PERMISSION_DENIED');
  scheda = null;
  for (const r of [await vota(), await ritira()]) {
    assert.equal(r.code, 'gone');
    assert.match(r.error, /tornato in lavorazione/);
  }
});

test('un 403 su una scheda ancora in bacheca non viene spacciato per «tornato in lavorazione»', async () => {
  votoGuasto = new Error('firestore castVote fallito (403): PERMISSION_DENIED');
  // Le regole rifiutano chi vota: col posto che il server non riconosce, lo si dice (#1076).
  const r = await vota();
  assert.equal(r.ok, false);
  assert.equal(r.code, 'portafoglio');
  assert.match(r.error, /non risulta attivo/);
  assert.doesNotMatch(r.error, /firestore/);
  owner = true;
  const r2 = await vota();
  assert.notEqual(r2.code, 'gone');
  assert.match(r2.error, /voto non è stato registrato/i);
});

test('riapertura senza rete sulla verifica: frase sulla connessione, il server non è chiamato', async () => {
  schedaGuasto = retePersa();
  const r = await riapri();
  assert.equal(r.code, 'offline');
  assert.doesNotMatch(r.error, /non trovato/i);
  assert.equal(riaperture, 0);
});

test('riapertura di un fix che non è più in bacheca: tornato in lavorazione, il server non è chiamato', async () => {
  scheda = null;
  const r1 = await riapri();
  assert.equal(r1.code, 'gone');
  scheda = { _id: 'fb-1', status: 'done', reopenRequests: { altro: { at: 'x' } } };
  const r2 = await riapri();
  assert.equal(r2.code, 'gone');
  assert.match(r2.error, /già segnalato/);
  assert.equal(riaperture, 0);
});

test('riapertura riuscita: gratis, senza saldo nella risposta (#3148)', async () => {
  const r = await riapri();
  assert.equal(r.ok, true);
  assert.equal(r.feedbackId, 'fb-figlio');
  assert.equal('balance' in r, false);
  assert.equal('cost' in r, false);
  assert.equal(riaperture, 1);
});

test('voto scritto ma rilettura caduta: niente conteggi vuoti che azzerino la scheda', async () => {
  const vero = globalThis.fetch;
  try {
    for (const guasto of [async () => { throw retePersa(); }, async () => ({ ok: false, status: 503 })]) {
      globalThis.fetch = guasto;
      for (const r of [await vota(), await ritira()]) {
        assert.equal(r.ok, true);
        assert.equal(r.votes, null);
      }
    }
    globalThis.fetch = async () => ({ ok: true, json: async () => ({}) });
    assert.deepEqual((await vota()).votes, {});
  } finally {
    globalThis.fetch = vero;
  }
});

test('#1592 — Bacheca in pausa per chi non è owner: voto, ritiro e «Ancora rotto?» non partono', async () => {
  const castVote = globalThis.SN_FEEDBACK.castVote;
  let scritture = 0;
  globalThis.SN_FEEDBACK.castVote = async () => { scritture += 1; return {}; };
  bachecaAperta = false;
  try {
    await InPausa.cancello('bacheca').rileggiOra();
    for (const r of [await vota(), await ritira(), await riapri()]) {
      assert.equal(r.ok, false);
      assert.equal(r.code, 'paused');
      assert.equal(r.error, InPausa.FRASI_PAUSA.bacheca);
    }
    assert.equal(scritture, 0, 'il voto è arrivato al database');
    assert.equal(riaperture, 0, 'l’«Ancora rotto?» è arrivato al server');
  } finally {
    bachecaAperta = true;
    globalThis.SN_FEEDBACK.castVote = castVote;
    await InPausa.cancello('bacheca').rileggiOra();
  }
  // Riaperta dall'owner: il voto riparte.
  assert.equal((await vota()).ok, true);
});

// ── Il server in sola lettura (#2825) ──
const Riaperture = require(join(__dirname, '..', '..', 'src', 'main', 'services', 'codeManutenzione.js')).riaperture;
const FRASE = globalThis.SN_MANUTENZIONE.FRASE;
const inAttesa = (extra = {}) => handlers.get(MSG.BOARD_REOPEN_IN_ATTESA)(extra, null, BACHECA);

// `stato.chiuso`: 'acceso' (l'interruttore), 'cancellato' (il database che non c'è fra i due), o null.
async function inSolaLettura(prova) {
  const { fetch } = globalThis;
  const { chiama } = globalThis.SN_WALLET_MAIN;
  const stato = { chiuso: 'acceso', no: null };
  const righe = [];
  globalThis.fetch = async (url, ...resto) => {
    if (!/\/config\/manutenzione\?/.test(String(url)) || !stato.chiuso) return fetch(url, ...resto);
    if (stato.chiuso === 'acceso') return { ok: true, status: 200, json: async () => ({ fields: { attivo: { booleanValue: true } } }) };
    return { ok: false, status: 404, text: async () => 'The database (default) does not exist for project p' };
  };
  globalThis.SN_WALLET_MAIN.chiama = async (...a) => {
    if (stato.chiuso) throw Object.assign(new Error(`callable bachecaRiapri 503: ${FRASE}`), { status: 503 });
    if (stato.no) { riaperture += 1; return stato.no; }
    return chiama(...a);
  };
  globalThis.SN_SEGNALAZIONI_MIE = {
    registra: async (v) => { righe.push({ ...v }); },
    inviata: async (id, campi) => { Object.assign(righe.find((r) => r.id === id), campi, { stato: 'inviata' }); },
    nonPartita: async (id) => { righe.find((r) => r.id === id).stato = 'non_partita'; },
    togli: async (id) => { righe.splice(righe.findIndex((r) => r.id === id), 1); },
  };
  detti.length = 0;
  try { await prova(stato, righe); } finally {
    globalThis.fetch = fetch;
    globalThis.SN_WALLET_MAIN.chiama = chiama;
    delete globalThis.SN_SEGNALAZIONI_MIE;
    for (const v of await Riaperture.elenco()) await Riaperture.togli(v.id);
  }
}

test('voto in manutenzione: lo dice, senza dare la colpa al posto o alla scheda', async () => {
  await inSolaLettura(async (stato) => {
    votoGuasto = new Error('firestore castVote fallito (403): PERMISSION_DENIED');
    for (const r of [await vota(), await ritira()]) assert.deepEqual([r.ok, r.code, r.error], [false, 'manutenzione', FRASE]);
    stato.chiuso = 'cancellato';
    votoGuasto = new Error('firestore castVote fallito (404): The database (default) does not exist');
    scheda = null;
    assert.equal((await vota()).code, 'manutenzione');
    stato.chiuso = null;
    assert.equal((await vota()).code, 'gone');
  });
});

test('«Ancora rotto?» in manutenzione: aspetta, parte da solo, e la riga fra le segnalazioni è una sola', async () => {
  await inSolaLettura(async (stato, righe) => {
    const r = await handlers.get(MSG.BOARD_REOPEN)({ id: 'fb-1', text: 'Ancora rotto.', nome: 'Il menu' }, null, BACHECA);
    assert.deepEqual(r, { ok: true, inAttesa: true });
    assert.deepEqual((await inAttesa()).voci, [{ id: 'fb-1', testo: 'Ancora rotto.' }]);
    assert.equal(righe[0].titolo, 'Ancora rotto: Il menu');
    // Una seconda non prende il posto della prima.
    const due = await riapri();
    assert.equal(due.ok, false);
    assert.equal(due.code, 'attesa');
    await Riaperture.riprova();
    assert.equal((await inAttesa()).voci.length, 1);

    // Il database cancellato a metà migrazione: nessuna scheda c'è, e non vuol dire «tornato in lavorazione».
    stato.chiuso = 'cancellato';
    scheda = null;
    await Riaperture.riprova();
    assert.equal((await inAttesa()).voci.length, 1);

    stato.chiuso = null;
    scheda = { _id: 'fb-1', seq: 7, status: 'done', votes: {}, name: 'Il menu' };
    await Riaperture.riprova();
    assert.equal(riaperture, 1);
    assert.deepEqual((await inAttesa()).voci, []);
    assert.equal(righe.length, 1);
    assert.deepEqual([righe[0].stato, righe[0].feedbackId, righe[0].num], ['inviata', 'fb-figlio', '8']);
    assert.ok(detti.some((m) => m.type === MSG.BOARD_REOPEN_FINITA && m.id === 'fb-1' && m.ok));
  });
});

test('«Ancora rotto?» in attesa: ritirata non parte; rifiutata resta fra le segnalazioni come non partita', async () => {
  await inSolaLettura(async (stato, righe) => {
    await riapri();
    const via = await inAttesa({ ritira: 'fb-1' });
    assert.deepEqual([via.ritirata, via.voci, righe.length], [true, [], 0]);
    await riapri();
    stato.chiuso = null;
    stato.no = { ok: false, reason: 'already_reopened' };
    await Riaperture.riprova();
    assert.equal(riaperture, 1);
    assert.equal(righe[0].stato, 'non_partita');
    assert.deepEqual((await inAttesa()).voci, []);
    assert.ok(detti.some((m) => m.type === MSG.BOARD_REOPEN_FINITA && !m.ok && /già segnalato/.test(m.errore)));
  });
});

test('«Ancora rotto?» in attesa: un inciampo passeggero non la fa cadere, e una pausa mai letta nemmeno (#2825.1)', async () => {
  const bacheca = InPausa.cancello('bacheca');
  const { assicura } = bacheca;
  await inSolaLettura(async (stato, righe) => {
    // L'app aperta a database spento: la Bacheca risulta chiusa perché nessuno ha potuto leggere l'interruttore.
    bacheca.assicura = async () => ({ visible: false, letto: false });
    try {
      assert.deepEqual(await riapri(), { ok: true, inAttesa: true });
      stato.chiuso = null;
      await Riaperture.riprova();
      assert.equal((await inAttesa()).voci.length, 1);
    } finally { bacheca.assicura = assicura; }

    stato.no = { ok: false, reason: 'server_error' };
    await Riaperture.riprova();
    signedIn = false;
    await Riaperture.riprova();
    signedIn = true;
    tokenGuasto = Object.assign(new Error('identità rifiutata dal server'), { code: 'identita_rifiutata', status: 401 });
    await Riaperture.riprova();
    assert.equal((await inAttesa()).voci.length, 1);

    tokenGuasto = null;
    stato.no = null;
    await Riaperture.riprova();
    assert.deepEqual((await inAttesa()).voci, []);
    assert.equal(righe[0].stato, 'inviata');
  });
});

test('«Ancora rotto?» in attesa ritirata dalla riga fra le segnalazioni, o dalla chat: non parte più', async () => {
  const { ritiraSegnalazione } = require(join(__dirname, '..', '..', 'src', 'main', 'services', 'ritiroSegnalazione.js'));
  await inSolaLettura(async (stato, righe) => {
    await riapri();
    const mie = {
      elenco: async () => righe.map((r) => ({ stato: 'in_partenza', ...r })),
      ritirata: async (id) => { righe.find((r) => r.id === id).stato = 'ritirata'; },
    };
    const maiChiesto = async () => assert.fail('il server non conosce questa segnalazione');
    const r = await ritiraSegnalazione(righe[0].id, { mie, coda: { annulla: maiChiesto }, ingresso: { mittente: async () => 'io', ritira: maiChiesto } });
    assert.deepEqual([r, righe[0].stato, (await inAttesa()).voci], [{ ok: true }, 'ritirata', []]);
    assert.ok(detti.some((m) => m.type === MSG.BOARD_REOPEN_FINITA && m.id === 'fb-1' && m.ritirata));
    stato.chiuso = null;
    await Riaperture.riprova();
    assert.equal(riaperture, 0);
  });
});
