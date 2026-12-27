// #1273 — le icone di pagine salvate e schede archiviate sono una copia che Filo tiene in una cartella sua: nessuna
// richiesta per mostrarle, una sola per le voci di prima, mai fuori dal proxy, niente su disco in incognito, e il file se
// ne va con la voce. Electron è finto, il disco è vero.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';
import { existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { passiFinti } from '../helpers/passiFinti.mjs';

const require = createRequire(import.meta.url);
const userData = cartellaTemporanea('filo-icone-');
process.env.FILO_USER_DATA = userData;
// La sessione predefinita finta: risponde con la foto del profilo e annota chi chiede cosa.
const chiesteAGoogle = [];
const sessionePredefinita = {
  fetch: async (url, init) => {
    chiesteAGoogle.push({ url, credentials: init && init.credentials });
    return new Response(FOTO, { status: 200, headers: { 'content-type': 'image/png' } });
  },
};
const caricaOriginale = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') {
    return { app: { getPath: () => userData }, safeStorage: { isEncryptionAvailable: () => false }, session: { defaultSession: sessionePredefinita } };
  }
  return caricaOriginale.call(this, request, parent, isMain);
};

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'constants.js'));
require(join(ROOT, 'src', 'shared', 'messages.js'));
const Disco = require(join(ROOT, 'src', 'main', 'shim', 'storage.js'));
require(join(ROOT, 'src', 'main', 'shim', 'chrome-api.js'));
require(join(ROOT, 'src', 'main', 'services', 'savedPages.js'));
require(join(ROOT, 'src', 'main', 'services', 'archivedTabs.js'));
const Copie = require(join(ROOT, 'src', 'main', 'services', 'copieIcone.js'));
const IconeVecchie = require(join(ROOT, 'src', 'main', 'services', 'iconeVecchie.js'));
const IconaScheda = require(join(ROOT, 'src', 'main', 'services', 'iconaScheda.js'));
passiFinti();
// La home dei siti finti non dichiara icone, salvo dove la prova dice altro; il ritorno della rete lo annuncia la prova.
const creaFinta = (opz) => IconeVecchie.crea({ dichiarate: async () => ({ candidati: [] }), quandoRete: () => () => {}, ...opz });
const S = globalThis.SN_SAVED_PAGES;
const A = globalThis.SN_ARCHIVED_TABS;
const { MSG } = globalThis.SN_MSG;
const { STORAGE_KEYS } = globalThis.SN_CONST;

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGM4YaMBAAL8AS3/gzpXAAAAAElFTkSuQmCC', 'base64');
const PNG2 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGPQCDgBAAHkAUEYgvCnAAAAAElFTkSuQmCC', 'base64');
const FOTO = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');
const dato = (b) => `data:image/png;base64,${b.toString('base64')}`;
const cartella = join(userData, 'icone');
const fileDi = (rif) => join(cartella, Copie.nomeDa(rif));
const icone = () => (existsSync(cartella) ? readdirSync(cartella).filter((n) => /\.png$/.test(n)).sort() : []);
const aspetta = async (cond, ms = 4000) => {
  const fine = Date.now() + ms;
  while (!cond()) { if (Date.now() > fine) return false; await new Promise((r) => setTimeout(r, 50)); }
  return true;
};

const registro = new Map();
require(join(ROOT, 'src', 'main', 'services', 'handlers', 'pages.js'))((t, fn) => registro.set(t, fn), { MSG, maybeCategorizeAsync: async () => {} });
const daScheda = (tab) => ({ tab: { id: tab.id, url: tab.url }, url: tab.url, win: { _filoTabs: { tabs: [tab] } } });

test('la copia è un file nella cartella dati con un nome che un sito non indovina; un indirizzo o un non-immagine non diventano niente', async () => {
  const rif = await Copie.conserva(dato(PNG));
  assert.match(rif, /^filo:\/\/icone\/[0-9a-f]{40}\.png$/);
  assert.deepEqual(readFileSync(fileDi(rif)), PNG);
  assert.equal(await Copie.conserva(dato(PNG)), rif, 'gli stessi byte, la stessa copia');
  assert.ok(!rif.includes(createHash('sha256').update(PNG).digest('hex').slice(0, 40)), 'il nome non è l’impronta dei byte');
  assert.equal(await Copie.conserva('https://cdn.esempio.it/logo.png'), '');
  assert.equal(await Copie.conserva('data:text/html;base64,PGgxPmNpYW88L2gxPg=='), '');
  assert.equal(await Copie.comeDato(rif), dato(PNG));
});

test('le pagine di Filo la leggono da filo://icone/, e niente altro esce da quella porta', async () => {
  const rif = await Copie.conserva(dato(PNG));
  const r = await Copie.risposta(Copie.nomeDa(rif));
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'image/png');
  assert.match(r.headers.get('content-security-policy'), /sandbox/);
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), PNG);
  for (const via of ['chiave', '../storage.json', `${Copie.nomeDa(rif)}/x`, '']) assert.equal((await Copie.risposta(via)).status, 404, via);
});

test('in incognito niente su disco: la voce tiene i byte in memoria', async () => {
  const prima = icone();
  const r = await Disco.runIncognito(() => Copie.conserva(dato(PNG2)));
  assert.equal(r, dato(PNG2));
  const voce = await Disco.runIncognito(() => S.save({ url: 'https://privata.test/', title: 'Privata', favicon: dato(PNG2) }));
  assert.equal(voce.favicon, dato(PNG2));
  assert.deepEqual(icone(), prima);
});

