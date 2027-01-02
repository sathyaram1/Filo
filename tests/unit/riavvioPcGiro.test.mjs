// #4308 — il riavvio di Windows col computer finto: un riavvio di troppo fa perdere il lavoro dell'utente. Lo storage è
// vero; il comando che riavvia è un contatore.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const userData = cartellaTemporanea('filo-riavvio-');
process.env.FILO_USER_DATA = userData;
process.env.NODE_ENV = 'test';
const aperti = [];
const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return { app: { getPath: () => userData, on() {} }, shell: { openPath: async (p) => { aperti.push(p); return ''; } }, safeStorage: { isEncryptionAvailable: () => false }, BrowserWindow: { getAllWindows: () => [] } };
  return origLoad.call(this, request, parent, isMain);
};
const Disco = require(join(ROOT, 'src', 'main', 'shim', 'storage.js'));
globalThis.self = globalThis;
globalThis.chrome = { storage: { local: { get: Disco.get, set: Disco.set, remove: Disco.remove }, onChanged: { addListener() {} } }, runtime: { sendMessage: async () => null } };
const servizio = (n) => require(join(ROOT, 'src', 'main', 'services', `${n}.js`));
for (const n of ['loader', 'handlers']) servizio(n);
const Riavvio = servizio('riavvioPc/index');
const Sistema = servizio('riavvioPc/sistema');
const Azione = servizio('azioni/riavvio');
const St = globalThis.SN_STORAGE;
const Mem = globalThis.SN_FILO_MEMORY;
const MINUTO = 60 * 1000;
const ORA = 60 * MINUTO;
const ALLE_TRE = new Date(2027, 0, 5, 3, 0).getTime();

const finestra = (nome, altro = {}) => ({ h: `h-${nome}`, p: nome.length, exe: `C:\\Programmi\\${nome}.exe`, app: '', titolo: nome, nome, appesa: false, chiede: false, ...altro });
let c;
// Ogni lettura è un minuto dopo quella di prima: i processi si confrontano fra due letture.
const stato = () => {
  c.letture += 1;
  return {
    aspetta: true, quali: ['kb1'], installa: false, scade: null, finestre: c.finestre, copia: false, utenti: false, stampa: false, ascolta: false, corrente: true, password: false,
    misura: { ora: c.letture * MINUTO, rete: 0, processi: c.processi.map((x) => ({ ...x, b: x.b * c.letture })) }, ...c.stato,
  };
};
beforeEach(async () => {
  c = {
    adesso: ALLE_TRE, letture: 0, finestre: [], processi: [], stato: {}, aspetta: true, fermoS: 40 * 60, perse: [], schede: {}, suona: false, rit: { cartelle: [], recenti: [], vicino: [] },
    avviso: { intatto: true, toccato: false }, avvisi: 0, riavvii: 0, chiusi: [], davanti: [], riaperti: [], cartelle: [], salvati: 0, salva: true, unaVolta: false, dopoAvviso: null, notifiche: [], avviato: 0, bios: false, svegli: 0, cartellaViva: true, male: 0,
  };
  await St.setRaw(Riavvio.CHIAVE, null);
  await Disco.set({ [globalThis.SN_CONST.STORAGE_KEYS.FILO_TIMERS]: [] });
  for (const n of await Mem.listNotifications()) await Mem.dismissNotification(n.id);
  await St.updateSettings({ riavvioPc: { acceso: true, minuti: 30, soloAvviso: false } });
  Riavvio._azzera();
});
Riavvio.imposta({
  adatto: () => true, aspetta: async () => ({ aspetta: c.aspetta, quali: ['kb1'] }), stato: async () => stato(), finestre: async () => ({ finestre: c.finestre, copia: false }),
  ritorno: async () => c.rit, esito: async () => ({ aspetta: false, male: c.male }), suona: async () => c.suona,
  chiudi: async (w) => { c.chiusi.push(...w.map((x) => x.nome)); return c.allaChiusura(w); }, davanti: async (w) => { c.davanti.push(w.nome); },
  riavvia: async () => { c.riavvii += 1; return true; }, riapriUnaVolta: async (si) => { c.unaVolta = si; return true; }, riapri: async (g) => { c.riaperti.push(g); c.finestre = [...c.finestre, finestra(g.nome)]; return true; },
  apriCartella: async (d) => { c.cartelle.push(d); return c.cartellaViva; }, vicino: (_v, p) => p.map((x) => ({ nome: x.e.replace(/^.*\\(.*)\.exe$/, '$1'), exe: x.e })), icona: async () => '',
  perse: async (o) => c.perse.filter((p) => !p.ultimo || o.ultimo), comeEra: async () => null, filo: () => ({ incognito: 0, suona: false, ascolta: false, ...c.schede }), quanteSchede: () => 3, salva: async () => { c.salvati += 1; return c.salva; }, bios: async () => c.bios,
  avviso: async () => { c.avvisi += 1; if (c.dopoAvviso) c.dopoAvviso(); return { intatto: c.avviso.intatto, toccato: () => c.avviso.toccato, chiudi() {} }; },
  fermoS: () => c.fermoS, avviato: () => c.avviato, adesso: () => c.adesso, pausa: async (ms) => { c.adesso += ms; if (c.passa) c.passa(); }, sveglio: () => { c.svegli += 1; return () => { c.svegli -= 1; }; }, annuncia: () => {}, notifica: (t) => c.notifiche.push(t),
});
// Cinque minuti di giri: il primo prende la misura, poi i programmi vicino all'orologio devono restare quieti.
async function giri(n = 6) { for (let i = 0; i < n; i++) { await Riavvio.giro(); c.adesso += MINUTO; } }
const carta = async () => (Riavvio.conStato(await Mem.listNotifications()).find((n) => n.action.tipo === 'riavvio-pc') || {}).riavvio || null;
const finoA = async (fn) => { for (let n = 0; n < 300; n++) { const r = await fn(); if (r) return r; await new Promise((ok) => setTimeout(ok, 5)); } throw new Error('non è arrivato'); };

