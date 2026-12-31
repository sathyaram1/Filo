// #2556 — l'ordine del tasto destro segue l'uso, ma piano: una differenza netta, un ricalcolo al giorno, e un'icona
// messa a mano non si muove. La funzione pura, e la strada vera del main con lo storage.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const userData = cartellaTemporanea('filo-ordine-icone-');
process.env.FILO_USER_DATA = userData;

const annunci = [];
const finta = {
  isDestroyed: () => false, _filoIncognito: false,
  _filoTabs: { tabs: [{ view: { webContents: { isDestroyed: () => false, id: 1, getURL: () => 'https://a.it/', send: (_c, m) => annunci.push(m) } } }] },
};
const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') {
    return { app: { getPath: () => userData }, safeStorage: { isEncryptionAvailable: () => false }, BrowserWindow: { getAllWindows: () => [finta] } };
  }
  if (/riservaNuovaScheda$/.test(request)) return { vistePerAnnunci: (t) => t.tabs.map((x) => ({ wc: x.view.webContents, inVista: true })) };
  if (/impostazioniPerOrigine$/.test(request)) return { spingiAllaScheda: (wc, m) => wc.send('x', m) };
  return origLoad.call(this, request, parent, isMain);
};

const Disco = require(join(ROOT, 'src', 'main', 'shim', 'storage.js'));
globalThis.self = globalThis;
globalThis.chrome = { storage: { local: { get: Disco.get, set: Disco.set, remove: Disco.remove } } };
for (const m of ['constants', 'i18n', 'contenutoEsterno', 'timeFormat', 'storage', 'themeTokens', 'tabColor', 'ttsVoices', 'filoMemory', 'preferences', 'disposizioneIcone', 'ordineIcone', 'cambi', 'filoEventi']) {
  require(join(ROOT, 'src', 'shared', `${m}.js`));
}
const Registro = require(join(ROOT, 'src', 'main', 'services', 'registroCambi.js'));
const Layout = require(join(ROOT, 'src', 'main', 'services', 'layoutIcone.js'));
const D = globalThis.SN_DISPOSIZIONE_ICONE;
const O = globalThis.SN_ORDINE_ICONE;
Registro.collega({ disposizioneIcone: (cambia, o) => Layout.riscrivi(cambia, o) });
Registro.avvia();

const serie = () => D.migra(undefined).layout;
const FILA = 'fila:testo';
const ALTRO = 'altro:testo';
const intera = (l) => [...l[FILA], ...l[ALTRO]];
const conConti = (conti) => ({ conti, giorno: '2026-12-01' });

test('11 usi contro 10 non scambiano; una differenza netta sì', () => {
  const l = serie();
  const [prima, seconda] = l[FILA];
  assert.deepEqual(O.riordina(l, conConti({ [prima]: 10, [seconda]: 11 }))[FILA], l[FILA]);
  const dopo = O.riordina(l, conConti({ [prima]: 10, [seconda]: 15 }));
  assert.deepEqual(dopo[FILA].slice(0, 2), [seconda, prima], 'la più usata è più vicina al clic');
  assert.deepEqual(dopo[FILA].slice(2), l[FILA].slice(2), 'le altre restano dove la mano le conosce');
});

test('la soglia vuole sia cinque usi in più sia una volta e mezza', () => {
  assert.equal(O.netta(3, 0), false, 'agli inizi tre usi non dicono niente');
  assert.equal(O.netta(5, 0), true);
  assert.equal(O.netta(105, 100), false, 'due abitudini quasi uguali restano ferme');
  assert.equal(O.netta(150, 100), true);
});

test('la stessa regola porta fuori dal «+» chi si usa, e ci manda chi non si usa', () => {
  const l = serie();
  const dietro = l[ALTRO][0];
  const dopo = O.riordina(l, conConti({ [dietro]: 9 }));
  assert.equal(dopo[FILA][0], dietro);
  assert.equal(dopo[ALTRO][0], l[FILA][0]);
  assert.equal(dopo[FILA].length, l[FILA].length, 'il confine del «+» sta fermo');
  assert.deepEqual([...intera(dopo)].sort(), [...intera(l)].sort(), 'nessuna icona si perde');
});

