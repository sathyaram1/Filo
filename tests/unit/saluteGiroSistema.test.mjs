// #4269 — il giro che chiede l'amministratore, con storage e filo veri e i comandi di Windows finti: un permesso solo,
// l'ordine, ciò che si salta, i dubbi dopo, il riavvio e il BIOS col loro sì.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const userData = cartellaTemporanea('filo-salute-sis-');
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
const Passi = servizio('salute/passi');
const Azione = servizio('azioni/salute');
const Chats = globalThis.SN_FILO_CHATS;
const S = globalThis.SN_SALUTE;
const St = globalThis.SN_STORAGE;
const GIORNO = 24 * 60 * 60 * 1000;
const ORA = Date.now();

const programma = (id, nome, altro = {}) => ({ id, nome, chiave: nome, ramo: 'HKLM', dove: `C:\\Program Files\\${nome}`, icona: '', togli: `"C:\\Program Files\\${nome}\\unins000.exe"`, quieto: '', dati: false, ...altro });
const uso = (nome, quando) => ({ nome: `{6D80}\\${nome}\\${nome}.exe`, quando });
const offerte = (altro = {}) => ({
  admin: true, altri: 0, predefinito: '', antivirus: { possibile: true, difesa: true, altri: [] }, video: [], pezzi: {}, nvidia: null, bios: { versione: '1.1.0', data: ORA - 400 * GIORNO },
  windows: [{ id: 'w-1', uid: 'u1', rev: 1, kb: '5001', bytes: S.GB }],
  driver: [{ id: 'd-1', uid: 'v1', rev: 1, classe: 'Display', fornitore: 'Intel', versione: '31.0.2.2', data: ORA - 30 * GIORNO, hw: 'PCI\\A', adesso: { versione: '31.0.1.1', data: ORA - 900 * GIORNO, fornitore: 'Intel', inf: 'oem1.inf' } }],
  ...altro,
});
let c;
function computer(altro = {}) {
  c = {
    adesso: ORA, liberi: 100 * S.GB, permessi: [], passi: [], avviato: 0, riavvii: 0, offerte: offerte(), corrente: { batteria: false },
    installati: [programma('p-opera', 'Opera'), programma('p-word', 'Word')], uso: [uso('Word', ORA)], esiti: {}, apre: null, ...altro,
  };
}
Salute.imposta({
  chiama: async () => ({ text: '' }),
  leggi: async () => ({ quando: c.adesso, disco: { liberi: c.liberi, totali: 476 * S.GB }, file: [], avvii: c.avvii || [], programmi: [], installati: c.installati, uso: c.uso }),
  disco: async () => ({ liberi: c.liberi, totali: 476 * S.GB }), processi: async () => [], programmi: async () => [], avvii: async () => [],
  offerte: async (o) => { (c.ricerche = c.ricerche || []).push(o); await c.cerca; return c.offerte; }, dettagli: async (p) => p,
  poteri: async (voci, o) => {
    c.permessi.push({ mio: !!(o && o.mio), voci: voci.map((v) => v.id) });
    if (c.apre) return c.apre;
    return {
      ok: true, chiudi: () => { c.chiusi = (c.chiusi || 0) + 1; },
      passo: async ({ fai, id }) => {
        c.passi.push(fai === 'passo' ? id : fai === 'ripristino' ? 'ripristino' : `${fai}:${id}`);
        const e = c.esiti[fai === 'passo' ? id : fai];
        return e || { ok: true, letto: true, ora: { versione: '31.0.2.2', inf: 'oem2.inf' } };
      },
    };
  },
  corrente: async () => c.corrente, difesa: async () => c.difesa ?? null, riavvia: async () => { c.riavvii += 1; return true; }, avviato: () => c.avviato, sveglio: () => () => {},
  adesso: () => c.adesso, fermo: () => 600, intervista: async () => ({ finita: true }), turnoInCorso: () => false, conta: () => {}, cambiata: () => {}, annuncia: () => {},
});
const messaggi = async () => (await Chats.list()).flatMap((x) => x.messages).filter((m) => m.spontaneo && m.salute);
const finoA = async (fn) => { for (let n = 0; n < 300; n++) { const r = await fn(); if (r) return r; await new Promise((r2) => setTimeout(r2, 10)); } throw new Error('non è arrivato'); };
const ultimo = (tipo) => finoA(async () => (await messaggi()).filter((m) => m.salute.tipo === tipo).pop());
// Il messaggio di quella proposta: su una macchina lenta l'ultimo arrivato può essere di una prima, anche di un'altra prova.
const messaggioDi = (r) => finoA(async () => (await messaggi()).find((m) => m.salute.id === r.id));
async function giro(o = { chiesto: true }) {
  const r = await Salute.proponi(o);
  const m = await messaggioDi(r);
  await new Promise((x) => setTimeout(x, 20));
  const s = await Salute.sistema(r.id);
  assert.equal(s.ok, true, s.error);
  await s.fine;
  return { id: r.id, proposta: m.text, resoconto: (await ultimo('resoconto')).text };
}
async function altroComputer(altro) {
  for (const x of await Chats.list()) await Chats.remove?.(x.id);
  await Disco.remove(['filo_salute', 'filo_chats']);
  await St.updateSettings({ salute: { ...S.PREDEFINITA }, security: { privacy: { livello: 'anticipo' } } });
  Salute._azzera();
  computer(altro);
}
beforeEach(() => altroComputer());

