// #1830.1, giro 2 — due foto diverse, in un formato che la chat ridisegna, date nello stesso messaggio e con la stessa
// misura: la prima indicata per numero e la seconda per percorso sono due foto, e devono partire tutte e due.

import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';

const require = createRequire(import.meta.url);

test('r4 due AVIF diversi della stessa misura nello stesso messaggio: il secondo indicato come file non sparisce', () => {
  require('../../../src/shared/constants.js');
  require('../../../src/shared/allegatiSegnalazione.js');
  const { puoEssereIlRidisegno } = require('../../../src/main/services/misureFoto.js');
  const A = globalThis.SN_ALLEGATI_SEGNALAZIONE;

  const avif = readFileSync('tests/fixtures/provenienza/xmp-ai.avif');
  const i = avif.indexOf('ispe');
  const altro = Buffer.concat([avif, Buffer.from('un\'altra foto')]);
  // Della PNG conta solo la misura, che sta nei primi 24 byte: è quella dell'AVIF.
  const png = (grigio) => {
    const b = Buffer.alloc(40, grigio);
    b.writeUInt32BE(0x89504e47, 0);
    avif.copy(b, 16, i + 8, i + 16);
    return `data:image/png;base64,${b.toString('base64')}`;
  };
  const inv = A.inventario([{ role: 'user', images: 2, text: 'due foto\nFile: /a/uno.avif\nFile: /a/due.avif' }], () => [png(60), png(200)]);
  const { voci } = A.scegli({ allegati: ['1', '/a/due.avif'] }, inv, null);
  const pronte = voci.map((v) => (v.tipo === 'file'
    ? { ...v, tipo: 'immagine', byte: altro.length, dataUrl: `data:image/avif;base64,${altro.toString('base64')}` } : v));
  expect(A.senzaDoppioni(pronte, puoEssereIlRidisegno).map((v) => v.id)).toEqual(['immagine:1', 'file:/a/due.avif']);
});
