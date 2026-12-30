// #1815 — Di un video in alta definizione si legge solo l'audio, a tratti: chi lo legge intero finisce la memoria e la
// trascrizione non parte. La decodifica vera la prova tests/trascrivi-audio.spec.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mp4DiSilenzio } from '../helpers/mp4Finto.mjs';

const require = createRequire(import.meta.url);
require('../../src/shared/tracciaAudio.js');

async function letto(file) {
  let byte = 0;
  const leggi = async (tratti) => {
    for (const [, n] of tratti) byte += n;
    return new Uint8Array(Buffer.concat(tratti.map(([da, n]) => file.subarray(da, da + n))));
  };
  const traccia = await globalThis.SN_TRACCIA_AUDIO.apri(leggi, file.length);
  const parti = [];
  for (const parte of (traccia ? traccia.parti : [])) parti.push(await parte());
  return { traccia, parti, byte };
}

test('un\'ora di video: i tratti fanno tutta la traccia audio, e il video non si legge', async () => {
  const video = 20 * 1024 * 1024;
  const { traccia, parti, byte } = await letto(mp4DiSilenzio(3600, video));
  assert.equal(Math.round(traccia.secondi), 3600);
  assert.equal(parti.length, 12, 'un tratto ogni cinque minuti');
  assert.ok(byte < video / 10, `letti ${byte} byte`);
  // Ogni tratto è un file AAC: testate di 7 byte e fotogrammi uno dietro l'altro, nessuno perso.
  let fotogrammi = 0;
  for (const p of parti) {
    for (let i = 0; i < p.length; fotogrammi++) {
      assert.equal(p[i] === 0xff && p[i + 1] === 0xf1, true, 'la testata è al suo posto');
      i += ((p[i + 3] & 3) << 11) | (p[i + 4] << 3) | (p[i + 5] >> 5);
    }
  }
  assert.equal(fotogrammi, Math.ceil(3600 * 16000 / 1024));
});

test('un file rotto o di un altro formato si lascia alla decodifica intera', async () => {
  const buono = mp4DiSilenzio(10);
  for (const f of [buono.subarray(0, buono.length - 100), Buffer.from('OggS'.padEnd(200, 'x')), Buffer.alloc(8), Buffer.alloc(200)]) {
    assert.equal((await letto(f)).traccia, null);
  }
});