test('un permesso solo per tutto il giro, prima il punto di ripristino, poi Windows, driver e programmi; gli usati si chiedono dopo', async () => {
  c.installati.push(programma('p-avast', 'Avast'));
  c.uso.push(uso('Avast', ORA - 90 * GIORNO));
  const g = await giro();
  assert.match(g.proposta, /ti chiederà il permesso una volta/);
  assert.deepEqual(c.permessi, [{ mio: false, voci: ['w-1', 'd-1', 'p-opera'] }]);
  assert.deepEqual(c.passi, ['ripristino', 'w-1', 'd-1', 'p-opera']);
  assert.match(g.resoconto, /Ho installato .*Ho tolto un programma/);
  assert.equal(c.riavvii, 0);
  const d = await ultimo('programmi');
  const v = await Salute.vista({ id: d.salute.id, tipo: 'programmi' });
  assert.deepEqual([v.stato, v.scelte.map((x) => x.nome)], ['scelta', ['Avast']]);
  assert.equal((await Salute.scegli(d.salute.id, ['p-word'])).ok, false, 'si sceglie solo fra quelli mostrati');
  const s = await Salute.scegli(d.salute.id, ['p-avast']);
  assert.equal(s.ok, true, s.error);
  await s.fine;
  assert.equal(c.passi.at(-1), 'p-avast');
  // Chiesto una volta: la volta dopo non si ripete.
  await Salute.proponi({ chiesto: true });
  assert.equal((await messaggi()).filter((m) => m.salute.tipo === 'programmi').length, 1);
});

test('un no al permesso, un passo che non finisce, un punto di ripristino mancato: si salta ciò che ne dipende e lo si dice', async () => {
  c.apre = { ok: false, causa: 'rifiutato' };
  assert.match((await giro()).resoconto, /hai detto no al permesso/);
  assert.equal((await Passi.conTempo(new Promise(() => {}), 5)).causa, 'tempo');
  await altroComputer({ esiti: { 'w-1': { ok: false, causa: 'tempo' } } });
  const g = await giro();
  assert.deepEqual(c.passi, ['ripristino', 'w-1', 'd-1', 'p-opera'], 'scaduto uno, si passa al prossimo');
  assert.match(g.resoconto, /Non fatto: un aggiornamento di Windows, perché ci metteva troppo/);
  await altroComputer({ esiti: { ripristino: { ok: false, causa: 'ripristino' } } });
  assert.match((await giro()).resoconto, /Non fatto: il driver .*punto di ripristino/);
  assert.deepEqual(c.passi, ['ripristino', 'w-1']);
  await altroComputer({ esiti: { 'w-1': { ok: false, causa: 'occupato' } } });
  await giro();
  assert.deepEqual(c.passi, ['ripristino', 'w-1'], 'con un installatore ancora al lavoro non ne parte un altro');
  await altroComputer({ liberi: 5 * S.GB });
  assert.match((await giro()).resoconto, /mancano ancora 5 GB di spazio/);
  assert.equal(c.passi.includes('w-1'), false);
});

