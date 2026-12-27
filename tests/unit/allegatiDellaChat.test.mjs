// #1668 — il main prende gli allegati di una segnalazione dalla conversazione: i file delle righe «File:» si leggono dal
// disco coi tipi e il tetto del riquadro «Invia feedback»; quelli che non possono partire lo dicono, mai tagliati.
// Le regole pure: tests/unit/allegatiSegnalazione.test.mjs.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
require('../../src/shared/feedback.js');
require('../../src/shared/feedbackAttachTypes.js');
require('../../src/shared/allegatiSegnalazione.js');
const Allegati = require('../../src/main/services/allegatiDellaChat.js');
const CF = require('../../src/main/services/contestoFilo.js');

const dir = cartellaTemporanea('allegati-chat-');
after(() => togliCartella(dir));
const nota = join(dir, 'nota.txt');
const grande = join(dir, 'grande.log');
const pagina = join(dir, 'pagina.html');
writeFileSync(nota, 'ciao');
writeFileSync(grande, Buffer.alloc(4 * 1024 * 1024 + 1, 'a'));
writeFileSync(pagina, '<script>x</script>');

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const chat = {
  id: 'c1',
  messages: [
    { role: 'user', ts: 't1', text: `guarda\nFile: ${nota}\nFile: ${grande}\nFile: ${pagina}`, images: 1 },
  ],
};
globalThis.SN_FILO_CHATS = { get: async (id) => (id === 'c1' ? chat : null) };

test('un file della conversazione parte coi suoi byte e il suo tipo; uno troppo grande o di un tipo attivo lo dice', async () => {
  const { voci, scartati } = await Allegati.voci({ allegati: [nota, grande, pagina, join(dir, 'altro.txt')] }, 'c1');
  assert.deepEqual(scartati, ['altro.txt']);
  const [n, g, p] = voci;
  assert.equal(n.dataUrl, `data:text/plain;base64,${Buffer.from('ciao').toString('base64')}`);
  assert.equal(n.type, 'text/plain');
  assert.equal(n.problema, undefined);
  assert.match(g.problema, /troppo grande/);
  assert.equal(g.dataUrl, undefined, 'un file oltre il tetto non si legge');
  assert.equal(p.problema, 'tipo di file non ammesso');
  const r = globalThis.SN_ALLEGATI_SEGNALAZIONE.payload({ text: 'x' }, voci);
  assert.match(r.errore, /grande\.log/);
  const solo = globalThis.SN_ALLEGATI_SEGNALAZIONE.payload({ text: 'x' }, [n]);
  assert.deepEqual(solo.payload.files, [{ name: 'nota.txt', type: 'text/plain', dataUrl: n.dataUrl }]);
});

