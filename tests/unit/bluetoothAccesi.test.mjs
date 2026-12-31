// #2398 — un dispositivo Bluetooth abbinato che si accende: Filo lo collega, chiede o non fa niente. La decisione
// pura, il giro (anche a home chiusa) con una sonda finta, i toast e i loro pulsanti, la scelta per dispositivo, e
// l'uscita audio portata sul dispositivo collegato.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
require('../../src/shared/constants.js');
for (const m of ['preferences', 'contenutoEsterno', 'esitoAzione', 'cambi']) require(`../../src/shared/${m}.js`);
const V = require('../../src/main/services/dispositiviVicini.js');
const A = require('../../src/main/services/bluetoothAccesi.js');
const C = require('../../src/main/services/comandiSistema.js');
const U = require('../../src/main/services/uscitaAudio.js');

// Classi dichiarate (Class of Device): cuffie, cassa, mouse.
const CUFFIE = 0x418;
const CASSA = 0x414;
const MOUSE = 0x580;
const disp = (indirizzo, nome, classe, collegato = false) => ({ indirizzo, nome, classe, collegato });

// Il primo usaSonda è quello «vero» del lettore (fuori da Windows non sonda): quelli dopo sono le prove.
V.usaSonda(async () => null, { homeInVista: () => false });

let impostazioni = {};
function ambiente(s = {}) {
  impostazioni = s;
  globalThis.SN_STORAGE = { getRaw: async (k, def) => def, setRaw: async () => {}, getSettings: async () => impostazioni };
}

// Un computer finto dietro i comandi: chi è collegato, cosa si chiede, cosa si risponde.
function computer({ falliscono = [] } = {}) {
  const chiesti = [];
  const toast = [];
  const ritirati = [];
  A._perProve.usaComanda(async (r) => {
    chiesti.push(`${r.collega ? '+' : '-'}${r.indirizzo}`);
    if (r.collega && falliscono.includes(r.indirizzo)) return { ok: false, cosa: 'bluetooth', frase: 'Il dispositivo non risponde.' };
    return { ok: true, cosa: 'bluetooth', collegato: r.collega };
  });
  A._perProve.usaAvviso((testo, opts) => { toast.push({ testo, ...opts }); return true; }, (k) => ritirati.push(k));
  return { chiesti, toast, ritirati };
}

async function preparato(dispositivi, s = {}) {
  ambiente(s);
  V._perProve.azzera();
  A._perProve.azzera();
  const presenti = new Set();
  V.usaSonda(async (ind) => ({ presente: presenti.has(ind) }), { homeInVista: () => true });
  await V.elencoLetto(dispositivi, { acceso: true });
  return presenti;
}

test('la decisione: nessun altro audio collegato → collega; la cassa che suona → chiede; un mouse collegato non conta', () => {
  const cuffie = { indirizzo: 'c', icona: 'inEar', collegato: false };
  const cassa = { indirizzo: 's', icona: 'cassaPiccola', collegato: true };
  const mouse = { indirizzo: 'm', icona: 'mouse', collegato: true };
  assert.deepEqual(A.decidi(cuffie, { scelta: 'collega', collegati: [] }), { fai: 'collega', altri: [] });
  assert.deepEqual(A.decidi(cuffie, { scelta: 'collega', collegati: [mouse] }), { fai: 'collega', altri: [] });
  const d = A.decidi(cuffie, { scelta: 'collega', collegati: [cassa, mouse] });
  assert.equal(d.fai, 'chiedi');
  assert.deepEqual(d.altri.map((x) => x.indirizzo), ['s']);
  assert.equal(A.decidi(cuffie, { scelta: 'chiedi', collegati: [] }).fai, 'chiedi');
  assert.equal(A.decidi(cuffie, { scelta: 'niente', collegati: [] }).fai, 'niente');
  // Collegato da solo: niente da chiedere. Un mouse acceso lo collega il sistema.
  assert.equal(A.decidi({ ...cuffie, collegato: true }, { scelta: 'collega' }).fai, 'niente');
  assert.equal(A.decidi({ indirizzo: 'm2', icona: 'mouse' }, { scelta: 'collega' }).fai, 'niente');
});

