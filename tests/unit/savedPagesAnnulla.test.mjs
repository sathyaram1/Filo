// #844 / #844.1 — «Rimuovi» in «Aperti per dopo» manda la voce fra le tolte di recente, nel file dei dati: l'«Annulla»
// e la vista delle tolte la rimettono dov'era, anche dopo un riavvio. Aprirla no; «per sempre» sì. Ogni scrittura
// lo annuncia alle pagine di Filo (#839.3). Le categorie di prima (#979, tolte) restano nei dati senza contare.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const annunci = [];
const avvisi = [];
let incognito = false;
const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return { BrowserWindow: { getAllWindows: () => [] } };
  if (request === './broadcast') {
    return { annunciaAlLato: (incognito, messaggio) => annunci.push({ incognito, messaggio }) };
  }
  if (request === '../shim/storage') return { inIncognito: () => incognito };
  if (request === './avvisoFinestra') return { avvisoNellaFinestra: (testo, o) => avvisi.push({ testo, ...o }) };
  return origLoad.call(this, request, parent, isMain);
};

const archivio = {};
globalThis.chrome = { storage: { local: {
  get: async (k) => ({ [k]: JSON.parse(JSON.stringify(archivio[k] ?? null)) ?? undefined }),
  set: async (o) => { Object.assign(archivio, JSON.parse(JSON.stringify(o))); },
} } };
require(join(ROOT, 'src', 'shared', 'constants.js'));
require(join(ROOT, 'src', 'shared', 'messages.js'));
const PERCORSO = join(ROOT, 'src', 'main', 'services', 'savedPages.js');
require(PERCORSO);
const { STORAGE_KEYS, SAVED_PAGES_TOLTE_LIMIT, SAVED_PAGES_TOLTE_MINIATURE } = globalThis.SN_CONST;
const MSG = globalThis.SN_MSG.MSG;
const SP = () => globalThis.SN_SAVED_PAGES;

const registro = new Map();
require(join(ROOT, 'src', 'main', 'services', 'handlers', 'pages.js'))((t, fn) => registro.set(t, fn), { MSG });
const DA_FILO = 'filo://home/home.html';
const chiedi = (type, msg = {}) => registro.get(type)({ type, ...msg }, { tab: { id: 1, url: DA_FILO }, url: DA_FILO }, DA_FILO);

function semina() {
  // Le categorie scritte prima di #979 restano nei dati: si ignorano senza rompere niente.
  archivio.categories = [{ id: 'c1', name: 'Video da guardare' }];
  archivio[STORAGE_KEYS.SAVED_PAGES] = ['a', 'b', 'c', 'd'].map((x, i) => ({
    id: x, url: `https://sito.example/${x}`, title: `Pagina ${x}`, thumbnail: `data:image/jpeg;base64,${x}`,
    savedAt: new Date(Date.parse('2026-09-01T10:00:00Z') - i * 3600e3).toISOString(),
    ...(x === 'b' ? { categoryId: 'c1', category: 'Video da guardare' } : {}),
  }));
  archivio[STORAGE_KEYS.SAVED_PAGES_TOLTE] = [];
  annunci.length = 0;
  avvisi.length = 0;
}
const ids = async () => (await SP().list()).map((p) => p.id);
const idsTolte = async () => (await SP().listaTolte()).map((p) => p.id);

// Un riavvio: il modulo riparte da zero, e quello che sa sta solo nel file dei dati.
function riavvia() {
  delete require.cache[require.resolve(PERCORSO)];
  require(PERCORSO);
}

test('«Annulla» rimette la voce dov\'era, con data e miniatura', async () => {
  semina();
  const prima = (await SP().list()).find((p) => p.id === 'b');
  await chiedi(MSG.REMOVE_SAVED_PAGE, { id: 'b' });
  assert.deepEqual(await ids(), ['a', 'c', 'd']);
  assert.deepEqual(await idsTolte(), ['b']);
  const r = await chiedi(MSG.RESTORE_SAVED_PAGE, { id: 'b' });
  assert.equal(r.ok, true);
  assert.deepEqual(r.pages.map((p) => p.id), ['a', 'b', 'c', 'd']);
  assert.deepEqual((await SP().list()).find((p) => p.id === 'b'), prima);
  assert.deepEqual(await idsTolte(), []);
});

