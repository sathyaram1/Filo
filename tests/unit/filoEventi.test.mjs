// Sentinella del filo (#866): il file cresce solo in coda, ogni riga è un evento intero nel formato fisso, una
// cancellazione toglie dal disco solo quello che copre, e nessun tetto taglia niente. Niente Electron: il filo
// scrive in una cartella temporanea.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, appendFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { rapportoFraCosti } from '../helpers/tempoRelativo.mjs';
import '../../src/shared/chatArchive.js';
import '../../src/shared/filoEventi.js';

const require = createRequire(import.meta.url);
globalThis.SN_CONST = { STORAGE_KEYS: { FILO_CHATS: 'filo_chats' } };

let magazzino = {};
globalThis.chrome = {
  storage: {
    local: {
      async get(k) { return { [k]: magazzino[k] }; },
      async set(o) { Object.assign(magazzino, o); },
      async remove(k) { for (const x of [].concat(k)) delete magazzino[x]; },
    },
  },
};

const { creaFilo } = require('../../src/main/services/ilFilo.js');
require('../../src/main/services/filoChats.js');
const E = globalThis.SN_FILO_EVENTI;
const Chats = globalThis.SN_FILO_CHATS;

const cartelle = new Set();
after(() => { for (const c of cartelle) togliCartella(c); });

function nuovo(cartella = cartellaTemporanea('filo-ev-')) {
  cartelle.add(cartella);
  const f = creaFilo({ cartella });
  globalThis.SN_IL_FILO = f;
  return { f, cartella, file: join(cartella, 'eventi.jsonl') };
}
const leggi = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : '');
const righe = (file) => leggi(file).split('\n').filter(Boolean);

test('ogni riga è un evento intero col formato fisso, anche con a capo e caratteri strani nel testo', async () => {
  magazzino = {};
  const { f, file } = nuovo();
  await Chats.append('c1', { role: 'user', text: 'riga uno\nriga due fine <b>html</b> 🙂' });
  await Chats.append('c1', { role: 'filo', text: 'risposta' });
  await f.registraVisita({ url: 'https://example.com/', titolo: 'Esempio', scheda: 3 });
  const ids = new Set();
  for (const r of righe(file)) {
    const ev = JSON.parse(r);
    assert.deepEqual(Object.keys(ev).slice(0, 6), ['v', 'id', 'ts', 'dispositivo', 'autore', 'tipo']);
    assert.equal(ev.v, E.VERSIONE);
    assert.ok(E.AUTORI.includes(ev.autore));
    assert.ok(E.valido(ev), r);
    assert.ok(!ids.has(ev.id), 'id ripetuto');
    ids.add(ev.id);
  }
  assert.equal(ids.size, 3);
  const chat = await Chats.get('c1');
  assert.equal(chat.messages[0].text, 'riga uno\nriga due fine <b>html</b> 🙂');
  const [m1, m2, nav] = righe(file).map((r) => JSON.parse(r));
  assert.equal(m1.autore, 'utente');
  assert.equal(m2.autore, 'filo');
  assert.equal(nav.tipo, 'navigazione');
  assert.equal(nav.titolo, 'Esempio');
  assert.equal(nav.scheda, 3);
});

test('il file cresce solo in coda: quello che c’era resta byte per byte', async () => {
  magazzino = {};
  const { f, file } = nuovo();
  let prima = leggi(file);
  const passi = [
    () => Chats.append('a', { role: 'user', text: 'ciao' }),
    () => Chats.append('a', { role: 'filo', text: 'ciao a te' }),
    () => f.registraVisita({ url: 'https://a.example/', titolo: 'A' }),
    () => Chats.close('a'),
    () => Chats.setTriage('a', { title: 'Saluti', kind: 'conversazione' }),
    () => Chats.setUserTriage('a', { title: 'Saluti miei' }),
    () => Chats.append('a', { role: 'user', text: 'riapro' }),
  ];
  for (const passo of passi) {
    await passo();
    const dopo = leggi(file);
    assert.ok(dopo.startsWith(prima), 'una scrittura ha cambiato una riga già scritta');
    assert.ok(dopo.length > prima.length, 'una scrittura non ha aggiunto niente');
    prima = dopo;
  }
});

test('cancellare una chat la toglie dal file e lascia ogni altra riga identica e in ordine', async () => {
  magazzino = {};
  const { f, file } = nuovo();
  await Chats.append('resta', { role: 'user', text: 'questa resta' });
  await Chats.append('via', { role: 'user', text: 'SEGRETO-DA-CANCELLARE' });
  await f.registraVisita({ url: 'https://resta.example/', titolo: 'Resta' });
  await Chats.append('via', { role: 'filo', text: 'anche questa SEGRETO-DA-CANCELLARE' });
  await Chats.close('via');
  const altre = righe(file).filter((r) => !r.includes('"chat":"via"'));
  await Chats.remove('via');
  const testo = leggi(file);
  assert.ok(!testo.includes('SEGRETO-DA-CANCELLARE'), 'il testo della chat cancellata è ancora su disco');
  const dopo = righe(file);
  assert.deepEqual(dopo.slice(0, -1), altre);
  const ultima = JSON.parse(dopo[dopo.length - 1]);
  assert.equal(ultima.tipo, 'cancellazione');
  assert.equal(ultima.chat, 'via');
  assert.equal(await Chats.get('via'), null);
  assert.equal((await Chats.get('resta')).messages.length, 1);
});

