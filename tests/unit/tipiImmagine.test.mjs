// L'elenco unico dei tipi d'immagine (#1623.4): .jfif, .ico, .apng sono immagini in ogni punto di rilascio, e nessun
// punto di rilascio tiene una lista sua. Più il rilascio della fila e della barra (prepara) con le immagini prese da
// una pagina (#1623.1).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const RADICE = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(RADICE, 'src', 'shared', 'tipiImmagine.js'));
require(join(RADICE, 'src', 'shared', 'feedbackAttachTypes.js'));
require(join(RADICE, 'src', 'shared', 'indirizziTrascinati.js'));
const T = globalThis.SN_TIPI_IMMAGINE;
const leggi = (p) => readFileSync(join(RADICE, p), 'utf8');

test('.jfif, .ico, .apng e le altre sono immagini anche senza tipo dal sistema', () => {
  for (const nome of ['foto.jfif', 'icona.ico', 'anim.apng', 'x.PNG', 'y.jpeg', 'z.avif', 'w.webp', 'v.heic', 'u.tiff', 'logo.svg']) {
    assert.equal(T.eImmagine({ name: nome, type: '' }), true, nome);
    assert.equal(T.eImmagine({ name: nome, type: 'application/octet-stream' }), true, nome);
  }
  assert.equal(T.mimeDi('C:\\Foto\\vacanza.jfif'), 'image/jpeg');
  assert.equal(T.mimeDi('/home/a/icona.ico'), 'image/x-icon');
  assert.equal(T.mimeDi('anim.apng'), 'image/apng');
  assert.equal(T.eImmagine({ name: 'senza-estensione', type: 'image/png' }), true);
  for (const nome of ['nota.txt', 'doc.pdf', 'pagina.html', 'archivio.zip', 'png', '']) assert.equal(T.eImmagine({ name: nome, type: '' }), false, nome);
});

test('durante il passaggio vale un file con tipo d\'immagine o senza tipo, non un altro file', () => {
  const dt = (items) => ({ items });
  assert.equal(T.inArrivo(dt([{ kind: 'file', type: 'image/jpeg' }])), true);
  assert.equal(T.inArrivo(dt([{ kind: 'file', type: '' }])), true);
  assert.equal(T.inArrivo(dt([{ kind: 'file', type: 'application/pdf' }])), false);
  assert.equal(T.inArrivo(dt([{ kind: 'string', type: 'text/plain' }])), false);
  assert.equal(T.inArrivo(null), false);
});

test('le immagini dei feedback stanno tutte nell\'elenco unico', () => {
  const A = globalThis.SN_FEEDBACK_ATTACH;
  for (const ext of [...A.IMAGE_EXT, ...A.RIDISEGNABILI_EXT, ...A.NON_APRIBILI_EXT]) assert.ok(T.PER_EXT.has(ext), ext);
});