test('salva per dopo: l’icona è quella che la scheda ha scaricato, mai l’indirizzo che manda la pagina', async () => {
  const tab = { id: 7, url: 'https://negozio.test/p', favicon: dato(PNG), _origineIcona: 'https://negozio.test' };
  const r = await registro.get(MSG.SAVE_PAGE)({ type: MSG.SAVE_PAGE, page: { url: tab.url, title: 'Negozio', favicon: 'https://img.piattaforma.test/negozio.png' } },
    daScheda(tab), tab.url);
  assert.equal(r.ok, true);
  const voce = (await S.list()).find((p) => p.url === tab.url);
  assert.match(voce.favicon, /^filo:\/\/icone\//);
  assert.equal(voce.faviconDaChiedere, undefined);
  await Disco.whenSettled();
  const suDisco = readFileSync(join(userData, 'storage.json'), 'utf8');
  assert.ok(!suDisco.includes(PNG.toString('base64')) && !suDisco.includes('img.piattaforma.test'), 'storage.json non tiene né i byte né l’indirizzo');
  // L'icona di un'altra pagina, rimasta sulla scheda mentre arriva quella nuova, non si prende.
  const altra = { id: 8, url: 'https://altro.test/', favicon: dato(PNG), _origineIcona: 'https://negozio.test' };
  await registro.get(MSG.SAVE_PAGE)({ type: MSG.SAVE_PAGE, page: { url: altra.url, title: 'Altro' } }, daScheda(altra), altra.url);
  assert.equal((await S.list()).find((p) => p.url === altra.url).favicon, '');
});

// #844.1 — una voce tolta resta fra le tolte di recente con la sua icona: il file se ne va solo quando nessuna delle
// due liste la nomina più (aperta, o tolta per sempre).
test('togliere la voce tiene il file per le tolte e «Annulla» la rimette con la stessa icona; per sempre, o aperta, il file va', async () => {
  // Un'icona che nessun'altra voce usa.
  const solo = await registro.get(MSG.SAVE_PAGE)({ type: MSG.SAVE_PAGE, page: { url: 'https://unico.test/', title: 'Unico' } },
    daScheda({ id: 9, url: 'https://unico.test/', favicon: dato(PNG2), _origineIcona: 'https://unico.test' }), 'https://unico.test/');
  const rif = (await S.list()).find((p) => p.url === 'https://unico.test/').favicon;
  assert.ok(existsSync(fileDi(rif)));
  await S.remove((await S.list()).find((p) => p.url === 'https://unico.test/').id);
  await new Promise((r) => setTimeout(r, Copie.GRAZIA_MS + 300));
  assert.ok(existsSync(fileDi(rif)), 'la tolta ha perso la sua icona');
  const { entry } = await S.rimetti(solo.entry.id);
  assert.equal(entry.favicon, rif);
  assert.ok(existsSync(fileDi(rif)));

  const PNG3 = Buffer.concat([PNG2, Buffer.from('3')]);
  for (const via of ['dimentica', 'consume']) {
    const url = `https://${via}.test/`;
    const r = await registro.get(MSG.SAVE_PAGE)({ type: MSG.SAVE_PAGE, page: { url, title: via } },
      daScheda({ id: 10, url, favicon: dato(PNG3), _origineIcona: `https://${via}.test` }), url);
    const suo = (await S.list()).find((p) => p.id === r.entry.id).favicon;
    assert.match(suo, /^filo:\/\/icone\//);
    assert.ok(existsSync(fileDi(suo)));
    if (via === 'dimentica') { await S.remove(r.entry.id); await S.dimentica(r.entry.id); } else await S.consume(r.entry.id);
    assert.ok(await aspetta(() => !existsSync(fileDi(suo))), `${via}: il file dell’icona resta`);
  }
});

test('chiudere una scheda archivia la sua copia; cancellarla dall’archivio toglie il file, se nessuno lo usa', async () => {
  const t = await A.archive({ url: 'https://blog.test/articolo', title: 'Articolo', favicon: dato(PNG2), proxy: { country: 'us' } });
  assert.match(t.favicon, /^filo:\/\/icone\//);
  const salvata = (await S.list()).find((p) => p.url === 'https://unico.test/');
  assert.equal(salvata.favicon, t.favicon, 'stessi byte, stessa copia');
  await A.remove(t.id);
  await new Promise((r) => setTimeout(r, Copie.GRAZIA_MS + 300));
  assert.ok(existsSync(fileDi(t.favicon)), 'la pagina salvata usa ancora quell’icona');
  await S.consume(salvata.id);
  assert.ok(await aspetta(() => !existsSync(fileDi(t.favicon))));
});

test('le voci di prima: l’indirizzo dichiarato non arriva a nessuna pagina, si chiede una volta senza cookie e poi resta; dal proxy mai', async () => {
  const salvate = (await S.list()).filter((p) => !/^https:\/\/(negozio|altro|privata)\.test/.test(p.url));
  await chrome.storage.local.set({ [STORAGE_KEYS.SAVED_PAGES]: [...salvate,
    { id: 'v1', url: 'https://vecchio.test/a', title: 'Vecchio', favicon: 'https://img.piattaforma.test/v.png', savedAt: '2026-01-01T00:00:00Z' },
    { id: 'v2', url: 'https://vecchio.test/b', title: 'Vecchio 2', favicon: 'https://img.piattaforma.test/v.png', savedAt: '2026-01-01T00:00:00Z' },
    { id: 'v3', url: 'https://datata.test/', title: 'Col dato', favicon: dato(PNG), savedAt: '2026-01-01T00:00:00Z' },
  ] });
  await A.importa([
    { id: 'a1', url: 'https://archiviato.test/', title: 'Archiviato', favicon: 'https://archiviato.test/i.png', closedAt: '2026-01-02T00:00:00Z' },
    { id: 'a2', url: 'https://dal-proxy.test/', title: 'Dal proxy', favicon: 'https://dal-proxy.test/i.png', proxy: { country: 'us' }, closedAt: '2026-01-02T00:00:00Z' },
  ]);
  const v1 = (await S.list()).find((p) => p.id === 'v1');
  assert.equal(v1.favicon, '', 'una pagina non vede l’indirizzo di prima');
  assert.equal(v1.faviconDaChiedere, 'https://img.piattaforma.test/v.png');
  const a2 = (await A.list()).find((t) => t.id === 'a2');
  assert.equal(a2.favicon, '');
  assert.equal(a2.faviconDaChiedere, undefined, 'una scheda passata da un proxy non si chiede da fuori');

  const chieste = [];
  const R = creaFinta({
    iconaPer: async (ses, lista, opz) => { chieste.push({ lista, opz }); return lista[0].includes('archiviato') ? { url: lista[0], dato: dato(PNG2) } : { url: '', dato: '' }; },
    sessione: () => ({}),
    inLinea: () => true,
  });
  await R.completa();
  assert.deepEqual(chieste.map((c) => c.lista[0]).sort(), ['https://archiviato.test/i.png', 'https://img.piattaforma.test/v.png'], 'un indirizzo, una richiesta');
  assert.ok(chieste.every((c) => c.opz.cookie === false));
  const dopo = await S.list();
  assert.equal(dopo.find((p) => p.id === 'v1').favicon, '');
  assert.equal(dopo.find((p) => p.id === 'v1').faviconDaChiedere, undefined, 'tentata una volta: non si richiede');
  assert.equal(dopo.find((p) => p.id === 'v1').iconaAssente, IconeVecchie.ASSENTE);
  assert.match(dopo.find((p) => p.id === 'v3').favicon, /^filo:\/\/icone\//, 'il data: rimasto in storage.json diventa una copia');
  assert.match((await A.list()).find((t) => t.id === 'a1').favicon, /^filo:\/\/icone\//);
  chieste.length = 0;
  await R.completa();
  assert.deepEqual(chieste, [], 'al giro dopo nessuna richiesta');
});

test('senza rete il tentativo non conta; un link salvato si chiede una volta, da una scheda col proxy mai', async () => {
  const chieste = [];
  const finta = (inLinea) => creaFinta({ iconaPer: async (s, l) => { chieste.push(l[0]); return { url: l[0], dato: dato(PNG) }; }, sessione: () => ({}), inLinea: () => inLinea });
  await registro.get(MSG.SAVE_LINK)({ type: MSG.SAVE_LINK, url: 'https://link.test/x', title: 'Link' }, daScheda({ id: 3, url: 'https://da.test/' }), 'https://da.test/');
  await registro.get(MSG.SAVE_LINK)({ type: MSG.SAVE_LINK, url: 'https://link-proxy.test/x', title: 'Link proxy' }, daScheda({ id: 4, url: 'https://da.test/', proxy: { country: 'us', tier: 'datacenter' } }), 'https://da.test/');
  await finta(false).completa();
  assert.deepEqual(chieste, []);
  const link = (await S.list()).find((p) => p.url === 'https://link.test/x');
  assert.equal(IconeVecchie.daChiedere(link), 'https://link.test/favicon.ico');
  const dalProxy = (await S.list()).find((p) => p.url === 'https://link-proxy.test/x');
  assert.deepEqual(dalProxy.proxy, { country: 'us', tier: 'datacenter' });
  assert.equal(IconeVecchie.daChiedere(dalProxy), '');
  await finta(true).completa();
  assert.ok(chieste.includes('https://link.test/favicon.ico'));
  assert.ok(!chieste.some((u) => u.includes('link-proxy.test')), 'una voce nata da una scheda col proxy non si chiede fuori');
  assert.match((await S.list()).find((p) => p.url === 'https://link.test/x').favicon, /^filo:\/\/icone\//);
});

test('un sito con la regola del paese: né il link salvato da una scheda normale né le sue voci di prima si chiedono fuori dal proxy', async () => {
  require(join(ROOT, 'src', 'shared', 'filoMemory.js'));
  const FM = globalThis.SN_FILO_MEMORY;
  await FM.setProxyRule('regola.test', { country: 'us' });
  try {
    await registro.get(MSG.SAVE_LINK)({ type: MSG.SAVE_LINK, url: 'https://www.regola.test/link', title: 'Link' }, daScheda({ id: 5, url: 'https://da.test/' }), 'https://da.test/');
    await chrome.storage.local.set({ [STORAGE_KEYS.SAVED_PAGES]: [...await S.list(),
      { id: 'r1', url: 'https://regola.test/vecchia', title: 'Di prima', favicon: 'https://img.piattaforma.test/r.png', savedAt: '2026-01-01T00:00:00Z' },
    ] });
    await A.importa([{ id: 'r2', url: 'https://video.regola.test/', title: 'Archiviata', favicon: 'https://video.regola.test/i.png', closedAt: '2026-01-02T00:00:00Z' }]);
    const chieste = [];
    const iconaPer = async (s, l) => { chieste.push(l[0]); return { url: l[0], dato: dato(PNG2) }; };
    const R = creaFinta({ iconaPer, sessione: () => ({}), inLinea: () => true });
    await R.completa();
    assert.ok(!chieste.some((u) => /regola\.test|piattaforma\.test/.test(u)), `chieste fuori dal proxy: ${chieste.join(', ')}`);
    const r1 = (await S.list()).find((p) => p.id === 'r1');
    assert.equal(r1.faviconDaChiedere, 'https://img.piattaforma.test/r.png', 'la voce resta da completare, se la regola cade');
    assert.equal(r1.iconaAssente, undefined);

    // Senza poter leggere le regole non si sa chi esce solo dal proxy: niente rete.
    await FM.removeProxyRule('regola.test');
    const cieca = creaFinta({ iconaPer, sessione: () => ({}), inLinea: () => true, regole: async () => { throw new Error('storage'); } });
    await cieca.completa();
    assert.ok(!chieste.some((u) => /regola\.test|piattaforma\.test/.test(u)));

    // Tolta la regola, le voci si completano come le altre.
    await R.completa();
    assert.ok(chieste.includes('https://img.piattaforma.test/r.png'));
    assert.ok(chieste.includes('https://www.regola.test/favicon.ico'));
    assert.ok(chieste.includes('https://video.regola.test/i.png'));
    assert.match((await S.list()).find((p) => p.id === 'r1').favicon, /^filo:\/\/icone\//);
  } finally {
    await FM.removeProxyRule('regola.test');
  }
});

test('la foto del profilo Google è una copia: scaricata una volta per account, senza cookie, e alle pagine arriva solo lei', async () => {
  const auth = require(join(ROOT, 'src', 'main', 'auth', 'google-auth.js'));
  const store = require(join(ROOT, 'src', 'main', 'auth', 'token-store.js'));
  const FOTO_GOOGLE = 'https://lh3.googleusercontent.com/a/foto-di-prova=s96-c';
  // Una sessione salvata prima del #1273: solo l'indirizzo della foto.
  store.save({ refreshToken: 'rt', email: 'chi@esempio.it', name: 'Chi', picture: FOTO_GOOGLE });
  const avvisi = [];
  auth.suFoto((p) => avvisi.push(p));
  auth.restore();
  assert.equal(auth.getProfile().picture, '', 'finché la copia non c’è, alle pagine non arriva l’indirizzo di Google');
  await auth.aggiornaFoto();
  const copia = auth.getProfile().picture;
  assert.match(copia, /^filo:\/\/icone\/[0-9a-f]{40}\.png$/);
  assert.deepEqual(readFileSync(fileDi(copia)), FOTO);
  assert.deepEqual(chiesteAGoogle, [{ url: FOTO_GOOGLE, credentials: 'omit' }]);
  assert.equal(avvisi.length, 1, 'la barra e la home sanno che la foto è arrivata');
  // Al riavvio la copia c'è già: nessuna richiesta.
  auth.restore();
  await auth.aggiornaFoto();
  assert.equal(auth.getProfile().picture, copia);
  assert.equal(chiesteAGoogle.length, 1);
  // L'uscita porta via anche la foto.
  auth.signOut();
  assert.ok(await aspetta(() => !existsSync(fileDi(copia))), 'la foto resta dopo l’uscita');
});

test('all’avvio i file che nessuna voce nomina se ne vanno', async () => {
  mkdirSync(cartella, { recursive: true });
  const orfano = join(cartella, `${'a'.repeat(40)}.png`);
  writeFileSync(orfano, PNG);
  const usata = (await S.list()).find((p) => Copie.eCopia(p.favicon)).favicon;
  await Copie.pulisci();
  assert.ok(!existsSync(orfano));
  assert.ok(existsSync(fileDi(usata)));
  assert.ok(existsSync(join(cartella, 'chiave')), 'la chiave dei nomi resta');
});

test('una copia che non si scrive lascia la voce col globo: la scheda chiusa si archivia e la pagina si salva lo stesso; una cartella sparita si rifà', async () => {
  const gif = (n) => `data:image/gif;base64,${Buffer.from(`GIF89a${String.fromCharCode(n)}`, 'latin1').toString('base64')}`;
  const daParte = `${cartella}.da-parte`;
  // Al posto della cartella un file: ogni scrittura fallisce, come col disco pieno o un file bloccato.
  renameSync(cartella, daParte);
  writeFileSync(cartella, 'non una cartella');
  try {
    assert.equal(await Copie.conserva(gif(1)), '');
    const t = await A.archive({ url: 'https://chiusa.test/', title: 'Chiusa', favicon: gif(2), proxy: { country: 'us' } });
    assert.ok(t && t.id, 'la scheda chiusa non è entrata nell’archivio');
    assert.equal(t.favicon, '');
    const tab = { id: 21, url: 'https://salvata.test/', favicon: gif(3), _origineIcona: 'https://salvata.test', proxy: { country: 'us' } };
    const r = await registro.get(MSG.SAVE_PAGE)({ type: MSG.SAVE_PAGE, page: { url: tab.url, title: 'Salvata' } }, daScheda(tab), tab.url);
    assert.equal(r.ok, true);
    assert.equal((await S.list()).find((p) => p.url === tab.url).favicon, '');
  } finally {
    rmSync(cartella, { force: true });
    renameSync(daParte, cartella);
  }
  assert.ok(togliCartella(cartella));
  const rif = await Copie.conserva(gif(4));
  assert.match(rif, /^filo:\/\/icone\//);
  assert.ok(existsSync(fileDi(rif)), 'la cartella sparita non si è rifatta');
});

// #1273.2: solo «il sito risponde che non c'è» chiude la voce col globo; un guasto passeggero si riprova, sempre più di rado.
test('un guasto passeggero non chiude la voce: tornato il server, la pagina di prima, il link salvato e la scheda chiusa hanno l’icona', async () => {
  const quando = '2026-01-01T00:00:00Z';
  const altre = (await S.list()).filter((p) => !/guasto|sparita/.test(p.url));
  await chrome.storage.local.set({ [STORAGE_KEYS.SAVED_PAGES]: [...altre,
    { id: 'g1', url: 'https://guasto.test/a', title: 'Di prima', favicon: 'https://img.guasto.test/g.png', savedAt: quando },
    { id: 'g2', url: 'https://sparita.test/b', title: 'Sito senza icona', favicon: '', savedAt: quando },
  ] });
  await registro.get(MSG.SAVE_LINK)({ type: MSG.SAVE_LINK, url: 'https://link-guasto.test/x', title: 'Link' }, daScheda({ id: 31, url: 'https://da.test/' }), 'https://da.test/');
  await A.importa([{ id: 'g3', url: 'https://chiusa-guasto.test/', title: 'Chiusa', favicon: '', closedAt: quando }]);

  let giu = true;
  let ora = Date.now();
  const chieste = [];
  const R = creaFinta({
    iconaPer: async (s, l) => {
      chieste.push(l[0]);
      if (/sparita/.test(l[0])) return { url: '', dato: '' };
      // Giù sono solo i siti del guasto: gli altri, il sito di controllo compreso, rispondono.
      return giu && /guasto/.test(l[0]) ? { url: '', dato: '', passeggero: true } : { url: l[0], dato: dato(PNG2) };
    },
    sessione: () => ({}), inLinea: () => true, adesso: () => ora,
  });
  const delGuasto = () => chieste.filter((u) => /guasto/.test(u)).sort();
  const voce = async (id) => (await S.list()).find((p) => p.id === id) || (await A.list()).find((t) => t.id === id);
  const link = async () => (await S.list()).find((p) => p.url === 'https://link-guasto.test/x');
  const attese = ['https://img.guasto.test/g.png', 'https://link-guasto.test/favicon.ico', 'https://chiusa-guasto.test/favicon.ico'];

  await R.completa();
  assert.deepEqual(chieste.filter((u) => /guasto|sparita/.test(u)).sort(), [...attese, 'https://sparita.test/favicon.ico'].sort());
  assert.equal((await voce('g2')).iconaAssente, IconeVecchie.ASSENTE, 'il sito ha risposto che non c’è: globo, e non si chiede più');
  for (const v of [await voce('g1'), await link(), await voce('g3')]) {
    assert.equal(v.iconaAssente, undefined, `${v.url}: un guasto passeggero l’ha chiusa`);
    assert.equal(v.favicon, '');
    assert.equal(v.iconaTentativi, 1);
    assert.equal(v.iconaRiprova, ora + IconeVecchie.RIPROVA_PRIMA_MS);
  }
  assert.equal((await voce('g1')).faviconDaChiedere, 'https://img.guasto.test/g.png', 'la voce di prima tiene l’indirizzo da riprovare');

  // Prima della sua ora non si richiede: né dal giro né dalla home (daChiedere vuoto).
  chieste.length = 0;
  await R.completa();
  assert.deepEqual(chieste, []);
  assert.equal(IconeVecchie.daChiedere(await voce('g1'), ora), '');

  // Ancora giù al secondo tentativo: l'attesa cresce.
  ora += IconeVecchie.RIPROVA_PRIMA_MS + 1;
  await R.completa();
  assert.deepEqual(delGuasto(), [...attese].sort());
  assert.equal((await voce('g1')).iconaTentativi, 2);
  assert.equal((await voce('g1')).iconaRiprova, ora + 4 * IconeVecchie.RIPROVA_PRIMA_MS);

  // Il server è tornato: al giro dopo arrivano tutte, e la voce si ripulisce.
  giu = false;
  chieste.length = 0;
  ora += 4 * IconeVecchie.RIPROVA_PRIMA_MS + 1;
  await R.completa();
  assert.deepEqual(chieste.filter((u) => /guasto|sparita/.test(u)).sort(), [...attese].sort(), 'il sito che ha risposto «non c’è» non si richiede');
  for (const v of [await voce('g1'), await link(), await voce('g3')]) {
    assert.match(v.favicon, /^filo:\/\/icone\//, `${v.url} senza icona dopo il ritorno del server`);
    for (const k of ['iconaTentativi', 'iconaRiprova', 'faviconDaChiedere', 'iconaAssente', 'iconaMancante']) assert.equal(v[k], undefined, `${v.url}.${k}`);
  }
  // Un sito morto non si chiede più spesso di una volta a settimana.
  const lontano = IconeVecchie.esitoIcona({ iconaTentativi: 30 }, { passeggero: true, adesso: 0 });
  assert.equal(lontano.iconaRiprova, IconeVecchie.RIPROVA_MAX_MS);
});

test('un’icona che il disco non scrive resta da fare: il data: rimasto non si perde e quella scaricata si richiede più tardi', async () => {
  const gif = (n) => `data:image/gif;base64,${Buffer.from(`GIF89a${String.fromCharCode(n)}guasto`, 'latin1').toString('base64')}`;
  const altre = (await S.list()).filter((p) => !/disco-pieno/.test(p.url));
  await chrome.storage.local.set({ [STORAGE_KEYS.SAVED_PAGES]: [...altre,
    { id: 'd1', url: 'https://disco-pieno.test/a', title: 'Col dato', favicon: gif(1), savedAt: '2026-01-01T00:00:00Z' },
    { id: 'd2', url: 'https://disco-pieno.test/b', title: 'Da chiedere', favicon: 'https://disco-pieno.test/i.gif', savedAt: '2026-01-01T00:00:00Z' },
  ] });
  let ora = Date.now();
  const R = creaFinta({ iconaPer: async (s, l) => ({ url: l[0], dato: gif(2) }), sessione: () => ({}), inLinea: () => true, adesso: () => ora });
  const voce = async (id) => (await S.list()).find((p) => p.id === id);
  const daParte = `${cartella}.da-parte`;
  renameSync(cartella, daParte);
  writeFileSync(cartella, 'non una cartella');
  try {
    await R.completa();
    assert.equal((await voce('d1')).favicon, gif(1), 'il data: che non si è scritto è andato perso');
    assert.equal((await voce('d1')).iconaAssente, undefined);
    assert.equal((await voce('d2')).iconaAssente, undefined, 'il disco pieno ha chiuso la voce');
    assert.equal((await voce('d2')).iconaTentativi, 1);
  } finally {
    rmSync(cartella, { force: true });
    renameSync(daParte, cartella);
  }
  ora += IconeVecchie.RIPROVA_PRIMA_MS + 1;
  await R.completa();
  assert.match((await voce('d1')).favicon, /^filo:\/\/icone\//);
  assert.match((await voce('d2')).favicon, /^filo:\/\/icone\//);
});

// #1273.2 r1: fino alla 0.3.0 ogni fallimento, guasti compresi, segnava `iconaMancante`; quelle voci si richiedono una volta.
test('le voci segnate «senza icona» dalla versione di prima si richiedono una volta: l’icona arriva, o il sito la risegna', async () => {
  const quando = '2026-10-25T00:00:00Z';
  const altre = (await S.list()).filter((p) => !/segnata/.test(p.url));
  await chrome.storage.local.set({ [STORAGE_KEYS.SAVED_PAGES]: [...altre,
    { id: 's1', url: 'https://segnata-tornata.test/a', title: 'Era giù', favicon: '', iconaMancante: true, savedAt: quando },
    { id: 's2', url: 'https://segnata-senza.test/b', title: 'Non ce l’ha', favicon: '', iconaMancante: true, savedAt: quando },
  ] });
  await A.importa([{ id: 's3', url: 'https://segnata-chiusa.test/', title: 'Chiusa', favicon: '', iconaMancante: true, closedAt: quando }]);
  const chieste = [];
  const R = creaFinta({
    iconaPer: async (s, l) => { chieste.push(l[0]); return /senza/.test(l[0]) ? { url: '', dato: '' } : { url: l[0], dato: dato(PNG2) }; },
    sessione: () => ({}), inLinea: () => true,
  });
  const voce = async (id) => (await S.list()).find((p) => p.id === id) || (await A.list()).find((t) => t.id === id);
  await R.completa();
  assert.deepEqual(chieste.filter((u) => /segnata/.test(u)).sort(),
    ['https://segnata-chiusa.test/favicon.ico', 'https://segnata-senza.test/favicon.ico', 'https://segnata-tornata.test/favicon.ico']);
  for (const id of ['s1', 's3']) {
    const v = await voce(id);
    assert.match(v.favicon, /^filo:\/\/icone\//, `${v.url}: l’icona non è tornata`);
    assert.equal(v.iconaMancante, undefined);
  }
  const s2 = await voce('s2');
  assert.equal(s2.iconaAssente, IconeVecchie.ASSENTE);
  assert.equal(s2.iconaMancante, undefined, 'il segno vecchio resta e la voce si richiederebbe a ogni giro');
  chieste.length = 0;
  await R.completa();
  assert.deepEqual(chieste.filter((u) => /segnata/.test(u)), [], 'una volta sola');
});

// #1273.2 r3: il riprovo parte da solo a Filo aperto, all'ora della voce più vicina; una voce nuova non aspetta un riprovo lontano.
test('a Filo aperto il riprovo parte da solo alla sua ora, e una voce nuova anticipa un riprovo lontano', async () => {
  const altre = (await S.list()).filter((p) => !/da-solo/.test(p.url));
  await chrome.storage.local.set({ [STORAGE_KEYS.SAVED_PAGES]: [...altre,
    { id: 'o1', url: 'https://da-solo.test/a', title: 'Giù un momento', favicon: '', savedAt: '2026-12-01T00:00:00Z' },
  ] });
  let giu = true;
  let ora = Date.now();
  const timer = [];
  const R = creaFinta({
    iconaPer: async (s, l) => (/da-solo/.test(l[0]) && giu ? { url: '', dato: '', passeggero: true } : { url: l[0], dato: dato(PNG2) }),
    sessione: () => ({}), inLinea: () => true, adesso: () => ora,
    aspetta: (fn, ms) => { const t = { fn, ms, annullato: false }; timer.push(t); return t; },
    annulla: (t) => { t.annullato = true; },
  });
  const vivi = () => timer.filter((t) => !t.annullato && !t.partito);
  const scatta = async (t) => { t.partito = true; ora += t.ms; await t.fn(); await new Promise((r) => setImmediate(r)); };
  await R.completa();
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(vivi().map((t) => t.ms), [IconeVecchie.RIPROVA_PRIMA_MS], 'nessun riprovo programmato dopo il guasto');

  // Una voce nuova da completare non aspetta i dieci minuti; un riprovo più lontano non sposta quello vicino.
  R.pianifica(3000);
  R.pianifica(60 * 60 * 1000);
  assert.deepEqual(vivi().map((t) => t.ms), [3000]);
  await scatta(vivi()[0]);
  await new Promise((r) => setImmediate(r));
  const dopo = vivi();
  assert.equal(dopo.length, 1, 'dopo il giro anticipato il riprovo della voce in attesa è sparito');
  assert.equal(ora + dopo[0].ms, (await S.list()).find((p) => p.id === 'o1').iconaRiprova);

  // Il sito torna: allo scatto, senza nessuno che chieda niente, l'icona arriva.
  giu = false;
  await scatta(dopo[0]);
  await new Promise((r) => setImmediate(r));
  assert.match((await S.list()).find((p) => p.id === 'o1').favicon, /^filo:\/\/icone\//);
  assert.deepEqual(vivi(), [], 'niente più da riprovare, niente timer');
});

// #1273.11 r1: un sito che tiene l'icona in un percorso suo risponde «non c'è» all'indirizzo solito.
test('il sito che tiene l’icona altrove: la voce chiede prima l’indirizzo che la pagina dichiarava, poi legge nella home dove sta', async () => {
  const quando = '2026-11-01T00:00:00Z';
  const altre = (await S.list()).filter((p) => !/altrove/.test(p.url));
  await chrome.storage.local.set({ [STORAGE_KEYS.SAVED_PAGES]: [...altre,
    { id: 'h1', url: 'https://altrove.test/articolo', title: 'Link', favicon: '', savedAt: quando },
    { id: 'h2', url: 'https://altrove-segnata.test/a', title: 'Segnata dalla 0.3.0', favicon: '', iconaMancante: true, savedAt: quando },
    { id: 'h3', url: 'https://altrove-app.test/', title: 'App che risponde con la sua pagina', favicon: '', savedAt: quando },
    { id: 'h4', url: 'https://altrove-niente.test/', title: 'Senza icona davvero', favicon: '', savedAt: quando },
  ] });
  // La scheda chiusa e la pagina salvata da una scheda la cui icona non è arrivata portano l'indirizzo che la pagina dichiarava.
  const scheda = { id: 41, url: 'https://altrove-chiusa.test/p', favicon: '', _iconeDichiarate: { pagina: 'https://altrove-chiusa.test/p', lista: ['https://altrove-chiusa.test/statico/s.png'] } };
  const chiusa = await A.archive({ url: scheda.url, title: 'Chiusa', favicon: '', faviconDaChiedere: IconeVecchie.dichiarataDa(scheda, scheda.url) });
  assert.equal(chiusa.faviconDaChiedere, 'https://altrove-chiusa.test/statico/s.png');
  const salvata = { ...scheda, id: 42, url: 'https://altrove-salvata.test/p', _iconeDichiarate: { pagina: 'https://altrove-salvata.test/p', lista: ['https://altrove-salvata.test/statico/s.png'] } };
  await registro.get(MSG.SAVE_PAGE)({ type: MSG.SAVE_PAGE, page: { url: salvata.url, title: 'Salvata', faviconDaChiedere: 'http://192.168.1.1/esci' } }, daScheda(salvata), salvata.url);
  assert.equal((await S.list()).find((p) => p.url === salvata.url).faviconDaChiedere, 'https://altrove-salvata.test/statico/s.png',
    'conta quello che la scheda ha visto dichiarare, non quello che manda la pagina');

  const giu = new Set(['altrove-chiusa.test', 'altrove-salvata.test']);
  const chieste = [];
  const lette = [];
  const host = (u) => new URL(u).hostname;
  const R = creaFinta({
    iconaPer: async (s, l) => {
      chieste.push(...l);
      for (const u of l) {
        if (giu.has(host(u))) return { url: '', dato: '', passeggero: true };
        if (/\/statico\//.test(u)) return { url: u, dato: dato(PNG2) };
      }
      // L'app risponde all'indirizzo solito con la sua pagina: non si sa se è lei o un portale.
      return /altrove-app/.test(l[0]) ? { url: '', dato: '', passeggero: true } : { url: '', dato: '' };
    },
    dichiarate: async (s, pagina) => {
      lette.push(pagina);
      if (giu.has(host(pagina))) return { candidati: [], passeggero: true };
      return { candidati: /niente/.test(pagina) ? [] : [`${pagina}favicon.ico`, `${pagina}statico/logo.png`] };
    },
    sessione: () => ({}), inLinea: () => true,
  });
  const voce = async (id) => (await S.list()).find((p) => p.id === id) || (await A.list()).find((t) => t.id === id);
  await R.completa();
  for (const id of ['h1', 'h2', 'h3']) {
    const v = await voce(id);
    assert.match(v.favicon, /^filo:\/\/icone\//, `${v.url}: l’icona dichiarata nella home non è arrivata`);
    for (const k of ['iconaAssente', 'iconaMancante', 'iconaTentativi']) assert.equal(v[k], undefined, `${v.url}.${k}`);
  }
  assert.ok(chieste.includes('https://altrove.test/statico/logo.png'));
  assert.equal(chieste.filter((u) => u === 'https://altrove.test/favicon.ico').length, 1,
    'l’indirizzo solito, già chiesto, non si richiede perché la home lo dichiara');
  assert.deepEqual(lette.filter((p) => /altrove-segnata/.test(p)), ['https://altrove-segnata.test/'], 'la home si legge, non la pagina della voce');
  assert.equal((await voce('h4')).iconaAssente, IconeVecchie.ASSENTE, 'né all’indirizzo solito né nella home: il sito l’icona non ce l’ha');

  // Le voci nate dalla scheda: col server giù tengono l'indirizzo dichiarato e aspettano.
  const ch = await voce(chiusa.id);
  const sa = (await S.list()).find((p) => p.url === salvata.url);
  for (const v of [ch, sa]) {
    assert.equal(v.favicon, '');
    assert.equal(v.iconaTentativi, 1, `${v.url}: il guasto l’ha chiusa`);
    assert.match(v.faviconDaChiedere, /\/statico\/s\.png$/);
  }
  assert.equal(chieste.find((u) => /altrove-chiusa/.test(u)), 'https://altrove-chiusa.test/statico/s.png', 'si chiede prima l’indirizzo dichiarato');

  // Il server torna: arriva quella dichiarata, che all'indirizzo solito non c'è.
  giu.clear();
  chieste.length = 0;
  await creaFinta({ iconaPer: (async (s, l) => { chieste.push(...l); const u = l.find((x) => /\/statico\/s\.png$/.test(x)); return u ? { url: u, dato: dato(PNG) } : { url: '', dato: '' }; }),
    sessione: () => ({}), inLinea: () => true, adesso: () => Date.now() + IconeVecchie.RIPROVA_PRIMA_MS + 1 }).completa();
  for (const v of [await voce(chiusa.id), (await S.list()).find((p) => p.url === salvata.url)]) {
    assert.match(v.favicon, /^filo:\/\/icone\//, `${v.url}: l’icona dichiarata non è arrivata col server tornato`);
    assert.equal(v.faviconDaChiedere, undefined);
  }
});

test('la voce da una scheda col proxy, o di un’altra pagina, non prende l’indirizzo dichiarato', () => {
  const d = { pagina: 'https://sito.test/a', lista: ['javascript:x', 'https://sito.test/i.png'] };
  assert.equal(IconeVecchie.dichiarataDa({ _iconeDichiarate: d }, 'https://sito.test/b'), 'https://sito.test/i.png');
  assert.equal(IconeVecchie.dichiarataDa({ _iconeDichiarate: d, proxy: { country: 'us' } }, 'https://sito.test/b'), '');
  assert.equal(IconeVecchie.dichiarataDa({ _iconeDichiarate: d }, 'https://altro.test/'), '');
  assert.equal(IconeVecchie.dichiarataDa({}, 'https://sito.test/b'), '');
  assert.equal(IconeVecchie.dichiarataDa(null, 'https://sito.test/b'), '');
  assert.equal(IconeVecchie.dichiarataDa({ _iconeDichiarate: { pagina: 'https://sito.test/', lista: [`https://sito.test/${'a'.repeat(5000)}.png`] } }, 'https://sito.test/'), '');
});

// #1273.11 r2: un Wi-Fi che si collega ma non porta fuori fa fallire ogni sito; non è un guasto dei siti.
test('quando a mancare è la connessione i tentativi non contano, la home non si legge, e appena torna le icone arrivano', async () => {
  const altre = (await S.list()).filter((p) => !/connessione/.test(p.url));
  await chrome.storage.local.set({ [STORAGE_KEYS.SAVED_PAGES]: [...altre,
    { id: 'c1', url: 'https://connessione-uno.test/a', title: 'Uno', favicon: '', savedAt: '2026-11-02T00:00:00Z' },
    { id: 'c2', url: 'https://connessione-due.test/b', title: 'Due', favicon: '', iconaTentativi: 2, iconaRiprova: 1, savedAt: '2026-11-02T00:00:00Z' },
  ] });
  let rete = false;
  let ora = Date.now();
  const chieste = [];
  const lette = [];
  const timer = [];
  const R = creaFinta({
    // Senza connessione nessuno risponde, nemmeno il sito di controllo che aveva già dato la sua icona.
    iconaPer: async (s, l) => { chieste.push(l[0]); return rete ? { url: l[0], dato: dato(PNG2) } : { url: '', dato: '', passeggero: true }; },
    dichiarate: async (s, p) => { lette.push(p); return { candidati: [] }; },
    // Un'ora fa la rete c'era.
    sessione: () => ({}), inLinea: () => true, adesso: () => ora, reteVista: () => ora - 60 * 60 * 1000,
    aspetta: (fn, ms) => { const t = { fn, ms }; timer.push(t); return t; }, annulla: () => {},
  });
  const voce = async (id) => (await S.list()).find((p) => p.id === id);
  await R.completa();
  await new Promise((r) => setImmediate(r));
  const controllo = chieste.filter((u) => !/connessione/.test(u));
  assert.ok(controllo.length >= 1 && controllo.length <= 3, `senza risposte si provano da uno a tre siti che rispondevano: ${controllo}`);
  assert.equal(new Set(controllo).size, controllo.length, 'un sito di controllo, una volta');
  const tutte = [...await S.list(), ...await A.list()];
  for (const c of controllo) {
    const v = tutte.find((p) => p.url.startsWith(c.replace('/favicon.ico', '')));
    assert.ok(v && (Copie.eCopia(v.favicon) || v.iconaAssente === IconeVecchie.ASSENTE), `${c}: il controllo è un sito che aveva risposto`);
  }
  assert.deepEqual(lette, [], 'senza connessione la home che arriva è quella del portale: non si legge');
  assert.equal((await voce('c1')).iconaTentativi, undefined, 'il guasto della connessione è contato come un guasto del sito');
  assert.equal((await voce('c2')).iconaTentativi, 2);
  assert.equal(timer.at(-1).ms, IconeVecchie.RIPROVA_PRIMA_MS, 'si riprova fra dieci minuti, non fra ore');

  // La connessione torna: al riprovo le icone arrivano.
  rete = true;
  ora += IconeVecchie.RIPROVA_PRIMA_MS;
  await timer.at(-1).fn();
  for (const id of ['c1', 'c2']) assert.match((await voce(id)).favicon, /^filo:\/\/icone\//, id);
});

test('all’avvio si richiedono una volta anche le voci che un guasto rimandava di ore; se il guasto c’è ancora restano come erano', async () => {
  // Fallite cinque giorni fa, prima di questo avvio, e rimandate di una settimana.
  const lontano = Date.now() + 2 * 24 * 60 * 60 * 1000;
  const altre = (await S.list()).filter((p) => !/avvio-/.test(p.url));
  await chrome.storage.local.set({ [STORAGE_KEYS.SAVED_PAGES]: [...altre,
    { id: 'w1', url: 'https://avvio-tornato.test/a', title: 'Tornato', favicon: '', iconaTentativi: 6, iconaRiprova: lontano, savedAt: '2026-11-03T00:00:00Z' },
    { id: 'w2', url: 'https://avvio-giu.test/a', title: 'Ancora giù', favicon: '', iconaTentativi: 6, iconaRiprova: lontano, savedAt: '2026-11-03T00:00:00Z' },
  ] });
  const chieste = [];
  const timer = [];
  const R = creaFinta({
    iconaPer: async (s, l) => { chieste.push(l[0]); return /avvio-giu/.test(l[0]) ? { url: '', dato: '', passeggero: true } : { url: l[0], dato: dato(PNG2) }; },
    sessione: () => ({}), inLinea: () => true,
    aspetta: (fn, ms) => { const t = { fn, ms }; timer.push(t); return t; }, annulla: () => {},
  });
  await R.completa();
  assert.ok(!chieste.some((u) => /avvio-/.test(u)), 'fuori dall’avvio aspettano la loro ora');
  R.avvio(15000);
  assert.equal(timer.at(-1).ms, 15000);
  await timer.at(-1).fn();
  assert.ok(chieste.includes('https://avvio-tornato.test/favicon.ico') && chieste.includes('https://avvio-giu.test/favicon.ico'));
  const voci = await S.list();
  assert.match(voci.find((p) => p.id === 'w1').favicon, /^filo:\/\/icone\//, 'all’avvio l’icona rimandata non è arrivata');
  const w2 = voci.find((p) => p.id === 'w2');
  assert.equal(w2.iconaTentativi, 6, 'un tentativo fuori dalla sua ora non allunga l’attesa');
  assert.equal(w2.iconaRiprova, lontano);

  // Un guasto visto dopo l'avvio aspetta la sua ora anche dal giro dell'avvio: la stessa voce non si chiede due volte di fila.
  chieste.length = 0;
  const appena = { id: 'w3', url: 'https://avvio-appena.test/a', title: 'Appena fallita', favicon: '', iconaTentativi: 1, iconaRiprova: Date.now() + IconeVecchie.RIPROVA_PRIMA_MS, savedAt: '2026-11-03T00:00:00Z' };
  await chrome.storage.local.set({ [STORAGE_KEYS.SAVED_PAGES]: [...await S.list(), appena] });
  await R.completa({ forza: true });
  assert.ok(!chieste.some((u) => /avvio-appena/.test(u)));
});

// #1273.11 giro 1 r1: la 0.3.1 segnava `iconaAssente: true` senza aver letto la home; quelle voci si richiedono una volta.
test('le voci che la 0.3.1 aveva chiuso «senza icona» si richiedono una volta con la lettura della home, poi restano', async () => {
  const quando = '2026-12-06T20:00:00Z';
  const altre = (await S.list()).filter((p) => !/da031/.test(p.url));
  await chrome.storage.local.set({ [STORAGE_KEYS.SAVED_PAGES]: [...altre,
    { id: 'z1', url: 'https://altrove-da031.test/a', title: 'Icona altrove', favicon: '', iconaAssente: true, savedAt: quando },
    { id: 'z2', url: 'https://niente-da031.test/b', title: 'Senza icona davvero', favicon: '', iconaAssente: true, savedAt: quando },
  ] });
  await A.importa([{ id: 'z3', url: 'https://chiusa-da031.test/', title: 'Chiusa', favicon: '', iconaAssente: true, closedAt: quando }]);
  const chieste = [];
  const lette = [];
  const R = creaFinta({
    iconaPer: async (s, l) => { chieste.push(...l); const u = l.find((x) => /\/statico\//.test(x)); return u ? { url: u, dato: dato(PNG2) } : { url: '', dato: '' }; },
    dichiarate: async (s, p) => { lette.push(p); return { candidati: /niente/.test(p) ? [] : [`${p}statico/i.png`] }; },
    sessione: () => ({}), inLinea: () => true,
  });
  const voce = async (id) => (await S.list()).find((p) => p.id === id) || (await A.list()).find((t) => t.id === id);
  await R.completa();
  for (const id of ['z1', 'z3']) {
    const v = await voce(id);
    assert.match(v.favicon, /^filo:\/\/icone\//, `${v.url}: la voce chiusa dalla 0.3.1 è rimasta col globo`);
    assert.equal(v.iconaAssente, undefined);
  }
  assert.ok(lette.includes('https://niente-da031.test/'), 'la home del sito senza icona si legge, prima di chiuderla');
  assert.equal((await voce('z2')).iconaAssente, IconeVecchie.ASSENTE);
  chieste.length = 0;
  lette.length = 0;
  await R.completa({ forza: true });
  assert.deepEqual([...chieste, ...lette].filter((u) => /da031/.test(u)), [], 'una volta sola');
});

// #1273.11 giro 1 r2: un sito di controllo morto non fa passare un sito morto per una connessione che manca.
test('se il primo sito di controllo è morto ne risponde un altro: il sito morto dirada i tentativi', async () => {
  const icona = await Copie.conserva(dato(PNG));
  await chrome.storage.local.set({ [STORAGE_KEYS.SAVED_PAGES]: [
    { id: 'k1', url: 'https://controllo-morto.test/a', title: 'Chiuso da mesi', favicon: icona, savedAt: '2026-11-04T00:00:00Z' },
    { id: 'k2', url: 'https://controllo-vivo.test/b', title: 'Vivo', favicon: icona, savedAt: '2026-11-04T00:00:00Z' },
    { id: 'k3', url: 'https://anche-morto.test/c', title: 'Link morto', favicon: '', savedAt: '2026-11-04T00:00:00Z' },
  ] });
  let ora = Date.now();
  const chieste = [];
  const R = creaFinta({
    // Risponde solo il sito vivo: tutto il resto è giù.
    iconaPer: async (s, l) => { chieste.push(l[0]); return /controllo-vivo/.test(l[0]) ? { url: l[0], dato: dato(PNG2) } : { url: '', dato: '', passeggero: true }; },
    sessione: () => ({}), inLinea: () => true, adesso: () => ora, reteVista: () => vista,
    aspetta: () => null, annulla: () => {},
  });
  const tentativi = async () => (await S.list()).find((p) => p.id === 'k3').iconaTentativi;
  const avanti = async () => { ora = (await S.list()).find((p) => p.id === 'k3').iconaRiprova + 1; };
  let vista = ora - 60 * 60 * 1000;
  await R.completa();
  assert.deepEqual(chieste.filter((u) => /controllo/.test(u)), ['https://controllo-morto.test/favicon.ico', 'https://controllo-vivo.test/favicon.ico'],
    'i controlli si provano in ordine, fino al primo che risponde');
  assert.equal(await tentativi(), 1, 'il sito morto è stato preso per una connessione che manca');

  // Una scheda ha appena avuto la sua icona: può essere quella del portale, e i controlli dicono se la rete c'è.
  await avanti();
  vista = ora - 1000;
  chieste.length = 0;
  await R.completa();
  assert.ok(chieste.includes('https://controllo-vivo.test/favicon.ico'));
  assert.equal(await tentativi(), 2);

  // Il solo controllo rimasto è morto anche lui: senza aver visto la rete da più di un giorno il guasto conta lo stesso.
  await chrome.storage.local.set({ [STORAGE_KEYS.SAVED_PAGES]: (await S.list()).filter((p) => p.id !== 'k2') });
  await avanti();
  vista = ora - 25 * 60 * 60 * 1000;
  await R.completa();
  assert.equal(await tentativi(), 3, 'un controllo morto scusa il sito morto per sempre');
  // E da quando Filo è aperto nessun sito ha dato un'icona: non si sa, e il guasto conta.
  await avanti();
  vista = 0;
  await R.completa();
  assert.equal(await tentativi(), 4);
});

// #1273.11 giro 1 r3: risalvare dalla scheda una pagina già chiusa «senza icona» la riapre all'indirizzo che la scheda ha visto.
test('risalvata da una scheda che ha visto dichiarare l’icona, la voce chiusa torna da chiedere a quell’indirizzo; col proxy o con la copia no', async () => {
  const icona = await Copie.conserva(dato(PNG));
  await chrome.storage.local.set({ [STORAGE_KEYS.SAVED_PAGES]: [
    { id: 'r1', url: 'https://risalvata.test/p', title: 'Chiusa', favicon: '', iconaAssente: IconeVecchie.ASSENTE, savedAt: '2026-11-05T00:00:00Z' },
    { id: 'r2', url: 'https://risalvata-attesa.test/p', title: 'In attesa', favicon: '', iconaTentativi: 3, iconaRiprova: Date.now() + 1e9, savedAt: '2026-11-05T00:00:00Z' },
    { id: 'r3', url: 'https://risalvata-copia.test/p', title: 'Con copia', favicon: icona, savedAt: '2026-11-05T00:00:00Z' },
  ] });
  const scheda = (id, url, opz = {}) => ({ id, url, favicon: '', _iconeDichiarate: { pagina: url, lista: [`${new URL(url).origin}/statico/i.png`] }, ...opz });
  const salva = (tab) => registro.get(MSG.SAVE_PAGE)({ type: MSG.SAVE_PAGE, page: { url: tab.url, title: 'Di nuovo' } }, daScheda(tab), tab.url);
  for (const [id, url] of [[51, 'https://risalvata.test/p'], [52, 'https://risalvata-attesa.test/p'], [53, 'https://risalvata-copia.test/p']]) await salva(scheda(id, url));
  const voci = await S.list();
  assert.equal(voci.length, 3, 'risalvare non fa doppioni');
  for (const id of ['r1', 'r2']) {
    const v = voci.find((p) => p.id === id);
    assert.equal(v.faviconDaChiedere, `${new URL(v.url).origin}/statico/i.png`, `${v.url}: la voce non torna da chiedere`);
    for (const k of ['iconaAssente', 'iconaTentativi', 'iconaRiprova']) assert.equal(v[k], undefined, `${v.url}.${k}`);
    assert.deepEqual(IconeVecchie.indirizziDi(v), [v.faviconDaChiedere, `${new URL(v.url).origin}/favicon.ico`]);
  }
  assert.equal(voci.find((p) => p.id === 'r3').favicon, icona, 'la copia resta');
  assert.equal(voci.find((p) => p.id === 'r3').faviconDaChiedere, undefined);

  // Da una scheda col proxy la voce chiusa resta chiusa: l'indirizzo uscirebbe dalla connessione vera.
  await chrome.storage.local.set({ [STORAGE_KEYS.SAVED_PAGES]: [
    { id: 'r4', url: 'https://risalvata-proxy.test/p', title: 'Chiusa', favicon: '', iconaAssente: IconeVecchie.ASSENTE, savedAt: '2026-11-05T00:00:00Z' },
  ] });
  await salva(scheda(54, 'https://risalvata-proxy.test/p', { proxy: { country: 'us' } }));
  const r4 = (await S.list()).find((p) => p.id === 'r4');
  assert.equal(r4.faviconDaChiedere, undefined);
  assert.equal(r4.iconaAssente, IconeVecchie.ASSENTE);

  // La scorciatoia, quando la pagina non prende il salvataggio, chiama dal main senza mittente: icona, indirizzo dichiarato e
  // proxy li porta lei, e non vanno persi.
  const handleMessage = (msg) => registro.get(MSG.SAVE_PAGE)(msg, {}, undefined);
  await handleMessage({ type: MSG.SAVE_PAGE, page: { url: 'https://scorciatoia.test/p', title: 'Bloccata', favicon: dato(PNG), faviconDaChiedere: '' } });
  await handleMessage({ type: MSG.SAVE_PAGE, page: { url: 'https://scorciatoia-senza.test/p', title: 'Senza', favicon: '', faviconDaChiedere: 'https://scorciatoia-senza.test/i.png' } });
  await handleMessage({ type: MSG.SAVE_PAGE, page: { url: 'https://scorciatoia-proxy.test/p', title: 'Proxy', favicon: '' }, proxy: { country: 'us' } });
  const dopo = await S.list();
  assert.match(dopo.find((p) => p.url === 'https://scorciatoia.test/p').favicon, /^filo:\/\/icone\//, 'la copia della scheda è andata persa');
  assert.equal(dopo.find((p) => p.url === 'https://scorciatoia-senza.test/p').faviconDaChiedere, 'https://scorciatoia-senza.test/i.png');
  assert.equal(dopo.find((p) => p.url === 'https://scorciatoia-proxy.test/p').proxy?.country, 'us', 'la voce dal proxy si chiederebbe fuori dal proxy');
});

// L'icona che una scheda riceve davvero: passa dalla strada vera della barra, che annuncia la rete.
const iconaDiUnaScheda = () => IconaScheda.iconaPer(
  { fetch: async () => new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } }) },
  ['https://scheda-aperta.test/favicon.ico'],
);

// #1273.12 r1: Filo aperto sul Wi-Fi di un albergo, senza aver visto la rete in questa apertura: il guasto conta come del sito.
test('aperto su un portale senza aver visto la rete: alla prima icona vera di una scheda le voci rimandate ripartono, una volta', async () => {
  const icona = await Copie.conserva(dato(PNG));
  let ora = Date.now();
  const quando = '2026-11-06T00:00:00Z';
  await chrome.storage.local.set({ [STORAGE_KEYS.SAVED_PAGES]: [
    { id: 'q1', url: 'https://albergo-link.test/ricetta', title: 'Rimandato tre volte', favicon: '', iconaTentativi: 3, iconaRiprova: ora - 1000, savedAt: quando },
    { id: 'q2', url: 'https://albergo-giu.test/a', title: 'Giù anche dopo', favicon: '', savedAt: quando },
    // Fallito dieci minuti prima, con la rete: il suo guasto è del sito, e aspetta la sua ora.
    { id: 'q3', url: 'https://albergo-morto.test/a', title: 'Morto da prima', favicon: '', iconaTentativi: 2, iconaRiprova: ora + 30 * 60 * 1000, savedAt: quando },
    { id: 'q4', url: 'https://albergo-controllo.test/', title: 'Controllo', favicon: icona, savedAt: quando },
  ] });
  let portale = true;
  const chieste = [];
  const R = creaFinta({
    iconaPer: async (s, l) => {
      chieste.push(l[0]);
      return portale || /albergo-giu|albergo-morto/.test(l[0]) ? { url: '', dato: '', passeggero: true } : { url: l[0], dato: dato(PNG2) };
    },
    sessione: () => ({}), inLinea: () => true, adesso: () => ora, archivio: () => null,
    // In questa apertura nessun sito ha ancora dato un'icona; il ritorno lo annuncia la barra vera.
    reteVista: () => 0, quandoRete: IconaScheda.quandoRete,
    aspetta: () => null, annulla: () => {},
  });
  const voce = async (id) => (await S.list()).find((p) => p.id === id);
  await R.completa();
  assert.equal((await voce('q1')).iconaTentativi, 4, 'senza aver visto la rete il guasto conta: la voce aspetta ore');
  assert.ok((await voce('q1')).iconaRiprova - ora > 10 * 60 * 60 * 1000);
  assert.equal((await voce('q2')).iconaTentativi, 1);

  // L'utente accede al Wi-Fi e una scheda prende la sua icona: senza nessun altro giro, le voci rimandate ripartono.
  portale = false;
  ora += 60 * 1000;
  chieste.length = 0;
  await iconaDiUnaScheda();
  await R.completa();
  assert.match((await voce('q1')).favicon, /^filo:\/\/icone\//, 'tornata la rete la voce aspetta ancora le sue undici ore');
  assert.ok(!chieste.some((u) => /albergo-morto/.test(u)), 'un guasto di prima del silenzio non si richiede');
  const q2 = await voce('q2');
  assert.equal(q2.iconaTentativi, 1, 'richiesta fuori dalla sua ora, la voce ancora giù resta com’era');

  // Una volta sola: la scheda dopo non fa ripartire niente.
  chieste.length = 0;
  await iconaDiUnaScheda();
  await R.completa();
  assert.deepEqual(chieste, []);
  assert.deepEqual(await voce('q2'), q2);
});

test('dopo giri senza risposta basta un giro che ne ha una, e un avvio passato senza rete si rifà quando la rete torna', async () => {
  let ora = Date.now();
  const quando = '2026-11-07T00:00:00Z';
  // Fallita prima di questo avvio, e rimandata di giorni.
  await chrome.storage.local.set({ [STORAGE_KEYS.SAVED_PAGES]: [
    { id: 'y1', url: 'https://sveglia-vecchia.test/a', title: 'Rimandata da prima', favicon: '', iconaTentativi: 6, iconaRiprova: ora + 2 * 24 * 60 * 60 * 1000, savedAt: quando },
  ] });
  let online = false;
  let portale = true;
  const timer = [];
  const R = creaFinta({
    iconaPer: async (s, l) => (portale ? { url: '', dato: '', passeggero: true } : { url: l[0], dato: dato(PNG2) }),
    sessione: () => ({}), inLinea: () => online, adesso: () => ora, archivio: () => null,
    reteVista: () => 0, quandoRete: IconaScheda.quandoRete,
    aspetta: (fn, ms) => { const t = { fn, ms }; timer.push(t); return t; }, annulla: () => {},
  });
  const voce = async (id) => (await S.list()).find((p) => p.id === id);
  // Il portatile si risveglia senza rete: il giro dell'avvio salta la voce, che resta rimandata di giorni.
  R.avvio(15000);
  await timer.at(-1).fn();
  assert.equal((await voce('y1')).iconaTentativi, 6);

  // Poi un portale: una voce nuova fallisce, e il guasto conta.
  online = true;
  ora += 60 * 1000;
  await chrome.storage.local.set({ [STORAGE_KEYS.SAVED_PAGES]: [...await S.list(),
    { id: 'y2', url: 'https://sveglia-nuova.test/a', title: 'Salvata sul portale', favicon: '', savedAt: quando },
  ] });
  await R.completa();
  assert.equal((await voce('y2')).iconaTentativi, 1);

  // Una terza voce arriva quando la rete c'è già: il suo giro ha risposta, e le altre due ripartono con lei.
  portale = false;
  ora += 60 * 1000;
  await chrome.storage.local.set({ [STORAGE_KEYS.SAVED_PAGES]: [...await S.list(),
    { id: 'y3', url: 'https://sveglia-dopo.test/a', title: 'Salvata dopo', favicon: '', savedAt: quando },
  ] });
  await R.completa();
  // Il giro forzato si accoda a quello in corso: si aspetta che finisca.
  const fine = Date.now() + 4000;
  while (Date.now() < fine && !Copie.eCopia((await voce('y1')).favicon)) await new Promise((r) => setTimeout(r, 20));
  for (const id of ['y1', 'y2', 'y3']) assert.match((await voce(id)).favicon, /^filo:\/\/icone\//, `${id}: è rimasta col globo`);
});

test('il riprovo dell’avvio che arriva durante un giro (una scheda chiusa nei primi secondi) si fa nel giro dopo', async () => {
  const ora = Date.now();
  await chrome.storage.local.set({ [STORAGE_KEYS.SAVED_PAGES]: [
    { id: 'x1', url: 'https://accodata-vecchia.test/a', title: 'Rimandata da prima', favicon: '', iconaTentativi: 6, iconaRiprova: ora + 2 * 24 * 60 * 60 * 1000, savedAt: '2026-11-08T00:00:00Z' },
    { id: 'x2', url: 'https://accodata-chiusa.test/a', title: 'La scheda appena chiusa', favicon: '', savedAt: '2026-11-08T00:00:00Z' },
  ] });
  const chieste = [];
  let sblocca = null;
  const fermo = new Promise((r) => { sblocca = r; });
  const R = creaFinta({
    iconaPer: async (s, l) => { chieste.push(l[0]); await fermo; return { url: l[0], dato: dato(PNG2) }; },
    sessione: () => ({}), inLinea: () => true, archivio: () => null,
  });
  // La scheda chiusa fa partire un giro; mentre gira scatta l'avvio, che non può correre insieme e si accoda.
  const primo = R.completa();
  await new Promise((r) => setImmediate(r));
  const avvio = R.completa({ forza: true });
  // Una richiesta normale accodata dopo non toglie la forzatura.
  const normale = R.completa();
  assert.equal(avvio, normale, 'due richieste durante un giro fanno un giro solo, dopo');
  assert.ok(!chieste.some((u) => /accodata-vecchia/.test(u)), 'il primo giro non è forzato');
  sblocca();
  await primo;
  await avvio;
  assert.ok(chieste.includes('https://accodata-vecchia.test/favicon.ico'), 'il riprovo dell’avvio accodato si è perso');
  assert.match((await S.list()).find((p) => p.id === 'x1').favicon, /^filo:\/\/icone\//);
});

// La pagina d'accesso del Wi-Fi ha la sua icona: la scheda che la mostra annuncia una rete che non c'è.
async function portaleConIcona() {
  const icona = await Copie.conserva(dato(PNG));
  let ora = Date.now();
  await chrome.storage.local.set({ [STORAGE_KEYS.SAVED_PAGES]: [
    { id: 'h1', url: 'https://hotel-link.test/ricetta', title: 'Rimandato tre volte', favicon: '', iconaTentativi: 3, iconaRiprova: ora - 1000, savedAt: '2026-11-09T00:00:00Z' },
    { id: 'h0', url: 'https://hotel-controllo.test/', title: 'Controllo', favicon: icona, savedAt: '2026-11-09T00:00:00Z' },
  ] });
  const stato = { portale: true, chieste: [], timer: [], vista: 0 };
  const ascolta = new Set();
  const R = creaFinta({
    iconaPer: async (s, l) => { stato.chieste.push(l[0]); return stato.portale ? { url: '', dato: '', passeggero: true } : { url: l[0], dato: dato(PNG2) }; },
    sessione: () => ({}), inLinea: () => true, adesso: () => ora, archivio: () => null,
    reteVista: () => stato.vista, quandoRete: (fn) => { ascolta.add(fn); return () => ascolta.delete(fn); },
    aspetta: (fn, ms) => { const t = { fn, ms }; stato.timer.push(t); return t; }, annulla: () => {},
  });
  const voce = async (id) => (await S.list()).find((p) => p.id === id);
  // Una scheda riceve un'icona, e il giro che fa partire finisce.
  const iconaScheda = async () => { stato.vista = ora; for (const fn of [...ascolta]) fn(stato.vista); await R.completa(); };
  const avanti = (ms) => { ora += ms; };
  await R.completa();
  assert.equal((await voce('h1')).iconaTentativi, 4, 'senza aver visto la rete il guasto conta');
  return { R, stato, voce, iconaScheda, avanti, ascolta };
}

test('l’icona della pagina d’accesso del Wi-Fi non spende la ripartenza: dopo l’accesso il link rimandato prende la sua', async () => {
  const { stato, voce, iconaScheda, avanti } = await portaleConIcona();
  avanti(60 * 1000);
  stato.chieste.length = 0;
  await iconaScheda();
  assert.ok(stato.chieste.includes('https://hotel-link.test/favicon.ico'), 'l’icona di una scheda fa ripartire le voci rimandate');
  assert.ok(stato.chieste.includes('https://hotel-controllo.test/favicon.ico'), 'subito dopo l’icona di una scheda i controlli dicono se la rete c’è');
  const h1 = await voce('h1');
  assert.equal(h1.iconaTentativi, 4, 'ripartita dietro il portale, la voce resta com’era');

  // L'utente accede al Wi-Fi e apre un sito con la sua icona.
  avanti(2 * 60 * 1000);
  stato.portale = false;
  await iconaScheda();
  assert.match((await voce('h1')).favicon, /^filo:\/\/icone\//, 'dopo l’accesso il link aspetta ancora le sue ore');
});

test('le icone ravvicinate delle pagine del portale fanno una ripartenza sola, e dopo dieci a vuoto l’attesa si chiude', async () => {
  const { stato, voce, iconaScheda, avanti, ascolta } = await portaleConIcona();
  avanti(60 * 1000);
  await iconaScheda();
  // Due secondi dopo, un'altra pagina del portale: niente giro adesso, uno solo alla fine della pausa.
  avanti(2000);
  stato.chieste.length = 0;
  const prima = stato.timer.length;
  await iconaScheda();
  assert.ok(!stato.chieste.some((u) => /hotel-link/.test(u)), 'ogni pagina del portale fa ripartire le voci');
  const rinvio = stato.timer.slice(prima).find((t) => t.ms === 8000);
  assert.ok(rinvio, 'la ripartenza rimandata non è in calendario');
  await iconaScheda();
  assert.equal(stato.timer.slice(prima).filter((t) => t.ms <= 10000).length, 1, 'una ripartenza rimandata, non una per icona');
  avanti(8000);
  rinvio.fn();
  await iconaScheda();
  assert.ok(stato.chieste.includes('https://hotel-link.test/favicon.ico'));

  // Sempre dietro il portale (o coi siti tutti morti): dopo dieci ripartenze a vuoto Filo smette di aspettare la rete.
  for (let i = 0; i < 12 && ascolta.size; i++) { avanti(60 * 1000); await iconaScheda(); }
  assert.equal(ascolta.size, 0, 'ogni pagina aperta richiederebbe per sempre i siti che non rispondono');
  stato.chieste.length = 0;
  avanti(60 * 1000);
  await iconaScheda();
  assert.ok(!stato.chieste.some((u) => /hotel-link/.test(u)));
  assert.equal((await voce('h1')).iconaTentativi, 4);
});