test('la scelta: quella del dispositivo vince su quella per tutti; un valore che non c\'è vale «collega»', () => {
  const cuffie = { indirizzo: 'c', icona: 'cuffie' };
  assert.equal(A.sceltaPer({}, cuffie), 'collega');
  assert.equal(A.sceltaPer({ bluetoothAccesi: 'chiedi' }, cuffie), 'chiedi');
  assert.equal(A.sceltaPer({ bluetoothAccesi: 'chiedi', bluetoothAccesiPer: { c: 'niente' } }, cuffie), 'niente');
  assert.equal(A.sceltaPer({ bluetoothAccesi: 'boh', bluetoothAccesiPer: { c: 'boh' } }, cuffie), 'collega');
  assert.equal(A.sceltaPer({}, { indirizzo: 'm', icona: 'mouse' }), null, 'a un mouse la scelta non serve');
});

test('cuffie accese con niente collegato: Filo le collega da solo e il toast dice dove va l\'audio, con Annulla che le scollega', async () => {
  const presenti = await preparato([disp('cc', 'i17', CUFFIE), disp('mm', 'MX Master', MOUSE, true)]);
  const pc = computer();
  await V._perProve.giroSonda();
  assert.deepEqual(pc.toast, [], 'spente al primo giro: niente da dire');
  presenti.add('cc');
  await V._perProve.giroSonda();
  await A._perProve.decisa();
  assert.deepEqual(pc.chiesti, ['+cc']);
  assert.equal(pc.toast.length, 1);
  assert.match(pc.toast[0].testo, /^Audio su /);
  assert.equal(pc.toast[0].icona, 'dispCuffie');
  assert.equal(pc.toast[0].azioni[0].label, 'Annulla');
  const r = await A.azione(pc.toast[0].azioni[0].btAcceso);
  assert.equal(r.ok, true);
  assert.deepEqual(pc.chiesti, ['+cc', '-cc']);
});

test('cuffie accese mentre suona la cassa: si chiede, e Collega scollega la cassa e collega le cuffie', async () => {
  const presenti = await preparato([disp('cc', 'i17', CUFFIE), disp('ss', 'TREVI XF 480', CASSA, true)]);
  const pc = computer();
  await V._perProve.giroSonda();
  presenti.add('cc');
  await V._perProve.giroSonda();
  await A._perProve.decisa();
  assert.deepEqual(pc.chiesti, [], 'chiedere non collega niente');
  assert.equal(pc.toast.length, 1);
  assert.match(pc.toast[0].testo, /^Collego .+ al posto di .+\?$/);
  assert.equal(pc.toast[0].azioni[0].label, 'Collega');
  await A.azione(pc.toast[0].azioni[0].btAcceso);
  assert.deepEqual(pc.chiesti, ['-ss', '+cc']);
  assert.match(pc.toast[1].testo, /^Audio su /);
  // Annulla dopo Collega: le cuffie si staccano e la cassa torna.
  await A.azione(pc.toast[1].azioni[0].btAcceso);
  assert.deepEqual(pc.chiesti, ['-ss', '+cc', '-cc', '+ss']);
});

test('se le cuffie non si collegano la cassa torna com\'era, e il toast lo dice con Riprova', async () => {
  const presenti = await preparato([disp('cc', 'i17', CUFFIE), disp('ss', 'TREVI XF 480', CASSA, true)]);
  const pc = computer({ falliscono: ['cc'] });
  await V._perProve.giroSonda();
  presenti.add('cc');
  await V._perProve.giroSonda();
  await A._perProve.decisa();
  await A.azione(pc.toast[0].azioni[0].btAcceso);
  assert.deepEqual(pc.chiesti, ['-ss', '+cc', '+ss']);
  assert.match(pc.toast[1].testo, /si è acceso ma non si è collegato: Il dispositivo non risponde\./);
  assert.equal(pc.toast[1].azioni[0].label, 'Riprova');
});

