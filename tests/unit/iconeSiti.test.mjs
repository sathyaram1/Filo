// Le icone dei siti della home e della chat (#848): prima la copia già vista o tenuta da Filo (#1273), poi, per un sito
// che Filo non ha fra le sue voci, /favicon.ico del sito, senza cookie; e nessun servizio di icone di terzi in src/.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { passiFinti } from '../helpers/passiFinti.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
const I = require('../../src/main/services/iconeSiti.js');
const IS = require('../../src/main/services/iconaScheda.js');
const { iconaPer } = IS;
const { rimandi } = passiFinti();

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const DATO = `data:image/png;base64,${PNG.toString('base64')}`;

function sessione(risposte = {}) {
  const chiesti = [];
  return {
    chiesti,
    fetch: async (url, init) => {
      chiesti.push({ url, init });
      const r = risposte[url];
      return r ? new Response(r, { status: 200 }) : new Response('<html>no</html>', { status: 404 });
    },
  };
}

test('una scheda aperta sullo stesso sito dà la sua icona senza nessuna richiesta, anche col www di differenza', async () => {
  const ses = sessione();
  const { cercaIconaSito } = I.crea();
  const schede = [{ url: 'https://www.esempio.it/pagina', favicon: DATO }];
  assert.equal(await cercaIconaSito('https://esempio.it/', { ses, schede }), DATO);
  assert.deepEqual(ses.chiesti, []);
});

test('una scheda di un altro sito, o di un\'altra porta, non presta la sua icona', async () => {
  const ses = sessione();
  const { cercaIconaSito } = I.crea();
  const schede = [{ url: 'https://altro.it/', favicon: DATO }, { url: 'http://127.0.0.1:9000/', favicon: DATO }];
  assert.equal(await cercaIconaSito('http://127.0.0.1:8000/x', { ses, schede }), '');
  assert.deepEqual(ses.chiesti.map((c) => c.url), ['http://127.0.0.1:8000/favicon.ico', 'http://127.0.0.1:8000/']);
});

const COPIA = 'filo://icone/0123456789abcdef0123456789abcdef01234567.png';

test('senza schede: la copia che Filo tiene per una pagina salvata o archiviata di quel sito, senza nessuna richiesta', async () => {
  const ses = sessione({ 'https://esempio.it/favicon.ico': PNG });
  const letti = [];
  const { cercaIconaSito } = I.crea({ leggiCopia: async (r) => { letti.push(r); return r === COPIA ? DATO : ''; } });
  const voci = async () => [
    { url: 'https://altro.it/', favicon: 'filo://icone/ffffffffffffffffffffffffffffffffffffffff.png' },
    { url: 'https://esempio.it/salvata', favicon: '' },
    { url: 'https://www.esempio.it/archiviata', favicon: COPIA },
  ];
  assert.equal(await cercaIconaSito('https://esempio.it/', { ses, voci }), DATO);
  assert.deepEqual(letti, [COPIA]);
  assert.deepEqual(ses.chiesti, [], 'l\'icona di un sito salvato o archiviato non si richiede a ogni avvio');
});

test('un sito fra le voci senza copia la fa chiedere una volta al riordino delle icone, mai da qui; dal proxy, già tentata o in incognito niente', async () => {
  const ses = sessione({ 'https://dal-proxy.it/favicon.ico': PNG, 'https://vecchio.it/icona.png': PNG });
  let vecchie = [{ url: 'https://vecchio.it/a', favicon: '', faviconDaChiedere: 'https://vecchio.it/icona.png' }];
  const giri = [];
  const { cercaIconaSito } = I.crea({
    leggiCopia: async (r) => (r === COPIA ? DATO : ''),
    completaVoci: async () => { giri.push(1); vecchie = [{ url: 'https://vecchio.it/a', favicon: COPIA }]; },
  });
  assert.equal(await cercaIconaSito('https://vecchio.it/', { ses, voci: async () => vecchie }), DATO);
  assert.equal(giri.length, 1);
  for (const voce of [
    { url: 'https://dal-proxy.it/a', favicon: '', proxy: { country: 'us' } },
    { url: 'https://senza.it/a', favicon: '', iconaAssente: 2 },
  ]) assert.equal(await cercaIconaSito(voce.url, { ses, voci: async () => [voce] }), '', voce.url);
  assert.equal(await cercaIconaSito('https://nuova.it/', { ses, incognito: true, voci: async () => [{ url: 'https://nuova.it/a', favicon: '' }] }), '');
  assert.equal(giri.length, 1, 'il riordino delle icone si chiede solo per una voce che deve ancora provarci');
  assert.deepEqual(ses.chiesti, []);
});