test('nascondere una chat (#1295) la toglie da ciò che si vede, la tiene intera nel filo e si rimette', async () => {
  magazzino = {};
  const { f, file } = nuovo();
  await Chats.append('resta', { role: 'user', text: 'questa resta' });
  await Chats.append('zen', { role: 'user', text: 'Parliamo di Zen' });
  await Chats.close('zen');
  const prima = leggi(file);
  await Chats.nascondi('zen', true);
  assert.ok(leggi(file).startsWith(prima), 'nascondere riscrive il file invece di aggiungere in coda');
  assert.deepEqual((await Chats.list()).map((c) => c.id), ['resta']);
  assert.deepEqual((await f.perLaCoda()).chats.map((c) => c.id), ['resta'], 'la home non la disegna');
  assert.deepEqual((await Chats.list({ nascoste: 'solo' })).map((c) => c.id), ['zen']);
  assert.equal((await Chats.list({ nascoste: true })).length, 2);
  const nascosta = await Chats.get('zen');
  assert.equal(nascosta.nascosta, true);
  assert.equal(nascosta.messages[0].text, 'Parliamo di Zen', 'nascosta, non cancellata');
  const n = righe(file).length;
  await Chats.nascondi('zen', true);
  assert.equal(righe(file).length, n, 'nasconderla due volte non scrive un secondo evento');
  await Chats.nascondi('zen', false);
  assert.deepEqual((await Chats.list()).map((c) => c.id).sort(), ['resta', 'zen']);
  assert.equal((await Chats.get('zen')).nascosta, undefined);
  assert.equal(await Chats.nascondi('non-c-e', true), null);
  // Rilette dal disco, le chat restano come le ha lasciate l'ultimo evento.
  await Chats.nascondi('zen', true);
  const { f: f2 } = nuovo(dirname(file));
  assert.deepEqual((await f2.chats()).map((c) => c.id), ['resta']);
  assert.deepEqual((await f2.chats({ nascoste: 'solo' })).map((c) => c.id), ['zen']);
});

test('«cancella le pagine dell’ultima ora» toglie quelle pagine e nessun’altra', async () => {
  magazzino = {};
  const { f, file } = nuovo();
  const ora = Date.now();
  const iso = (msFa) => new Date(ora - msFa).toISOString();
  await f.registraVisita({ url: 'https://vecchia.example/', titolo: 'Vecchia', ts: iso(3 * 3600e3) });
  await f.registraVisita({ url: 'https://recente.example/1', titolo: 'Recente 1', ts: iso(10 * 60e3) });
  await f.registraVisita({ url: 'https://recente.example/2', titolo: 'Recente 2', ts: iso(30 * 60e3) });
  await Chats.append('c', { role: 'user', text: 'chat di adesso', ts: iso(5 * 60e3) });
  const tolte = await f.cancellaPagine(E.periodo('ultima_ora', { ora: new Date(ora) }));
  assert.equal(tolte, 2);
  const testo = leggi(file);
  assert.ok(!testo.includes('recente.example'), 'una pagina dell’ultima ora è ancora su disco');
  assert.ok(testo.includes('vecchia.example'), 'è sparita anche una pagina più vecchia');
  assert.ok(testo.includes('chat di adesso'), 'cancellare le pagine ha toccato la chat');
  const rimaste = await f.pagine();
  assert.deepEqual(rimaste.map((p) => p.url), ['https://vecchia.example/']);
  assert.equal(await f.cancellaPagine(E.periodo('tutto')), 1);
  assert.deepEqual(await f.pagine(), []);
});

// #3450 — le ricerche della home e il racconto della riflessione vanno via con le pagine che nominano; quello scritto dopo
// la cancellazione ha letto solo ciò che restava, e resta.
test('cancellare la cronologia toglie ricerche e riflessione di prima, non la riflessione scritta dopo', async () => {
  magazzino = {};
  const { f, cartella, file } = nuovo();
  const ora = Date.now();
  const iso = (msFa) => new Date(ora - msFa).toISOString();
  const metti = (tipo, campi, ts) => f.importa(E.riga(E.crea(tipo, campi, { ts, dispositivo: 'pc', autore: tipo === E.TIPI.BARRA ? 'utente' : 'automazione' })));
  const racconto = (giorno, da, agg, testo) => metti(E.TIPI.RIFLESSIONE, { giorno, da, agg, titolo: testo, voci: [{ id: 'v1', k: 'fatta', testo }] }, agg);
  await metti(E.TIPI.BARRA, { testo: 'bollette-vecchie', dove: 'filo', risultati: 0 }, iso(5 * 3600e3));
  await metti(E.TIPI.BARRA, { testo: 'bollette-recenti', dove: 'filo', risultati: 0 }, iso(20 * 60e3));
  await racconto('2026-11-10', iso(6 * 3600e3), iso(10 * 60e3), 'racconto-prima');
  await f.cancellaPagine(E.periodo('ultima_ora', { ora: new Date(ora) }));
  // La stessa sera: comincia dove comincia la giornata, quindi il suo tratto comprende l'ora cancellata.
  await racconto('2026-11-11', iso(6 * 3600e3), new Date(ora + 60e3).toISOString(), 'racconto-dopo');
  const detti = async (g) => (await g.accaduti({ tipi: ['barra', 'riflessione'] })).map((e) => e.testo || e.titolo);
  assert.deepEqual(await detti(f), ['bollette-vecchie', 'racconto-dopo']);
  assert.ok(!leggi(file).includes('bollette-recenti') && !leggi(file).includes('racconto-prima'), 'sono ancora su disco');
  const dopo = nuovo(cartella).f;
  await dopo.carica();
  assert.deepEqual(await detti(dopo), ['bollette-vecchie', 'racconto-dopo'], 'riaperto Filo, lo stesso');
});

