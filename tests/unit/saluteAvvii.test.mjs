// #4268 — un programma spento all'accensione torna com'era, e ciò che non si riconosce non si dà al modello. Il registro di
// Windows e launchctl veri qui non ci sono: di Windows si prova la lettura della risposta, del Mac i comandi lanciati.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
require('../../src/shared/saluteComputer.js');
const A = require('../../src/main/services/salute/avvii.js');

test('Linux: spegnere nasconde la voce, riaccendere riporta il file com\'era', async () => {
  const dir = cartellaTemporanea('filo-salute-avvii-');
  const testo = '[Desktop Entry]\nName=Spotify\nExec=/usr/bin/spotify --minimized\nHidden=false\nX-Mio=1\n';
  writeFileSync(join(dir, 'spotify.desktop'), testo);
  writeFileSync(join(dir, 'spento.desktop'), testo.replace('Hidden=false', 'Hidden=true'));
  const [v, ...altri] = await A.elencoLinux(dir);
  assert.equal(altri.length, 0);
  assert.deepEqual([v.nome, v.conosciuto], ['Spotify', true]);
  const r = await A.cambiaLinux(v, false, '', dir);
  assert.equal(r.ok, true);
  assert.deepEqual(await A.elencoLinux(dir), []);
  assert.equal((await A.cambiaLinux(v, true, r.prima, dir)).ok, true);
  assert.equal(readFileSync(join(dir, 'spotify.desktop'), 'utf8'), testo);
});

test('Windows: gli spenti non contano, quelli di sistema si contano soltanto, uno senza nome non va al modello', () => {
  const voci = A.daWindows([
    { dove: 'registro', chiave: 'Spotify', mio: 1, spento: 0, file: 'Spotify.exe', prodotto: 'Spotify', editore: 'Spotify AB' },
    { dove: 'registro', chiave: 'Steam', mio: 1, spento: 1, file: 'steam.exe', prodotto: 'Steam' },
    { dove: 'registro', chiave: 'SecurityHealth', mio: 0, spento: 0, file: 'SecurityHealthSystray.exe', prodotto: 'Windows' },
    { dove: 'cartella', chiave: 'password banca.txt', mio: 1, spento: 0, file: '', prodotto: '' },
  ], [{ nome: 'C:\\Programmi\\Spotify.exe', quando: 1000 }]);
  assert.deepEqual(voci.map((v) => [v.chiave, v.mio, v.conosciuto, v.ultimoUso]), [['Spotify', true, true, 1000], ['SecurityHealth', false, false, null], ['password banca.txt', true, false, null]]);
});

test('Windows: chi parte dal suo aggiornatore porta il suo nome, e chi è lanciato da un altro comando non si riconosce', () => {
  const riga = (chiave, file) => ({ dove: 'registro', chiave, mio: 1, spento: 0, file, prodotto: '', editore: '' });
  const voci = A.daWindows([riga('Discord', 'Update.exe'), riga('com.squirrel.slack.slack', 'Update.exe'), riga('Scansione', 'rundll32.exe')], [{ nome: 'Discord.exe', quando: 1000 }]);
  assert.deepEqual(voci.map((v) => [v.nome, v.conosciuto, v.ultimoUso]), [['Discord', true, 1000], ['slack', true, null], ['Scansione', false, null]]);
});

test('Mac: si spengono e si riaccendono gli agenti dell\'utente, e quelli già spenti non si contano', { skip: typeof process.getuid !== 'function' }, async () => {
  const dir = cartellaTemporanea('filo-salute-agenti-');
  for (const n of ['a', 'b']) writeFileSync(join(dir, `${n}.plist`), n);
  const detti = [];
  const lancia = async (file, args) => {
    detti.push([file, ...args].join(' '));
    if (args[0] === 'print-disabled') return { ok: true, out: '\t"com.b" => disabled\n' };
    if (args[0] === '-convert') return { ok: true, out: JSON.stringify({ Label: /a\.plist$/.test(args[4]) ? 'com.a' : 'com.b', RunAtLoad: true, Program: '/Applications/Nota.app/Contents/MacOS/nota' }) };
    return { ok: true, out: '' };
  };
  const voci = await A.elencoMac(dir, lancia);
  assert.deepEqual(voci.map((v) => [v.chiave, v.nome]), [['com.a', 'Nota']]);
  await A.cambiaMac(voci[0], false, lancia);
  await A.cambiaMac(voci[0], true, lancia);
  assert.deepEqual(detti.slice(-2), [`/bin/launchctl disable gui/${process.getuid()}/com.a`, `/bin/launchctl enable gui/${process.getuid()}/com.a`]);
});