test('un driver scaricato con la firma di un altro non si installa', async () => {
  const nvidia = { id: 'n-56636', url: 'https://us.download.nvidia.com/a/b.exe', versione: '566.36', data: ORA, hw: 'PCI\\N', bytes: 1, adesso: { versione: '31.0.15.5222', data: ORA - 700 * GIORNO, inf: 'oem1.inf' } };
  computer({ offerte: offerte({ windows: [], driver: [], nvidia }), installati: [], esiti: { prepara: { ok: true, firma: { stato: 'Valid', firmatario: 'Driver Booster Ltd' } } } });
  assert.match((await giro()).resoconto, /la firma non è quella del produttore/);
  assert.deepEqual(c.passi, ['ripristino', 'prepara:n-56636']);
  await altroComputer({ offerte: offerte({ windows: [], driver: [], nvidia }), installati: [], esiti: { prepara: { ok: true, firma: { stato: 'Valid', firmatario: 'NVIDIA Corporation' } } } });
  const g = await giro();
  assert.equal(c.passi.at(-1), 'n-56636');
  // Dal resoconto si torna al driver di prima.
  assert.equal((await Salute.indietro(g.id, 'n-56636')).ok, true);
  assert.equal((await Salute.indietro(g.id, 'n-56636')).ok, false);
});

test('il riavvio si propone, e dopo si rilegge: ciò che Windows propone ancora non era andato', async () => {
  computer({ installati: [], esiti: { 'w-1': { ok: true, letto: false, riavvio: true }, 'd-1': { ok: true, riavvio: true, ora: null } } });
  const g = await giro();
  assert.match(g.resoconto, /Si completa col prossimo riavvio/);
  assert.deepEqual([c.riavvii, (await Salute.vista({ id: g.id, tipo: 'resoconto' })).riavvio], [0, true]);
  assert.equal((await Salute.riavvia(g.id)).ok, true);
  assert.equal(c.riavvii, 1);
  c.avviato = c.adesso + 1000;
  c.offerte = offerte({ driver: [] });
  await Salute.controlla();
  const v = await Salute.vista({ id: g.id, tipo: 'resoconto' });
  assert.match(v.testo, /Ho installato il driver .*Non fatto: un aggiornamento di Windows/);
  assert.equal(v.riavvio, undefined);
  // Anche un driver completato dal riavvio si riporta indietro, e da sé Filo non lo rimette più.
  assert.equal((await Salute.indietro(g.id, 'd-1')).ok, true);
  c.offerte = offerte({ windows: [] });
  c.adesso += 8 * GIORNO;
  await Salute.controlla();
  const dopo = await Salute.proponi({ chiesto: true });
  assert.equal(dopo.piano, undefined, 'neanche chiedendo del computer in generale');
  assert.deepEqual((await Salute.proponi({ chiesto: true, gruppo: 'driver' })).piano.voci.map((x) => x.id), ['d-1'], 'chiesto apposta sì');
});

test('«Riprova» rifà solo ciò che non è riuscito, nello stesso messaggio', async () => {
  c.esiti['d-1'] = { ok: false, causa: 'scarica' };
  const g = await giro();
  assert.match(g.resoconto, /Non fatto: il driver/);
  assert.equal((await Salute.vista({ id: g.id, tipo: 'resoconto' })).riprova, true);
  c.esiti = {};
  c.passi = [];
  const r = await Salute.riprova(g.id);
  assert.equal(r.ok, true, r.error);
  await r.fine;
  const v = await Salute.vista({ id: g.id, tipo: 'resoconto' });
  assert.deepEqual([c.passi, v.riprova], [['ripristino', 'd-1'], undefined]);
  assert.match(v.testo, /Ho installato .*un aggiornamento di Windows e il driver/);
  assert.doesNotMatch(v.testo, /Non fatto/);
});