test('un sito con la regola del paese esce solo dal proxy: dalla connessione vera nessuna richiesta, restano le copie già in casa', async () => {
  const ses = sessione({ 'https://regola.it/favicon.ico': PNG, 'https://img.piattaforma.it/r.png': PNG });
  const giri = [];
  const { cercaIconaSito } = I.crea({
    regole: async () => ({ 'regola.it': { country: 'us' } }),
    leggiCopia: async (r) => (r === COPIA ? DATO : ''),
    completaVoci: async () => { giri.push(1); },
  });
  assert.equal(await cercaIconaSito('https://www.regola.it/', { ses }), '', 'un sito che Filo non ha fra le sue voci');
  const daCompletare = [{ url: 'https://regola.it/a', favicon: '', faviconDaChiedere: 'https://img.piattaforma.it/r.png' }];
  assert.equal(await cercaIconaSito('https://video.regola.it/x', { ses, voci: async () => daCompletare }), '');
  assert.deepEqual(giri, [], 'una voce di quel sito non fa partire il riordino delle icone');
  assert.equal(await cercaIconaSito('https://regola.it/', { ses, voci: async () => [{ url: 'https://regola.it/b', favicon: COPIA }] }), DATO);
  assert.equal(await cercaIconaSito('https://regola.it/', { ses, schede: [{ url: 'https://regola.it/c', favicon: DATO }] }), DATO);
  assert.deepEqual(ses.chiesti, []);

  // Le regole che non si leggono non danno il via libera; un sito senza regola si chiede come sempre.
  const cieco = I.crea({ regole: async () => { throw new Error('storage'); } });
  assert.equal(await cieco.cercaIconaSito('https://regola.it/', { ses }), '');
  assert.deepEqual(ses.chiesti, []);
  assert.equal(await cercaIconaSito('https://libero.it/', { ses: sessione({ 'https://libero.it/favicon.ico': PNG }) }), DATO);
});

test('/favicon.ico del sito stesso, con lo schema e la porta del suggerimento', async () => {
  const ses = sessione({ 'http://esempio.it:8080/favicon.ico': PNG });
  const { cercaIconaSito } = I.crea();
  assert.equal(await cercaIconaSito('http://esempio.it:8080/a?b=c', { ses }), DATO);
  assert.deepEqual(ses.chiesti.map((c) => c.url), ['http://esempio.it:8080/favicon.ico']);
});

test('le copie si fermano a tre, e un indirizzo che non è una copia di Filo non si prende', () => {
  const voci = [
    { url: 'https://esempio.it/1', favicon: 'file:///C:/segreto.png' },
    { url: 'https://esempio.it/2', favicon: 'filo://settings/x.png' },
    { url: 'https://esempio.it/3', favicon: 'https://esempio.it/3.png' },
    { url: 'https://esempio.it/4', favicon: 'filo://icone/../storage.json' },
    ...[1, 2, 3, 4].map((n) => ({ url: `https://esempio.it/c${n}`, favicon: `filo://icone/${String(n).repeat(40)}.png` })),
  ];
  assert.deepEqual(I.copieDi(voci), [1, 2, 3].map((n) => `filo://icone/${String(n).repeat(40)}.png`));
});

test('un indirizzo che non è un sito web non chiede niente', async () => {
  const ses = sessione();
  const { cercaIconaSito } = I.crea();
  for (const u of ['', 'filo://options/options.html', 'file:///C:/x.html', 'javascript:alert(1)', 'non un indirizzo', null]) {
    assert.equal(await cercaIconaSito(u, { ses }), '');
  }
  assert.deepEqual(ses.chiesti, []);
});

test('un\'icona trovata non si richiede; una mancata si riprova solo dopo dieci minuti', async () => {
  let ora = 0;
  const ses = sessione({ 'https://ok.it/favicon.ico': PNG });
  const { cercaIconaSito } = I.crea({ adesso: () => ora });
  await cercaIconaSito('https://ok.it/', { ses });
  await cercaIconaSito('https://ok.it/altra', { ses });
  await cercaIconaSito('https://manca.it/', { ses });
  await cercaIconaSito('https://manca.it/', { ses });
  assert.deepEqual(ses.chiesti.map((c) => c.url), ['https://ok.it/favicon.ico', 'https://manca.it/favicon.ico', 'https://manca.it/']);
  ora += I.RIPROVA_MS + 1;
  await cercaIconaSito('https://manca.it/', { ses });
  await cercaIconaSito('https://ok.it/', { ses });
  assert.deepEqual(ses.chiesti.map((c) => c.url).slice(3), ['https://manca.it/favicon.ico', 'https://manca.it/']);
});

