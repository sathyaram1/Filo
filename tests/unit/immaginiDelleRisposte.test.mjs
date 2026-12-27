// Le immagini della chat (#2272) le scarica e le copia il main: alla pagina arrivano solo copie locali, i file che non
// sono immagini restano fuori, una richiesta con un dato riservato non parte, e senza un modello che disegna si dice.
// Rete e modelli sono finti, il disco è vero.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const userData = cartellaTemporanea('filo-immagini-chat-');
process.env.FILO_USER_DATA = userData;
const caricaOriginale = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return { app: { getPath: () => userData }, nativeImage: null };
  return caricaOriginale.call(this, request, parent, isMain);
};
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'constants.js'));
require(join(ROOT, 'src', 'shared', 'pavimento.js'));
require(join(ROOT, 'src', 'shared', 'chatErrors.js'));
require(join(ROOT, 'src', 'main', 'services', 'webSearch.js'));
const Chat = require(join(ROOT, 'src', 'main', 'services', 'immaginiDelleRisposte.js'));
const Copie = require(join(ROOT, 'src', 'main', 'services', 'copieIcone.js'));
// I motori veri, prima che le prove qui sotto li sostituiscano: le ultime leggono le loro risposte.
const MOTORI = { tavily: Chat._dip.tavily, commons: Chat._dip.commons };

const PNG = (n) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from(`pixel-${n}`)]);
const HTML = Buffer.from('<!doctype html><title>non è un\'immagine</title>');

function reteFinta(byUrl) {
  const chieste = [];
  Chat._dip.scarica = async (url) => {
    chieste.push(url);
    const b = byUrl[url];
    if (!b) return new Response('', { status: 404 });
    return new Response(b, { status: 200 });
  };
  return chieste;
}

test('le immagini trovate tornano come copie locali, nell\'ordine del motore, e quelle che non sono immagini restano fuori', async () => {
  Chat._dip.tavily = async () => [{ immagine: 'https://foto.example/a.jpg', titolo: 'Antilope al tramonto', sito: 'foto.example' }];
  Chat._dip.commons = async () => [
    { immagine: 'https://upload.wikimedia.org/b.png', titolo: 'Impala', sito: 'commons.wikimedia.org', pagina: 'https://commons.wikimedia.org/wiki/File:Impala.png', larghezza: 800, altezza: 600 },
    { immagine: 'https://upload.wikimedia.org/finta.png', titolo: 'Pagina', sito: 'commons.wikimedia.org' },
  ];
  const chieste = reteFinta({
    'https://foto.example/a.jpg': PNG(1),
    'https://upload.wikimedia.org/b.png': PNG(2),
    'https://upload.wikimedia.org/finta.png': HTML,
  });
  const r = await Chat.cerca('antilope', { tavilyKey: 'k' });
  assert.equal(r.ok, true);
  assert.equal(chieste.length, 3);
  assert.deepEqual(r.immagini.map((i) => i.titolo), ['Antilope al tramonto', 'Impala']);
  for (const i of r.immagini) {
    assert.match(i.src, /^filo:\/\/icone\/[0-9a-f]{40}\.png$/);
    assert.ok(existsSync(join(Copie.cartella(), Copie.nomeDa(i.src))), 'la copia è sul disco');
    assert.match(i.id, /^i\d+$/);
  }
  assert.equal(r.immagini[1].pagina, 'https://commons.wikimedia.org/wiki/File:Impala.png');
  assert.notEqual(r.immagini[0].id, r.immagini[1].id);
});