test('un programma lasciato alla domanda non finisce più da solo sotto «Sistema tutto»', async () => {
  const mcafee = (difesa) => offerte({ windows: [], driver: [], antivirus: { possibile: true, difesa, altri: [{ nome: 'McAfee', attivo: !difesa }] } });
  computer({ installati: [programma('p-mc', 'McAfee LiveSafe')], offerte: mcafee(false) });
  assert.equal((await Salute.proponi({ chiesto: true })).aParte, 'programmi');
  c.offerte = mcafee(true); // la prova è scaduta
  c.adesso += 8 * GIORNO;
  await Salute.controlla();
  const r = await Salute.proponi({ chiesto: true });
  assert.ok(!r.piano || !r.piano.voci.some((v) => v.id === 'p-mc'));
});

test('chi chiede del computer ha subito una risposta coi dati dell\'ultima volta; la prima volta gli aggiornamenti arrivano dopo', { timeout: 20000 }, async () => {
  let trovati;
  c.cerca = new Promise((ok) => { trovati = ok; });
  const r = await Salute.proponi({ chiesto: true });
  assert.match(r.testo, /li sto ancora cercando/);
  assert.equal(r.piano, undefined, 'senza sapere degli antivirus e degli altri account non si toglie niente da soli');
  trovati();
  await finoA(async () => (await Salute.controlla()) === 'detto');
  assert.match((await ultimo('proposta')).text, /un aggiornamento di Windows/);
  // Una settimana dopo, con una ricerca che non finisce: bastano gli ultimi.
  c.adesso += 8 * GIORNO;
  c.cerca = new Promise((ok) => { trovati = ok; });
  assert.ok((await Salute.proponi({ chiesto: true })).piano.voci.some((v) => v.id === 'w-1'));
  trovati();
});

test('un sì dato il giorno dopo senza risposta da Windows Update fa ciò che c\'era scritto', async () => {
  const r = await Salute.proponi({ chiesto: true });
  await ultimo('proposta');
  await new Promise((x) => setTimeout(x, 20));
  c.adesso += 2 * GIORNO;
  c.offerte = { ...offerte(), windows: null, driver: null };
  const s = await Salute.sistema(r.id);
  assert.deepEqual([s.ok, s.cambiato], [true, undefined], s.testo);
  await s.fine;
  assert.deepEqual(c.passi, ['ripristino', 'w-1', 'd-1', 'p-opera']);
});

test('coi driver spenti a NVIDIA non si chiede; se il modello tace, la settimana dopo si rigiudica', async () => {
  let giudizi = 0;
  computer({ installati: [] });
  Salute.imposta({ chiama: async () => { giudizi += 1; return { text: JSON.stringify({ parla: false, rari: [], avvii: [], aggressivi: [], frase: '' }) }; } });
  c.installati = [programma('p-opera', 'Opera')];
  assert.equal(await Salute.controlla(), 'niente');
  assert.equal(c.ricerche.at(-1).driver, true);
  await St.updateSettings({ salute: { driver: false } });
  c.adesso += 8 * GIORNO;
  await Salute.controlla();
  Salute.imposta({ chiama: async () => ({ text: '' }) });
  assert.deepEqual([giudizi, c.ricerche.at(-1).driver], [2, false]);
});

