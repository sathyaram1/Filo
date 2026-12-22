// Sentinella: le librerie che Filo installa e quelle che ne costruiscono i pacchetti (#2264). Senza rete: legge il lock.
// Gli `overrides` di package.json alzano le transitive che electron-updater ed electron-builder tengono ferme su una
// versione vulnerabile: tolti, o sostituiti da un lock rifatto senza di loro, `npm audit` torna rosso e nessuno lo guarda.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const json = (f) => JSON.parse(readFileSync(join(ROOT, f), 'utf8'));
const semver = require('semver');

// Gli intervalli degli avvisi (`npm audit`), non le versioni installate: un aggiornamento non li tocca.
const VULNERABILI = {
  'builder-util-runtime': '<9.7.0',
  'js-yaml': '>=4.0.0 <=4.3.1',
  semver: '>=7.0.0 <=7.8.5',
  tar: '<=8.0.1',
  plist: '<5.0.1',
  minimatch: '>=7.0.0 <=11.0.7',
};

test('nessuna copia di una libreria nel lock sta in un intervallo vulnerabile', () => {
  const trovate = new Set();
  const cattive = [];
  for (const [percorso, v] of Object.entries(json('package-lock.json').packages)) {
    const nome = percorso.split('node_modules/').pop();
    if (!Object.hasOwn(VULNERABILI, nome)) continue;
    trovate.add(nome);
    if (semver.satisfies(v.version, VULNERABILI[nome])) cattive.push(`${percorso} ${v.version}`);
  }
  assert.ok(trovate.has('js-yaml') && trovate.has('builder-util-runtime'), 'la scansione del lock non vede la catena di electron-updater');
  assert.deepEqual(cattive, [], 'versioni con avvisi noti: vedi `npm audit` e gli `overrides` di package.json');
});

// Una chiave rinominata fra due versioni ferma la costruzione solo in pubblicazione (linux.desktop, dalla 25 alla 26).
test('la ricetta dei pacchetti è quella che accetta l\'electron-builder installato', async () => {
  const { validateConfiguration } = require('app-builder-lib/out/util/config/config.js');
  await validateConfiguration(json('package.json').build, { isEnabled: false });
  await assert.rejects(validateConfiguration({ linux: { desktop: { StartupWMClass: 'Filo' } } }, { isEnabled: false }),
    /linux\.desktop/, 'il controllo dello schema lascia passare una chiave che non esiste');
});