test('nessun programma aperto e PC fermo: riavvia una volta sola, dopo aver salvato', async () => {
  await giri();
  assert.deepEqual([c.riavvii, c.avvisi, c.salvati, c.unaVolta], [1, 1, 1, true]);
  // Windows ne chiede ancora uno per lo stesso aggiornamento: lo dice, non riprova.
  Riavvio._azzera();
  c.fermoS = 10;
  await giri(2);
  c.fermoS = 40 * 60;
  await giri();
  assert.equal(c.riavvii, 1);
  assert.match((await carta()).perche, /già riavviato/);
});

const SCARICA = { passa: true, frase: 'c’è uno scaricamento non finito', riga: 'C’è uno scaricamento non finito: si interrompe' };
const FERMANO = {
  'un programma aperto': () => { c.finestre = [finestra('notepad')]; },
  'una copia in Esplora file': () => { c.stato = { copia: true }; },
  'una chiamata': () => { c.stato = { ascolta: true }; },
  'un download di Filo': () => { c.perse = [SCARICA]; },
  'qualcosa che suona': () => { c.suona = true; },
  'un programma vicino all’orologio che lavora': () => { c.processi = [{ p: 7, a: 1, e: 'C:\\Nuvola\\nuvola.exe', c: 0, b: 60 * 1024 * 1024 }]; },
  'la batteria': () => { c.stato = { corrente: false }; },
  'un’altra persona con l’account aperto': () => { c.stato = { utenti: true }; },
  'una finestra in incognito': () => { c.schede = { incognito: 1 }; },
  'un testo che non tornerebbe': () => { c.perse = [{ passa: false, frase: 'in una scheda c’è qualcosa che potresti perdere', riga: 'x' }]; },
  'un disegno non salvato, che la pagina dice solo alla chiusura': () => { c.perse = [{ passa: false, ultimo: true, frase: 'una pagina ha un lavoro non salvato', riga: 'x' }]; },
  'un dato che non si legge': () => { c.stato = { stampa: null }; },
  'un BIOS che aspetta': () => { c.bios = true; },
  'il PC fermo da poco':() => { c.fermoS = 20 * 60; },
};
for (const [cosa, metti] of Object.entries(FERMANO)) {
  test(`${cosa}: non riavvia`, async () => {
    metti();
    await giri();
    assert.deepEqual([c.riavvii, c.avvisi], [0, 0]);
  });
}

test('una sveglia fra 90 minuti ferma; fra 8 ore solo se dopo c’è la password', async () => {
  const fra = (ms) => Disco.set({ [globalThis.SN_CONST.STORAGE_KEYS.FILO_TIMERS]: [{ id: 'a', kind: 'alarm', label: 'Sveglia', endsAt: new Date(c.adesso + ms).toISOString() }] });
  await fra(90 * MINUTO);
  await giri();
  assert.equal(c.riavvii, 0);
  await fra(8 * ORA);
  c.stato = { password: true };
  await giri(2);
  assert.equal(c.riavvii, 0);
  c.stato = {};
  await giri(2);
  assert.equal(c.riavvii, 1);
});