test('il BIOS ha un sì a parte: mai sotto «Sistema tutto», mai senza corrente, e il riavvio è quello che ha detto il pulsante', async () => {
  const bios = { id: 'b-1', uid: 'b', rev: 1, classe: 'Firmware', sistema: true, versione: '1.5.0', data: ORA - 20 * GIORNO, hw: '', adesso: null };
  computer({ installati: [], offerte: offerte({ driver: [bios] }), corrente: { batteria: true, collegata: false, livello: 90 } });
  await giro();
  assert.deepEqual(c.passi, ['ripristino', 'w-1']);
  const m = await ultimo('bios');
  assert.match(m.text, /non va spento finché non torna il desktop/);
  const v = await Salute.vista({ id: m.salute.id, tipo: 'bios' });
  assert.equal(v.manca, 'Collega il caricatore.');
  assert.equal((await Salute.sistema(m.salute.id)).ok, false);
  assert.equal(c.passi.includes('b-1'), false);
  c.corrente = { batteria: true, collegata: true, livello: 90 };
  c.esiti['b-1'] = { ok: true, riavvio: true };
  const s = await Salute.sistema(m.salute.id);
  assert.equal(s.ok, true, s.error);
  await s.fine;
  assert.deepEqual([c.passi.at(-1), c.riavvii], ['b-1', 1]);
  // «Non propormelo più» spegne il BIOS, non la salute del computer.
  Salute._azzera();
  await Disco.remove(['filo_salute']);
  await Salute.proponi({ chiesto: true, gruppo: 'bios' });
  const m2 = await ultimo('bios');
  await Salute.rifiuta(m2.salute.id, { sempre: true });
  const { salute } = await St.getSettings();
  assert.deepEqual([salute.bios, salute.acceso], [false, true]);
});

test('chiedere una cosa sola non butta via il BIOS che aspetta né ciò che è rimandato a stasera: ne esce solo ciò che intanto è fatto', async () => {
  const bios = { id: 'b-1', uid: 'b', rev: 1, classe: 'Firmware', sistema: true, versione: '1.5.0', data: ORA - 20 * GIORNO, hw: '', adesso: null };
  computer({ offerte: offerte({ driver: [bios, ...offerte().driver] }) });
  await Salute.proponi({ chiesto: true, gruppo: 'bios' });
  const delBios = await ultimo('bios');
  const sera = await Salute.proponi({ chiesto: true });
  await ultimo('proposta');
  assert.equal((await Salute.rimanda(180)).ok, true);
  const opera = await Salute.proponi({ chiesto: true, nome: 'Opera' });
  await finoA(async () => (await messaggi()).some((m) => m.salute.id === opera.id));
  await new Promise((x) => setTimeout(x, 20));
  const s = await Salute.sistema(opera.id);
  assert.equal(s.ok, true, s.error);
  await s.fine;
  assert.equal((await Salute.vista({ id: delBios.salute.id, tipo: 'bios' })).stato, 'proposta');
  await Azione.SALUTE_COMPUTER({ type: 'SALUTE_COMPUTER', operazione: 'lascia', gruppo: 'driver' });
  c.adesso += 181 * 60000;
  await Salute.controlla();
  const torna = await finoA(async () => (await messaggi()).filter((m) => m.salute.id === sera.id)[1]);
  assert.match(torna.text, /installo un aggiornamento di Windows/);
  assert.doesNotMatch(torna.text, /programma che arriva|il driver/);
});

test('l\'allarme sull\'antivirus se ne va quando quello di Windows si accende, col riavvio o a mano', async () => {
  const mcafee = { installati: [programma('p-mc', 'McAfee LiveSafe', { quieto: '"C:\\Program Files\\McAfee\\u.exe" /q' })], offerte: offerte({ windows: [], driver: [] }), esiti: { 'p-mc': { ok: true, letto: true, difesa: false } } };
  for (const acceso of [() => { c.avviato = c.adesso + 1000; }, () => { c.difesa = true; c.adesso += 11 * 60000; }]) {
    await altroComputer(mcafee);
    const g = await giro({ chiesto: true, nome: 'McAfee' });
    assert.match(g.resoconto, /^Attenzione: .* Riavvia il computer/);
    assert.equal((await Salute.vista({ id: g.id, tipo: 'resoconto' })).riavvio, true);
    acceso();
    await Salute.controlla();
    const v = await Salute.vista({ id: g.id, tipo: 'resoconto' });
    assert.match(v.testo, /^Ho tolto /);
    assert.equal(v.riavvio, undefined);
  }
});