test('un messaggio di 20.000 caratteri torna intero, e oltre le 5000 voci non si taglia niente', async () => {
  magazzino = {};
  const { f, cartella } = nuovo();
  const lungo = 'parola '.repeat(2858).slice(0, 20000);
  await Chats.append('lunga', { role: 'user', text: lungo });
  for (let i = 0; i < 60; i++) {
    await f.transazione((t) => t.scrivi(Array.from({ length: 100 }, (_, j) => t.evento(E.TIPI.NAVIGAZIONE, {
      url: `https://n.example/${i * 100 + j}`, titolo: `Pagina ${i * 100 + j}`,
    }, { autore: 'utente' }))));
  }
  const riletto = nuovo(cartella).f;
  const chat = await riletto.chat('lunga');
  assert.equal(chat.messages[0].text.length, 20000);
  assert.equal(chat.messages[0].text, lungo);
  assert.equal((await riletto.pagine()).length, 6000);
});

// Quello che `fn` fa sul file del filo: letture, aperture (col modo), riscritture e byte scritti.
async function spiaDisco(file, fn) {
  const fsp = require('node:fs/promises');
  const visto = { letture: 0, aperture: [], riscritture: 0, scritti: 0 };
  const stesso = (p) => typeof p === 'string' && resolve(p) === resolve(file);
  const vero = { readFile: fsp.readFile, writeFile: fsp.writeFile, appendFile: fsp.appendFile, rename: fsp.rename, open: fsp.open };
  fsp.readFile = (p, ...r) => { if (stesso(p)) visto.letture++; return vero.readFile(p, ...r); };
  fsp.writeFile = (p, d, ...r) => { if (stesso(p)) visto.riscritture++; return vero.writeFile(p, d, ...r); };
  fsp.appendFile = (p, d, ...r) => { if (stesso(p)) visto.scritti += Buffer.byteLength(d); return vero.appendFile(p, d, ...r); };
  fsp.rename = (da, a, ...r) => { if (stesso(a)) visto.riscritture++; return vero.rename(da, a, ...r); };
  fsp.open = async (p, modo, ...r) => {
    const fh = await vero.open(p, modo, ...r);
    if (!stesso(p)) return fh;
    visto.aperture.push(String(modo ?? 'r'));
    for (const n of ['appendFile', 'writeFile']) {
      const f = fh[n].bind(fh);
      fh[n] = (d, ...x) => { visto.scritti += Buffer.byteLength(d); return f(d, ...x); };
    }
    for (const n of ['readFile', 'read', 'readLines', 'createReadStream']) {
      const f = fh[n].bind(fh);
      fh[n] = (...x) => { visto.letture++; return f(...x); };
    }
    return fh;
  };
  try {
    await fn();
    return visto;
  } finally { Object.assign(fsp, vero); }
}