test('un indirizzo che chiede l\'OK prende solo copie già in casa: scheda, icona salvata come dato, icona già trovata; mai la rete', async () => {
  const ses = sessione({ 'https://spia.it/favicon.ico': PNG, 'https://spia.it/icona.png': PNG, 'https://noto.it/favicon.ico': PNG });
  const { cercaIconaSito } = I.crea();
  const solo = { ses, soloCopie: true };
  assert.equal(await cercaIconaSito('https://spia.it/x', { ...solo, voci: async () => [{ url: 'https://spia.it/a', favicon: 'https://spia.it/icona.png' }] }), '');
  assert.equal(await cercaIconaSito('https://spia.it/x', solo), '');
  assert.equal(await cercaIconaSito('https://spia.it/x', { ...solo, schede: [{ url: 'https://spia.it/b', favicon: DATO }] }), DATO);
  assert.equal(await cercaIconaSito('https://spia.it/x', { ...solo, voci: async () => [{ url: 'https://spia.it/a', favicon: DATO }] }), DATO);
  assert.deepEqual(ses.chiesti, []);
  await cercaIconaSito('https://noto.it/', { ses });
  assert.equal(await cercaIconaSito('https://noto.it/y', solo), DATO);
  assert.deepEqual(ses.chiesti.map((c) => c.url), ['https://noto.it/favicon.ico']);
});

test('due richieste insieme per lo stesso sito ne fanno una; in incognito non si ricorda niente', async () => {
  const ses = sessione({ 'https://ok.it/favicon.ico': PNG });
  const { cercaIconaSito } = I.crea();
  const [a, b] = await Promise.all([cercaIconaSito('https://ok.it/', { ses }), cercaIconaSito('https://ok.it/x', { ses })]);
  assert.equal(a, DATO);
  assert.equal(b, DATO);
  assert.equal(ses.chiesti.length, 1);
  const inc = sessione({ 'https://ok.it/favicon.ico': PNG });
  await cercaIconaSito('https://ok.it/', { ses: inc, incognito: true });
  await cercaIconaSito('https://ok.it/', { ses: inc, incognito: true });
  assert.equal(inc.chiesti.length, 2);
});

test('una pagina 404 in html non è un\'icona: resta il ripiego della home', async () => {
  const ses = sessione();
  const { cercaIconaSito } = I.crea();
  assert.equal(await cercaIconaSito('https://senza.it/', { ses, voci: async () => { throw new Error('archivio rotto'); } }), '');
  assert.deepEqual(ses.chiesti.map((c) => c.url), ['https://senza.it/favicon.ico', 'https://senza.it/']);
});

// #2950: come per le voci salvate (#1273.11), un sito che tiene l'icona altrove lo dice nella sua home.
const HOME = (testa) => `<!doctype html><html><head><title>x</title>${testa}</head><body></body></html>`;

test('senza /favicon.ico vale l\'icona che la home del sito dichiara, letta senza cookie e ricordata', async () => {
  const ses = sessione({
    'https://altrove.it/': HOME('<link rel="stylesheet" href="/s.css"><link rel="shortcut icon" href="/statico/logo.png?v=3">'),
    'https://altrove.it/statico/logo.png?v=3': PNG,
  });
  const { cercaIconaSito } = I.crea();
  assert.equal(await cercaIconaSito('https://altrove.it/un/articolo?x=1', { ses }), DATO);
  assert.equal(await cercaIconaSito('https://altrove.it/altro', { ses }), DATO);
  assert.deepEqual(ses.chiesti.map((c) => c.url), ['https://altrove.it/favicon.ico', 'https://altrove.it/', 'https://altrove.it/statico/logo.png?v=3']);
  assert.ok(ses.chiesti.every((c) => c.init.credentials === 'omit'), 'nessun cookie al sito');
});

