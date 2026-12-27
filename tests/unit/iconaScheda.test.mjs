// Icona della scheda scaricata dal main (#1083): il tipo lo dicono i byte, il tetto si rispetta, gli schemi
// che una pagina non deve poter far leggere al main (file:, filo: da una pagina web) non partono.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { passiFinti } from '../helpers/passiFinti.mjs';

const { rimandi, nomi, passi } = passiFinti();

const require = createRequire(import.meta.url);
const { iconaPer, dichiarateDalSito, iconaDallaHome, iconeDichiarate, tipoImmagine, bytesDaDataUrl, TETTO_BYTE } = require('../../src/main/services/iconaScheda.js');

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const ICO = Buffer.from([0, 0, 1, 0, 1, 0, 16, 16]);
const SVG = Buffer.from('<?xml version="1.0"?>\n<!-- logo --><svg xmlns="http://www.w3.org/2000/svg"></svg>');

// Una sessione finta: registra gli indirizzi chiesti e risponde dalla mappa.
function sessione(risposte) {
  const chiesti = [];
  return {
    chiesti,
    fetch: async (url, init) => {
      chiesti.push({ url, init });
      const r = risposte[url];
      if (!r) return new Response('no', { status: 404 });
      return new Response(r.body, { status: r.status || 200, headers: r.headers || {} });
    },
  };
}

test('il tipo viene dai byte: png, ico, svg con radice svg; una pagina html con dentro un svg non è un\'icona', () => {
  assert.equal(tipoImmagine(PNG), 'image/png');
  assert.equal(tipoImmagine(ICO), 'image/x-icon');
  assert.equal(tipoImmagine(SVG), 'image/svg+xml');
  assert.equal(tipoImmagine(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), SVG])), 'image/svg+xml');
  assert.equal(tipoImmagine(Buffer.from('<!doctype html><html><body><svg></svg></body></html>')), '');
  assert.equal(tipoImmagine(Buffer.from('not found')), '');
  assert.equal(tipoImmagine(Buffer.alloc(0)), '');
});

test('data: URL in base64 e percent-encoded si leggono byte per byte', () => {
  assert.deepEqual(bytesDaDataUrl('data:image/png;base64,' + PNG.toString('base64')), PNG);
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"><rect fill="#e00"/></svg>';
  assert.equal(bytesDaDataUrl('data:image/svg+xml,' + encodeURIComponent(svg)).toString('utf8'), svg);
  assert.equal(bytesDaDataUrl('https://x.test/a.png'), null);
});

test('scarica con la sessione data e consegna un data: URL in base64', async () => {
  const ses = sessione({ 'https://sito.test/favicon.ico': { body: ICO } });
  const r = await iconaPer(ses, ['https://sito.test/favicon.ico']);
  assert.equal(r.url, 'https://sito.test/favicon.ico');
  assert.equal(r.dato, 'data:image/x-icon;base64,' + ICO.toString('base64'));
  assert.equal(ses.chiesti.length, 1);
});

// #1272.4: un'icona dichiarata dalla pagina su un altro sito non porta i cookie che quel sito riserva a sé.
test('i cookie vanno solo all\'icona del sito della pagina; a un altro sito, o a chi non ha la pagina aperta, nessuno', async () => {
  const ses = sessione({});
  const credenziali = async (url, opz) => {
    ses.chiesti.length = 0;
    await iconaPer(ses, [url], opz);
    return ses.chiesti[0].init.credentials;
  };
  const pagina = 'https://www.sito.test/articolo?id=3';
  assert.equal(await credenziali('https://sito.test/favicon.ico', { pagina }), 'include');
  assert.equal(await credenziali('https://cdn.sito.test/i.png', { pagina }), 'include');
  assert.equal(await credenziali('https://banca.test/esci?subito=1', { pagina }), 'omit');
  assert.equal(await credenziali('http://www.sito.test/favicon.ico', { pagina }), 'omit', 'da https a http è un altro sito');
  assert.equal(await credenziali('https://sito.test/favicon.ico', { pagina, cookie: false }), 'omit');
  assert.equal(await credenziali('https://sito.test/favicon.ico', {}), 'omit');
});

test('se la prima icona non è un\'immagine passa alla seguente, nell\'ordine della pagina', async () => {
  const ses = sessione({
    'https://sito.test/rotta.png': { body: '<html>404</html>' },
    'https://sito.test/buona.png': { body: PNG },
  });
  const r = await iconaPer(ses, ['https://sito.test/manca.png', 'https://sito.test/rotta.png', 'https://sito.test/buona.png']);
  assert.equal(r.url, 'https://sito.test/buona.png');
  assert.match(r.dato, /^data:image\/png;base64,/);
});