test('i formati che si scaricano sono quelli che la risposta disegna: uno scaricato è sempre mostrabile, gli altri restano fuori', async () => {
  require(join(ROOT, 'src', 'shared', 'immaginiRisposta.js'));
  const I = globalThis.SN_IMMAGINI_RISPOSTA;
  const FIRME = {
    'image/png': PNG(41),
    'image/jpeg': Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('jpeg-41')]),
    'image/gif': Buffer.from('GIF89a-41'),
    'image/webp': Buffer.concat([Buffer.from('RIFF'), Buffer.from([0, 0, 0, 0]), Buffer.from('WEBPVP8 41')]),
    'image/avif': Buffer.concat([Buffer.from([0, 0, 0, 0x1c]), Buffer.from('ftypavif-41')]),
    'image/svg+xml': Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>x</script></svg>'),
    'image/bmp': Buffer.concat([Buffer.from('BM'), Buffer.from('bmp-41')]),
  };
  Chat._dip.tavily = async () => [];
  Chat._dip.commons = async () => Object.keys(FIRME).map((t) => ({ immagine: `https://upload.wikimedia.org/f.${t.slice(6)}`, titolo: t, sito: 'commons.wikimedia.org' }));
  reteFinta(Object.fromEntries(Object.entries(FIRME).map(([t, b]) => [`https://upload.wikimedia.org/f.${t.slice(6)}`, b])));
  const r = await Chat.cerca('formati', {});
  assert.deepEqual(r.immagini.map((i) => i.titolo).sort(), Object.keys(I.FORMATI).sort());
  for (const i of r.immagini) assert.ok(I.srcSicuro(i.src), `${i.titolo} scaricata ma non disegnabile: ${i.src}`);
});

test('le foto già date al modello restano citabili ai turni dopo, finché la loro copia c\'è (#2272.1)', async () => {
  require(join(ROOT, 'src', 'shared', 'immaginiRisposta.js'));
  const I = globalThis.SN_IMMAGINI_RISPOSTA;
  Chat._dip.tavily = async () => [];
  Chat._dip.commons = async () => [
    { immagine: 'https://upload.wikimedia.org/c1.png', titolo: 'Gnu', sito: 'commons.wikimedia.org' },
    { immagine: 'https://upload.wikimedia.org/c2.png', titolo: 'Kudu', sito: 'commons.wikimedia.org' },
  ];
  reteFinta({ 'https://upload.wikimedia.org/c1.png': PNG(31), 'https://upload.wikimedia.org/c2.png': PNG(32) });
  const r = await Chat.cerca('gnu', {});
  const [, seconda] = r.immagini;
  // Il turno dopo non cerca niente: il modello cita la seconda foto di prima.
  const c = I.controllaConFonti(`Eccola di nuovo.\n\n[[immagine: ${seconda.id}]]`, [], Chat.giaViste());
  assert.equal(c.text, 'Eccola di nuovo.');
  assert.equal(c.immagini.length, 1);
  assert.equal(c.immagini[0].voci[0].src, seconda.src);
  assert.equal(c.immagini[0].voci[0].titolo, 'Kudu');
  // Tolta la copia (la sua chat cancellata), il codice non vale più.
  const { rmSync } = await import('node:fs');
  rmSync(join(Copie.cartella(), Copie.nomeDa(seconda.src)));
  assert.equal(Chat.giaViste().has(seconda.id), false);
  assert.equal(I.controllaConFonti(`Eccola.\n\n[[immagine: ${seconda.id}]]`, [], Chat.giaViste()).immagini.length, 0);
});

test('senza chiave di ricerca resta Wikimedia Commons; senza risultati lo dice', async () => {
  let tavilyChiesto = false;
  Chat._dip.tavily = async () => { tavilyChiesto = true; return []; };
  Chat._dip.commons = async () => [];
  reteFinta({});
  const r = await Chat.cerca('qualcosa che non esiste', {});
  assert.equal(tavilyChiesto, false);
  assert.equal(r.ok, false);
  assert.equal(r.immagini.length, 0);
  assert.match(r.reason, /nessuna immagine/);
});