test('con 50.000 eventi nel filo un messaggio si scrive veloce come a filo vuoto', async () => {
  magazzino = {};
  const vuoto = nuovo();
  const pieno = nuovo();
  const dispositivo = 'prova';
  const blocco = [];
  for (let i = 0; i < 50000; i++) {
    blocco.push(E.riga(E.crea(i % 2 ? E.TIPI.NAVIGAZIONE : E.TIPI.MESSAGGIO, i % 2
      ? { url: `https://p.example/${i}`, titolo: `Pagina ${i}` }
      : { chat: `c${(i / 2) % 500}`, msg: { role: 'user', text: `messaggio numero ${i} `.repeat(8) } }, { dispositivo })));
  }
  writeFileSync(pieno.file, blocco.join(''));
  for (const { f } of [vuoto, pieno]) { globalThis.SN_IL_FILO = f; await f.carica(); }
  let n = 0;
  const scrivi = ({ f }) => { globalThis.SN_IL_FILO = f; n += 1; return Chats.append('misura', { role: 'user', text: `domanda ${String(n).padStart(6, '0')}` }); };

  // Il disco non dipende dal tempo: a filo pieno un messaggio non rilegge e non riscrive il filo, aggiunge la sua riga.
  const disco = async (x) => {
    const prima = existsSync(x.file) ? statSync(x.file).size : 0;
    const visto = await spiaDisco(x.file, () => scrivi(x));
    return { ...visto, crescita: statSync(x.file).size - prima };
  };
  const dVuoto = await disco(vuoto);
  const dPieno = await disco(pieno);
  assert.deepEqual({ letture: dPieno.letture, aperture: dPieno.aperture, riscritture: dPieno.riscritture },
    { letture: 0, aperture: ['a'], riscritture: 0 }, 'a filo pieno un messaggio ha toccato il resto del filo');
  assert.equal(dPieno.scritti, dPieno.crescita);
  assert.equal(dPieno.scritti, dVuoto.scritti, 'lo stesso messaggio scrive gli stessi byte a filo pieno e a filo vuoto');

  // Il lavoro in memoria si misura a turno sui due fili, così il carico della macchina cade su tutti e due.
  const r = await rapportoFraCosti(() => scrivi(vuoto), () => scrivi(pieno), { tetto: 3 });
  assert.ok(r.entro, `a filo pieno un messaggio costa ${r.come} rispetto al filo vuoto`);
  assert.equal((await pieno.f.chats()).length, 501);
});

test('dall’incognito niente arriva su disco, e da fuori non si vede', async () => {
  magazzino = {};
  const { f, file } = nuovo();
  await Chats.append('normale', { role: 'user', text: 'chat normale' });
  const prima = leggi(file);
  await f.transazione((t) => t.scrivi([t.evento(E.TIPI.MESSAGGIO, { chat: 'incog', msg: { role: 'user', text: 'chat-incognito' } })]),
    { incognito: true });
  await f.registraVisita({ url: 'https://incognito.example/', titolo: 'Segreta' }, { incognito: true });
  assert.equal(leggi(file), prima, 'l’incognito ha scritto sul file');
  assert.equal(await f.chat('incog'), null);
  assert.ok(await f.chat('incog', { incognito: true }));
  assert.equal((await f.pagine(null, { incognito: true })).length, 1);
  assert.equal((await f.pagine()).length, 0);
  assert.match(Buffer.concat(await f.esporta({ incognito: true })).toString('utf8'), /chat-incognito/);
  f.resetIncognito();
  assert.equal(await f.chat('incog', { incognito: true }), null);
});

test('le chat salvate prima del filo diventano segmenti, uguali a prima e senza doppioni', async () => {
  const vecchie = [
    {
      id: 'recente', startedAt: '2026-09-27T09:00:00.000Z', updatedAt: '2026-09-27T09:05:00.000Z', closedAt: '2026-09-27T09:06:00.000Z',
      title: 'Discussione sulla coscienza', kind: 'conversazione', onboarding: false, titleByUser: true, triagedCount: 2,
      messages: [
        { role: 'user', text: 'La coscienza è emergente?', ts: '2026-09-27T09:00:10.000Z', images: 1 },
        { role: 'filo', text: 'Dipende.', ts: '2026-09-27T09:05:00.000Z', actions: ['CERCA_WEB'], letti: [{ valore: 'x', regola: 'codice', fonte: 'da fuori' }] },
      ],
    },
    {
      id: 'vecchia', startedAt: '2026-09-20T08:00:00.000Z', updatedAt: '2026-09-20T08:01:00.000Z', closedAt: null,
      title: '', kind: null, onboarding: true,
      messages: [{ role: 'filo', text: 'Ciao, come ti chiami?', ts: '2026-09-20T08:00:00.000Z' }, { role: 'user', text: 'Ada', ts: '2026-09-20T08:01:00.000Z', daModello: true }],
    },
  ];
  magazzino = { filo_chats: JSON.parse(JSON.stringify(vecchie)) };
  const { f, cartella } = nuovo();
  const dopo = await f.chats();
  assert.deepEqual(dopo.map((c) => c.id), ['recente', 'vecchia']);
  for (const c of vecchie) {
    const m = dopo.find((x) => x.id === c.id);
    for (const k of Object.keys(c)) assert.deepEqual(m[k], c[k], `${c.id}.${k} cambiato dalla migrazione`);
  }
  assert.equal(magazzino.filo_chats, undefined, 'la chiave vecchia è rimasta in storage.json');
  // Un avvio interrotto dopo la scrittura del filo ritrova la chiave: la migrazione si ripete senza doppioni.
  magazzino = { filo_chats: JSON.parse(JSON.stringify(vecchie)) };
  const ancora = nuovo(cartella).f;
  const due = await ancora.chats();
  assert.equal(due.length, 2);
  assert.equal(due.reduce((n, c) => n + c.messages.length, 0), 4);
});

test('una riga lasciata a metà da un guasto si salta, e quello che arriva dopo si legge', async () => {
  magazzino = {};
  const { f, cartella, file } = nuovo();
  await Chats.append('g', { role: 'user', text: 'prima del guasto' });
  appendFileSync(file, '{"v":1,"id":"rotta","ts":"2026-');
  const dopo = nuovo(cartella).f;
  globalThis.SN_IL_FILO = dopo;
  await Chats.append('g', { role: 'filo', text: 'dopo il guasto' });
  const riletto = await nuovo(cartella).f.chat('g');
  assert.deepEqual(riletto.messages.map((m) => m.text), ['prima del guasto', 'dopo il guasto']);
  void f;
});

