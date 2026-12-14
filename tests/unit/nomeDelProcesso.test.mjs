// Sentinella: su Windows Gestione attività mostra la descrizione del file di Filo.exe, e deve dire «Filo» (#3184).
// Il valore si calcola col codice vero di electron-builder; la frase lunga resta nel commento del .desktop su Linux.
// Sull'eseguibile prodotto lo rilegge il passo di release.yml controllato qui.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const { AppInfo } = require('app-builder-lib/out/appInfo.js');
const { LinuxTargetHelper } = require('app-builder-lib/out/targets/LinuxTargetHelper.js');
const { deepAssign } = require('builder-util');

function appInfo() {
  const metadata = deepAssign({}, pkg, pkg.build.extraMetadata);
  return new AppInfo({ metadata, config: pkg.build });
}

test('Filo.exe, installatore e disinstallatore hanno descrizione del file «Filo»', () => {
  const info = appInfo();
  // Filo.exe prende description || productName; l'installatore NSIS prende description e basta.
  assert.equal(info.description || info.productName, 'Filo');
  assert.equal(info.description, 'Filo');
  assert.equal(info.productName, 'Filo');
});

test('la descrizione lunga resta nel commento della voce di menu su Linux', () => {
  const info = appInfo();
  const opzioni = { ...pkg.build.linux, ...pkg.build.appImage };
  const commento = LinuxTargetHelper.prototype.getDescription.call({ packager: { appInfo: info } }, opzioni);
  assert.match(commento, /browser AI-native/);
});

test('la release per Windows rilegge la descrizione del file sugli eseguibili prodotti', () => {
  const yml = readFileSync(join(ROOT, '.github', 'workflows', 'release.yml'), 'utf8');
  const job = yml.slice(yml.search(/^\s{2}release:\s*$/m));
  const build = job.search(/run:\s*npm run release\s*$/m);
  const at = job.search(/-\s+name:\s*Gli eseguibili per Windows si chiamano col nome dell'app\?/);
  assert.ok(build >= 0 && at > build, 'il controllo deve stare nel job di Windows, dopo la costruzione');
  const passo = job.slice(at).split(/\n\s{6}-\s+name:/)[0];
  assert.match(passo, /VersionInfo\.FileDescription/);
  assert.match(passo, /Filo-Setup\.exe/);
  assert.match(passo, /win-unpacked/);
  assert.match(passo, /exit 1/);
});