test('senza rete, o se le foto trovate non si scaricano, non si dice che l\'immagine non esiste: in chat e per lo sfondo', async () => {
  const giu = async () => { throw new TypeError('fetch failed'); };
  const foto = [{ immagine: 'https://upload.wikimedia.org/lago.png', titolo: 'Lago', sito: 'commons.wikimedia.org', larghezza: 1600, altezza: 1000 }];
  Chat._dip.schermo = () => ({ larghezza: 1280, altezza: 800 });
  for (const catalogo of [giu, async () => foto]) {
    Chat._dip.commons = catalogo;
    Chat._dip.commonsSfondi = catalogo;
    Chat._dip.scarica = giu;
    for (const cerca of [Chat.cerca, Chat.cercaSfondi]) {
      const r = await cerca('un lago', {});
      assert.deepEqual([r.ok, r.guasto], [false, true]);
      assert.doesNotMatch(r.reason, /nessuna immagine/);
      assert.match(r.reason, /conness|rete/i);
    }
  }
});

test('una ricerca con una password non parte', async () => {
  let partita = false;
  Chat._dip.commons = async () => { partita = true; return []; };
  const r = await Chat.cerca('foto di password: Sup3r$egreta!2024', {});
  assert.equal(partita, false);
  assert.equal(r.pavimento, true);
});

test('senza un modello che disegna non si chiama nessuno, e la risposta lo dice', async () => {
  let chiamato = false;
  const gate = { complete: async () => { chiamato = true; return {}; } };
  const r = await Chat.genera('un gatto astronauta', { settings: { models: {}, modelRegistry: {} }, gate });
  assert.equal(chiamato, false);
  assert.equal(r.ok, false);
  assert.equal(r.senzaModello, true);
});