// Ogni punto di rilascio chiede all'elenco unico: una lista di estensioni scritta lì tornerebbe a dire «non è
// un'immagine» a una .jfif che la pagina accoglie.
const PUNTI = [
  'src/main/rilascioNellaChat.js', 'src/renderer/rilascio.js', 'src/preload/rilascio-file.js', 'src/preload/page-preload.js',
  'src/content/sidebar.js', 'src/pages/dashboard/dashboard.js', 'src/main/services/allegatiDellaChat.js',
];
test('nessun punto di rilascio tiene una lista sua dei tipi d\'immagine', () => {
  for (const p of PUNTI) {
    const src = leggi(p);
    assert.match(src, /SN_TIPI_IMMAGINE|tipiImmagine\.js/, `${p} non usa l'elenco unico`);
    assert.doesNotMatch(src, /png\|jpe?g|'\.png'\s*:|\bpng:\s*'image\/png'|jfif:\s*'image/, `${p} tiene una lista sua`);
  }
});

test('i contesti dei punti di rilascio caricano l\'elenco prima di chi lo usa', () => {
  const ordine = (p, prima, dopo) => {
    const s = leggi(p);
    assert.ok(s.includes(prima), `${p}: manca ${prima}`);
    assert.ok(s.indexOf(prima) < s.indexOf(dopo), `${p}: ${prima} dopo ${dopo}`);
  };
  ordine('src/renderer/shell.html', 'shared/tipiImmagine.js', 'shell/rilascio.js');
  ordine('src/renderer/barra.html', 'shared/tipiImmagine.js', 'shell/rilascio.js');
  ordine('src/renderer/barra.html', 'shared/indirizziTrascinati.js', 'shell/rilascio.js');
  ordine('src/pages/dashboard/dashboard.html', 'shared/tipiImmagine.js', 'dashboard.js');
  ordine('src/preload/page-preload.js', "'tipiImmagine.js'", "require('./rilascio-file.js')");
  for (const p of ['src/preload/page-preload.js', 'src/preload/internal-preload.js', 'src/preload/riquadri-preload.js']) {
    for (const m of ['tipiImmagine.js', 'indirizziTrascinati.js', 'riferimentiChat.js']) {
      const s = leggi(p);
      const sidebar = s.search(/['"]sidebar\.js['"]\)/);
      assert.ok(sidebar > 0, `${p}: sidebar.js non si carica`);
      assert.ok(s.lastIndexOf(`'${m}'`) >= 0 && s.lastIndexOf(`'${m}'`) < sidebar, `${p}: ${m} prima di sidebar.js`);
    }
  }
});

test('la fila delle schede: una .jfif e una .ico dal disco entrano come immagini nell\'Aiuto', async () => {
  const { prepara } = require(join(RADICE, 'src', 'main', 'rilascioNellaChat.js'));
  const dir = cartellaTemporanea('filo-tipi-');
  try {
    const jfif = join(dir, 'foto.jfif');
    const ico = join(dir, 'icona.ico');
    const txt = join(dir, 'nota.txt');
    writeFileSync(jfif, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]));
    writeFileSync(ico, Buffer.from([0, 0, 1, 0, 1, 0]));
    writeFileSync(txt, 'ciao');
    const r = await prepara([{ nome: 'foto.jfif', percorso: jfif }, { nome: 'icona.ico', percorso: ico }, { nome: 'nota.txt', percorso: txt }], { casa: false });
    assert.deepEqual(r.immagini.map((i) => i.dataUrl.split(',')[0]), ['data:image/jpeg;base64', 'data:image/x-icon;base64']);
    assert.equal(r.altri, 1);
    const casa = await prepara([{ nome: 'foto.jfif', percorso: jfif }], { casa: true });
    assert.equal(casa.immagini.length, 1, 'nella home una .jfif entra in anteprima, non come file');
    assert.equal(casa.file.length, 0);
  } finally {
    togliCartella(dir);
  }
});

test('un\'immagine presa da una pagina sulla fila: scaricata, o un avviso col motivo', async () => {
  const { prepara } = require(join(RADICE, 'src', 'main', 'rilascioNellaChat.js'));
  const png = 'data:image/png;base64,iVBORw0KGgo=';
  const chieste = [];
  const scarica = async (url) => { chieste.push(url); return url.includes('buona') ? { ok: true, dataUrl: png } : { ok: false, motivo: 'il sito non si è raggiunto' }; };
  const r = await prepara([{ nome: 'a.png', url: 'https://es.test/buona.png' }, { nome: 'b.png', url: 'https://es.test/rotta.png' }], { casa: false, scarica });
  assert.deepEqual(chieste, ['https://es.test/buona.png', 'https://es.test/rotta.png']);
  assert.equal(r.immagini.length, 1);
  assert.equal(r.immagini[0].dataUrl, png);
  assert.equal(r.nonScaricate, 1);
  assert.equal(r.motivo, 'il sito non si è raggiunto');
  const frase = globalThis.SN_CONST ? globalThis.SN_CONST.ALLEGATI_CHAT.fraseNonScaricate(1, r.motivo) : '';
  if (frase) assert.match(frase, /non si è scaricata: il sito non si è raggiunto\. Puoi riprovare/);
});

test('l\'indirizzo di un\'immagine trascinata senza HTML vale solo se il nome è di un\'immagine', () => {
  const I = globalThis.SN_INDIRIZZI_TRASCINATI;
  const dt = (dati) => ({ getData: (t) => dati[t] || '', types: Object.keys(dati) });
  assert.deepEqual(I.immagine(dt({ 'text/uri-list': 'https://es.test/cartella/gatto.jfif' })), { url: 'https://es.test/cartella/gatto.jfif', nome: 'gatto.jfif' });
  assert.equal(I.immagine(dt({ 'text/uri-list': 'https://es.test/articolo' })), null);
  assert.equal(I.immagine(dt({ 'text/uri-list': 'javascript:alert(1)//a.png' })), null);
  assert.equal(I.immagine(dt({ 'text/uri-list': 'file:///etc/a.png' })), null);
  assert.equal(I.immagine(dt({ 'text/uri-list': 'data:image/png;base64,iVBORw0KGgo=' })).url, 'data:image/png;base64,iVBORw0KGgo=');
  assert.equal(I.forseImmagine(dt({ 'text/uri-list': 'x', 'text/html': 'y' })), true);
  assert.equal(I.forseImmagine(dt({ 'text/uri-list': 'x', Files: '' })), false);
  assert.equal(I.forseImmagine(dt({ 'text/uri-list': 'x', 'application/x-filo-riferimento': 'g' })), false);
});

// #2890 — su Windows l'immagine trascinata da una pagina porta anche il file: resta della pagina, non va all'Aiuto.
test('un\'immagine presa da una pagina si riconosce anche col file accanto, uno preso dal sistema no', () => {
  const I = globalThis.SN_INDIRIZZI_TRASCINATI;
  const dt = (tipi) => ({ types: tipi });
  assert.equal(I.daUnaPagina(dt(['text/uri-list', 'text/html', 'Files'])), true);
  assert.equal(I.daUnaPagina(dt(['text/uri-list', 'text/html'])), true);
  assert.equal(I.daUnaPagina(dt(['Files'])), false);
  assert.equal(I.daUnaPagina(dt(['text/uri-list', 'Files'])), false);
  assert.equal(I.daUnaPagina(null), false);
  assert.match(leggi('src/preload/rilascio-file.js'), /daUnaPagina\(dt\)/);
});