test('i conti sono separati per tipo di menu: «Copia» sul testo non sposta quella sull\'immagine', () => {
  const l = serie();
  const dopo = O.riordina(l, conConti({ 'testo:search': 30 }));
  assert.equal(dopo[FILA][0], 'testo:search');
  assert.deepEqual(dopo['fila:immagine'], l['fila:immagine']);
  assert.equal(O.chiaveUso('immagine', 'testo:copy'), '', 'un id di un altro menu non conta qui');
  assert.equal(O.chiaveUso('testo', 'testo:copy'), 'testo:copy');
  assert.equal(O.chiaveUso('testo', 'screenshot'), 'testo:@screenshot', 'un\'icona della barra portata nel menu conta per menu');
});

test('un\'icona bloccata non si muove, né per i suoi usi né per quelli delle altre', () => {
  const l = serie();
  const [prima, , terza] = l[FILA];
  const ferma = D.conBlocco(l, prima, true);
  const dopo = O.riordina(ferma, conConti({ [terza]: 100 }));
  assert.equal(dopo[FILA][0], prima);
  assert.equal(dopo[FILA][1], terza);
  const usata = O.riordina(D.conBlocco(l, terza, true), conConti({ [terza]: 100 }));
  assert.deepEqual(usata[FILA], l[FILA]);
});

test('trascinata su un\'altra le due si scambiano, e quella presa resta bloccata', () => {
  const l = serie();
  const [a, b, c, d] = l[FILA];
  const dopo = D.applicaPosa(l, { id: a, target: FILA, scambiaCon: d });
  assert.deepEqual(dopo[FILA].slice(0, 4), [d, b, c, a]);
  assert.deepEqual(dopo.bloccate, [a]);
  const colPiu = D.applicaPosa(l, { id: a, target: ALTRO, scambiaCon: l[ALTRO][1] });
  assert.equal(colPiu[FILA][0], l[ALTRO][1], 'anche fra la griglia e il «+»');
  assert.equal(colPiu[ALTRO][1], a);
  assert.deepEqual(D.applicaPosa(l, { id: a, target: FILA, scambiaCon: a }).bloccate, [], 'lasciata dov\'era non si blocca');
});

test('un salvato di prima dei blocchi: chi non sta al suo posto ce l\'ha messo una persona', () => {
  const l = serie();
  const vecchio = JSON.parse(JSON.stringify(l));
  delete vecchio.bloccate;
  assert.deepEqual(D.migra(vecchio).layout.bloccate, []);
  vecchio[FILA] = [l[FILA][3], ...l[FILA].filter((x) => x !== l[FILA][3])];
  assert.deepEqual(D.migra(vecchio).layout.bloccate, [l[FILA][3]]);
});

test('spento torna l\'ordine fisso, ma le bloccate restano dove sono', () => {
  const l = serie();
  const mossa = D.applicaPosa(l, { id: l[FILA][0], target: FILA, scambiaCon: l[FILA][3] });
  const usata = O.riordina(mossa, conConti({ [l[FILA][2]]: 50 }));
  assert.notDeepEqual(usata[FILA], mossa[FILA]);
  const fissa = O.diPartenza(usata);
  assert.equal(fissa[FILA][3], l[FILA][0], 'la bloccata non si muove');
  assert.deepEqual(fissa[FILA].slice(0, 3), l[FILA].slice(1, 4), 'le altre nell\'ordine di partenza');
});

test('conti rovinati o di un\'azione che non c\'è più: si ignorano senza rompere niente', () => {
  assert.deepEqual(O.statoDi({ conti: { 'testo:copy': 3.7, 'testo:nonEsiste': 9, 'x': 2, 'testo:search': -4, 'link:openTab': 'tanti' }, giorno: 'ieri' }),
    { conti: { 'testo:copy': 3 }, giorno: '' });
  assert.deepEqual(O.statoDi(null), { conti: {}, giorno: '' });
});

test('un conto troppo alto dimezza il suo menu, così un\'abitudine nuova non aspetta anni', () => {
  const s = O.conUso({ conti: { 'testo:copy': O.CONTO_MASSIMO, 'testo:search': 100, 'link:openTab': 100 } }, 'testo:copy');
  assert.equal(s.conti['testo:search'], 50);
  assert.equal(s.conti['link:openTab'], 100);
  assert.ok(s.conti['testo:copy'] <= O.CONTO_MASSIMO / 2 + 1);
});