test('un\'immagine creata torna come copia segnata «generata», e la chiamata chiede immagini al modello', async () => {
  const C = globalThis.SN_CONST;
  const visti = [];
  const gate = {
    complete: async (opts) => {
      visti.push(opts);
      return { text: 'Ecco', images: [`data:image/png;base64,${PNG(9).toString('base64')}`, 'data:text/html;base64,PGI+'], costEur: 0.03 };
    },
  };
  const settings = {
    models: { [C.ACTIONS.IMAGE_GEN]: 'pittore' },
    modelRegistry: { pittore: { provider: 'openrouter', model: 'prova/pittore', weights: 'open', outputs: ['image', 'text'] } },
    apiKeys: { openrouter: 'k' },
  };
  const r = await Chat.genera('un gatto astronauta', { settings, gate });
  assert.equal(r.ok, true);
  assert.deepEqual(visti[0].modalities, ['image', 'text']);
  assert.equal(visti[0].action, C.ACTIONS.IMAGE_GEN);
  assert.equal(r.immagini.length, 1, 'il pezzo che non è un\'immagine resta fuori');
  assert.equal(r.immagini[0].generata, true);
  assert.match(r.immagini[0].id, /^g\d+$/);
  assert.match(r.immagini[0].src, /^filo:\/\/icone\//);
  assert.equal(r.chieste, undefined);
  // Chi ne voleva di più deve saperlo: il numero chiesto e il massimo tornano insieme alle quattro fatte.
  const sei = await Chat.genera('un drago', { settings, gate, quante: 6 });
  assert.deepEqual([sei.immagini.length, sei.chieste, sei.massimo], [4, 6, 4]);
});

async function conRete(risposta, fn) {
  const chieste = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async (url, opts = {}) => {
    chieste.push({ url: String(url), opts });
    return new Response(JSON.stringify(risposta), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  try { return { r: await fn(), chieste }; } finally { globalThis.fetch = orig; }
}

test('Wikimedia Commons: la domanda cerca file d\'immagine col testo dato, e la risposta diventa foto in ordine di pertinenza', async () => {
  const { r, chieste } = await conRete({
    batchcomplete: true,
    query: {
      pages: [
        { pageid: 2, ns: 6, title: 'File:Impala_male_(Aepyceros_melampus).jpg', index: 2, imageinfo: [{ size: 900000, width: 3000, height: 2000, thumburl: 'https://upload.wikimedia.org/thumb/impala.jpg', thumbwidth: 800, thumbheight: 533, url: 'https://upload.wikimedia.org/impala.jpg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:Impala_male_(Aepyceros_melampus).jpg', mime: 'image/jpeg' }] },
        { pageid: 1, ns: 6, title: 'File:Antilope cervicapra.png', index: 1, imageinfo: [{ thumburl: 'https://upload.wikimedia.org/thumb/cervicapra.png', thumbwidth: 800, thumbheight: 600, url: 'https://upload.wikimedia.org/cervicapra.png', descriptionurl: 'https://commons.wikimedia.org/wiki/File:Antilope_cervicapra.png', mime: 'image/png' }] },
        { pageid: 3, ns: 6, title: 'File:Senza indirizzo sicuro.jpg', index: 3, imageinfo: [{ url: 'http://esempio.example/x.jpg' }] },
      ],
    },
  }, () => MOTORI.commons('antilope'));
  assert.equal(chieste.length, 1);
  const u = new URL(chieste[0].url);
  assert.equal(u.origin + u.pathname, 'https://commons.wikimedia.org/w/api.php');
  assert.equal(u.searchParams.get('generator'), 'search');
  assert.equal(u.searchParams.get('gsrsearch'), 'antilope filetype:bitmap');
  assert.equal(u.searchParams.get('gsrnamespace'), '6');
  assert.equal(u.searchParams.get('prop'), 'imageinfo');
  assert.match(u.searchParams.get('iiprop'), /url/);
  assert.equal(u.searchParams.get('iiurlwidth'), '800');
  assert.deepEqual(r.map((v) => v.titolo), ['Antilope cervicapra', 'Impala male (Aepyceros melampus)']);
  assert.deepEqual(r[0], {
    immagine: 'https://upload.wikimedia.org/thumb/cervicapra.png', titolo: 'Antilope cervicapra', sito: 'commons.wikimedia.org',
    pagina: 'https://commons.wikimedia.org/wiki/File:Antilope_cervicapra.png', larghezza: 800, altezza: 600,
  });
});

test('Tavily: la stessa domanda della ricerca sul web, con le immagini; la risposta diventa foto col sito', async () => {
  const { r, chieste } = await conRete({
    query: 'antilope', results: [],
    images: [{ url: 'https://foto.example/a.jpg', description: 'Un impala al tramonto' }, 'https://altro.example/b.png', { url: 'ftp://no.example/c.jpg' }],
  }, () => MOTORI.tavily('antilope', 'chiave-tavily'));
  assert.equal(chieste.length, 1);
  assert.equal(chieste[0].url, 'https://api.tavily.com/search');
  const corpo = JSON.parse(chieste[0].opts.body);
  assert.equal(corpo.api_key, 'chiave-tavily');
  assert.equal(corpo.query, 'antilope');
  assert.equal(corpo.include_images, true);
  assert.deepEqual(r, [
    { immagine: 'https://foto.example/a.jpg', titolo: 'Un impala al tramonto', sito: 'foto.example' },
    { immagine: 'https://altro.example/b.png', titolo: '', sito: 'altro.example' },
  ]);
  // Una sola domanda a Tavily: quella della ricerca sul web, senza le immagini, parte uguale.
  const web = await conRete({ results: [{ title: 'T', url: 'https://x.example/', content: 'c' }] },
    () => globalThis.SN_WEB_SEARCH.search({ query: 'antilope', tavilyKey: 'chiave-tavily' }));
  const corpoWeb = JSON.parse(web.chieste[0].opts.body);
  assert.equal(web.chieste[0].url, chieste[0].url);
  assert.deepEqual(Object.keys(corpoWeb).filter((k) => !/^include_image/.test(k)).sort(), Object.keys(corpo).filter((k) => !/^include_image/.test(k)).sort());
});
