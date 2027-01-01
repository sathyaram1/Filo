// #4270 — la lettura lunga e Filo che resta attento, con file e storage veri; il computer, l'ora e il modello li dice la
// prova. Il giro dall'app sta in tests/salute-computer.spec.mjs.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { existsSync, mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const userData = cartellaTemporanea('filo-lunga-');
process.env.FILO_USER_DATA = userData;
process.env.NODE_ENV = 'test';
const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return { app: { getPath: () => userData, on() {} }, safeStorage: { isEncryptionAvailable: () => false }, BrowserWindow: { getAllWindows: () => [] } };
  return origLoad.call(this, request, parent, isMain);
};
const Disco = require(join(ROOT, 'src', 'main', 'shim', 'storage.js'));
globalThis.self = globalThis;
globalThis.chrome = { storage: { local: { get: Disco.get, set: Disco.set, remove: Disco.remove }, onChanged: { addListener() {} } }, runtime: { sendMessage: async () => null } };
const servizio = (n) => require(join(ROOT, 'src', 'main', 'services', `${n}.js`));
for (const n of ['loader', 'handlers']) servizio(n);
const Salute = servizio('salute/index');
const Azione = servizio('azioni/salute');
const D = servizio('salute/disco');
const File = servizio('salute/file');
const Chats = globalThis.SN_FILO_CHATS;
const S = globalThis.SN_SALUTE;
const St = globalThis.SN_STORAGE;
const MB = 1024 ** 2;
const GIORNO = 24 * 60 * 60 * 1000;
const MEMORIA = join(userData, 'salute-disco.json');

// Le misure minime dell'app chiederebbero file da centinaia di MB.
const veri = { gruppi: D.gruppi, copie: D.copie, cammina: D.cammina, vociProgrammi: D.vociProgrammi };
D.gruppi = (i) => veri.gruppi(i, { minimo: 1 });
D.vociProgrammi = () => c.voci;

let c;
function computer() {
  const casa = cartellaTemporanea('filo-lunga-casa-');
  const scrivi = (p, b, quando) => { const x = join(casa, p); mkdirSync(dirname(x), { recursive: true }); writeFileSync(x, b); if (quando) utimesSync(x, quando, quando); return x; };
  const notte = new Date(Date.now() + GIORNO);
  notte.setHours(23, 30, 0, 0);
  c = {
    casa, scrivi, adesso: notte.getTime(), fermo: 3600, corrente: true, carico: 0, liberi: 200 * S.GB, avvii: [], programmi: [], aggiornamenti: null,
    chiamate: [], risposte: [], costo: 0.05, voci: [], aperti: [],
  };
}
Salute.imposta({
  chiama: async ({ messages }) => { c.chiamate.push(structuredClone(messages)); return { text: c.risposte.shift() || '{}', usd: c.costo }; },
  stima: async () => c.costo,
  leggi: async () => ({ quando: c.adesso, disco: { liberi: c.liberi, totali: 500 * S.GB }, file: [], avvii: c.avvii.map((v) => ({ ...v })), programmi: c.programmi, aggiornamenti: c.aggiornamenti }),
  disco: async () => ({ liberi: c.liberi, totali: 500 * S.GB }),
  processi: async () => ['altro'], programmi: async () => c.programmi, avvii: async () => c.avvii,
  cambiaAvvio: async (v, si) => { if (!si) c.avvii = c.avvii.filter((x) => x.id !== v.id); return { ok: true, prima: '' }; },
  togli: (...a) => File.togli(...a),
  adesso: () => c.adesso, fermo: () => c.fermo, corrente: () => c.corrente, carico: () => c.carico,
  intervista: async () => ({ finita: true }), turnoInCorso: () => false, conta: () => {}, cambiata: () => {}, annuncia: () => {},
  luoghi: (o) => ({ ...D.luoghi({ casa: c.casa, env: {}, piattaforma: 'linux', ...o }), escluse: [] }), radici: () => [c.casa],
  apri: async (u) => { c.aperti.push(u); }, apriPagina: (a) => c.aperti.push(a),
});
const messaggi = async () => (await Chats.list()).flatMap((x) => x.messages).filter((m) => m.spontaneo);
const ultimo = async () => (await messaggi()).pop();
const mattina = (giorni = 1) => { const d = new Date(c.adesso + giorni * GIORNO); d.setHours(9, 0, 0, 0); c.adesso = d.getTime(); c.fermo = 2; };
const notte = () => { const d = new Date(c.adesso); d.setHours(23, 30, 0, 0); c.adesso = d.getTime(); c.fermo = 3600; };
// Già guardato poco fa: un giro di `controlla` è solo la lettura lunga.
const guardato = () => Disco.set({ filo_salute: { letta: c.adesso } });
const stato = async () => (await Salute.perPreferenze()).lunga.stato;