test('un toast ignorato non torna finché il dispositivo non si spegne e riaccende', async () => {
  const presenti = await preparato([disp('cc', 'i17', CUFFIE)], { bluetoothAccesi: 'chiedi' });
  const pc = computer();
  await V._perProve.giroSonda();
  presenti.add('cc');
  await V._perProve.giroSonda();
  await A._perProve.decisa();
  assert.equal(pc.toast.length, 1);
  await V._perProve.giroSonda();
  await V._perProve.giroSonda();
  await A._perProve.decisa();
  assert.equal(pc.toast.length, 1, 'acceso e ancora lì: non si richiede');
  presenti.delete('cc');
  await V._perProve.giroSonda();
  assert.ok(pc.ritirati.includes('bt-acceso:cc'), 'spento: il toast se ne va');
  presenti.add('cc');
  await V._perProve.giroSonda();
  await A._perProve.decisa();
  assert.equal(pc.toast.length, 2, 'spento e riacceso: si richiede');
});

test('la scelta di un dispositivo solo: «niente» per la cassa non chiede niente, e le cuffie seguono quella per tutti', async () => {
  const presenti = await preparato([disp('cc', 'i17', CUFFIE), disp('ss', 'TREVI XF 480', CASSA)], { bluetoothAccesiPer: { ss: 'niente' } });
  const pc = computer();
  await V._perProve.giroSonda();
  await V._perProve.giroSonda();
  presenti.add('ss');
  await V._perProve.giroSonda();
  await V._perProve.giroSonda();
  await A._perProve.decisa();
  assert.deepEqual(pc.toast, []);
  assert.deepEqual(pc.chiesti, []);
  const elenco = await V.decoraElenco([disp('cc', 'i17', CUFFIE), disp('ss', 'TREVI XF 480', CASSA), disp('mm', 'MX', MOUSE)], { acceso: true });
  const per = Object.fromEntries(elenco.map((x) => [x.indirizzo, [x.accensione, !!x.accensioneSua]]));
  assert.deepEqual(per, { cc: ['collega', false], ss: ['niente', true], mm: [undefined, false] }, 'la riga sa la sua scelta; il mouse non ne ha');
});

test('collegate da sole (cercano l\'ultimo computer): niente da chiedere, e la domanda aperta se ne va', async () => {
  const presenti = await preparato([disp('cc', 'i17', CUFFIE), disp('ss', 'TREVI XF 480', CASSA, true)]);
  const pc = computer();
  await V._perProve.giroSonda();
  presenti.add('cc');
  await V._perProve.giroSonda();
  await A._perProve.decisa();
  assert.equal(pc.toast.length, 1);
  await V.collegatiLetti(['TREVI XF 480', 'i17']);
  assert.ok(pc.ritirati.includes('bt-acceso:cc'));
  assert.equal((await A.azione(pc.toast[0].azioni[0].btAcceso)).ok, false, 'la proposta ritirata non collega più');
  assert.deepEqual(pc.chiesti, []);
});

test('a home chiusa il giro continua più lento finché l\'utente è al computer: accende il lettore, sonda tutti, lo rispegne', async () => {
  ambiente({ bluetoothSondaggioFuori: 'normale' });
  V._perProve.azzera();
  A._perProve.azzera();
  const pc = computer();
  const presenti = new Set();
  const sondati = [];
  const fasi = [];
  let utente = true;
  V.usaSonda(async (ind) => { sondati.push(ind); return { presente: presenti.has(ind) }; }, {
    homeInVista: () => false,
    fuori: { utenteCe: () => utente, sveglia: async () => { fasi.push('sveglia'); return true; }, riposa: () => fasi.push('riposa') },
  });
  await V.elencoLetto([disp('cc', 'i17', CUFFIE), disp('ss', 'TREVI', CASSA), disp('mm', 'MX', MOUSE, true)], { acceso: true });
  await V._perProve.giroSonda();
  assert.deepEqual(sondati.sort(), ['cc', 'ss'], 'tutti i non collegati in un giro');
  assert.deepEqual(fasi, ['sveglia', 'riposa']);
  // Prima del suo ritmo il giro non riparte.
  await V._perProve.giroSonda();
  assert.equal(sondati.length, 2);
  presenti.add('cc');
  V._perProve.giroFuoriSubito();
  await V._perProve.giroSonda();
  await A._perProve.decisa();
  assert.deepEqual(pc.chiesti, ['+cc'], 'le cuffie accese a home chiusa si collegano');
  // L'utente via dal computer, o il controllo spento: nessun giro.
  utente = false;
  V._perProve.giroFuoriSubito();
  await V._perProve.giroSonda();
  assert.equal(sondati.length, 4);
  utente = true;
  impostazioni = { bluetoothSondaggioFuori: 'spento' };
  V._perProve.giroFuoriSubito();
  await V._perProve.giroSonda();
  assert.equal(sondati.length, 4);
  assert.equal(V.ritmoFuori({}), V.RITMI_FUORI_MS.normale);
  assert.equal(V.ritmoFuori({ bluetoothSondaggioFuori: 'lento' }), V.RITMI_FUORI_MS.lento);
  assert.ok(V.RITMI_FUORI_MS.normale > V.RITMI_MS.lento, 'a home chiusa più lento che con la home aperta');
  V.usaSonda(null, { homeInVista: () => false });
  V._perProve.azzera();
});