// #1830.1 — un'estensione ammessa domani parte già col suo tipo: nessuna seconda tabella da ricordarsi di aggiornare.
test('ogni estensione ammessa parte col tipo dell\'elenco dei tipi ammessi, mai con quello generico', async () => {
  const T = globalThis.SN_FEEDBACK_ATTACH;
  const ext = [...T.IMAGE_EXT, ...T.DOC_EXT];
  const file = ext.map((e) => join(dir, `ogni.${e}`));
  for (const f of file) writeFileSync(f, 'x');
  globalThis.SN_FILO_CHATS = { get: async (id) => (id === 'c1' ? chat : { id, messages: [{ role: 'user', ts: 't', text: file.map((f) => `File: ${f}`).join('\n') }] }) };
  const { voci } = await Allegati.voci({ allegati: file }, 'c-tipi');
  assert.deepEqual(voci.map((v) => v.type), ext.map((e) => T.mimeDaEstensione(e)));
  for (const v of voci) assert.equal(T.classify({ name: v.nome, type: v.type }), v.tipo === 'immagine' ? 'image' : 'file', v.nome);
  assert.doesNotMatch(readFileSync(new URL('../../src/main/services/allegatiDellaChat.js', import.meta.url), 'utf8'), /'(text|application)\//);
});

test('la stessa foto indicata come immagine e come file parte una volta; una foto che è solo un file resta', async () => {
  const storage = require('../../src/main/shim/storage');
  const incognito = storage.inIncognito;
  storage.inIncognito = () => false;
  const foto = join(dir, 'foto.png');
  const altra = join(dir, 'altra.png');
  const heic = join(dir, 'telefono.heic');
  writeFileSync(foto, Buffer.from(PNG.split(',')[1], 'base64'));
  writeFileSync(altra, Buffer.concat([Buffer.from(PNG.split(',')[1], 'base64'), Buffer.from('x')]));
  writeFileSync(heic, 'non si apre');
  const ALTRA = `data:image/png;base64,${Buffer.concat([Buffer.from(PNG.split(',')[1], 'base64'), Buffer.from('x')]).toString('base64')}`;
  const messages = [{ role: 'user', ts: 'd1', text: `queste\nFile: ${foto}\nFile: ${altra}`, images: 2 }, { role: 'user', ts: 'd2', text: `e questa\nFile: ${heic}`, images: 1 }];
  globalThis.SN_FILO_CHATS = { get: async (id) => (id === 'c1' ? chat : { id, messages }) };
  try {
    CF.ricordaImmagini('c-doppia', 'd1', [PNG, ALTRA]);
    CF.ricordaImmagini('c-doppia', 'd2', [PNG]);
    const id = async (allegati) => (await Allegati.voci({ allegati }, 'c-doppia')).voci.map((v) => v.id);
    assert.deepEqual(await id(['1', foto]), ['immagine:1']);
    assert.deepEqual(await id(['1', altra]), ['immagine:1', `file:${altra}`], 'l\'altra foto dello stesso messaggio non è un doppione');
    assert.deepEqual(await id([foto]), [`file:${foto}`], 'indicata solo come file parte come file');
    assert.deepEqual(await id(['3', heic]), ['immagine:3', `file:${heic}`], 'una foto che la chat non ha aperto non è l\'immagine 3');
  } finally {
    CF.dimentica('c-doppia');
    storage.inIncognito = incognito;
  }
});

// #1830.1 — un formato che la chat ridisegna non ha più gli stessi byte: si riconosce dalle misure, e solo se tornano.
test('un AVIF indicato in due modi parte una volta; una foto diversa accanto a un\'incollata resta', async () => {
  const storage = require('../../src/main/shim/storage');
  const incognito = storage.inIncognito;
  storage.inIncognito = () => false;
  const pngDi = (w, h) => {
    const b = Buffer.from(PNG.split(',')[1], 'base64');
    b.writeUInt32BE(w, 16);
    b.writeUInt32BE(h, 20);
    return `data:image/png;base64,${b.toString('base64')}`;
  };
  const avif = join(dir, 'scansione.avif');
  const altra = join(dir, 'altra-foto.png');
  copyFileSync(new URL('../fixtures/provenienza/xmp-ai.avif', import.meta.url), avif); // 160 x 160
  writeFileSync(altra, Buffer.from(pngDi(48, 32).split(',')[1], 'base64'));
  const messages = [
    { role: 'user', ts: 'a1', text: `questa\nFile: ${avif}`, images: 1 },
    { role: 'user', ts: 'a2', text: `queste\nFile: ${avif}`, images: 1 },
    { role: 'user', ts: 'a3', text: `queste\nFile: ${altra}`, images: 1 },
  ];
  globalThis.SN_FILO_CHATS = { get: async (id) => (id === 'c1' ? chat : { id, messages }) };
  const id = async (chatId, allegati) => (await Allegati.voci({ allegati }, chatId)).voci.map((v) => v.id);
  try {
    CF.ricordaImmagini('c-avif', 'a1', [pngDi(160, 160)]);
    assert.deepEqual(await id('c-avif', ['1', avif]), ['immagine:1']);
    CF.ricordaImmagini('c-avif2', 'a2', [pngDi(48, 32)]);
    assert.deepEqual(await id('c-avif2', ['2', avif]), ['immagine:2', `file:${avif}`], 'un\'incollata di altre misure non è quell\'AVIF');
    CF.ricordaImmagini('c-avif3', 'a3', [PNG]);
    assert.deepEqual(await id('c-avif3', ['3', altra]), ['immagine:3', `file:${altra}`]);
  } finally {
    for (const c of ['c-avif', 'c-avif2', 'c-avif3']) CF.dimentica(c);
    storage.inIncognito = incognito;
  }
});

// #1830.4 — la stessa misura non basta: quale immagine viene da quale file lo dice l'ordine del messaggio.
test('due foto ridisegnate con la stessa misura nello stesso messaggio partono tutte e due', async () => {
  const storage = require('../../src/main/shim/storage');
  const incognito = storage.inIncognito;
  storage.inIncognito = () => false;
  const rifatta = (segno) => {
    const b = Buffer.concat([Buffer.from(PNG.split(',')[1], 'base64'), Buffer.from(segno)]);
    b.writeUInt32BE(160, 16);
    b.writeUInt32BE(160, 20);
    return `data:image/png;base64,${b.toString('base64')}`;
  };
  const [prima, seconda] = ['prima.avif', 'seconda.avif'].map((n) => join(dir, n));
  for (const f of [prima, seconda]) copyFileSync(new URL('../fixtures/provenienza/xmp-ai.avif', import.meta.url), f);
  const conUna = `queste\nFile: ${prima}`;
  const messages = [
    { role: 'user', ts: 'b1', text: `${conUna}\nFile: ${seconda}`, images: 2 },
    { role: 'user', ts: 'b2', text: conUna, images: 2 },
  ];
  globalThis.SN_FILO_CHATS = { get: async (id) => (id === 'c1' ? chat : { id, messages }) };
  const id = async (chatId, allegati) => (await Allegati.voci({ allegati }, chatId)).voci.map((v) => v.id);
  try {
    CF.ricordaImmagini('c-pari', 'b1', [rifatta('a'), rifatta('b')]);
    assert.deepEqual(await id('c-pari', ['1', seconda]), ['immagine:1', `file:${seconda}`]);
    assert.deepEqual(await id('c-pari', ['2', prima]), ['immagine:2', `file:${prima}`]);
    assert.deepEqual(await id('c-pari', ['1', prima]), ['immagine:1']);
    assert.deepEqual(await id('c-pari', ['1', '2', prima, seconda]), ['immagine:1', 'immagine:2']);
    // Una incollata accanto non ha un percorso: con la stessa misura non si sa quale delle due sia il file.
    CF.ricordaImmagini('c-pari2', 'b2', [rifatta('c'), rifatta('d')]);
    assert.deepEqual(await id('c-pari2', ['3', prima]), ['immagine:3', `file:${prima}`]);
    // Di misura diversa sì, qualunque posto abbia.
    CF.ricordaImmagini('c-pari3', 'b2', [PNG, rifatta('d')]);
    assert.deepEqual(await id('c-pari3', ['4', prima]), ['immagine:4']);
  } finally {
    for (const c of ['c-pari', 'c-pari2', 'c-pari3']) CF.dimentica(c);
    storage.inIncognito = incognito;
  }
});

test('le misure di PNG e JPEG le legge un lettore solo, anche con byte di riempimento e marcatori senza lunghezza', () => {
  const { puoEssereIlRidisegno: stessa } = require('../../src/main/services/misureFoto.js');
  const { pixelDichiarati } = require('../../src/main/services/improntaPixel.js');
  const M = globalThis.SN_MISURE_IMMAGINE;
  const url = (b) => `data:image/x;base64,${b.toString('base64')}`;
  const sof = [0xff, 0xc0, 0, 17, 8, 1, 0, 0, 32, 3]; // 32 x 256
  const ico = Buffer.from([0, 0, 1, 0, 1, 0, 32, 0, ...Array(14).fill(0)]);
  for (const mezzo of [[], [0xff, 0xff], [0xff, 0x01], [0xff, 0xd0, 0xff, 0xe0, 0, 4, 0, 0], [0, 0]]) {
    const b = Buffer.from([0xff, 0xd8, ...mezzo, ...sof]);
    assert.deepEqual(M.di(b), { w: 32, h: 256, componenti: 3 }, String(mezzo));
    assert.equal(pixelDichiarati(b), 32 * 256, String(mezzo));
    assert.equal(stessa(url(b), url(ico)), true, String(mezzo));
  }
  assert.deepEqual(M.di(Buffer.from(PNG.split(',')[1], 'base64')), { w: 1, h: 1 });
  assert.equal(M.di(Buffer.alloc(0)), null);
  assert.equal(pixelDichiarati(Buffer.from('ciao')), 0);
  // Nessun altro file si rilegge l'intestazione di un JPEG da sé per le misure.
  for (const f of ['main/services/misureFoto.js', 'main/services/improntaPixel.js', 'shared/marchiInvisibili.js']) {
    assert.doesNotMatch(readFileSync(new URL(`../../src/${f}`, import.meta.url), 'utf8'), /0xc[048c]|IHDR' *\)/, f);
  }
});

test('le misure di BMP, icone e JPEG si leggono dai byte, e una foto grande si confronta rimpicciolita', () => {
  const { puoEssereIlRidisegno: stessa } = require('../../src/main/services/misureFoto.js');
  const url = (b) => `data:image/x;base64,${b.toString('base64')}`;
  const bmp = Buffer.alloc(54);
  bmp.write('BM', 0, 'latin1');
  bmp.writeUInt32LE(40, 14);
  bmp.writeInt32LE(4096, 18);
  bmp.writeInt32LE(-1000, 22); // altezza negativa: righe dall'alto
  const ico = Buffer.from([0, 0, 1, 0, 1, 0, 32, 0, ...Array(14).fill(0)]);
  const jpeg = (w, h) => Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255, 3]);
  assert.equal(stessa(url(jpeg(2048, 500)), url(bmp)), true);
  assert.equal(stessa(url(jpeg(2048, 700)), url(bmp)), false);
  assert.equal(stessa(url(jpeg(32, 256)), url(ico)), true);
  for (const rotto of ['', 'x', 'BM', '\u0000\u0000\u0001\u0000', 'xxxxftypispe']) {
    assert.equal(stessa(url(jpeg(32, 256)), url(Buffer.from(rotto, 'latin1'))), false, JSON.stringify(rotto));
    assert.equal(stessa(url(Buffer.from(rotto, 'latin1')), url(ico)), false, JSON.stringify(rotto));
  }
});