beforeEach(async () => {
  for (const x of await Chats.list()) await Chats.remove?.(x.id);
  await Disco.remove(['filo_salute', 'filo_chats']);
  await St.updateSettings({ salute: { ...S.PREDEFINITA }, security: { privacy: { livello: 'anticipo' } } });
  for (const p of ['custodia-salute', 'salute-disco.json']) togliCartella(join(userData, p));
  Salute._azzera();
  computer();
  await guardato();
});

function treCopie() {
  const anno = (n) => new Date(Date.now() - n * 365 * GIORNO);
  for (let i = 0; i < 2; i++) for (const [d, a] of [['Foto', 3], ['Desktop/Foto backup', 2], ['Downloads/Foto', 1]]) c.scrivi(`${d}/img${i}.jpg`, Buffer.alloc(2 * MB, `f${i}`), anno(a));
  return ['Foto', 'Desktop/Foto backup', 'Downloads/Foto'].map((d) => (i) => join(c.casa, d, `img${i}.jpg`));
}

test('si legge solo a computer fermo, in corrente e di notte; chi torna la ferma, e dopo riprende da dov\'era', async (t) => {
  treCopie();
  c.corrente = false;
  assert.equal(await Salute.controlla(), 'a batteria');
  Object.assign(c, { corrente: true, carico: 0.9 });
  assert.equal(await Salute.controlla(), 'occupato');
  Object.assign(c, { carico: 0, fermo: 30 });
  assert.equal(await Salute.controlla(), 'attesa');
  c.fermo = 3600;
  c.adesso -= 9 * 60 * 60 * 1000;
  assert.equal(await Salute.controlla(), 'attesa', 'di giorno no');
  assert.equal(existsSync(MEMORIA), false);
  c.adesso += 9 * 60 * 60 * 1000;
  let tornato = 0;
  let camminate = 0;
  D.cammina = (...a) => { camminate += 1; return veri.cammina(...a); };
  D.copie = async (st, o) => {
    c.fermo = 0;
    tornato = Date.now();
    await new Promise((ok) => o.segnale.addEventListener('abort', ok));
    return veri.copie(st, o);
  };
  assert.equal(await Salute.controlla(), 'interrotta');
  const ms = Date.now() - tornato;
  t.diagnostic(`fermata ${ms} ms dopo il ritorno`);
  assert.ok(ms < 2000);
  assert.equal(await stato(), 'a metà');
  D.copie = veri.copie;
  // Un Filo riaperto, di giorno: a metà riprende alla prima pausa.
  Salute._azzera();
  mattina();
  c.fermo = 3600;
  await guardato2();
  assert.equal(await Salute.controlla(), 'letto');
  assert.deepEqual([camminate, await stato()], [1, 'fatta'], 'il disco già letto non si rilegge');
  D.cammina = veri.cammina;
  assert.equal((await messaggi()).length, 0, 'finché non c\'è nessuno non si scrive');
  mattina();
  await guardato2();
  assert.equal(await Salute.controlla(), 'detto');
  const m = await ultimo();
  assert.match(m.text, /^Tre copie identiche \*degli stessi 2 file\* occupano 12 MB\./);
  assert.doesNotMatch(JSON.stringify(m), /Foto|img|Desktop/, 'il filo lo legge il modello: niente nomi dell\'utente');
});
// Il controllo dei giorni dopo qui non serve: lo si dà per appena fatto.
async function guardato2() {
  const { filo_salute: s } = await Disco.get('filo_salute');
  await Disco.set({ filo_salute: { ...s, letta: c.adesso } });
  Salute._azzera();
}
async function letto() { assert.equal(await Salute.controlla(), 'letto'); mattina(); await guardato2(); }