test('un gesto nell’ultimo minuto annulla, e fino al mattino dopo non riprova, nemmeno passata la mezzanotte', async () => {
  c.adesso = new Date(2027, 0, 5, 23, 46).getTime();
  c.avviso.intatto = false;
  await giri(6);
  c.avviso.intatto = true;
  await giri(45);
  assert.deepEqual([c.riavvii, c.avvisi], [0, 1]);
  c.adesso += 10 * ORA;
  await giri(2);
  assert.equal(c.riavvii, 1);
});

test('il PC resta sveglio solo finché manca il tempo: un programma che lavora sempre non lo tiene acceso tutta la notte', async () => {
  c.processi = [{ p: 7, a: 1, e: 'C:\\Nuvola\\nuvola.exe', c: 0, b: 60 * 1024 * 1024 }];
  c.fermoS = 20 * 60;
  await giri(2);
  assert.equal(c.svegli, 1);
  c.fermoS = 40 * 60;
  await giri(2);
  assert.equal(c.svegli, 0);
});

test('una cosa cominciata durante l’avviso, o un salvataggio non riuscito: non riavvia', async () => {
  c.dopoAvviso = () => { c.finestre = [finestra('notepad')]; };
  await giri();
  assert.equal(c.riavvii, 0);
  c.dopoAvviso = null;
  c.finestre = [];
  c.salva = false;
  await giri(1);
  assert.equal(c.riavvii, 0);
  assert.match((await carta()).frase, /Non riesco a salvare/);
});

test('spento, o «avvisami soltanto»: non riavvia da solo', async () => {
  await St.updateSettings({ riavvioPc: { acceso: false } });
  await giri();
  c.fermoS = 5;
  await giri(1);
  assert.deepEqual([c.riavvii, await carta()], [0, null]);
  await St.updateSettings({ riavvioPc: { acceso: true, soloAvviso: true } });
  await giri(1);
  assert.match((await carta()).frase, /vuole riavviarsi/);
  assert.doesNotMatch((await carta()).piuTardi, /Lo faccio io/);
  c.fermoS = 40 * 60;
  await giri();
  assert.equal(c.riavvii, 0);
});

test('con un programma aperto la carta arriva quando l’utente c’è, una volta al giorno', async () => {
  c.finestre = [finestra('Excel')];
  await giri(2);
  assert.equal(await carta(), null, 'nessuno al PC');
  c.fermoS = 5;
  await giri(1);
  assert.match((await carta()).perche, /è aperto Excel/);
  await Riavvio.piuTardi();
  await giri(3);
  assert.equal(await carta(), null);
  c.adesso += 24 * ORA;
  await giri(1);
  assert.ok(await carta());
});

test('l’ora fissata da Windows si dice subito e di nuovo un’ora prima', async () => {
  c.finestre = [finestra('Excel')];
  c.stato = { scade: ALLE_TRE + 5 * ORA };
  await giri(2);
  assert.equal(c.notifiche.length, 1);
  assert.match(c.notifiche[0], /Windows si riavvia alle 08:00.*Excel/);
  c.adesso = ALLE_TRE + 4 * ORA + MINUTO;
  await giri(2);
  assert.equal(c.notifiche.length, 2);
});

test('«Riavvia adesso» con un documento non salvato si ferma alla domanda del programma, e dopo il salvataggio riavvia', async () => {
  c.finestre = [finestra('Excel'), finestra('notepad')];
  c.allaChiusura = (w) => { c.finestre = [finestra('Excel', { chiede: true })]; return Object.fromEntries(w.map((x) => [`${x.h}:${x.p}`, 'chiesto'])); };
  assert.equal((await Riavvio.chiedi()).elenco, true);
  assert.deepEqual([c.chiusi.length, c.riavvii], [0, 0], 'prima si vede l’elenco');
  let giro = 0;
  c.passa = () => { giro += 1; if (giro === 8) c.finestre = []; };
  const viste = [];
  const controllo = setInterval(() => viste.push(Riavvio.vista().frase), 0);
  await Riavvio.conferma();
  await finoA(() => c.riavvii);
  clearInterval(controllo);
  assert.deepEqual(c.chiusi, ['Excel', 'notepad'], 'chiesto una volta sola: la domanda la chiude l’utente');
  assert.deepEqual([c.davanti, c.riavvii, giro], [['Excel'], 1, 8]);
});

