// #3452 — il giro dei compiti ricorrenti con lo storage, il filo e il file cifrato veri; il modello e il web li dice la
// prova. Il giro intero dall'app sta in tests/ricorrenti.spec.mjs.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const userData = cartellaTemporanea('filo-ricorrenti-');
process.env.FILO_USER_DATA = userData;
const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return { app: { getPath: () => userData, on() {} }, safeStorage: { isEncryptionAvailable: () => false }, BrowserWindow: { getAllWindows: () => [] } };
  return origLoad.call(this, request, parent, isMain);
};
const Disco = require(join(ROOT, 'src', 'main', 'shim', 'storage.js'));
globalThis.self = globalThis;
globalThis.chrome = { storage: { local: { get: Disco.get, set: Disco.set, remove: Disco.remove } }, runtime: { sendMessage: async () => null } };
for (const m of readFileSync(join(ROOT, 'src/main/services/loader.js'), 'utf8').matchAll(/require\(path\.join\(SHARED, '([^']+)'\)\)/g)) {
  try { require(join(ROOT, 'src/shared', m[1])); } catch (_) { /* un modulo che vuole il main */ }
}
const servizio = (n) => require(join(ROOT, 'src', 'main', 'services', `${n}.js`));
process.env.NODE_ENV = 'test';
servizio('ilFilo');
for (const n of ['filoChats', 'modelGate', 'pagineDelicate', 'archivedTabs', 'webSearch']) servizio(n);
const Registro = servizio('registroCambi');
servizio('accaduti');
const S = globalThis.SN_STORAGE;
Registro.collega({ applicaImpostazioni: (p) => S.updateSettings(p) });
Registro.avvia();
const Riflessione = servizio('riflessione');
const Bonus = servizio('profiloBonus');
const Main = servizio('compitiRicorrenti');
const C = globalThis.SN_COMPITI_RICORRENTI;
const R = globalThis.SN_RIFLESSIONE;

let adesso = Date.now();
let copione = [];
let chiamate = [];
let web = [];
const t = (name, args) => ({ id: `${name}${Math.random()}`, name, arguments: JSON.stringify(args) });
const pagina = 'https://comune.example.it/notizia';
const novita = (altro = {}) => t('novita', { titolo: 'Chiude via Roma', testo: 'Da lunedì', perche: 'Ci passi ogni giorno', fonte: pagina, data: '3 gennaio', ...altro });
const leggi = (url = pagina) => t('leggi', { url });
const oggi = () => R.giornoDi(adesso);
const riga = async (g = oggi()) => (await globalThis.SN_IL_FILO.accaduti({ tipi: ['riflessione'] }, { incognito: false })).filter((e) => e.giorno === g).pop() || null;
const giornoDopo = (n) => { adesso += n * 86400e3; };
// Un portachiavi finto che si vede sul disco: in chiaro non deve esserci niente.
const cifrario = { cifra: (x) => Buffer.from(`CIFRATO${Buffer.from(x).toString('base64')}`), decifra: (b) => Buffer.from(String(b).slice(7), 'base64').toString() };
const fileBonus = join(userData, Bonus.NOME_FILE);

beforeEach(async () => {
  copione = []; chiamate = []; web = []; adesso = Date.now();
  await Registro.attesa();
  await globalThis.SN_IL_FILO.ricomincia('');
  await S.setRaw(Main.CHIAVE, null);
  await S.setRaw('filo_riflessione', null);
  Bonus._dip.cartella = () => userData;
  Bonus._dip.cifrario = () => cifrario;
  Bonus.cancella();
  Riflessione.imposta({ annuncia: () => {}, adesso: () => adesso, fermo: () => 3600, batteria: async () => null, incognito: () => false, chiama: async () => ({ text: 'fatto', toolCalls: [], usd: 0 }) });
  Main.imposta({
    annuncia: () => {}, adesso: () => adesso, stima: async () => 0.01,
    esegui: async (action, o) => {
      web.push({ action, o });
      if (action.type === 'CERCA_WEB') return { executed: true, output: { search: action.query, provider: 'tavily', results: [{ title: 'x', url: pagina, snippet: 's' }] } };
      return { executed: true, output: { pageRead: action.url, url: action.url, ok: true, titolo: 'Pagina', testo: 'Il testo della pagina', da: 0, fino: 20, totale: 20 } };
    },
    chiama: async (r) => {
      chiamate.push(JSON.parse(JSON.stringify({ messages: r.messages, tools: r.tools, riservata: r.riservata })));
      const x = copione.shift();
      if (typeof x === 'function') return x(r);
      return typeof x === 'string' ? { text: x, toolCalls: [], usd: 0.01 } : { text: x ? '' : 'niente', toolCalls: x || [], usd: 0.01 };
    },
  });
});
const nuovo = async (altro = {}) => (await Main.crea({ titolo: 'Strade chiuse', testo: 'Cerca le strade chiuse', cadenza: 'settimana', ...altro })).compito;

test('un giro porta la novità nel compito e nella riga; il secondo, senza niente di nuovo, non mostra niente', async () => {
  const c = await nuovo();
  copione = [[t('cerca', { query: 'strade chiuse' })], [leggi()], [novita()]];
  const g = await Main.corri(c.id, { chiesto: true });
  assert.equal(g.esito, 'fatto');
  assert.equal(g.nuovi, 1);
  assert.ok(Math.abs(g.usd - (0.04 + 0.008)) < 1e-9, 'le quattro chiamate e la ricerca a pagamento');
  const dopo = await Main.uno(c.id);
  assert.equal(dopo.corsa, oggi());
  assert.deepEqual([dopo.risultati[0].fonte, dopo.risultati[0].data, dopo.risultati[0].perche], [pagina, '3 gennaio', 'Ci passi ogni giorno']);
  const r = await riga();
  assert.equal(r.titolo, 'Filo ha trovato una novità per «Strade chiuse»');
  assert.deepEqual([r.voci[0].k, r.voci[0].fonte, r.voci[0].compito], ['trovato', pagina, c.id]);
  for (const x of web) assert.deepEqual([x.o.ricorrente, x.o.origine, x.o.confirmed], [true, 'automazione', undefined]);

  copione = [[leggi()], [novita(), novita({ titolo: 'Via Roma è chiusa' })]];
  assert.equal((await Main.corri(c.id, { chiesto: true })).nuovi, 0);
  assert.match(JSON.stringify(chiamate.at(-3).messages), /Chiude via Roma/, 'il modello sa cosa ha già detto');
  assert.equal((await Main.uno(c.id)).risultati.length, 1);
  assert.equal((await riga()).voci.length, 1);
});

test('una fonte che non ha letto non vale, e quello che vuole una conferma non si fa', async () => {
  const c = await nuovo();
  Main.imposta({ esegui: async () => ({ needsConfirm: 2, describe: 'x' }) });
  copione = [[leggi()], [novita()]];
  assert.equal((await Main.corri(c.id)).nuovi, 0);
  const risposte = chiamate.at(-1).messages.filter((m) => m.role === 'tool').map((m) => m.content);
  assert.match(risposte[0], /senza la persona/);
  assert.match(risposte[1], /hai letto adesso/);
  assert.equal(await riga(), null);
});

test('col guardiano muto la pagina si salta, il giro continua e il suo esito dice quante ne ha saltate', async () => {
  const c = await nuovo();
  Main.imposta({ esegui: async () => ({ needsConfirm: 2, muto: true, describe: 'x' }) });
  copione = [[leggi()], []];
  assert.equal((await Main.corri(c.id)).esito, 'fatto');
  assert.equal((await Main.uno(c.id)).ultimo.saltate, 1);
});

test('il tetto ferma il giro prima di passarlo, e il giro conta come fatto', async () => {
  const c = await nuovo();
  Main.imposta({ stima: async () => 0.15 });
  copione = [...Array(10)].map(() => async () => ({ text: '', toolCalls: [t('cerca', { query: 'x' })], usd: 0.15 }));
  const g = await Main.corri(c.id);
  assert.equal(g.esito, 'tetto');
  assert.ok(g.usd <= C.TETTO_GIRO, String(g.usd));
  assert.equal((await Main.uno(c.id)).corsa, oggi());
});

test('la riflessione fa i compiti che toccano, salta gli altri, e riprende quello interrotto', async () => {
  await S.updateSettings({ riflessione: { acceso: true, ora: '05:00', argomenti: { barra: false } } });
  const c = await nuovo();
  const m = await nuovo({ titolo: 'Treni', testo: 'Cerca gli scioperi', cadenza: 'mese' });
  Riflessione._dimenticaUso();
  const r = await Riflessione.controlla();
  assert.equal(r.compiti, 'finiti');
  assert.equal(chiamate.length, 2);
  assert.equal((await Riflessione.controlla()).parte, false, 'stesso giorno: niente da fare');
  // Creato la sera, a giornata già riletta: parte la stessa notte, come promette «prossima corsa oggi».
  const s = await nuovo({ titolo: 'Concerti', testo: 'Cerca i concerti', cadenza: 'mese' });
  assert.equal((await Main.perPagina()).compiti.find((x) => x.id === s.id).prossima, oggi());
  assert.equal((await Riflessione.controlla()).compiti, 'finiti');
  assert.equal((await Main.uno(s.id)).corsa, oggi());
  await Main.stato(s.id, 'elimina');
  giornoDopo(7);
  Riflessione._dimenticaUso();
  await Riflessione.controlla();
  assert.equal(chiamate.length, 4, 'solo quello settimanale');
  assert.match(JSON.stringify(chiamate[3].messages), /strade chiuse/);
  giornoDopo(24);
  await Main.stato(c.id, 'sospendi');
  Riflessione._dimenticaUso();
  copione = [[leggi()], async ({ signal }) => { alTasto(); await new Promise((ok) => setTimeout(ok, 5)); assert.ok(signal.aborted); throw new Error('abort'); }];
  let alTasto = () => {};
  const stop = new AbortController();
  alTasto = () => stop.abort();
  assert.equal(await Main.notte({ segnale: stop.signal, giorno: oggi() }), 'interrotta');
  assert.notEqual((await Main.uno(m.id)).corsa, oggi());
  copione = [];
  assert.equal(await Main.notte({ segnale: new AbortController().signal, giorno: oggi() }), null);
  assert.equal((await Main.uno(m.id)).corsa, oggi());
  assert.notEqual((await Main.uno(c.id)).corsa, oggi(), 'sospeso: non parte');
});

test('un giro che fallisce si riprova al più tre volte al giorno; raggiunto il limite ci si ferma', async () => {
  const c = await nuovo();
  const rotto = async () => { throw new Error('rete'); };
  for (let i = 0; i < 5; i++) {
    copione = [[leggi()], rotto];
    await Main.notte({ segnale: new AbortController().signal, giorno: oggi() });
  }
  assert.equal(chiamate.length, 6);
  assert.equal((await Main.uno(c.id)).ultimo.esito, 'errore');
  giornoDopo(1);
  copione = [async () => { throw Object.assign(new Error('OpenRouter 402'), { status: 402 }); }];
  assert.equal(await Main.notte({ segnale: new AbortController().signal, giorno: oggi() }), 'crediti');
  assert.match((await Main.uno(c.id)).ultimo.error, /limite di questa settimana/);
});

test('un compito nasce e cambia a parole tenendo il già detto; si annulla, si elimina e si rimette',async () => {
  copione = [[t('compito', { titolo: 'Concerti', testo: 'Cerca i concerti a Bari', cadenza: 'settimana' })]];
  const { compito } = await Main.scrivi({ detto: 'tienimi aggiornato sui concerti a Bari' });
  assert.equal(compito.cadenza, 'settimana');
  copione = [[leggi()], [novita()]];
  await Main.corri(compito.id);
  copione = [[t('compito', { titolo: 'Concerti', testo: 'Cerca i concerti a Bari e Lecce', cadenza: 'giorno' })]];
  const m = (await Main.scrivi({ detto: 'anche Lecce, ogni giorno', quale: compito.id })).compito;
  assert.deepEqual([m.testo, m.cadenza, m.risultati.length], ['Cerca i concerti a Bari e Lecce', 'giorno', 1]);
  assert.match(JSON.stringify(chiamate.at(-1).messages), /concerti a Bari.*anche Lecce/s);
  assert.equal((await Main.annullaModifica(compito.id)).compito.testo, 'Cerca i concerti a Bari');
  await Main.stato(compito.id, 'elimina');
  let vista = await Main.perPagina();
  assert.equal(vista.compiti.some((x) => x.id === compito.id), false);
  assert.equal(vista.eliminati[0].titolo, 'Concerti');
  await Main.stato(compito.id, 'rimetti');
  vista = await Main.perPagina();
  assert.equal(vista.compiti.find((x) => x.id === compito.id).risultati.length, 1);
  assert.equal((await Main.scrivi({ detto: '   ' })).ok, false);
});

test('un risultato tolto esce anche dalla riga, e non torna al giro dopo', async () => {
  const c = await nuovo();
  copione = [[leggi()], [novita()]];
  await Main.corri(c.id);
  const ris = (await Main.uno(c.id)).risultati[0].id;
  await Main.risultato(c.id, ris, 'togli');
  assert.deepEqual((await riga()).voci, []);
  assert.deepEqual((await Main.perPagina()).compiti.find((x) => x.id === c.id).risultati, []);
  copione = [[leggi()], [novita()]];
  assert.equal((await Main.corri(c.id)).nuovi, 0);
  await Main.risultato(c.id, ris, 'rimetti');
  assert.equal((await Main.perPagina()).compiti.find((x) => x.id === c.id).risultati.length, 1);
});

// ── Il cerca bonus ──────────────────────────────────────────────────────────
const INPS = 'https://www.inps.it/assegno-unico';
const bonus = (altro = {}) => t('bonus', { titolo: 'Assegno unico', cosa: 'Un assegno per ogni figlio', ente: 'INPS', fonte: INPS, requisiti: ['Avere un figlio minorenne'], isee_massimo: 40000, scadenza: '28 febbraio', importo: 'fino a 199 €', serve: 'SPID', ...altro });
const valuta = (requisiti, b = 0) => t('valuta', { bonus: b, requisiti });
const SENSIBILI = /SEGRETO-FAMIGLIA|SEGRETO-LAVORO|15\.000/;
const accendi = async () => {
  Bonus.impostaCampi({ comune: 'Bari', regione: 'Puglia', isee: '12.300', famiglia: 'due figli minori SEGRETO-FAMIGLIA', lavoro: 'operaio SEGRETO-LAVORO' });
  await Main.stato(C.BONUS, 'rimetti');
  const p = Main.cominciaBonus();
  await p;
  return Main.corri(C.BONUS);
};

test('il bonus: la ricerca sa solo dove vive, il confronto non ha il web, e «ti spetta» vuole tutti i requisiti', async () => {
  copione = [[leggi(INPS)], [bonus(), bonus({ titolo: 'Bonus blog', fonte: 'https://ibonus.example/x' })], 'finito', [valuta([{ i: 0, esito: 'si', campo: 'famiglia' }])]];
  assert.equal((await accendi()).nuovi, 1);
  assert.equal(chiamate.length, 4);
  for (const c of chiamate) assert.equal(c.riservata, true, 'ogni chiamata a chi non conserva');
  for (const c of chiamate.slice(0, 3)) assert.doesNotMatch(JSON.stringify(c), SENSIBILI);
  assert.match(JSON.stringify(chiamate[0].messages), /comune: Bari, regione: Puglia/);
  assert.match(JSON.stringify(chiamate[3].messages), /fra 10\.000 e 15\.000 €/);
  assert.doesNotMatch(JSON.stringify(chiamate[3].messages), /12\.300/, 'la fascia, mai la cifra');
  assert.deepEqual(chiamate[3].tools.map((x) => x.function.name), ['valuta']);
  let b = (await Main.perPagina()).compiti.find((x) => x.id === C.BONUS);
  assert.equal(b.risultati.length, 1, 'il blog non è una fonte ufficiale');
  assert.equal(b.risultati[0].certezza, 'spetta');
  assert.deepEqual([b.risultati[0].scadenza, b.risultati[0].importo, b.risultati[0].fonte], ['28 febbraio', 'fino a 199 €', INPS]);

  // Un dato cambiato: il giudizio di prima non vale più, finché non si rifà.
  Main.campoBonus('famiglia', 'vivo solo');
  b = (await Main.perPagina()).compiti.find((x) => x.id === C.BONUS);
  assert.match(b.risultati[0].frase, /^Potrebbe spettarti, manca da verificare: Avere un figlio minorenne/);
  copione = ['niente', [valuta([{ i: 0, esito: 'no', campo: 'famiglia' }])]];
  await Main.corri(C.BONUS);
  b = (await Main.perPagina()).compiti.find((x) => x.id === C.BONUS);
  assert.equal(b.risultati[0].certezza, 'no');
});

test('il profilo sta cifrato in un file suo: non nello storage, nel filo o nei log; cancellarlo toglie tutto ciò che ne deriva', async () => {
  const log = [];
  const veri = { warn: console.warn, error: console.error, log: console.log };
  for (const k of Object.keys(veri)) console[k] = (...a) => log.push(a.map(String).join(' '));
  try {
    copione = [[leggi(INPS)], [bonus()], 'finito', async (r) => { throw new Error(`400 richiesta: ${JSON.stringify(r.messages)}`); }];
    assert.equal((await accendi()).esito, 'errore');
    copione = ['niente', [valuta([{ i: 0, esito: 'si', campo: 'famiglia' }])]];
    await Main.corri(C.BONUS);
  } finally { Object.assign(console, veri); }
  await Registro.attesa();
  assert.ok(existsSync(fileBonus));
  assert.match(readFileSync(fileBonus, 'utf8'), /^CIFRATO/);
  const ovunque = () => readdirSync(userData, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => readFileSync(join(f.parentPath || f.path, f.name), 'utf8')).join('\n');
  for (const testo of [ovunque(), log.join('\n'), JSON.stringify(await riga())]) assert.doesNotMatch(testo, /SEGRETO-|Assegno unico|"Bari"/);
  assert.match((await riga()).titolo, /trovato un bonus da guardare/);

  Bonus._dimentica();
  assert.equal(Bonus.leggi().profilo.comune, 'Bari', 'dopo un riavvio si rilegge');
  await Main.cancellaDatiBonus();
  assert.equal(existsSync(fileBonus), false);
  assert.deepEqual((await riga()).voci, []);
  const b = (await Main.perPagina()).compiti.find((x) => x.id === C.BONUS);
  assert.deepEqual([b.stato, b.profilo, b.risultati, b.ultimo, b.corsa], ['spento', {}, [], null, undefined]);
  assert.equal(C.daFare(await Main.tutti(), oggi()).length, 0);
});

test('senza portachiavi il profilo resta in memoria e lo si dice; niente in chiaro sul disco', async () => {
  Bonus._dip.cifrario = () => null;
  Bonus.impostaCampi({ comune: 'Bari' });
  assert.equal(existsSync(fileBonus), false);
  const b = (await Main.perPagina()).compiti.find((x) => x.id === C.BONUS);
  assert.deepEqual([b.custodito, b.profilo.comune], [false, 'Bari']);
});

test('la chat di avvio segna i dati detti, l’ISEE come fascia, e un campo si toglie', async () => {
  copione = [[t('profilo', { comune: 'Bari', isee: 'fra 10.000 e 15.000 €' })], 'Segnato. Che lavoro fai?'];
  const r = await Main.avvioBonus([{ role: 'user', content: 'vivo a Bari, ISEE 12 mila' }]);
  assert.equal(r.testo, 'Segnato. Che lavoro fai?');
  assert.deepEqual(Bonus.leggi().profilo, { comune: 'Bari', isee: 'fra 10.000 e 15.000 €' });
  assert.ok(chiamate.every((c) => c.riservata));
  assert.match(chiamate[0].messages[1].content, /non passano mai dai server di Filo/);
  Main.campoBonus('isee', '');
  assert.deepEqual(Bonus.leggi().profilo, { comune: 'Bari' });
  assert.equal(chiamate.length, 2, 'spento finché l’utente non dice di cominciare');
  assert.equal((await Main.uno(C.BONUS)).stato, 'spento');
});

const bonusVisti = async () => (await Main.perPagina()).compiti.find((x) => x.id === C.BONUS);
const si = [valuta([{ i: 0, esito: 'si', campo: 'famiglia' }])];

test('una proroga aggiorna la scheda che c’è e la riporta nella home; passata la scadenza non è più «ti spetta»', async () => {
  const tra = (n) => new Date(adesso + n * 86400e3).toISOString().slice(0, 10);
  copione = [[leggi(INPS)], [bonus({ scade_il: tra(20) })], 'finito', si];
  await accendi();
  copione = [[leggi(INPS)], [bonus({ scade_il: tra(140), scadenza: 'prorogata', aggiorna: 1, cambiato: 'domande prorogate' })], 'finito'];
  assert.equal((await Main.corri(C.BONUS)).nuovi, 1);
  assert.match(JSON.stringify(chiamate.at(-3).messages), /1\. Assegno unico \(scadenza: 28 febbraio/, 'il modello vede cosa può aggiornare');
  let b = await bonusVisti();
  assert.deepEqual(b.risultati.map((r) => [r.scadenza, r.cambiato, r.certezza]), [['prorogata', 'domande prorogate', 'spetta']], 'una scheda sola, col giudizio di prima');
  giornoDopo(200);
  b = await bonusVisti();
  assert.deepEqual(b.risultati.map((r) => r.certezza), ['scaduto']);
  copione = ['niente'];
  assert.equal((await Main.corri(C.BONUS)).nuovi, 0);
});

test('un dato tolto e rimesso riporta i giudizi; uno cambiato rifà subito il confronto, senza cercare sul web', async () => {
  Main.imposta({ attesaConfrontoMs: 5 });
  copione = [[leggi(INPS)], [bonus()], 'finito', si];
  await accendi();
  const prima = chiamate.length;
  Main.campoBonus('lavoro', '');
  assert.equal((await bonusVisti()).risultati[0].certezza, 'spetta', 'il lavoro non c’entra con questo bonus');
  Main.campoBonus('lavoro', 'operaio SEGRETO-LAVORO');
  await new Promise((ok) => setTimeout(ok, 40));
  assert.equal(chiamate.length, prima, 'gli stessi dati di prima: niente da rifare');

  const letture = web.length;
  copione = [[valuta([{ i: 0, esito: 'no', campo: 'famiglia' }])]];
  Main.campoBonus('famiglia', 'vivo solo');
  for (let i = 0; i < 100 && (await bonusVisti()).risultati[0].certezza !== 'no'; i++) await new Promise((ok) => setTimeout(ok, 10));
  assert.equal((await bonusVisti()).risultati[0].certezza, 'no');
  assert.deepEqual([chiamate.length, web.length, chiamate.at(-1).riservata], [prima + 1, letture, true]);
});

test('un confronto che non riesce si riprova da solo; se non basta la pagina lo dice, e si rifà a mano', async () => {
  Main.imposta({ attesaConfrontoMs: 5, riprovaConfrontoMs: [5] });
  const quando = async (cosa) => { for (let i = 0; i < 200 && !cosa(await bonusVisti()); i++) await new Promise((ok) => setTimeout(ok, 10)); return bonusVisti(); };
  const rotto = async () => { throw new Error('rete'); };
  copione = [[leggi(INPS)], [bonus()], 'finito', si];
  await accendi();
  assert.equal((await bonusVisti()).daConfrontare, '');
  copione = [rotto, si];
  Main.campoBonus('famiglia', 'tre figli minori');
  let b = await quando((x) => x.risultati[0].certezza === 'spetta');
  assert.deepEqual([b.risultati[0].certezza, b.daConfrontare], ['spetta', '']);

  copione = [rotto, rotto];
  Main.campoBonus('famiglia', 'quattro figli minori');
  b = await quando((x) => x.daConfrontare);
  assert.match(b.daConfrontare, /Non ho ancora confrontato tutti i bonus/);
  copione = [si];
  Main.confrontaAdesso();
  b = await quando((x) => x.risultati[0].certezza === 'spetta');
  assert.deepEqual([b.risultati[0].certezza, b.daConfrontare], ['spetta', '']);

  // Raggiunto il limite non si insiste, e il motivo si legge.
  copione = [async () => { throw Object.assign(new Error('OpenRouter 402'), { status: 402 }); }, si];
  Main.campoBonus('famiglia', 'cinque figli minori');
  assert.match((await quando((x) => x.daConfrontare)).daConfrontare, /limite di questa settimana/);
  assert.equal(copione.length, 1);
});

test('dati che per un momento non si leggono non sono dati vuoti: il giro non parte, niente si riscrive, e poi tornano', async () => {
  copione = [[leggi(INPS)], [bonus()], 'finito', si];
  await accendi();
  const prima = chiamate.length;
  const sulDisco = readFileSync(fileBonus, 'utf8');
  for (const guasto of [() => ({ ...cifrario, decifra: () => { throw new Error('chiuso'); } }), () => null]) {
    Bonus._dimentica();
    Bonus._dip.cifrario = guasto;
    assert.equal((await Main.corri(C.BONUS)).esito, 'errore');
    assert.equal(Main.campoBonus('lavoro', 'altro').ok, false);
    assert.equal((await Main.cominciaBonus()).ok, false);
    assert.match((await bonusVisti()).illeggibile, /Non li ho persi/);
    assert.equal(chiamate.length, prima);
    assert.equal(readFileSync(fileBonus, 'utf8'), sulDisco);
    Bonus._dip.cifrario = () => cifrario;
    const b = await bonusVisti();
    assert.deepEqual([b.illeggibile, b.profilo.comune, b.risultati.length], ['', 'Bari', 1]);
  }
  Bonus._dimentica();
  Bonus._dip.cifrario = () => null;
  await Main.cancellaDatiBonus();
  assert.deepEqual([existsSync(fileBonus), (await bonusVisti()).illeggibile], [false, '']);
});

test('chi scrive i suoi dati per i bonus nella casella del compito nuovo va al cerca bonus, e non si salva niente', async () => {
  await Main.stato(C.BONUS, 'elimina');
  copione = [[t('cerca_bonus', {})]];
  assert.deepEqual(await Main.scrivi({ detto: 'i bonus che mi spettano, ho un figlio disabile' }), { ok: true, bonus: true });
  assert.match(chiamate[0].messages[0].content, /cerca bonus/);
  const tutti = await Main.tutti();
  assert.deepEqual(tutti.map((c) => [c.id, !!c.tolto]), [[C.BONUS, false]]);
  assert.doesNotMatch(JSON.stringify(tutti), /disabile/);
});

test('cancellare i dati mentre Filo risponde li cancella davvero: la risposta che arriva dopo non scrive niente', async () => {
  let rispondi = null;
  copione = [() => new Promise((ok) => { rispondi = () => ok({ text: '', toolCalls: [t('profilo', { disabilita: 'SEGRETO' })], usd: 0 }); })];
  const r = Main.avvioBonus([{ role: 'user', content: 'mio figlio ha una disabilità' }]);
  while (!rispondi) await new Promise((ok) => setTimeout(ok, 1));
  await Main.cancellaDatiBonus();
  rispondi();
  assert.equal((await r).ok, false);
  assert.deepEqual(Bonus.leggi().profilo, {});
  assert.equal(existsSync(fileBonus), false);
});

test('con la riflessione spenta nessuna prossima corsa, e la chat non dice che parte da solo', async () => {
  await S.updateSettings({ riflessione: { acceso: false } });
  const c = await nuovo();
  assert.equal((await Main.perPagina()).compiti.find((x) => x.id === c.id).prossima, null);
  assert.equal((await fa({ operazione: 'modifica', etichetta: 'strade', cadenza: 'mese' })).output.daSolo, false);
  await S.updateSettings({ riflessione: { acceso: true } });
  assert.equal((await Main.perPagina()).compiti.find((x) => x.id === c.id).prossima, oggi());
});

// ── La chat e la pagina ─────────────────────────────────────────────────────
const Azione = require(join(ROOT, 'src', 'main', 'services', 'azioni', 'ricorrenti.js'));
const L = globalThis.SN_ACTION_LEVELS;
const chiede = async (a) => {
  const action = { type: 'COMPITO_RICORRENTE', ...a };
  await Azione.prepara.COMPITO_RICORRENTE(action);
  return { action, costo: L.costoFor(action), frase: L.describe(action) };
};
const fa = async (a) => Azione.COMPITO_RICORRENTE((await chiede(a)).action);

test('dalla chat: creare chiede con testo, cadenza e costo davanti; il resto si fa, e l’esito dice cosa è rimasto', async () => {
  const q = await chiede({ operazione: 'crea', titolo: 'Concerti', testo: 'Cerca i concerti a Bari', cadenza: 'settimana' });
  assert.equal(q.costo, 2);
  assert.match(q.frase, /ogni settimana \(circa 0,34 \$ al mese\).*Concerti.*Cerca i concerti a Bari/s);
  const r = await Azione.COMPITO_RICORRENTE(q.action);
  assert.deepEqual([r.executed, r.output.titolo, r.output.cadenza], [true, 'Concerti', 'ogni settimana']);
  const doppio = await fa({ operazione: 'crea', titolo: 'concerti', testo: 'x', cadenza: 'mese' });
  assert.deepEqual([doppio.executed, /c'è già/.test(doppio.error)], [false, true]);

  assert.equal((await chiede({ operazione: 'elimina', etichetta: 'concerti' })).costo, 1, 'si rimette');
  assert.equal((await chiede({ operazione: 'elimina', etichetta: 'Bonus che ti spettano' })).costo, 3, 'i dati dei bonus non tornano');
  assert.equal(L.costoFor({ type: 'COMPITO_RICORRENTE', operazione: 'elimina' }), 3, 'senza sapere quale, il caso prudente');
  await fa({ operazione: 'elimina', etichetta: 'concerti' });
  assert.deepEqual((await fa({ operazione: 'modifica', etichetta: 'concerti', testo: 'y' })).output.nomi, ['Bonus che ti spettano']);
  await fa({ operazione: 'rimetti', etichetta: 'concerti' });
  assert.equal((await Main.tutti()).find((c) => c.titolo === 'Concerti').tolto, undefined);
});

test('dalla chat non si chiede un sì per ciò che non si può fare: l’errore torna subito al modello', async () => {
  await nuovo({ titolo: 'Concerti' });
  await nuovo({ titolo: 'Treni' });
  for (const [a, perche] of [
    [{ operazione: 'modifica', etichetta: 'meteo', testo: 'x' }, /nessun compito/],
    [{ operazione: 'crea', titolo: 'concerti', testo: 'x', cadenza: 'mese' }, /c'è già/],
    [{ operazione: 'modifica', etichetta: 'treni', titolo: 'Concerti' }, /c'è già/],
    [{ operazione: 'crea', titolo: 'Meteo' }, /titolo e testo/],
    [{ operazione: 'crea', titolo: 'x'.repeat(81), testo: 'x' }, /80/],
    [{ operazione: 'elimina', etichetta: 'meteo' }, /nessun compito/],
    [{ operazione: 'esplodi', etichetta: 'treni' }, /operazione/],
    [{ operazione: 'modifica', etichetta: 'treni', cadenza: 'settimana' }, /non cambia niente/],
    [{ operazione: 'modifica', titolo: 'treni' }, /non cambia niente/],
    [{ operazione: 'modifica', etichetta: 'bonus', testo: 'Solo quelli per i figli', cadenza: 'mese' }, /solo ogni quanto/],
  ]) {
    const q = await chiede(a);
    assert.equal(q.costo, 0, JSON.stringify(a));
    const r = await Azione.COMPITO_RICORRENTE(q.action);
    assert.equal(r.executed, false);
    assert.match(r.error, perche);
  }
  assert.deepEqual((await Main.tutti()).filter((c) => c.tipo === 'utente' && !c.tolto).map((c) => c.titolo), ['Concerti', 'Treni']);
  assert.equal((await Main.modifica((await Main.tutti()).find((c) => c.titolo === 'Treni').id, { titolo: 'Concerti' })).ok, false, 'e nemmeno dalla pagina');
  assert.equal((await fa({ operazione: 'modifica', etichetta: 'bonus', cadenza: 'mese' })).output.cadenza, 'ogni mese');
});

test('ogni cosa che il modello può chiedere su un compito Filo la sa fare, con le stesse cadenze', async () => {
  const { operazione, cadenza } = globalThis.SN_ACTION_TOOLS.TOOLS.COMPITO_RICORRENTE.properties;
  assert.deepEqual([...cadenza.enum], Object.keys(C.CADENZE));
  assert.deepEqual([...operazione.enum].sort(), [...C.OPERAZIONI].sort());
  for (const op of operazione.enum) {
    const c = await nuovo({ titolo: `Prova ${op}` });
    if (op === 'rimetti') await Main.stato(c.id, 'elimina');
    const q = await chiede({ operazione: op, ...(op === 'crea' ? { titolo: 'Meteo', testo: 'x' } : { etichetta: `prova ${op}`, ...(op === 'modifica' ? { cadenza: 'giorno' } : {}) }) });
    assert.doesNotMatch(q.frase, /^Un compito ricorrente$/, op);
    assert.equal((await Azione.COMPITO_RICORRENTE(q.action)).executed, true, op);
  }
});

test('alla chat non arriva niente del profilo né dei bonus trovati', async () => {
  copione = [[leggi(INPS)], [bonus()], 'finito', [valuta([{ i: 0, esito: 'si', campo: 'famiglia' }])]];
  await accendi();
  const detto = JSON.stringify((await fa({ operazione: 'elenca' })).output);
  assert.match(detto, /Bonus che ti spettano/);
  assert.doesNotMatch(detto, /SEGRETO|Bari|Puglia|15\.000|Assegno|inps/);
  await Main.cancellaDatiBonus();
  assert.match((await fa({ operazione: 'lancia', etichetta: 'Bonus che ti spettano' })).error, /ricorrenti\.html#bonus/);
});

test('il profilo lo chiede solo la pagina Ricorrenti; un sito non tocca niente', async () => {
  let gestore = null;
  require(join(ROOT, 'src', 'main', 'services', 'handlers', 'compitiRicorrenti.js'))((_t, f) => { gestore = f; }, { MSG: globalThis.SN_MSG.MSG, broadcastToFiloPages() {} });
  Bonus.impostaCampi({ comune: 'Bari' });
  const da = (url, msg) => gestore(msg, { url, tab: { url }, interna: url.startsWith('filo:') }, url.startsWith('filo:') ? 'filo://' : new URL(url).origin);
  const mia = await da('filo://ricorrenti/ricorrenti.html', { cosa: 'elenco' });
  assert.equal(mia.compiti.find((c) => c.id === C.BONUS).profilo.comune, 'Bari');
  for (const cosa of ['elenco', 'avvio', 'campo', 'comincia', 'cancellaDati']) {
    const r = await da('filo://newtab/', { cosa });
    assert.equal(r.ok, false, cosa);
    assert.doesNotMatch(JSON.stringify(r), /Bari/);
  }
  for (const cosa of ['elenco', 'lancia', 'cancellaDati']) assert.equal((await da('https://sito.example/', { cosa })).ok, false);
  assert.equal((await da('filo://ricorrenti/ricorrenti.html', { cosa: 'toString' })).ok, false);
  assert.equal(Bonus.leggi().profilo.comune, 'Bari');
});

test('le ricerche di un giro non diventano ricerche dell’utente, e la riga dice quante novità per compito', async () => {
  const A = globalThis.SN_ACCADUTI || servizio('accaduti');
  await Registro.con({ via: 'automazione', ricorrente: true }, () => A.ricerca({ testo: 'bonus nido Bari' }));
  await A.ricerca({ testo: 'ricerca mia' });
  await Registro.attesa();
  const cercate = (await globalThis.SN_IL_FILO.accaduti({ tipi: ['ricerca'] }, { incognito: false })).map((e) => e.testo);
  assert.deepEqual(cercate, ['ricerca mia']);
  const v = (compito, altro) => ({ k: 'trovato', compito, titolo: 'Treni', ...altro });
  assert.equal(R.titoloRiga({ voci: [v('a', { chiesto: true }), v('a', { chiesto: true }), v(C.BONUS, { quanti: 3, chiesto: true })] }),
    'Filo ha trovato 2 novità per «Treni» e 3 bonus da guardare');
});

test('il giorno dell’ultimo giro è quello della riflessione: dopo mezzanotte è ancora il giorno prima', async () => {
  const c = await nuovo();
  adesso = new Date(2026, 5, 10, 1, 30).getTime();
  await Main.corri(c.id);
  assert.equal((await Main.perPagina()).compiti.find((x) => x.id === c.id).ultimo.giorno, '2026-06-09');
});

test('accanto a ogni cadenza il suo costo al mese; un trattino se il prezzo non si sa', async () => {
  let v = await Main.perPagina();
  assert.deepEqual(v.nuovo.map((x) => x.costo), ['circa 2,4 $ al mese', 'circa 0,34 $ al mese', 'circa 0,08 $ al mese']);
  Main.imposta({ stima: async () => null });
  v = await Main.perPagina();
  assert.deepEqual(v.nuovo.map((x) => x.costo), ['—', '—', '—']);
});