test('una pagina tolta si ritrova fra le tolte dopo un riavvio, e da lì si rimette in lista', async () => {
  semina();
  await chiedi(MSG.REMOVE_SAVED_PAGE, { id: 'c' });
  riavvia();
  const tolte = (await chiedi(MSG.GET_PAGINE_TOLTE)).tolte;
  assert.equal(tolte.length, 1);
  assert.equal(tolte[0].title, 'Pagina c');
  assert.ok(Date.parse(tolte[0].toltaAt) > 0, 'la tolta porta quando è uscita');
  const r = await chiedi(MSG.RESTORE_SAVED_PAGE, { id: 'c' });
  assert.equal(r.ok, true);
  assert.deepEqual(await ids(), ['a', 'b', 'c', 'd']);
  assert.ok(!('toltaAt' in (await SP().list()).find((p) => p.id === 'c')), 'rimessa in lista non porta i segni delle tolte');
});

test('due rimozioni annullate a rovescio tornano nel loro ordine', async () => {
  semina();
  await chiedi(MSG.REMOVE_SAVED_PAGE, { id: 'a' });
  await chiedi(MSG.REMOVE_SAVED_PAGE, { id: 'b' });
  assert.deepEqual(await idsTolte(), ['b', 'a'], 'la più recente in cima');
  await chiedi(MSG.RESTORE_SAVED_PAGE, { id: 'a' });
  await chiedi(MSG.RESTORE_SAVED_PAGE, { id: 'b' });
  assert.deepEqual(await ids(), ['a', 'b', 'c', 'd']);
});

test('un secondo «Annulla» non fa doppioni e dice che è già in lista; la pagina risalvata nel frattempo esce dalle tolte e resta una', async () => {
  semina();
  await chiedi(MSG.REMOVE_SAVED_PAGE, { id: 'c' });
  await chiedi(MSG.RESTORE_SAVED_PAGE, { id: 'c' });
  // L'«Annulla» rimasto indietro (in chat, nell'altra finestra) trova la pagina già rimessa: è riuscito, non un errore.
  const diNuovo = await chiedi(MSG.RESTORE_SAVED_PAGE, { id: 'c' });
  assert.equal(diNuovo.ok, true);
  assert.equal(diNuovo.gia, true);
  assert.deepEqual(await ids(), ['a', 'b', 'c', 'd']);
  // Una pagina che non c'è né in lista né fra le tolte non si rimette.
  assert.equal((await chiedi(MSG.RESTORE_SAVED_PAGE, { id: 'zz' })).ok, false);

  await chiedi(MSG.REMOVE_SAVED_PAGE, { id: 'd' });
  await SP().save({ url: 'https://sito.example/d', title: 'Risalvata' });
  const r = await chiedi(MSG.RESTORE_SAVED_PAGE, { id: 'd' });
  assert.equal(r.ok, true);
  assert.equal(r.gia, true);
  const lista = await SP().list();
  assert.equal(lista.filter((p) => p.url === 'https://sito.example/d').length, 1);
  assert.deepEqual(await idsTolte(), []);
});

// #1282.1 — la prima pagina di un giornale salvata e tolta ogni giorno non riempie le tolte di doppioni.
test('salvata, tolta, risalvata e ritolta: fra le tolte compare una volta, e mentre è in lista non c\'è', async () => {
  semina();
  const url = 'https://giornale.example/';
  const prima = await SP().save({ url, title: 'Prima pagina' });
  await chiedi(MSG.REMOVE_SAVED_PAGE, { id: prima.id });
  const risalvata = await SP().save({ url, title: 'Prima pagina' });
  assert.equal(risalvata.id, prima.id, 'riprende il suo id: l\'«Annulla» rimasto in chat la trova in lista');
  assert.ok(!(await SP().listaTolte()).some((p) => p.url === url), 'in lista non sta anche fra le tolte');
  assert.ok(!archivio[STORAGE_KEYS.SAVED_PAGES_TOLTE].some((p) => p.url === url), 'e nemmeno nel file');
  await chiedi(MSG.REMOVE_SAVED_PAGE, { id: risalvata.id });
  const tolte = (await SP().listaTolte()).filter((p) => p.url === url);
  assert.equal(tolte.length, 1);
  const r = await chiedi(MSG.RESTORE_SAVED_PAGE, { id: tolte[0].id });
  assert.equal(r.ok, true);
  assert.equal(r.gia, undefined, '«Rimetti in lista» la rimette davvero, non dice che era già lì');
  assert.equal((await SP().list()).filter((p) => p.url === url).length, 1);
});