test('di un gruppo resta sempre una copia, quella cambiata dopo la lettura si lascia, e «Annulla» rimette tutto', async () => {
  const [foto, scrivania, scaricati] = treCopie();
  await letto();
  await Salute.controlla();
  const { id } = (await ultimo()).salute;
  const tutte = () => [foto, scrivania, scaricati].map((p) => [0, 1].map((i) => existsSync(p(i))));
  const v = await Salute.vista({ id, tipo: 'trovato' });
  assert.deepEqual(v.righe.map((r) => [r.nome, r.menu]), [[join('Desktop', 'Foto backup'), 'tieni'], [join('Downloads', 'Foto'), 'tieni'], ['Foto', '']]);
  // L'utente ne sceglie un'altra, e intanto ne modifica una.
  assert.equal((await Salute.rispondi(id, 'tieni', { voce: 'r0' })).ok, true);
  assert.match((await Salute.vista({ id, tipo: 'trovato' })).pulsanti[0].nome, /Foto backup/);
  writeFileSync(scaricati(1), 'ritoccata');
  assert.deepEqual(tutte().flat().filter(Boolean).length, 6, 'niente prima del sì');
  assert.equal((await Salute.rispondi(id, 'togli')).ok, true);
  assert.deepEqual(tutte(), [[false, false], [true, true], [false, true]]);
  assert.match((await Salute.vista({ id, tipo: 'trovato' })).nota, /^6 MB da parte.*Una copia era cambiata/);
  assert.equal((await Salute.rispondi(id, 'annulla')).ok, true);
  assert.deepEqual(tutte().flat().filter(Boolean).length, 6);
  // Prima di eliminare si rilegge quella che resta: se non è più uguale, le altre tornano.
  assert.equal((await Salute.rispondi(id, 'togli')).ok, true);
  writeFileSync(scrivania(0), 'rovinata');
  assert.equal((await Salute.rispondi(id, 'elimina')).ok, true);
  assert.deepEqual(tutte(), [[true, false], [true, true], [true, true]]);
});

test('una cosa lasciata non torna, senza novità non arriva niente, e con la crocetta Filo può riparlarne', async () => {
  treCopie();
  await letto();
  await Salute.controlla();
  const { id } = (await ultimo()).salute;
  await Salute.rispondi(id, 'lascia');
  for (let n = 0; n < 3; n++) {
    await Salute.leggiTutto();
    for (let x = 0; x < 200 && await stato() !== 'fatta'; x++) await new Promise((r) => setTimeout(r, 10));
    mattina();
    assert.notEqual(await Salute.controlla(), 'detto');
    notte();
    await Salute.controlla();
  }
  assert.equal((await messaggi()).length, 1);
  const [nome] = (await Salute.perPreferenze()).daNonToccare;
  await Salute.toglieDaNonToccare(nome);
  mattina();
  assert.equal(await Salute.controlla(), 'detto');
});

test('un argomento spento tace, e spento lo spazio l\'indice del disco se ne va', async () => {
  treCopie();
  await letto();
  await Salute.controlla();
  assert.equal(existsSync(MEMORIA), true);
  await Salute.rispondi((await ultimo()).salute.id, 'mai');
  assert.equal((await St.getSettings()).salute.spazio, false);
  notte();
  await Salute.controlla();
  assert.deepEqual([existsSync(MEMORIA), (await Salute.perPreferenze()).domande.length], [false, 0]);
});

