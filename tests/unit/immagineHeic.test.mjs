// Foto HEIC e video HEVC aperti da Filo stesso, senza i decodificatori del sistema (#1829, D-368): una HEIC vera si apre
// rimpicciolita, il primo fotogramma di un MOV dell'iPhone diventa un'immagine e segue la rotazione del telefono.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { movHevc } from '../fixtures/nomi-file/movHevc.mjs';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const H = require(join(__dirname, '..', '..', 'src', 'main', 'services', 'immagineHeic.js'));
const FIXTURE = join(__dirname, '..', 'fixtures');

const luminosita = ({ data }) => {
  let s = 0;
  for (let i = 0; i < data.length; i += 4) s += data[i] + data[i + 1] + data[i + 2];
  return s / (data.length / 4) / 3;
};

test('una foto HEIC vera si apre in pixel, col lato lungo entro quello chiesto', async () => {
  const px = await H.decodifica(readFileSync(join(FIXTURE, 'provenienza', 'xmp-ai.heic')), 64);
  assert.equal(px.channels, 4);
  assert.ok(px.width > 0 && px.width <= 64 && px.height > 0 && px.height <= 64, `${px.width}x${px.height}`);
  assert.equal(px.data.length, px.width * px.height * 4);
});

// Una cartella di foto su un computer lento: il tempo massimo di ognuna parte al suo turno, non quando arriva.
test('più foto chieste insieme si aprono tutte, anche se in totale ci vuole più del tempo massimo di una', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const foto = readFileSync(join(FIXTURE, 'provenienza', 'xmp-ai.heic'));
  const chieste = [64, 64, 64].map((lato) => H.decodifica(foto, lato));
  for (const c of chieste) {
    assert.ok((await c).width > 0);
    t.mock.timers.tick(20_000);
  }
});

test('la libreria delle HEIC (LGPL 3) resta un file a parte nei pacchetti, che si può sostituire', () => {
  const { build } = JSON.parse(readFileSync(join(__dirname, '..', '..', 'package.json'), 'utf8'));
  assert.ok((build.asarUnpack || []).includes('node_modules/libheif-js/**'));
});

test('una HEIC che ha solol\'intestazione non si apre: rifiuto, non un\'immagine vuota', async () => {
  const finta = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic\0\0\0\0mif1heic', 'latin1'), Buffer.alloc(64)]);
  await assert.rejects(H.decodifica(finta, 512));
});

test('il primo fotogramma di un MOV in HEVC diventa un\'immagine vera', async () => {
  const dir = cartellaTemporanea('filo-hevc-');
  try {
    const p = join(dir, 'IMG_4521.MOV');
    writeFileSync(p, movHevc());
    const px = await H.fotogrammaHevc(p, 512);
    assert.deepEqual([px.width, px.height], [320, 240]);
    const l = luminosita(px);
    assert.ok(l > 20 && l < 235, `luminosità ${l}: il fotogramma è vuoto`);
  } finally { togliCartella(dir); }
});

test('un MOV girato in verticale esce in verticale, come lo mostra il telefono', async () => {
  const dir = cartellaTemporanea('filo-hevc-');
  try {
    const buf = movHevc();
    const i = buf.indexOf('tkhd', 0, 'latin1');
    assert.ok(i > 0);
    const m = i + 4 + (buf[i + 4] === 1 ? 52 : 40);
    // La matrice dell'iPhone tenuto dritto: 90° in senso orario.
    buf.writeInt32BE(0, m); buf.writeInt32BE(0x10000, m + 4); buf.writeInt32BE(-0x10000, m + 12); buf.writeInt32BE(0, m + 16);
    const p = join(dir, 'IMG_4522.MOV');
    writeFileSync(p, buf);
    const px = await H.fotogrammaHevc(p, 512);
    assert.deepEqual([px.width, px.height], [240, 320]);
  } finally { togliCartella(dir); }
});

test('un video che non è HEVC, o un file che non è un video, non dà un fotogramma: null', async () => {
  const dir = cartellaTemporanea('filo-hevc-');
  try {
    const p = join(dir, 'clip.mp4');
    const buf = movHevc();
    const k = buf.indexOf('hvc1', 0, 'latin1');
    buf.write('avc1', k, 'latin1');
    writeFileSync(p, buf);
    assert.equal(await H.fotogrammaHevc(p, 512), null);
    writeFileSync(p, 'non sono un video');
    assert.equal(await H.fotogrammaHevc(p, 512), null);
  } finally { togliCartella(dir); }
});