test('le immagini e la schermata arrivano dalla memoria della chat, non da altre chat', async () => {
  // Il main tiene le foto della chat finché possono tornare al modello: qui le mette come farebbe l'archivio.
  const storage = require('../../src/main/shim/storage');
  const incognito = storage.inIncognito;
  storage.inIncognito = () => false;
  try {
    CF.ricordaImmagini('c1', 't1', [PNG]);
    CF.ricordaSchermata('c1', { dataUrl: PNG, nome: 'Calcolatrice' });
    const { voci } = await Allegati.voci({ allegati: ['1', 'schermata'] }, 'c1');
    assert.deepEqual(voci.map((v) => [v.id, v.dataUrl === PNG]), [['immagine:1', true], ['schermata', true]]);
    const altra = await Allegati.voci({ allegati: ['1', 'schermata'] }, 'c2');
    assert.deepEqual(altra.voci, []);
    assert.deepEqual(altra.scartati, ['immagine 1', 'schermata']);
    const ant = await Allegati.anteprima({ allegati: ['1', nota] }, 'c1');
    assert.equal(ant.allegati[0].anteprima, PNG);
    assert.equal(ant.allegati[1].anteprima, undefined);
    assert.deepEqual(ant.limiti, { immagini: 5, file: 5, byte: 4 * 1024 * 1024 });
    CF.dimentica('c1');
    assert.equal(CF.schermataDi('c1'), null);
  } finally {
    storage.inIncognito = incognito;
  }
});