test('la ricerca: al modello il nome del programma e i numeri, mai file né cartelle dell\'utente; il tetto la ferma', async () => {
  const vecchio = Date.now() - 400 * GIORNO;
  for (const p of ['VecchioCad', 'GiocoNuovo', 'mario@studio.it']) c.scrivi(`.config/${p}/Rossi pratica.bin`, Buffer.alloc(MB, p), new Date(vecchio));
  for (const p of ['cache', 'VERDI ANNA SRL', 'divorzio Neri']) c.scrivi(`.config/VecchioCad/${p}/a.bin`, 'x', new Date(vecchio));
  c.scrivi('Documenti/Cliente Bianchi.txt', 'segreto');
  c.voci = ['VecchioCad', 'GiocoNuovo', 'mario@studio.it'].map((n) => ({ p: join(c.casa, '.config', n), d: 5 * S.GB, n: 1, m: vecchio, t: '.bin' }));
  c.programmi = [{ nome: 'Gioco Nuovo' }, { nome: 'GiocoNuovo' }];
  c.risposte = [JSON.stringify({ guarda: ['v1'], voci: [] }), JSON.stringify({ voci: [{ id: 'v1', programma: 'Vecchio CAD', giudizio: 'resto' }, { id: 'v2', programma: 'Gioco Nuovo', giudizio: 'resto' }, { id: 'v3', programma: 'Posta', giudizio: 'non_so' }] })];
  await letto();
  assert.equal(c.chiamate.length, 2);
  const detto = JSON.stringify(c.chiamate);
  assert.match(detto, /VecchioCad/);
  assert.match(detto, /v1 contiene: cache, 2 cartelle con altri nomi/, 'dentro un gestionale i nomi delle cartelle sono clienti');
  assert.doesNotMatch(detto, /VERDI|Neri|Rossi|Bianchi|mario|segreto|pratica|filo-lunga/);
  assert.equal(await Salute.controlla(), 'detto');
  assert.match((await ultimo()).text, /^\*I resti di Vecchio CAD\*/);
  assert.equal((await Salute.perPreferenze()).domande.length, 1, 'un programma installato non è un resto, qualunque cosa dica il modello');
  // Il tetto è del mese, e conta anche la chiamata che sta per partire.
  c.voci = [{ p: join(c.casa, '.config', 'AltraCosa'), d: 5 * S.GB, n: 1, m: vecchio, t: '.bin' }];
  await St.updateSettings({ salute: { spesaMax: 0.14 } });
  await Salute.leggiTutto();
  for (let x = 0; x < 200 && await stato() !== 'fatta'; x++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(c.chiamate.length, 2, '0,10 spesi e 0,05 che servono: con 0,14 non parte');
  assert.equal((await Salute.perPreferenze()).lunga.tetto, true);
  c.adesso += 32 * GIORNO;
  await guardato2();
  notte();
  await guardato2();
  await Salute.controlla();
  assert.equal(c.chiamate.length, 3, 'col mese nuovo riprende');
});

test('il controllo di ogni pochi giorni: password dal nome, avvio nuovo, aggiornamento fermo, uno al giorno', async () => {
  c.scrivi('Desktop/password.txt', 'banca 1234');
  c.avvii = [{ id: 'a1', tipo: 'avvio', nome: 'Vecchio', mio: true, conosciuto: true }];
  await St.updateSettings({ salute: { spazio: false } });
  const giro = async () => { c.fermo = 3600; c.adesso += 4 * GIORNO; await Salute.controlla(); };
  await giro();
  c.avvii.push({ id: 'a2', tipo: 'avvio', nome: 'Ottimizzatore Pro', mio: true, conosciuto: true, ultimoUso: null });
  c.aggiornamenti = { ultimo: c.adesso, falliti: [{ kb: 'KB5030211', codice: '80070643', quando: c.adesso - 5 * GIORNO, riuscito: false }, { kb: 'KB5030211', codice: '80070643', quando: c.adesso, riuscito: false }] };
  await giro();
  const detti = [];
  for (let n = 0; n < 5; n++) { mattina(); await guardato2(); await Salute.controlla(); await Salute.controlla(); detti.push((await messaggi()).length); }
  assert.deepEqual(detti, [1, 2, 3, 3, 3], 'uno al giorno, e poi niente');
  const testi = (await messaggi()).map((m) => m.text);
  assert.match(testi[0], /^Sulla scrivania c'è \*un file che dal nome contiene password\*/);
  assert.match(testi[1], /^\*Ottimizzatore Pro\* è arrivato da poco/);
  assert.match(testi[2], /^\*Un aggiornamento di Windows\* non si installa da/);
  assert.doesNotMatch(JSON.stringify([testi, c.chiamate]), /password\.txt|1234/);
  assert.equal(readFileSync(join(c.casa, 'Desktop/password.txt'), 'utf8'), 'banca 1234');
});

test('«chi si è preso lo spazio?»: la differenza dall\'ultima volta, con la parte che non si spiega', async () => {
  c.scrivi('.config/chrome/a.bin', Buffer.alloc(60 * MB, 'a'));
  await letto();
  assert.match(Azione.perModello({ operazione: 'spazio', esito: 'mai misurato' }), /leggi_tutto/);
  const dopo = veri.cammina;
  D.cammina = async (st, o) => { const r = await dopo(st, o); for (const [p, v] of Object.entries(st.mappa)) if (p.endsWith('chrome')) v.d += 9 * S.GB; return r; };
  c.liberi -= 11 * S.GB;
  const r = await Azione.SALUTE_COMPUTER({ operazione: 'spazio' });
  assert.equal(r.output.esito, 'guarda');
  for (let n = 0; n < 300 && !(await messaggi()).length; n++) await new Promise((x) => setTimeout(x, 10));
  D.cammina = dopo;
  assert.match((await ultimo()).text, /ci sono 11 GB liberi in meno: li ha presi soprattutto \*chrome\*\. Di 2 GB non so dire\./i);
});

// Chrome che si è preso 9 GB dall'ultima lettura, mentre lo spazio libero cala di 11.
async function chromeCresce(fn) {
  D.cammina = async (st, o) => { const r = await veri.cammina(st, o); for (const [p, v] of Object.entries(st.mappa)) if (p.endsWith('chrome')) v.d += 9 * S.GB; return r; };
  c.liberi -= 11 * S.GB;
  try { await fn(); } finally { Object.assign(D, { cammina: veri.cammina, copie: veri.copie }); }
}
const attendi = async (fn, cosa) => { for (let n = 0; n < 400; n++) { if (await fn()) return; await new Promise((r) => setTimeout(r, 10)); } assert.fail(cosa); };
const giroDopo = async (giorni = 4) => { c.fermo = 3600; c.adesso += giorni * GIORNO; return Salute.controlla(); };

test('un calo di spazio che nessuno ha chiesto: si riguarda il giorno dopo, e poi Filo dice chi è stato', async () => {
  c.scrivi('.config/chrome/a.bin', Buffer.alloc(60 * MB, 'a'));
  await letto();
  await chromeCresce(async () => {
    await giroDopo();
    assert.notEqual(await Salute.controlla(), 'letto', 'visto una volta può essere un aggiornamento a metà');
    await giroDopo(1);
    assert.equal(await Salute.controlla(), 'letto');
  });
  assert.equal((await messaggi()).length, 0);
  mattina();
  await guardato2();
  assert.equal(await Salute.controlla(), 'detto');
  assert.match((await ultimo()).text, /ci sono 11 GB liberi in meno: li ha presi soprattutto \*chrome\*/i);
});

test('chiesto mentre legge il disco, la risposta arriva; spento, la lettura si ferma e non si paga niente', async () => {
  c.scrivi('.config/chrome/a.bin', Buffer.alloc(60 * MB, 'a'));
  await letto();
  await chromeCresce(async () => {
    let libera = null;
    D.copie = async (st, o) => { await new Promise((ok) => { libera = ok; o.segnale.addEventListener('abort', ok); }); return veri.copie(st, o); };
    await Salute.leggiTutto();
    await attendi(() => libera, 'la lettura non parte');
    assert.equal((await Azione.SALUTE_COMPUTER({ operazione: 'spazio' })).output.esito, 'occupato');
    libera();
    await attendi(async () => (await messaggi()).length, 'la risposta promessa non arriva');
    assert.match((await ultimo()).text, /ci sono 11 GB liberi in meno/);
    await attendi(async () => await stato() === 'fatta', 'non finisce');
    libera = null;
    c.voci = [{ p: join(c.casa, '.config', 'AltraCosa'), d: 5 * S.GB, n: 1, m: 0, t: '.bin' }];
    await Salute.leggiTutto();
    await attendi(() => libera, 'la seconda lettura non parte');
    await St.updateSettings({ salute: { spazio: false } });
    await attendi(async () => await stato() === 'mai', 'spegnere non la ferma');
  });
  assert.equal(c.chiamate.length, 0);
});

test('la domanda sulle copie è sempre quella vera: una tolta a mano, due nella stessa cartella, e dopo i 30 giorni', async () => {
  const zip = (n) => c.scrivi(n, Buffer.alloc(2 * MB, 'z'));
  const [a, b] = ['Archivio/a.zip', 'Downloads/Vecchie/a.zip'].map(zip);
  await letto();
  rmSync(b);
  assert.notEqual(await Salute.controlla(), 'detto', 'di copie non ce n\'è più');
  zip('Downloads/Vecchie/a.zip');
  for (const n of ['Documenti/Contratto definitivo.zip', 'Documenti/Contratto firmato.zip']) c.scrivi(n, Buffer.alloc(3 * MB, 'c'));
  notte();
  await Salute.leggiTutto();
  await attendi(async () => (await Salute.perPreferenze()).domande.length === 2, 'non rilegge');
  const dimmi = async () => { const n = (await messaggi()).length; await Azione.SALUTE_COMPUTER({ operazione: 'trovati', gruppo: 'doppi' }); await attendi(async () => (await messaggi()).length > n, 'non risponde'); return (await ultimo()).salute.id; };
  const contratti = await dimmi();
  const nomi = async (id) => (await Salute.vista({ id, tipo: 'trovato' })).pulsanti.map((p) => p.nome);
  assert.equal((await nomi(contratti))[0], 'Tieni solo «Contratto firmato.zip»');
  const { righe } = await Salute.vista({ id: contratti, tipo: 'trovato' });
  assert.equal((await Salute.rispondi(contratti, 'tieni', { voce: righe.find((r) => r.menu === 'tieni').id })).ok, true);
  assert.equal((await nomi(contratti))[0], 'Tieni solo «Contratto definitivo.zip»');
  // Il sì scritto in chat: chi conferma legge quale resta, il modello no.
  const _piano = await Salute.daConfermare();
  assert.match(_piano.testo, /Resta «Contratto definitivo\.zip»/);
  assert.doesNotMatch(globalThis.SN_AZIONI_PER_MODELLO.descrivi({ type: 'SALUTE_COMPUTER', operazione: 'sistema', _piano }), /Contratto/);
  assert.equal((await Salute.rispondi(contratti, 'togli')).ok, true);
  assert.deepEqual(['definitivo', 'firmato'].map((n) => existsSync(join(c.casa, `Documenti/Contratto ${n}.zip`))), [true, false]);
  const zippati = await dimmi();
  rmSync(a);
  assert.equal((await Salute.rispondi(zippati, 'togli')).ok, false);
  assert.deepEqual(await nomi(zippati), [], 'non resta lì uguale');
  c.adesso += 32 * GIORNO;
  await File.scaduti(join(userData, 'custodia-salute'), c.adesso);
  assert.deepEqual(await nomi(contratti), [], 'non c\'è più niente da annullare');
});

test('«Non guardare più» si annulla, e «ho password in giro?» guarda adesso', async () => {
  await letto();
  c.scrivi('Desktop/password.txt', 'banca 1234');
  await Azione.SALUTE_COMPUTER({ operazione: 'trovati', gruppo: 'password' });
  await attendi(async () => (await messaggi()).length, 'risponde con ciò che sapeva ieri');
  const { text, salute } = await ultimo();
  assert.match(text, /dal nome contiene password/);
  const acceso = async () => (await St.getSettings()).salute.password;
  await Salute.rispondi(salute.id, 'mai');
  assert.equal(await acceso(), false);
  await Salute.rispondi(salute.id, 'annulla');
  assert.equal(await acceso(), true);
});

test('ciò che parte da solo: quello di tutti gli utenti si dice, quello spento che torna si richiede, e una lettura a metà non inventa ritorni', async () => {
  await St.updateSettings({ salute: { spazio: false } });
  const tutti = ['Blender', 'Calcolatrice', 'WhatsApp'].map((nome) => ({ nome }));
  Object.assign(c, { avvii: [{ id: 'a1', tipo: 'avvio', nome: 'Vecchio', mio: true, conosciuto: true }], programmi: tutti });
  await giroDopo();
  c.programmi = tutti.slice(0, 1);
  c.avvii.push({ id: 'a2', tipo: 'avvio', nome: 'Ottimizzatore Pro', mio: false, conosciuto: false, ultimoUso: null }, { id: 'a3', tipo: 'avvio', nome: 'Aiutante', mio: true, conosciuto: true, ultimoUso: null });
  await giroDopo();
  c.programmi = tutti;
  await giroDopo();
  const detto = async () => { mattina(); await guardato2(); return await Salute.controlla() === 'detto' ? ultimo() : null; };
  const primi = [await detto(), await detto()];
  assert.equal(await detto(), null);
  const pro = primi.find((m) => /Ottimizzatore Pro/.test(m.text));
  await Salute.rispondi(pro.salute.id, 'avvio');
  assert.deepEqual(c.aperti, ['ms-settings:startupapps']);
  const mio = primi.find((m) => /Aiutante/.test(m.text));
  assert.equal((await Salute.rispondi(mio.salute.id, 'spegni')).ok, true);
  assert.equal(c.avvii.length, 2);
  c.avvii.push({ id: 'a3', tipo: 'avvio', nome: 'Aiutante', mio: true, conosciuto: true });
  await giroDopo();
  assert.match((await detto()).text, /^\*Aiutante\* parte di nuovo da solo/);
});