test('chi annulla nel programma ferma tutto; «Lascia stare» riapre chi era già chiuso', async () => {
  c.finestre = [finestra('Excel'), finestra('notepad')];
  let giro = 0;
  c.allaChiusura = () => { c.finestre = [finestra('Excel', { chiede: true })]; return {}; };
  c.passa = () => { giro += 1; if (giro === 3) c.finestre = [finestra('Excel')]; };
  await Riavvio.chiedi();
  await Riavvio.conferma();
  await finoA(() => Riavvio.vista().fase === 'ferma');
  assert.match(Riavvio.vista().frase, /Excel è rimasto aperto: non riavvio/);
  await Riavvio.lascia();
  assert.deepEqual([c.riaperti.map((g) => g.nome), c.riavvii], [['notepad'], 0]);
});

test('«Lascia stare» riapre anche chi si chiude qualche secondo dopo', async () => {
  c.finestre = [finestra('Excel')];
  c.allaChiusura = () => ({});
  await Riavvio.chiedi();
  await Riavvio.conferma();
  await finoA(() => c.chiusi.length);
  const quando = c.adesso + 3000;
  c.passa = () => { if (!c.riaperti.length && c.adesso >= quando) c.finestre = []; };
  await Riavvio.lascia();
  await finoA(() => c.riaperti.length);
  assert.deepEqual([c.riaperti.map((g) => g.nome), c.riavvii], [['Excel'], 0]);
});

// Ciò che nasce fra l'elenco e il sì, o durante una sosta: chiuderlo senza dirlo fa perdere il lavoro dell'utente.
for (const sosta of [false, true]) {
  test(`un programma aperto dopo ${sosta ? 'una sosta' : 'l’elenco'} si rivede prima di chiuderlo, e dopo il riavvio torna`, async () => {
    c.finestre = [finestra('Excel')];
    let giro = 0;
    c.allaChiusura = () => { if (sosta && !giro) c.finestre = [finestra('Excel', { chiede: true })]; else c.finestre = []; return {}; };
    await Riavvio.chiedi();
    c.passa = () => { giro += 1; if (sosta && giro === 3) c.finestre = [finestra('Excel')]; };
    if (sosta) { await Riavvio.conferma(); await finoA(() => Riavvio.vista().fase === 'ferma'); }
    c.chiusi = [];
    c.finestre = [...c.finestre, finestra('Word')];
    await Riavvio.conferma();
    assert.deepEqual([Riavvio.vista().fase, Riavvio.vista().righe.map((r) => r.testo), c.chiusi], ['elenco', ['Excel', 'Word'], []]);
    await Riavvio.conferma();
    await finoA(() => c.riavvii);
    await dopoIlRiavvio();
    assert.deepEqual(c.riaperti.map((g) => g.nome).sort(), ['Excel', 'Word']);
    assert.doesNotMatch((await rigaDopo()).frase, /tutto come prima/, 'tornano senza documento');
  });
}

test('uno scaricamento cominciato dopo l’elenco si vede prima del sì; un elenco lasciato lì non spegne il riavvio da solo', async () => {
  c.finestre = [finestra('Excel')];
  await Riavvio.chiedi();
  c.perse = [SCARICA];
  await Riavvio.conferma();
  assert.match(Riavvio.vista().righe[0].testo, /scaricamento/);
  assert.equal(c.chiusi.length, 0);
  c.perse = [];
  c.finestre = [];
  await giri(8);
  assert.equal(c.riavvii, 1);
});

test('una finestra che Windows non lascia chiudere ferma il riavvio', async () => {
  c.finestre = [finestra('Gestione')];
  c.allaChiusura = (w) => ({ [`${w[0].h}:${w[0].p}`]: 'negato' });
  await Riavvio.chiedi();
  await Riavvio.conferma();
  await finoA(() => Riavvio.vista().fase === 'ferma');
  assert.match(Riavvio.vista().frase, /Chiudilo tu/);
  assert.equal(c.riavvii, 0);
});

const rigaDopo = async () => Riavvio.conStato(await Mem.listNotifications()).find((n) => n.action.tipo === 'riavvio-fatto').riavvio;
async function dopoIlRiavvio() {
  c.passa = null;
  Riavvio._azzera();
  c.avviato = c.adesso + MINUTO;
  c.adesso += 3 * MINUTO;
  await Riavvio.allAvvio();
  await Riavvio.dopoIlRiavvio();
}