test('la chat: «non chiedermi più della cassa» diventa la scelta della cassa, e «predefinita» la toglie', async () => {
  assert.deepEqual(C.normalizzaRichiesta({ cosa: 'bluetooth', dispositivo: 'cassa', accensione: 'niente' }), { cosa: 'bluetooth', nome: 'cassa', accensione: 'niente' });
  assert.deepEqual(C.normalizzaRichiesta({ cosa: 'bluetooth', dispositivo: 'cassa', accensione: 'predefinita' }), { cosa: 'bluetooth', nome: 'cassa', accensione: null });
  assert.ok(C.normalizzaRichiesta({ cosa: 'bluetooth', dispositivo: 'cassa', accensione: 'boh' }).errore);
  const scritte = [];
  ambiente({ bluetoothAccesi: 'collega' });
  A._perProve.usaScrivi(async (p) => { scritte.push(p); impostazioni = { ...impostazioni, ...p }; });
  try {
    await A.segnaScelta({ indirizzo: 'ss' }, 'niente');
    assert.deepEqual(scritte.at(-1), { bluetoothAccesiPer: { ss: 'niente' } });
    // Uguale a quella per tutti: non resta scritta.
    await A.segnaScelta({ indirizzo: 'ss' }, 'collega');
    assert.deepEqual(scritte.at(-1), { bluetoothAccesiPer: {} });
  } finally { A._perProve.usaScrivi(null); }
  const frase = C.perModello({ ok: true, cosa: 'bluetooth', dispositivo: 'TREVI', accensione: 'niente' });
  assert.match(frase, /Quando si accende: Filo non fa niente/);
});

test('le preferenze a parole e il filo: per tutti e per un dispositivo', () => {
  const P = globalThis.SN_PREF;
  assert.deepEqual(P.setterDi('bluetoothAccesi').build('chiedi').partial, { bluetoothAccesi: 'chiedi' });
  assert.deepEqual(P.setterDi('bluetoothAccesi').build('non fare niente').partial, { bluetoothAccesi: 'niente' });
  assert.deepEqual(P.setterDi('bluetoothSondaggioFuori').build('ogni 10 minuti').partial, { bluetoothSondaggioFuori: 'lento' });
  assert.deepEqual(P.setterDi('bluetoothSondaggioFuori').build('spento').partial, { bluetoothSondaggioFuori: 'spento' });
  const K = globalThis.SN_CAMBI;
  assert.deepEqual(K.cambiImpostazioni({ bluetoothAccesiPer: {} }, { bluetoothAccesiPer: { ss: 'niente' } }).map((c) => c.chiave), ['bluetoothAccesiPer.ss']);
  assert.match(String(K.fraseCambio({ chiave: 'bluetoothAccesiPer.ss', prima: undefined, dopo: 'niente' })), /quando si accende.*Filo non fa niente/);
  assert.match(String(K.fraseCambio({ chiave: 'bluetoothAccesiPer.ss', prima: 'niente', dopo: undefined })), /come per gli altri dispositivi/);
  assert.match(String(K.fraseCambio({ chiave: 'bluetoothAccesi', prima: 'collega', dopo: 'chiedi' })), /Filo chiede prima di collegarlo/);
});