const giorno = (g, ora = 10) => new Date(2026, 11, g, ora);

test('nel main: si ricalcola al primo uso di un giorno nuovo, mai due volte lo stesso giorno', async () => {
  const partenza = (await Layout.leggi())[FILA];
  assert.deepEqual(partenza, serie()[FILA], 'un utente nuovo vede l\'ordine di partenza');
  await Layout.usata('testo', 'testo:copy', { adesso: giorno(1) });
  for (let i = 0; i < 12; i++) await Layout.usata('testo', 'testo:readAloud', { adesso: giorno(1, 11) });
  assert.deepEqual((await Layout.leggi())[FILA], partenza, 'lo stesso giorno non si muove niente');
  annunci.length = 0;
  await Layout.usata('testo', 'testo:readAloud', { adesso: giorno(2) });
  assert.equal((await Layout.leggi())[FILA][0], 'testo:readAloud');
  assert.equal(annunci.length, 1);
  assert.equal(annunci[0].ordine, true, 'un menu aperto sa che vale dal prossimo');
  for (let i = 0; i < 40; i++) await Layout.usata('testo', 'testo:search', { adesso: giorno(2, 12) });
  assert.equal((await Layout.leggi())[FILA][0], 'testo:readAloud', 'nessun secondo ricalcolo nello stesso giorno');
});

test('nel main: l\'incognito non conta, e un ordine cambiato da sé non è un cambio del registro', async () => {
  const prima = JSON.stringify((await Disco.get(Layout.CHIAVE_USI))[Layout.CHIAVE_USI]);
  assert.equal(await Layout.usata('testo', 'testo:copy', { incognito: true }), false);
  assert.equal(JSON.stringify((await Disco.get(Layout.CHIAVE_USI))[Layout.CHIAVE_USI]), prima);
  await Registro.attesa();
  const cambi = (await Registro.lista()).filter((e) => JSON.stringify(e).includes('icona:testo'));
  assert.deepEqual(cambi, []);
});

test('nel main: azzerare rimette l\'ordine di partenza e si annulla', async () => {
  const usate = (await Layout.leggi())[FILA];
  const prima = await Layout.azzeraUsi();
  assert.ok(prima.conti['testo:readAloud'] >= 13);
  assert.deepEqual((await Layout.leggi())[FILA], serie()[FILA]);
  assert.deepEqual((await Disco.get(Layout.CHIAVE_USI))[Layout.CHIAVE_USI].conti, {});
  await Layout.azzeraUsi(prima);
  assert.equal((await Disco.get(Layout.CHIAVE_USI))[Layout.CHIAVE_USI].conti['testo:readAloud'], prima.conti['testo:readAloud']);
  assert.notDeepEqual((await Layout.leggi())[FILA], serie()[FILA]);
  assert.equal(usate[0], 'testo:readAloud');
});

test('nel main: spento l\'ordine è fisso e non si conta, riacceso torna quello dei conti', async () => {
  const S = globalThis.SN_STORAGE;
  const vera = S.getSettings;
  let acceso = false;
  S.getSettings = async () => ({ ...(await vera.call(S)), menuIcone: { ordineUso: acceso } });
  try {
    const conti = async () => (await Disco.get(Layout.CHIAVE_USI))[Layout.CHIAVE_USI].conti['testo:copy'] || 0;
    await Layout.seguiImpostazioni({ menuIcone: { ordineUso: false } });
    assert.deepEqual((await Layout.leggi())[FILA], serie()[FILA]);
    const c = await conti();
    await Layout.usata('testo', 'testo:copy', { adesso: giorno(9) });
    assert.equal(await conti(), c);
    acceso = true;
    await Layout.seguiImpostazioni({ menuIcone: { ordineUso: true } });
    assert.notDeepEqual((await Layout.leggi())[FILA], serie()[FILA]);
  } finally { S.getSettings = vera; }
});

test('nel main: blocca e sblocca dal menu dell\'icona', async () => {
  const l = await Layout.blocca('testo:copy', true);
  assert.ok(l.bloccate.includes('testo:copy'));
  assert.ok(!(await Layout.blocca('testo:copy', false)).bloccate.includes('testo:copy'));
  assert.equal(await Layout.blocca('back', true), null, 'un\'icona che sta solo nella barra non si blocca');
});