test('un foglio salvato mentre Excel si chiude torna; finché manca una cartella la riga lo dice, e non «è tutto come prima»', async () => {
  const due = [finestra('Excel', { titolo: 'Conti.xlsx - Excel' }), finestra('Excel', { h: 'h2', titolo: 'Cartel2 - Excel' })];
  c.finestre = due;
  c.rit = { cartelle: ['E:\\Foto'], recenti: ['C:\\Conti.xlsx'], vicino: [] };
  c.cartellaViva = false;
  c.allaChiusura = () => { c.finestre = [{ ...due[1], chiede: true }]; return {}; };
  let giro = 0;
  c.passa = () => { giro += 1; if (giro === 3) { c.finestre = []; c.rit = { ...c.rit, recenti: ['C:\\Bilancio.xlsx', ...c.rit.recenti] }; } };
  await Riavvio.chiedi();
  assert.match(Riavvio.vista().righe[0].coda, /Conti\.xlsx e 1 senza documento/);
  await Riavvio.conferma();
  await finoA(() => c.riavvii);
  c.rit = { cartelle: [], recenti: [], vicino: [] };
  await dopoIlRiavvio();
  assert.deepEqual(c.riaperti[0].documenti, ['C:\\Conti.xlsx', 'C:\\Bilancio.xlsx']);
  assert.match((await rigaDopo()).frase, /Non ho potuto riaprire la cartella Foto\./);
  c.cartellaViva = true;
  await Riavvio.riprova();
  assert.deepEqual([(await rigaDopo()).mancano, (await rigaDopo()).tornati.at(-1).testo], [[], 'Foto']);
  assert.match((await rigaDopo()).frase, /È tutto come prima/);
});

test('con le estensioni nascoste un programma torna col suo documento, non con l’omonimo più recente; nel dubbio senza', () => {
  const R = globalThis.SN_RIAVVIO_PC;
  const di = (nome, titolo, recenti) => R.programmi([finestra(nome, { titolo })], recenti)[0].documenti;
  const conti = ['C:\\Conti.pdf', 'C:\\Conti.xlsx'];
  assert.deepEqual(di('EXCEL', 'Conti - Excel', conti), ['C:\\Conti.xlsx']);
  assert.deepEqual(di('Acrobat', 'Conti - Adobe Acrobat', conti), ['C:\\Conti.pdf']);
  assert.deepEqual(di('WINWORD', 'Conti - Word', conti), []);
  assert.deepEqual(di('mspaint', 'Nonna - Paint', ['C:\\Nonna.mp4', 'C:\\Nonna.png']), []);
  assert.deepEqual(di('Acrobat', 'Conti.xlsx - Anteprima', conti), ['C:\\Conti.xlsx'], 'il nome intero basta');
});

test('un’app dello Store riparte col suo documento', async () => {
  await Sistema.riapri({ exe: 'C:\\Program Files\\WindowsApps\\Paint\\mspaint.exe', app: 'Microsoft.Paint_8wekyb3d8bbwe!App', documenti: ['C:\\Foto\\nonna.png'] });
  assert.deepEqual(aperti, ['C:\\Foto\\nonna.png']);
});

test('uno script aperto per leggerlo non parte alla riapertura, e l’elenco dice prima che non torna', async () => {
  const script = 'C:\\Scaricati\\installa.bat';
  const exe = 'C:\\Program Files\\WindowsApps\\Notepad\\Notepad.exe';
  aperti.length = 0;
  // Dello Store, e uno che non parte da qui (chiede l'amministratore): i due ripieghi che passano dal doppio clic.
  assert.equal(await Sistema.riapri({ exe, app: 'Microsoft.WindowsNotepad_8wekyb3d8bbwe!App', documenti: [script] }), false);
  assert.equal(await Sistema.riapri({ exe, app: '', documenti: [script, 'C:\\note.txt'] }), false);
  assert.deepEqual(aperti, [exe, 'C:\\note.txt']);
  c.finestre = [finestra('notepad', { titolo: 'installa.bat - Blocco note' })];
  c.rit = { cartelle: [], recenti: [script], vicino: [] };
  await Riavvio.chiedi();
  assert.match(Riavvio.vista().righe[0].coda, /torna senza documento/);
  // Salvato mentre il programma si chiude: la stessa regola.
  const R = globalThis.SN_RIAVVIO_PC;
  const [g] = R.programmi([finestra('notepad', { titolo: 'Senza titolo - Blocco note' })], []);
  assert.deepEqual(R.conSalvati([g], [finestra('notepad', { titolo: 'Salva', chiede: true })], [script], [script])[0].documenti, []);
});