test('una cancellazione scritta ma non ancora tolta dal file si completa alla partenza dopo', async () => {
  magazzino = {};
  const { cartella, file } = nuovo();
  await Chats.append('x', { role: 'user', text: 'DA-TOGLIERE' });
  appendFileSync(file, E.riga(E.crea(E.TIPI.CANCELLAZIONE, { chat: 'x' }, { dispositivo: 'prova' })));
  const f2 = nuovo(cartella).f;
  assert.equal(await f2.chat('x'), null);
  assert.ok(!leggi(file).includes('DA-TOGLIERE'));
});

test('esporta e reimporta su un profilo vuoto riporta il filo intero, e reimportare non duplica', async () => {
  magazzino = {};
  const a = nuovo();
  await Chats.append('e', { role: 'user', text: 'da esportare' });
  await Chats.append('e', { role: 'filo', text: 'risposta' });
  await Chats.close('e');
  await a.f.registraVisita({ url: 'https://esporta.example/', titolo: 'Esporta' });
  const buf = await a.f.esporta();
  const b = nuovo();
  assert.equal((await b.f.importa(buf)).aggiunti, 4);
  assert.deepEqual(await b.f.chats(), await a.f.chats());
  assert.deepEqual((await b.f.pagine()).map((p) => p.url), ['https://esporta.example/']);
  assert.equal((await b.f.importa(buf)).aggiunti, 0);
  assert.notEqual(await b.f.dispositivo(), await a.f.dispositivo(), 'il profilo nuovo ha preso l’identità del vecchio');
});

test('#866.2 una chat cancellata non torna da un backup di prima, nemmeno dopo un riavvio', async () => {
  magazzino = {};
  const { f, cartella, file } = nuovo();
  await Chats.append('resta', { role: 'user', text: 'questa resta' });
  await Chats.append('via', { role: 'user', text: 'SEGRETO-DEL-BACKUP' });
  await Chats.append('via', { role: 'filo', text: 'risposta SEGRETO-DEL-BACKUP' });
  await Chats.close('via');
  const backup = await f.esporta();
  await Chats.remove('via');
  // Riaprire Filo: gli id dei messaggi cancellati non sono più nel filo, solo la riga della cancellazione.
  const dopo = nuovo(cartella).f;
  const r = await dopo.importa(backup);
  assert.equal(await dopo.chat('via'), null, 'la chat cancellata è tornata dal backup');
  assert.ok(!leggi(file).includes('SEGRETO-DEL-BACKUP'), 'il testo della chat cancellata è tornato sul disco');
  assert.equal(r.aggiunti, 0);
  assert.equal((await dopo.chat('resta')).messages.length, 1);
  // Un altro riavvio, poi lo stesso backup in ordine diverso (come da un altro dispositivo): sempre fuori.
  const ancora = nuovo(cartella).f;
  const righeBackup = Buffer.concat(backup).toString('utf8').split('\n').filter(Boolean).reverse().join('\n') + '\n';
  await ancora.importa(righeBackup);
  assert.equal(await ancora.chat('via'), null);
  assert.ok(!leggi(file).includes('SEGRETO-DEL-BACKUP'));
});

test('#866.2 un export di prima del filo non riporta una chat cancellata', async () => {
  magazzino = {};
  const { f, cartella, file } = nuovo();
  const ieri = new Date(Date.now() - 26 * 3600e3).toISOString();
  const vecchia = { id: 'vecchia', startedAt: ieri, updatedAt: ieri, closedAt: ieri, title: 'Vecchia', messages: [{ role: 'user', text: 'TESTO-VECCHIO', ts: ieri }] };
  await f.importaChatSalvate([vecchia]);
  assert.ok(await f.chat('vecchia'));
  await Chats.remove('vecchia');
  const dopo = nuovo(cartella).f;
  assert.equal(await dopo.importaChatSalvate([vecchia]), 0);
  assert.equal(await dopo.chat('vecchia'), null);
  assert.ok(!leggi(file).includes('TESTO-VECCHIO'));
});

test('#866.2 i messaggi di una chat cancellata finiti sul disco dopo la cancellazione escono alla partenza', async () => {
  magazzino = {};
  const { cartella, file } = nuovo();
  const t0 = new Date(Date.now() - 3600e3).toISOString();
  const t1 = new Date(Date.now() - 1800e3).toISOString();
  const msg = E.crea('messaggio', { chat: 'r', msg: { role: 'user', text: 'RISORTO' } }, { dispositivo: 'pc', ts: t0, autore: 'utente' });
  const via = E.crea('cancellazione', { chat: 'r' }, { dispositivo: 'pc', ts: t1, autore: 'utente' });
  const dopo = E.crea('messaggio', { chat: 'r', msg: { role: 'user', text: 'RISORTO' } }, { dispositivo: 'pc', ts: t0, autore: 'utente' });
  writeFileSync(file, [msg, via, dopo].map(E.riga).join(''));
  const f = nuovo(cartella).f;
  assert.equal(await f.chat('r'), null);
  assert.ok(!leggi(file).includes('RISORTO'));
  assert.ok(leggi(file).includes('"cancellazione"'), 'la riga della cancellazione deve restare per gli altri dispositivi');
});