test('l\'uscita audio: Linux e Mac hanno il loro script, e solo uno spostamento rifiutato dice che l\'audio è rimasto indietro', () => {
  for (const p of ['linux', 'darwin']) {
    const ind = p === 'darwin' ? '00-11-22-33-44-aa' : '00:11:22:33:44:AA';
    const c = C.costruisci('bt-uscita', { indirizzo: ind, nome: 'i17' }, p);
    assert.ok(c.script.includes('uscita'), p);
    assert.equal(c.env.FILO_SIS_INDIRIZZO, ind);
    assert.equal(c.env.FILO_SIS_NOME, p === 'darwin' ? 'i17' : undefined, 'il nome serve solo a macOS');
  }
  assert.throws(() => C.costruisci('bt-uscita', { indirizzo: 'x; rm -rf' }, 'linux'));
  const u = (righe) => C.leggiUscita(righe.map(([k, v]) => `FILO:${k}=${v}`).join('\n'));
  assert.deepEqual(U.interpretaUscita(u([['uscita', 'spostata']])), { ok: true, uscita: 'spostata' });
  assert.equal(U.audioSpostato(U.interpretaUscita(u([['uscita', 'gia']]))), true);
  assert.equal(U.audioSpostato(U.interpretaUscita(u([['errore', 'rifiutata']]))), false);
  assert.equal(U.audioSpostato(U.interpretaUscita(u([['errore', 'manca-pactl']]))), null);
  assert.equal(U.audioSpostato(U.interpretaUscita(u([['errore', 'nessuna-uscita']]))), null);
});

test('su Windows le cuffie appena collegate si cercano nell\'elenco dell\'app Volume: si aspetta che compaiano, e vince lo stereo', async () => {
  const casse = { id: 'casse', attuale: true };
  const vivavoce = { id: 'viva', bluetooth: true, vivavoce: true, indirizzo: '0011223344aa' };
  const stereo = { id: 'stereo', bluetooth: true, indirizzo: '0011223344aa' };
  const altre = { id: 'altre', bluetooth: true, indirizzo: 'ffffffffffff' };
  const prova = async (letture, sposta = { ok: true }) => {
    const mosse = [];
    let n = 0;
    const r = await U.spostaDallElenco({ indirizzo: '0011223344AA' }, {
      audioElenco: async () => ({ ok: true, uscite: letture[Math.min(n++, letture.length - 1)] }),
      audioUscita: async (p) => { mosse.push(p.uscita); return sposta; },
    }, { aspetta: 30, riprova: 1 });
    return [r, mosse];
  };
  assert.deepEqual(await prova([[casse, altre], [casse, altre, vivavoce, stereo]]), [{ ok: true, uscita: 'spostata' }, ['stereo']]);
  assert.deepEqual(await prova([[casse, vivavoce]]), [{ ok: true, uscita: 'spostata' }, ['viva']]);
  assert.deepEqual(await prova([[{ ...stereo, attuale: true }]]), [{ ok: true, uscita: 'gia' }, []]);
  assert.deepEqual(await prova([[casse, altre]]), [{ ok: false, errore: 'nessuna-uscita' }, []]);
  assert.equal(U.audioSpostato((await prova([[casse, stereo]], { ok: false, errore: 'uscita-non-cambiata' }))[0]), false);
});

test('collegando cuffie dalla home o dalla chat l\'audio va lì; un mouse non tocca l\'uscita', async () => {
  ambiente({});
  V._perProve.azzera();
  const uscite = [];
  const lista = [disp('0011223344cc', 'i17', CUFFIE), disp('0011223344dd', 'MX', MOUSE)];
  C._perProve.usaComputer({
    async btElenco() { return { ok: true, acceso: true, dispositivi: lista.map((d) => ({ ...d })) }; },
    async btCollega(p) { const d = lista.find((x) => x.indirizzo === p.indirizzo); d.collegato = p.collega; return { ok: true, collegato: p.collega }; },
    async btUscita(p) { uscite.push(p.indirizzo); return { ok: true, uscita: 'spostata' }; },
  });
  try {
    const r = await C.comanda({ cosa: 'bluetooth', indirizzo: '0011223344cc', dispositivo: 'i17', collega: true });
    assert.equal(r.ok, true);
    assert.equal(r.audio, true);
    assert.deepEqual(uscite, ['0011223344cc']);
    assert.match(C.perModello(r), /audio del computer ora esce da qui/);
    const m = await C.comanda({ cosa: 'bluetooth', indirizzo: '0011223344dd', dispositivo: 'MX', collega: true });
    assert.equal(m.ok, true);
    assert.equal(m.audio, undefined);
    assert.deepEqual(uscite, ['0011223344cc']);
  } finally { C._perProve.usaComputer(null); }
});
