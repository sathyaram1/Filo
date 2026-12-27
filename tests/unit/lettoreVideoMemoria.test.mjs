// #3491 — cancellata la cronologia di un sito, Filo non ricorda più il punto e i pezzi dei suoi video: nemmeno di quello
// ancora aperto, e nemmeno se la visita cancellata non era l'ultima della scheda.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const require = createRequire(import.meta.url);
const base = mkdtempSync(join(tmpdir(), 'filo-video-visti-'));
process.env.FILO_USER_DATA = base;
require('../../src/shared/lettoreVideo.js');
const Lettore = require('../../src/main/services/lettoreVideo.js');
test.after(() => rmSync(base, { recursive: true, force: true }));

const punti = () => { Lettore.scrivi(); return JSON.parse(readFileSync(join(base, 'video-visti.json'), 'utf8')).video.map((v) => v.stato.t).sort((a, b) => a - b); };
const guarda = (id, url, t) => Lettore.salva({ id, url, incognito: false }, { t, durata: 3600 });

test('cancellare un sito dimentica i suoi video, e solo quelli', () => {
  guarda('w:1', 'https://video.corso.it/uno.mp4', 100);
  guarda('w:2', 'https://altro.example/due.mp4', 200);
  guarda('f:3', 'file:///home/anna/festa.mp4', 300);
  assert.deepEqual(punti(), [100, 200, 300]);
  Lettore.dimentica({ t0: -Infinity, t1: Infinity, sito: 'corso.it' });
  assert.deepEqual(punti(), [200, 300]);
  assert.ok(!readFileSync(join(base, 'video-visti.json'), 'utf8').includes('altro'), 'il nome di un sito non si scrive in chiaro');
  Lettore.dimentica({ t0: 0, t1: Date.now() + 1000 });
  assert.deepEqual(punti(), []);
});