test('la home non si legge se /favicon.ico c\'è o ha avuto un guasto passeggero; /favicon.ico dichiarato non si richiede', async () => {
  const ses = sessione({ 'https://ok.it/favicon.ico': PNG, 'https://ok.it/': HOME('<link rel="icon" href="/x.png">') });
  const { cercaIconaSito } = I.crea();
  assert.equal(await cercaIconaSito('https://ok.it/', { ses }), DATO);
  assert.deepEqual(ses.chiesti.map((c) => c.url), ['https://ok.it/favicon.ico']);

  const guasto = {
    chiesti: [],
    fetch: async (url) => { guasto.chiesti.push(url); return new Response('giù', { status: 503 }); },
  };
  assert.equal(await I.crea().cercaIconaSito('https://giu.it/', { ses: guasto }), '');
  assert.deepEqual(guasto.chiesti, ['https://giu.it/favicon.ico']);

  const solito = sessione({ 'https://solito.it/': HOME('<link rel="icon" href="/favicon.ico">') });
  assert.equal(await I.crea().cercaIconaSito('https://solito.it/', { ses: solito }), '');
  assert.deepEqual(solito.chiesti.map((c) => c.url), ['https://solito.it/favicon.ico', 'https://solito.it/']);
});

test('voci salvate e siti suggeriti leggono la home con la stessa regola', async () => {
  const letti = [];
  const dichiarate = async (_ses, pagina) => { letti.push(pagina); return { candidati: [`${pagina}favicon.ico`, `${pagina}a.png`] }; };
  const chiesti = [];
  const r = await IS.iconaDallaHome({}, 'https://x.it/', { dichiarate, chiedi: async (l) => { chiesti.push(l); return { dato: DATO }; } });
  assert.deepEqual(r, { dato: DATO, passeggero: false });
  assert.deepEqual([letti, chiesti], [['https://x.it/'], [['https://x.it/a.png']]]);
  const sorgente = (f) => readFileSync(join(ROOT, 'src/main/services', f), 'utf8');
  assert.match(sorgente('iconeVecchie.js'), /IconaScheda\.iconaDallaHome\(/);
  assert.match(sorgente('iconeSiti.js'), /dallaHome = IconaScheda\.iconaDallaHome/);
});

// #3784: il sito che si suggerisce è la pagina per conto di cui si chiede. Un NAS tiene l'icona, un sito non porta in casa.
test('il NAS fra i siti suggeriti ha la sua icona; un sito che rimanda in casa non ci arriva', async () => {
  const nas = sessione({ 'http://192.168.1.20/favicon.ico': PNG });
  assert.equal(await I.crea().cercaIconaSito('http://192.168.1.20/', { ses: nas }), DATO);
  const fuori = sessione({ 'http://192.168.1.20/favicon.ico': PNG });
  rimandi.set('https://furbo.it/favicon.ico', 'http://192.168.1.20/favicon.ico');
  rimandi.set('https://furbo.it/', 'http://192.168.1.20/');
  assert.equal(await I.crea().cercaIconaSito('https://furbo.it/', { ses: fuori }), '');
  assert.deepEqual(fuori.chiesti, []);
  rimandi.clear();
});

// Un'icona di un altro sito parte senza: la regola sta in tests/unit/iconaScheda.test.mjs (#1272.4).
test('l\'icona della scheda continua a viaggiare coi cookie della scheda, se sta sul sito della pagina', async () => {
  const ses = sessione({ 'https://esempio.it/i.png': PNG });
  await iconaPer(ses, ['https://esempio.it/i.png'], { pagina: 'https://www.esempio.it/articolo' });
  assert.equal(ses.chiesti[0].init.credentials, 'include');
});

// I servizi che danno l'icona di un sito dato il suo nome: chi li riceve sa quali siti frequenti.
const SERVIZI_DI_ICONE = /google\.com\/s2\/favicons|gstatic\.com\/favicon|faviconV2|icons\.duckduckgo\.com|duckduckgo\.com\/ip3|icon\.horse|favicone\.com|faviconkit|favicon\.yandex|logo\.clearbit\.com|besticon|api\.faviconkit|favicon\.im\b/i;

function sorgenti(dir, acc = []) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) { if (n !== 'vendor') sorgenti(p, acc); continue; }
    if (/\.(m?js|cjs|html|css)$/.test(n)) acc.push(p);
  }
  return acc;
}

test('nessuna superficie di Filo chiede l\'icona di un sito a un servizio di terzi', () => {
  const trovati = sorgenti(join(ROOT, 'src'))
    .filter((p) => SERVIZI_DI_ICONE.test(readFileSync(p, 'utf8')))
    .map((p) => relative(ROOT, p).replace(/\\/g, '/'));
  assert.deepEqual(trovati, []);
});