test('un evento di un tipo che questa versione non conosce resta su disco anche dopo una cancellazione', async () => {
  magazzino = {};
  const { cartella, file } = nuovo();
  const futuro = E.riga(E.crea('azione', { cosa: 'tema scuro' }, { dispositivo: 'telefono' }));
  appendFileSync(file, futuro);
  const f = nuovo(cartella).f;
  globalThis.SN_IL_FILO = f;
  await Chats.append('z', { role: 'user', text: 'qualcosa' });
  await Chats.remove('z');
  assert.ok(leggi(file).includes(futuro));
});

test('periodo(): ultima ora, oggi, tutto e le ultime N ore', () => {
  const ora = new Date(2026, 9, 3, 15, 30);
  assert.equal(Date.parse(E.periodo('ultima_ora', { ora }).da), ora.getTime() - 3600e3);
  assert.equal(Date.parse(E.periodo('oggi', { ora }).da), new Date(2026, 9, 3).getTime());
  assert.deepEqual(E.periodo('tutto', { ora }), { da: null, a: null });
  assert.equal(Date.parse(E.periodo('', { ore: 3, ora }).da), ora.getTime() - 3 * 3600e3);
  assert.equal(E.periodo('boh', { ora }), null);
});

test('periodo(): ieri, gli ultimi N giorni e un intervallo qualsiasi, coi giorni dell’utente', () => {
  const ora = new Date(2026, 9, 3, 15, 30);
  const ieri = E.periodo('ieri', { ora });
  assert.equal(Date.parse(ieri.da), new Date(2026, 9, 2).getTime());
  assert.equal(Date.parse(ieri.a), new Date(2026, 9, 3).getTime() - 1);
  assert.equal(Date.parse(E.periodo('', { giorni: 7, ora }).da), ora.getTime() - 7 * 86400e3);
  const sera = E.periodo('', { da: '2026-10-02T19:00:00', a: '2026-10-02T23:59:00', ora });
  assert.equal(Date.parse(sera.da), new Date(2026, 9, 2, 19).getTime());
  assert.equal(Date.parse(sera.a), new Date(2026, 9, 2, 23, 59).getTime());
  const giorno = E.periodo('', { da: '2026-09-28', a: '2026-09-28', ora });
  assert.equal(Date.parse(giorno.da), new Date(2026, 8, 28).getTime());
  assert.equal(Date.parse(giorno.a), new Date(2026, 8, 29).getTime() - 1);
  assert.equal(Date.parse(E.periodo('', { da: '2026-10-01', ora }).a), ora.getTime(), 'senza fine vale fino a adesso');
  assert.equal(Date.parse(E.periodo('', { a: '2027-01-01', ora }).a), ora.getTime(), 'il futuro non si cancella prima');
  assert.equal(E.periodo('', { da: 'boh', ora }), null);
  assert.equal(E.periodo('', { da: '2026-10-03', a: '2026-10-01', ora }), null);
});