test('i doppioni scritti prima nelle tolte si vedono una volta sola, e la pagina già in lista non si vede', async () => {
  semina();
  archivio[STORAGE_KEYS.SAVED_PAGES_TOLTE] = [
    { id: 'n2', url: 'https://giornale.example/', title: 'Giornale di oggi', toltaAt: '2026-09-03T10:00:00Z' },
    { id: 'n1', url: 'https://giornale.example/', title: 'Giornale di ieri', toltaAt: '2026-09-02T10:00:00Z' },
    { id: 'a-vecchia', url: 'https://sito.example/a', title: 'Pagina a', toltaAt: '2026-09-01T10:00:00Z' },
  ];
  assert.deepEqual(await idsTolte(), ['n2']);
  // Alla scrittura dopo il file si pulisce.
  await chiedi(MSG.REMOVE_SAVED_PAGE, { id: 'b' });
  assert.deepEqual(archivio[STORAGE_KEYS.SAVED_PAGES_TOLTE].map((p) => p.id), ['b', 'n2']);
});

// L'«Annulla» in chat su una pagina che non si può più rimettere: lo dice, invece di far riprovare.
test('tolta per sempre o uscita dal tetto, rimetterla risponde che non c\'è più; risalvata con un altro id, che è già in lista', async () => {
  semina();
  await chiedi(MSG.REMOVE_SAVED_PAGE, { id: 'b' });
  await chiedi(MSG.DIMENTICA_PAGINA_TOLTA, { id: 'b' });
  const r = await chiedi(MSG.RESTORE_SAVED_PAGE, { id: 'b', url: 'https://sito.example/b' });
  assert.equal(r.ok, false);
  assert.equal(r.sparita, true);
  assert.equal((await chiedi(MSG.RESTORE_SAVED_PAGE, { id: 'b' })).sparita, true, 'riprovare dà lo stesso');

  await SP().save({ url: 'https://sito.example/b', title: 'Pagina b' });
  const dopo = await chiedi(MSG.RESTORE_SAVED_PAGE, { id: 'b', url: 'https://sito.example/b' });
  assert.equal(dopo.ok, true);
  assert.equal(dopo.gia, true);

  await chiedi(MSG.REMOVE_SAVED_PAGE, { id: 'c' });
  archivio[STORAGE_KEYS.SAVED_PAGES_TOLTE] = Array.from({ length: SAVED_PAGES_TOLTE_LIMIT }, (_, i) => ({
    id: `t${i}`, url: `https://altra.example/${i}`, title: `Altra ${i}`,
  }));
  const fuori = await chiedi(MSG.RESTORE_SAVED_PAGE, { id: 'c', url: 'https://sito.example/c' });
  assert.equal(fuori.ok, false);
  assert.equal(fuori.sparita, true);
});

// #1282.2 — tolta per sempre (o uscita dal tetto), risalvata e ritolta: è fra le tolte con un id nuovo, e l'«Annulla»
// rimasto in chat col vecchio id la rimette lo stesso.
test('tolta per sempre, risalvata e ritolta: l\'«Annulla» col vecchio id la riconosce dall\'indirizzo e la rimette', async () => {
  semina();
  const url = 'https://sito.example/b';
  await chiedi(MSG.REMOVE_SAVED_PAGE, { id: 'b' });
  await chiedi(MSG.DIMENTICA_PAGINA_TOLTA, { id: 'b' });
  const nuova = await SP().save({ url, title: 'Pagina b' });
  assert.notEqual(nuova.id, 'b');
  await chiedi(MSG.REMOVE_SAVED_PAGE, { id: nuova.id });
  assert.deepEqual((await SP().listaTolte()).map((p) => p.url), [url]);

  const r = await chiedi(MSG.RESTORE_SAVED_PAGE, { id: 'b', url });
  assert.equal(r.ok, true);
  assert.equal(r.gia, undefined, 'la rimette davvero');
  assert.equal(r.sparita, undefined);
  assert.deepEqual((await SP().list()).filter((p) => p.url === url).map((p) => p.id), [nuova.id]);
  assert.deepEqual(await idsTolte(), [], 'e lascia le tolte');
  assert.equal((await chiedi(MSG.RESTORE_SAVED_PAGE, { id: 'b', url })).gia, true, 'il secondo clic dice che è già in lista');

  // Uscita dalle tolte oltre il tetto prima di essere risalvata e ritolta.
  await chiedi(MSG.REMOVE_SAVED_PAGE, { id: 'c' });
  archivio[STORAGE_KEYS.SAVED_PAGES_TOLTE] = Array.from({ length: SAVED_PAGES_TOLTE_LIMIT }, (_, i) => ({
    id: `t${i}`, url: `https://altra.example/${i}`, title: `Altra ${i}`,
  }));
  const ancora = await SP().save({ url: 'https://sito.example/c', title: 'Pagina c' });
  await chiedi(MSG.REMOVE_SAVED_PAGE, { id: ancora.id });
  const fuori = await chiedi(MSG.RESTORE_SAVED_PAGE, { id: 'c', url: 'https://sito.example/c' });
  assert.equal(fuori.ok, true);
  assert.equal(fuori.gia, undefined);
  assert.ok((await SP().list()).some((p) => p.url === 'https://sito.example/c'));
  // Senza indirizzo resta come prima: un id che non c'è più non si indovina.
  await chiedi(MSG.REMOVE_SAVED_PAGE, { id: ancora.id });
  assert.equal((await chiedi(MSG.RESTORE_SAVED_PAGE, { id: 'c' })).sparita, true);
});

