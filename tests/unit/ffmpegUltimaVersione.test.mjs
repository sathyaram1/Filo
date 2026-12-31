// #3781 — una versione vecchia di ffmpeg si vede: esce una più recente e nasce un feedback, una volta sola.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { controllaFfmpeg, parti } from '../../scripts/ffmpeg-ultima-versione.mjs';

const { FFMPEG_VERSIONE } = createRequire(import.meta.url)('../../src/main/services/ytdlp.js');
const etichette = (...nomi) => nomi.map((n, i) => `${String(i).padStart(40, 'a')}\trefs/tags/${n}`).join('\n');

async function corsa(leggi, versione, arriva = true) {
  const allarmi = [];
  const righe = [];
  const codice = await controllaFfmpeg({ versione, leggi, avvisa: async (...a) => { allarmi.push(a); return arriva; }, log: (r) => righe.push(r) });
  return { codice, allarmi, registro: righe.join('\n') };
}

test('la versione che Filo scarica davvero, con una più recente uscita, apre un feedback che le nomina tutte e due', async () => {
  const [major, minor, patch] = parti(FFMPEG_VERSIONE);
  const nuova = `${major}.${minor}.${patch + 1}`;
  const r = await corsa(async () => etichette(`n${major}.${minor}.${patch}`, `n${nuova}`, `n${nuova}^{}`));
  assert.equal(r.codice, 0);
  assert.equal(r.allarmi.length, 1);
  const [titolo, testo, chiavi] = r.allarmi[0];
  assert.ok(titolo.includes(nuova) && testo.includes(nuova) && titolo.includes(`${major}.${minor}.${patch}`));
  assert.deepEqual(chiavi, [`strumenti:ffmpeg-${major}.${minor}.${patch}`]);
  assert.equal((await corsa(async () => etichette(`n${nuova}`), undefined, false)).codice, 1, 'un allarme non arrivato si vede');
});

test('in pari niente allarme: le versioni di sviluppo non contano, e 8.10 viene dopo 8.9', async () => {
  for (const [versione, ...nomi] of [['n8.1.2', 'n8.1.2', 'n8.2-dev', 'n8.1', 'v0.6.1', 'ffmpeg-0.5'], ['8.10', 'n8.9.3', 'n8.10']]) {
    const r = await corsa(async () => etichette(...nomi), versione);
    assert.deepEqual([r.codice, r.allarmi.length], [0, 0]);
    assert.match(r.registro, /in pari/);
  }
});

test('rete giù o risposta vuota: nessun allarme, e il registro lo dice', async () => {
  for (const leggi of [async () => { throw new Error('Could not resolve host'); }, async () => '']) {
    const r = await corsa(leggi);
    assert.deepEqual([r.codice, r.allarmi.length], [0, 0]);
    assert.match(r.registro, /::warning::.*non so se/);
  }
});