test('il filo lo scrive un modulo solo, e solo in coda o riscrivendo dopo una cancellazione', () => {
  const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const sorgenti = [];
  const giro = (d) => {
    for (const e of readdirSync(d)) {
      const p = join(d, e);
      if (statSync(p).isDirectory()) giro(p);
      else if (e.endsWith('.js')) sorgenti.push(p);
    }
  };
  giro(join(ROOT, 'src'));
  const chi = sorgenti.filter((p) => readFileSync(p, 'utf8').includes('eventi.jsonl')).map((p) => relative(ROOT, p).replace(/\\/g, '/'));
  assert.deepEqual(chi.sort(), ['src/main/services/exportData.js', 'src/main/services/ilFilo.js']);
  const modulo = readFileSync(join(ROOT, 'src', 'main', 'services', 'ilFilo.js'), 'utf8');
  const aperture = [...modulo.matchAll(/fsp\.open\(([^,]+),\s*'([a-z+]+)'\)/g)].map((m) => [m[1].trim(), m[2]]);
  assert.deepEqual(aperture, [['fileEventi()', 'a'], ['tmp', 'w']], 'il file del filo si apre solo in coda (o il temporaneo della compattazione)');
  assert.doesNotMatch(modulo, /writeFile\(\s*fileEventi\(\)|truncate|ftruncate/, 'il file del filo non si riscrive sul posto');
});

// Una cancellazione di pagine vale per il tempo che dice, non per l'ordine in cui gli eventi arrivano.
test('importare il backup di un profilo che aveva cancellato tutto non toglie le pagine visitate dopo', async () => {
  magazzino = {};
  const { f: A } = nuovo();
  await A.registraVisita({ url: 'https://a.example/', titolo: 'A', ts: new Date(Date.now() - 5 * 86400e3).toISOString() });
  await A.cancellaPagine(E.periodo('tutto'));
  const backup = await A.esporta();
  await new Promise((r) => setTimeout(r, 15));
  const { f: B, file } = nuovo();
  await B.registraVisita({ url: 'https://b.example/1', titolo: 'B1' });
  await B.registraVisita({ url: 'https://b.example/2', titolo: 'B2', ts: new Date(Date.now() - 6 * 86400e3).toISOString() });
  await B.importa(backup);
  assert.deepEqual((await B.pagine()).map((p) => p.titolo), ['B1'], 'tolta una pagina aperta dopo la cancellazione, o tenuta una di prima');
  assert.ok(leggi(file).includes('b.example/1'));
  assert.ok(!leggi(file).includes('b.example/2'));
});

test('una visita del periodo cancellato che arriva dopo la cancellazione non entra, né in memoria né su disco', async () => {
  magazzino = {};
  const { f, file, cartella } = nuovo();
  const aperta = new Date(Date.now() - 2000).toISOString();
  await f.cancellaPagine(E.periodo('ultima_ora'));
  await f.registraVisita({ url: 'https://in-caricamento.example/', titolo: 'In caricamento', ts: aperta });
  await f.registraVisita({ url: 'https://dopo.example/', titolo: 'Dopo' });
  assert.deepEqual((await f.pagine()).map((p) => p.titolo), ['Dopo']);
  assert.ok(!leggi(file).includes('in-caricamento.example'));
  // Riletta da disco, una riga coperta scritta da una versione di prima se ne va alla partenza.
  appendFileSync(file, E.riga(E.crea(E.TIPI.NAVIGAZIONE, { url: 'https://vecchia-riga.example/', titolo: 'V' }, { ts: aperta, dispositivo: 'x' })));
  const g = creaFilo({ cartella });
  assert.deepEqual((await g.pagine()).map((p) => p.titolo), ['Dopo']);
  assert.ok(!leggi(file).includes('vecchia-riga.example'));
});

test('«cancella le pagine di YouTube» toglie solo quel sito, coi suoi sottodomini', async () => {
  magazzino = {};
  const { f, file } = nuovo();
  await f.registraVisita({ url: 'https://www.youtube.com/watch?v=1', titolo: 'Video' });
  await f.registraVisita({ url: 'https://m.youtube.com/', titolo: 'Mobile' });
  await f.registraVisita({ url: 'https://youtube.it.example.org/', titolo: 'Altro' });
  await f.registraVisita({ url: 'https://notyoutube.com/', titolo: 'Simile' });
  await f.registraVisita({ url: 'https://wikipedia.org/', titolo: 'Wiki' });
  assert.equal(E.normaSito('https://www.YouTube.com/watch?v=1'), 'youtube.com');
  assert.equal((await f.pagine({ da: null, a: null, sito: 'youtube.com' })).length, 2);
  assert.equal(await f.cancellaPagine({ ...E.periodo('tutto'), sito: 'YouTube.com' }), 2);
  assert.deepEqual((await f.pagine()).map((p) => p.titolo).sort(), ['Altro', 'Simile', 'Wiki']);
  assert.ok(!leggi(file).includes('youtube.com/watch'));
  // Il nome senza dominio vale per ogni dominio con quel nome.
  assert.equal(await f.cancellaPagine({ ...E.periodo('tutto'), sito: 'wikipedia' }), 1);
  const ultima = JSON.parse(righe(file).at(-1));
  assert.equal(ultima.pagine.sito, 'wikipedia');
  assert.ok(E.valido(ultima));
});

test('il titolo che una pagina si dà dopo è un evento in coda: aggiorna la visita, e se ne va con lei', async () => {
  magazzino = {};
  const { f, file, cartella } = nuovo();
  const v = await f.registraVisita({ url: 'https://posta.example/', titolo: 'posta.example/' });
  await f.registraVisita({ url: 'https://resta.example/', titolo: 'Resta', ts: new Date(Date.now() - 3 * 3600e3).toISOString() });
  const prima = leggi(file);
  await f.aggiornaTitolo({ visita: v.id, titolo: 'Posta in arrivo (3)' });
  assert.ok(leggi(file).startsWith(prima), 'il titolo nuovo non si scrive in coda');
  assert.equal(JSON.parse(righe(file).at(-1)).tipo, E.TIPI.TITOLO_PAGINA);
  assert.deepEqual((await f.pagine()).map((p) => p.titolo).sort(), ['Posta in arrivo (3)', 'Resta']);
  // Riletto da disco, ed esportato e reimportato su un profilo vuoto, vale il titolo nuovo.
  assert.deepEqual((await creaFilo({ cartella }).pagine()).map((p) => p.titolo).sort(), ['Posta in arrivo (3)', 'Resta']);
  const { f: B } = nuovo();
  await B.importa(await f.esporta());
  assert.deepEqual((await B.pagine()).map((p) => p.titolo).sort(), ['Posta in arrivo (3)', 'Resta']);
  // Cancellata la pagina, il suo titolo nuovo sparisce dal file; uno che arriva dopo non entra.
  await f.cancellaPagine(E.periodo('ultima_ora'));
  assert.ok(!leggi(file).includes('Posta in arrivo'));
  assert.equal(await f.aggiornaTitolo({ visita: v.id, titolo: 'Posta in arrivo (4)' }), null);
  assert.ok(!leggi(file).includes('Posta in arrivo'));
  assert.ok(leggi(file).includes('Resta'));
});

test('dall’incognito anche il titolo nuovo di una pagina resta in memoria', async () => {
  magazzino = {};
  const { f, file } = nuovo();
  const v = await f.registraVisita({ url: 'https://segreta.example/', titolo: 'x' }, { incognito: true });
  await f.aggiornaTitolo({ visita: v.id, titolo: 'Titolo segreto' }, { incognito: true });
  assert.deepEqual((await f.pagine(null, { incognito: true })).map((p) => p.titolo), ['Titolo segreto']);
  assert.ok(!leggi(file).includes('Titolo segreto'));
});

test('ciò che una chat ha letto (#530) resta suo riaprendo il filo, senza doppioni, e se ne va con lei', async () => {
  magazzino = {};
  const { cartella, file } = nuovo();
  await Chats.append('letta', { role: 'user', text: 'cerca il meteo' });
  const ricerca = { classe: 5, campo: 'web', chiave: 'web:ricerca', motivo: 'ho fatto una ricerca sul web' };
  await Chats.segnaFonti('letta', [ricerca]);
  await Chats.segnaFonti('letta', [ricerca]);
  assert.equal(righe(file).filter((r) => r.includes('"tipo":"chat.fonti"')).length, 1, 'la stessa fonte due volte è un evento solo');
  nuovo(cartella);
  const fonti = (await Chats.get('letta')).fonti;
  assert.deepEqual(fonti.map(({ ts, ...f }) => f), [ricerca], 'riaperta, la chat non riparte pulita');
  // L'ora della lettura: la compattazione fa scadere le fonti uscite dal tratto (SPEC-CONTESTO, #1563).
  assert.ok(Number.isFinite(Date.parse(fonti[0].ts)));
  assert.equal(await Chats.segnaFonti('mai-vista', [ricerca]), null);
  await Chats.remove('letta');
  assert.ok(!leggi(file).includes('web:ricerca'), 'le fonti di una chat cancellata restano su disco');
});

test('chiusa apposta, una chat lo resta riaprendo il filo; una scheda che se ne va non la segna; la riapre solo l’utente', async () => {
  magazzino = {};
  const { cartella } = nuovo();
  await Chats.append('apposta', { role: 'user', text: 'portami alla home' });
  await Chats.append('apposta', { role: 'filo', text: 'Sei già qui.' });
  await Chats.close('apposta');
  assert.ok(!(await Chats.get('apposta')).finita, 'la chiusura di una scheda che se ne va non è una fine voluta');
  await Chats.close('apposta', { fine: true });
  assert.equal((await Chats.get('apposta')).finita, true, 'chiusa già da una scheda, la fine voluta si scrive lo stesso');
  nuovo(cartella);
  assert.equal((await Chats.get('apposta')).finita, true, 'riaperto il filo, la fine voluta resta');
  await Chats.append('apposta', { role: 'filo', text: 'risposta in ritardo' });
  assert.equal((await Chats.get('apposta')).finita, true, 'una risposta arrivata dopo non la riapre');
  await Chats.append('apposta', { role: 'user', text: 'riprendiamo' });
  assert.ok(!(await Chats.get('apposta')).finita, 'l’utente che ci riscrive la riapre');
});

// #1810 r4 — la cancellazione dice quello che ha toccato: l'indirizzo di una pagina sola, e se le schede chiuse no.
test('una cancellazione con l’indirizzo copre solo quella pagina, e porta con sé indirizzo e «schede: false»', () => {
  const E = globalThis.SN_FILO_EVENTI;
  const ts = '2026-12-04T10:00:00.000Z';
  const ev = E.crea(E.TIPI.CANCELLAZIONE, { pagine: { da: ts, a: ts, sito: 'youtube.com', url: 'https://www.youtube.com/watch?v=a', schede: false } }, { autore: 'utente', ts: '2026-12-04T11:00:00.000Z', dispositivo: 'd' });
  assert.ok(E.valido(ev));
  const st = E.nuovoStato();
  for (const u of ['https://www.youtube.com/watch?v=a', 'https://www.youtube.com/watch?v=b']) {
    E.applica(st, E.crea(E.TIPI.NAVIGAZIONE, { url: u, titolo: '' }, { autore: 'utente', ts, dispositivo: 'd' }));
  }
  E.applica(st, ev);
  assert.deepEqual([...st.pagine.values()].map((p) => p.url), ['https://www.youtube.com/watch?v=b']);
  assert.deepEqual(st.tagli.map((c) => [c.url, c.schede]), [['https://www.youtube.com/watch?v=a', false]]);
  assert.ok(!E.valido({ ...ev, pagine: { ...ev.pagine, schede: 'no' } }));
});