test('mentre torna il driver di prima si vede, e non parte nessun altro lavoro', async () => {
  const g = await giro();
  const altra = await Salute.proponi({ chiesto: true, gruppo: 'windows' });
  c.permessi = [];
  let finito;
  c.esiti['d-1'] = new Promise((ok) => { finito = ok; });
  const torna = Salute.indietro(g.id, 'd-1');
  await finoA(() => c.passi.at(-1) === 'd-1' && c.permessi.length);
  const v = await Salute.vista({ id: g.id, tipo: 'resoconto' });
  assert.match(JSON.stringify(v), /Rimetto il driver di prima/);
  assert.equal((await Salute.indietro(g.id, 'd-1')).ok, false);
  assert.equal((await Salute.sistema(altra.id)).ok, false);
  finito({ ok: true, letto: true, ora: { versione: '31.0.1.1', inf: 'oem1.inf' } });
  assert.equal((await torna).ok, true);
  assert.equal(c.permessi.length, 1);
  assert.doesNotMatch(JSON.stringify(await Salute.vista({ id: g.id, tipo: 'resoconto' })), /Rimetto/);
});

test('un sì scritto in chat vale per l\'ultima cosa detta: il BIOS appena proposto, non la domanda di prima su un programma', async () => {
  const bios = { id: 'b-1', uid: 'b', rev: 1, classe: 'Firmware', sistema: true, versione: '1.5.0', data: ORA - 20 * GIORNO, hw: '', adesso: null };
  computer({ installati: [], offerte: offerte({ windows: [], driver: [bios] }) });
  await St.updateSettings({ salute: { bios: false } });
  await Salute.controlla();
  c.adesso += 8 * GIORNO;
  c.avvii = [{ id: 'HKCU|Gioco', nome: 'Gioco Nuovo', dove: 'HKCU', mio: true, conosciuto: true, ultimoUso: null }];
  await Salute.controlla();
  c.adesso += 3600000;
  Salute.imposta({ fermo: () => 0 });
  await Salute.controlla();
  Salute.imposta({ fermo: () => 600 });
  const domanda = await ultimo('trovato');
  assert.equal((await Salute.daConfermare()).id, domanda.salute.id);
  c.adesso += 3600000;
  const r = await Salute.proponi({ chiesto: true, gruppo: 'bios' });
  await ultimo('bios');
  await new Promise((x) => setTimeout(x, 20));
  assert.equal((await Salute.daConfermare()).id, r.id);
});

test('in chat: «togli Opera», «non toccare i driver», «fallo stasera»', async () => {
  const chiedi = (a) => Azione.SALUTE_COMPUTER({ type: 'SALUTE_COMPUTER', ...a });
  c.uso.push(uso('Opera', ORA)); // usato: detto da lui vale lo stesso
  const r = await chiedi({ operazione: 'guarda', nome: 'Opera' });
  assert.deepEqual([r.output.disinstalla, r.output.installa], [1, 0]);
  assert.equal(JSON.stringify(r.output).includes('Opera'), false, 'il nome scritto da altri non torna al modello');
  const detta = await ultimo('proposta');
  assert.match((await Salute.vista({ id: detta.salute.id, tipo: 'proposta' })).testo, /tolgo «Opera»/, 'chi dà il sì vede quale programma');
  assert.doesNotMatch(detta.text, /Opera/, 'il messaggio salvato torna al modello');
  assert.match((await chiedi({ operazione: 'guarda', nome: 'Photoshop' })).output.testo, /non trovo/);
  const tutto = await chiedi({ operazione: 'guarda' });
  assert.equal(tutto.output.installa, 2);
  await chiedi({ operazione: 'lascia', gruppo: 'driver' });
  assert.equal((await St.getSettings()).salute.driver, false, 'vale anche per le volte dopo');
  assert.equal((await chiedi({ operazione: 'guarda' })).output.installa, 1);
  // I messaggi si scrivono dopo la risposta: uno in ritardo verrebbe contato come quello rimandato.
  await finoA(async () => (await messaggi()).length === 3);
  const prima = 3;
  assert.equal((await chiedi({ operazione: 'rimanda', minuti: 180 })).executed, true);
  await Salute.controlla();
  assert.equal((await messaggi()).length, prima);
  c.adesso += 181 * 60000;
  await Salute.controlla();
  assert.equal((await messaggi()).length, prima + 1);
  assert.equal(c.passi.length, 0, 'rimandato non vuol dire accettato');
});