test('aggiornamento non riuscito e una cartella che manca: la riga dice tutte e due le cose', async () => {
  c.rit = { cartelle: ['E:\\Foto'], recenti: [], vicino: [] };
  await Riavvio.chiedi();
  await finoA(() => c.riavvii);
  c.rit = { ...c.rit, cartelle: [] };
  Object.assign(c, { male: 1, cartellaViva: false });
  await dopoIlRiavvio();
  assert.match((await rigaDopo()).frase, /L’aggiornamento però non è riuscito\. Non ho potuto riaprire la cartella Foto\.$/);
});

test('dopo «Riavvia adesso» tornano i programmi coi documenti e le cartelle, e la riga lo dice', async () => {
  c.finestre = [finestra('Excel', { titolo: 'Conti.xlsx - Excel' }), finestra('notepad')];
  c.rit = { cartelle: ['C:\\Foto'], recenti: ['C:\\Lavoro\\Conti.xlsx'], vicino: [] };
  c.allaChiusura = () => { c.finestre = []; return {}; };
  await Riavvio.chiedi();
  Riavvio.resta(Riavvio.vista().righe.find((r) => r.testo === 'notepad').id);
  await Riavvio.conferma();
  await finoA(() => c.riavvii);
  c.rit = { cartelle: [], recenti: [], vicino: [] };
  await dopoIlRiavvio();
  assert.equal(await Riavvio.appenaRiavviato(), true);
  assert.deepEqual([c.riaperti.map((g) => [g.nome, g.documenti]), c.cartelle], [[['Excel', ['C:\\Lavoro\\Conti.xlsx']]], ['C:\\Foto']]);
  const riga = await rigaDopo();
  assert.match(riga.frase, /Il PC si è riavviato alle 03:0\d per un aggiornamento di Windows\. È tutto come prima\./);
  assert.deepEqual(riga.tornati.map((t) => t.testo), ['3 schede di Filo', 'Excel', 'Foto']);
});

test('in chat «riavvia» mostra l’elenco e basta, anche col PC libero', async () => {
  const r = await Azione.RIAVVIO_PC({ operazione: 'riavvia' });
  assert.equal(r.executed, true);
  assert.deepEqual([c.riavvii, Riavvio.vista().fase], [0, 'elenco']);
  assert.match(Azione.perModello(r.output), /Non ho ancora riavviato/);
  await Azione.RIAVVIO_PC({ operazione: 'annulla' });
  // «Stanotte»: la conferma dice l'ora, la risposta cosa lo fermerebbe, e prima di quell'ora non parte.
  assert.match(globalThis.SN_ACTION_LEVELS.describe({ type: 'RIAVVIO_PC', operazione: 'quando', minuti: 300 }), /Riavviare il PC (domani )?alle \d\d:\d\d o dopo/);
  c.finestre = [finestra('Excel')];
  const q = await Azione.RIAVVIO_PC({ operazione: 'quando', minuti: 30 });
  assert.match(Azione.perModello(q.output), /programmi aperti[\s\S]*Excel/);
  c.finestre = [];
  await giri(20);
  assert.equal(c.riavvii, 0);
  await giri(15);
  assert.equal(c.riavvii, 1);
});

test('dalle finestre di Windows: Filo ed Esplora file non contano, la copia sì', () => {
  const io = 'C:\\Filo\\Filo.exe';
  const w = (exe, altro = {}) => ({ h: 1, p: 1, exe, titolo: 't', ...altro });
  assert.deepEqual(Sistema._prove.dividi([w(io), w('C:\\Windows\\explorer.exe', { classe: 'CabinetWClass' })], io), { finestre: [], copia: false });
  assert.equal(Sistema._prove.dividi([w('C:\\Windows\\explorer.exe', { classe: 'OperationStatusWindow' })], io).copia, true);
  assert.equal(Sistema._prove.dividi([w('C:\\Windows\\notepad.exe')], io).finestre.length, 1);
  assert.equal(Sistema._prove.dividi(null, io).finestre, null, 'non letto non è «nessuna»');
});