test('oltre il tetto niente icona, dichiarato o no', async () => {
  const grosso = Buffer.concat([PNG, Buffer.alloc(TETTO_BYTE)]);
  const dichiarato = sessione({ 'https://a.test/i.png': { body: grosso, headers: { 'content-length': String(grosso.length) } } });
  assert.deepEqual(await iconaPer(dichiarato, ['https://a.test/i.png']), { url: '', dato: '' });
  const taciuto = sessione({ 'https://a.test/i.png': { body: new Blob([grosso]).stream() } });
  assert.deepEqual(await iconaPer(taciuto, ['https://a.test/i.png']), { url: '', dato: '' });
  const dato = 'data:image/png;base64,' + grosso.toString('base64');
  assert.deepEqual(await iconaPer(sessione({}), [dato]), { url: '', dato: '' });
});

test('file: e javascript: non partono mai; filo: solo da una pagina interna', async () => {
  const ses = sessione({ 'filo://asset/icons/icon-32.png': { body: PNG } });
  assert.deepEqual(await iconaPer(ses, ['file:///etc/passwd', 'javascript:alert(1)', 'filo://asset/icons/icon-32.png']), { url: '', dato: '' });
  assert.equal(ses.chiesti.length, 0);
  const interna = await iconaPer(ses, ['filo://asset/icons/icon-32.png'], { interna: true });
  assert.match(interna.dato, /^data:image\/png;base64,/);
});

test('un\'icona superata da una più nuova smette di cercare', async () => {
  const ses = sessione({ 'https://a.test/2.png': { body: PNG } });
  let vivo = true;
  const giro = iconaPer(ses, ['https://a.test/1.png', 'https://a.test/2.png'], { vivo: () => vivo });
  vivo = false;
  assert.deepEqual(await giro, { url: '', dato: '' });
  assert.ok(ses.chiesti.length <= 1);
});

// #1273.2: chi chiede l'icona una volta sola deve sapere se il sito ha risposto «non c'è» o se la richiesta non è riuscita.
test('il sito che risponde «non c\'è» chiude la domanda; rete giù, server in difficoltà o troppe richieste sono un guasto passeggero', async () => {
  const HTML = Buffer.from('<!doctype html><title>pagina</title>');
  const definitivi = { 'https://a.test/404': { status: 404 }, 'https://a.test/410': { status: 410 }, 'https://a.test/403': { status: 403 }, 'https://a.test/html': { body: HTML } };
  const ses = sessione(Object.fromEntries(Object.entries(definitivi).map(([u, r]) => [u, { body: r.body || 'no', status: r.status }])));
  for (const u of Object.keys(definitivi)) assert.deepEqual(await iconaPer(ses, [u]), { url: '', dato: '' }, u);

  for (const status of [500, 502, 503, 504, 408, 425, 429]) {
    assert.deepEqual(await iconaPer(sessione({ 'https://b.test/i.png': { body: 'giù', status } }), ['https://b.test/i.png']),
      { url: '', dato: '', passeggero: true }, String(status));
  }
  const senzaRete = { fetch: async () => { throw new TypeError('net::ERR_INTERNET_DISCONNECTED'); } };
  assert.deepEqual(await iconaPer(senzaRete, ['https://c.test/favicon.ico']), { url: '', dato: '', passeggero: true });
  const interrotta = { fetch: async () => new Response(new ReadableStream({ pull(c) { c.error(new Error('connessione chiusa')); } })) };
  assert.deepEqual(await iconaPer(interrotta, ['https://c.test/favicon.ico']), { url: '', dato: '', passeggero: true });
  // Un guasto su un candidato non nasconde l'icona trovata dopo.
  const mista = sessione({ 'https://d.test/1.png': { body: 'giù', status: 503 }, 'https://d.test/2.png': { body: PNG } });
  assert.match((await iconaPer(mista, ['https://d.test/1.png', 'https://d.test/2.png'])).dato, /^data:image\/png/);
});

