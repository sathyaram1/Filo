// #2935 — la riga «Conferma chiesta» e quella del comando eseguito dicono il testo intero: si accorciano solo oltre la
// misura di una riga d'archivio, coi puntini e l'intero all'hover. Prova d'uso: tests/chat-comando-intero.spec.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
for (const f of ['contenutoEsterno.js', 'nomiFile.js', 'timeFormat.js', 'actionLevels.js', 'sistema.js', 'esitoAzione.js', 'righeAttivita.js', 'chatArchive.js']) {
  require(join(ROOT, 'src', 'shared', f));
}
const E = globalThis.SN_ESITO;
const RA = globalThis.SN_RIGHE_ATTIVITA;

const SPIEGA = 'Creo una cartella nuova dentro quella dei progetti, con un nome lungo che descrive per bene il contenuto, così la ritrovi subito anche fra un anno';

test('la riga «Conferma chiesta» dice la domanda intera, senza puntini né hover di ripiego', () => {
  const r = RA.rigaConfermaChiesta({ text: SPIEGA, parti: [{ citazione: SPIEGA }] }, 'ESEGUI_COMANDO');
  assert.equal(r.text, `Conferma chiesta · «${SPIEGA}»`);
  assert.deepEqual(r.parti, ['Conferma chiesta · ', { citazione: SPIEGA }]);
  assert.equal(r.title, undefined);
});

test('una domanda più lunga di una riga d\'archivio si vede tagliata e intera all\'hover', () => {
  const lunga = 'parola '.repeat(80).trim();
  const r = RA.rigaConfermaChiesta({ text: lunga, parti: [{ citazione: lunga }] }, 'ESEGUI_COMANDO');
  assert.ok(r.text.length <= E.MAX_RIGA + 'Conferma chiesta · '.length + 2, r.text);
  assert.match(r.text, /…»$/);
  assert.equal(r.title, `«${lunga}»`);
});

test('riaperta, il comando eseguito si legge intero nella sua riga', () => {
  const cmd = `ls -la "/home/utente/Documenti/progetti/${'cartella-dal-nome-lungo-'.repeat(4)}fine"`;
  const r = RA.rigaArchivio({ type: 'ESEGUI_COMANDO', comando: cmd, _executed: true, _output: {} });
  assert.equal(r.text, `Comando eseguito · ${cmd}`);
  const v = E.voceArchivio({ type: 'ESEGUI_COMANDO', comando: cmd, _executed: true, _output: {} });
  assert.equal(E.rigaDellaVoce(v).testo, `Comando eseguito · ${cmd}`);
});