test('aprirla la toglie dalla lista ma non la mette fra le tolte; «per sempre» la toglie anche da lì', async () => {
  semina();
  await chiedi(MSG.CONSUME_SAVED_PAGE, { id: 'a' });
  assert.deepEqual(await ids(), ['b', 'c', 'd']);
  assert.deepEqual(await idsTolte(), []);
  await chiedi(MSG.REMOVE_SAVED_PAGE, { id: 'b' });
  const r = await chiedi(MSG.DIMENTICA_PAGINA_TOLTA, { id: 'b' });
  assert.equal(r.ok, true);
  assert.deepEqual(await idsTolte(), []);
  assert.equal((await chiedi(MSG.RESTORE_SAVED_PAGE, { id: 'b' })).ok, false);
});

test('una pagina con la categoria di prima si toglie e si rimette senza perdere niente', async () => {
  semina();
  await chiedi(MSG.REMOVE_SAVED_PAGE, { id: 'b' });
  const r = await chiedi(MSG.RESTORE_SAVED_PAGE, { id: 'b' });
  assert.equal(r.ok, true);
  assert.equal((await SP().list()).find((p) => p.id === 'b').title, 'Pagina b');
  const nuova = await SP().save({ url: 'https://altro.example/', title: 'Nuova' });
  assert.ok(!('category' in nuova) && !('categoryId' in nuova), 'una voce nuova non porta categorie');
});

test('le tolte hanno un tetto largo: chi esce lo si dice, e la miniatura resta alle più recenti', async () => {
  semina();
  const molte = Array.from({ length: SAVED_PAGES_TOLTE_LIMIT }, (_, i) => ({
    id: `t${i}`, url: `https://vecchia.example/${i}`, title: `Vecchia ${i}`, thumbnail: 'data:image/jpeg;base64,eA==',
    toltaAt: new Date(Date.parse('2026-08-01T10:00:00Z') - i * 60e3).toISOString(),
  }));
  archivio[STORAGE_KEYS.SAVED_PAGES_TOLTE] = molte;
  await chiedi(MSG.REMOVE_SAVED_PAGE, { id: 'a' });
  const tolte = await SP().listaTolte();
  assert.equal(tolte.length, SAVED_PAGES_TOLTE_LIMIT);
  assert.equal(tolte[0].id, 'a');
  assert.ok(!tolte.some((p) => p.id === `t${SAVED_PAGES_TOLTE_LIMIT - 1}`), 'esce la più vecchia');
  assert.equal(avvisi.length, 1);
  assert.match(avvisi[0].testo, new RegExp(`al massimo ${SAVED_PAGES_TOLTE_LIMIT}.*Vecchia ${SAVED_PAGES_TOLTE_LIMIT - 1}`));
  assert.ok(tolte.slice(0, SAVED_PAGES_TOLTE_MINIATURE).every((p) => p.thumbnail));
  assert.ok(tolte.slice(SAVED_PAGES_TOLTE_MINIATURE).every((p) => !p.thumbnail));
});

test('ogni cambio dell\'elenco si annuncia alle pagine di Filo, l\'incognito solo alle sue finestre', async () => {
  semina();
  await SP().save({ url: 'https://nuova.example/', title: 'Nuova' });
  await chiedi(MSG.REMOVE_SAVED_PAGE, { id: 'a' });
  await chiedi(MSG.RESTORE_SAVED_PAGE, { id: 'a' });
  await chiedi(MSG.CONSUME_SAVED_PAGE, { id: 'b' });
  assert.equal(annunci.length, 4);
  for (const a of annunci) assert.deepEqual(a, { incognito: false, messaggio: { type: MSG.PAGINE_SALVATE_CAMBIATE } });
  incognito = true;
  try {
    await SP().save({ url: 'https://privata.example/', title: 'Privata' });
  } finally { incognito = false; }
  // Quali finestre stanno dal lato dell'incognito lo decide il punto comune: tests/unit/annunciaAlLato.test.mjs.
  assert.deepEqual(annunci[annunci.length - 1], { incognito: true, messaggio: { type: MSG.PAGINE_SALVATE_CAMBIATE } });
});