// #1273.2 r2 e #1273.11: il Wi-Fi col portale d'accesso rimanda ogni richiesta alla sua pagina, su un altro sito, o la
// intercetta e risponde lui.
test('portale d’accesso: un rimando a un altro sito, con la pagina o con un rifiuto, e una pagina senza rimando sono passeggeri', async () => {
  const HTML = '<!doctype html><title>Accedi al Wi-Fi</title>';
  const da = (body, status = 200) => ({ fetch: async () => new Response(body, { status }) });
  const chiedi = (ses) => iconaPer(ses, ['http://sito.test/favicon.ico'], { cookie: false, sonda: true });
  const passeggero = { url: '', dato: '', passeggero: true };
  const nonCe = { url: '', dato: '' };
  rimandi.clear();
  rimandi.set('http://sito.test/favicon.ico', 'http://login.portale-wifi.net/accedi');
  assert.deepEqual(await chiedi(da(HTML)), passeggero, 'portale con la sua pagina');
  assert.deepEqual(await chiedi(da('no', 403)), passeggero, 'portale che rifiuta');
  assert.deepEqual(await chiedi(da('no', 404)), passeggero, 'portale che non trova la pagina');
  assert.equal(passi.at(-1).credenziali, 'omit');
  rimandi.set('http://sito.test/favicon.ico', 'https://www.sito.test/');
  assert.deepEqual(await chiedi(da(HTML)), nonCe, 'il sito che rimanda alla sua home ha detto che l’icona non c’è');
  assert.deepEqual(await chiedi(da('no', 404)), nonCe, 'il sito che rimanda alla sua pagina «non trovata»');
  rimandi.set('http://sito.test/favicon.ico', 'https://cdn.altro.test/i.png');
  assert.match((await chiedi(da(PNG))).dato, /^data:image\/png/, 'un’icona su un altro sito resta un’icona');
  rimandi.clear();
  assert.deepEqual(await chiedi(da(HTML)), passeggero, 'una pagina al posto dell’icona, senza rimando: un portale che intercetta');
  assert.deepEqual(await chiedi(da('no', 404)), nonCe, 'un rifiuto senza rimando è del sito');

  // La barra non riprova: non lo vuole sapere. E la domanda è sempre una.
  passi.length = 0;
  assert.deepEqual(await iconaPer(da(HTML), ['http://sito.test/favicon.ico']), nonCe);
  assert.deepEqual(await iconaPer(da('no', 404), ['http://sito.test/favicon.ico']), nonCe);
  assert.equal(passi.length, 2);

  // Il portale sta quasi sempre su un indirizzo di casa: lì non si va, e il sito si richiede più tardi.
  rimandi.set('http://sito.test/favicon.ico', 'http://192.168.1.1/accedi');
  assert.deepEqual(await chiedi(da(HTML)), passeggero);
  assert.equal(passi.at(-1).url, 'http://sito.test/favicon.ico');
  rimandi.clear();
});

// #3784: aprire un sito non deve far bussare Filo agli apparecchi di casa.
test('un\'icona nella rete di casa non si chiede per una pagina di internet, comunque ci porti, ed è un no definitivo', async () => {
  nomi.set('router.sito.test', '192.168.1.1');
  const ses = sessione({});
  const pagina = 'https://sito.test/articolo';
  for (const u of ['http://192.168.1.1/i.png', 'http://127.0.0.1:8080/i.png', 'http://[::ffff:192.168.1.1]/i.png', 'http://nas.local/i.png', 'https://router.sito.test/i.png']) {
    assert.deepEqual(await iconaPer(ses, [u], { pagina, sonda: true }), { url: '', dato: '' }, u);
  }
  assert.deepEqual(ses.chiesti, []);

  rimandi.set('https://sito.test/i.png', 'https://router.sito.test/i.png');
  assert.deepEqual(await iconaPer(ses, ['https://sito.test/i.png'], { pagina, sonda: true }), { url: '', dato: '' });
  rimandi.set('https://sito.test/', 'https://router.sito.test/');
  assert.deepEqual(await dichiarateDalSito(ses, 'https://sito.test/'), { candidati: [], passeggero: false });
  assert.deepEqual(ses.chiesti, []);
  rimandi.clear();
  nomi.clear();
});

test('una pagina di casa ha la sua icona: per indirizzo, per nome, e dalla sua home', async () => {
  nomi.set('nas.sito.test', '192.168.1.20');
  const ses = sessione({ 'http://192.168.1.20/favicon.ico': { body: ICO }, 'https://nas.sito.test/i.png': { body: PNG }, 'https://nas.sito.test/': { body: '<link rel=icon href="/i.png">' } });
  assert.match((await iconaPer(ses, ['http://192.168.1.20/favicon.ico'], { pagina: 'http://192.168.1.20/' })).dato, /^data:image\/x-icon/);
  assert.match((await iconaPer(ses, ['https://nas.sito.test/i.png'], { pagina: 'https://nas.sito.test/foto' })).dato, /^data:image\/png/);
  assert.match((await iconaDallaHome(ses, 'https://nas.sito.test/')).dato, /^data:image\/png/);
  nomi.clear();
});

test('i cookie si ridecidono a ogni rimando: restano dentro il sito della pagina, fuori no', async () => {
  const pagina = 'https://www.sito.test/articolo';
  const ses = sessione({ 'https://tracciatore.test/i.png': { body: PNG } });
  rimandi.set('https://sito.test/i.png', 'https://cdn.sito.test/i.png');
  rimandi.set('https://cdn.sito.test/i.png', 'https://tracciatore.test/i.png');
  passi.length = 0;
  assert.match((await iconaPer(ses, ['https://sito.test/i.png'], { pagina })).dato, /^data:image\/png/);
  assert.deepEqual(passi, [
    { url: 'https://sito.test/i.png', credenziali: 'include', iniziatore: 'https://www.sito.test' },
    { url: 'https://cdn.sito.test/i.png', credenziali: 'include', iniziatore: 'https://www.sito.test' },
    { url: 'https://tracciatore.test/i.png', credenziali: 'omit', iniziatore: '' },
  ]);
  rimandi.clear();
});

// #1273.11: un sito che tiene l'icona in un percorso suo la dichiara nella home.
test('le icone dichiarate da una pagina: rel icon prima, poi quelle dei telefoni; indirizzi relativi, <base>, virgolette ed entità', () => {
  const html = `<!doctype html><html><head><base href="/statico/">
    <link rel="stylesheet" href="a.css">
    <link rel="apple-touch-icon" href="mela.png">
    <link href='ico/fav.svg' REL="Icon" type="image/svg+xml">
    <link rel=mask-icon href="maschera.svg">
    <link rel="shortcut icon" href="https://cdn.sito.test/i.ico?v=1&amp;x=2">
    <link rel="icon" href="javascript:alert(1)">
    <link rel="icon" href="data:image/png;base64,AAAA">
    <link rel="icon" href="data:text/html,<b>">
  </head><body></body></html>`;
  assert.deepEqual(iconeDichiarate(html, 'https://www.sito.test/'), [
    'https://www.sito.test/statico/ico/fav.svg',
    'https://cdn.sito.test/i.ico?v=1&x=2',
    'data:image/png;base64,AAAA',
    'https://www.sito.test/statico/mela.png',
  ]);
  assert.deepEqual(iconeDichiarate('<link rel="icon" href="/i.png">', 'https://sito.test/a/'), ['https://sito.test/i.png']);
  assert.deepEqual(iconeDichiarate('niente', 'https://sito.test/'), []);
  const mille = Array.from({ length: 1000 }, (_, i) => `<link rel=icon href="/${i}.png">`).join('');
  assert.equal(iconeDichiarate(mille, 'https://sito.test/').length, 10);
});

test('la home del sito si legge senza cookie e solo all’inizio; un portale o un server in difficoltà sono passeggeri', async () => {
  const pagina = 'https://sito.test/';
  const testa = '<html><head><link rel="icon" href="/statico/i.png"></head><body>';
  const ses = (body, status = 200) => { const s = sessione({ [pagina]: { body, status }, 'https://sito.test/it/': { body, status } }); return s; };
  rimandi.clear();
  const s = ses(testa + 'x'.repeat(3 * 1024 * 1024));
  assert.deepEqual(await dichiarateDalSito(s, pagina), { candidati: ['https://sito.test/statico/i.png'] });
  assert.equal(s.chiesti[0].init.credentials, 'omit');
  // Un rimando dentro il sito sposta la base dei percorsi relativi.
  rimandi.set(pagina, 'https://sito.test/it/');
  assert.deepEqual(await dichiarateDalSito(ses('<link rel=icon href="i.png">'), pagina), { candidati: ['https://sito.test/it/i.png'] });
  rimandi.set(pagina, 'http://login.portale-wifi.net/');
  assert.deepEqual(await dichiarateDalSito(ses(testa), pagina), { candidati: [], passeggero: true }, 'la pagina del portale non dice l’icona del sito');
  assert.deepEqual(await dichiarateDalSito(ses('no', 403), pagina), { candidati: [], passeggero: true });
  rimandi.clear();
  assert.deepEqual(await dichiarateDalSito(ses('no', 404), pagina), { candidati: [], passeggero: false });
  assert.deepEqual(await dichiarateDalSito(ses('giù', 503), pagina), { candidati: [], passeggero: true });
  assert.deepEqual(await dichiarateDalSito({ fetch: async () => { throw new TypeError('net::ERR_NAME_NOT_RESOLVED'); } }, pagina), { candidati: [], passeggero: true });
});
