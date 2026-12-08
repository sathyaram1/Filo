// Sentinella (#2966): il Filo installato porta l'ID di build.appId, quello avviato dai sorgenti un altro, così i collegamenti
// che Electron crea da sé nel menu Start non danno l'icona di Electron alla barra di Windows del Filo installato.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const RADICE = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { idApp } = require(join(RADICE, 'src', 'main', 'idApp.js'));
const pkg = JSON.parse(readFileSync(join(RADICE, 'package.json'), 'utf8'));
const { build } = pkg;

// electron-builder scrive author.name come azienda di Filo.exe e come editore fra i programmi installati: senza, resta
// il «GitHub, Inc.» dell'eseguibile di Electron.
test('le proprietà di Filo.exe portano il nome di Filo, non quello di Electron', () => {
  assert.equal(pkg.author?.name, build.productName);
});

test('impacchettato l’ID è build.appId, dai sorgenti è un altro', () => {
  assert.equal(idApp({ isPackaged: true }), build.appId);
  assert.notEqual(idApp({ isPackaged: false }), build.appId);
  assert.ok(idApp({ isPackaged: false }).startsWith(`${build.appId}.`));
});

test('main.js chiede l’ID a idApp invece di scriverlo', () => {
  const main = readFileSync(join(RADICE, 'src', 'main', 'main.js'), 'utf8');
  assert.match(main, /setAppUserModelId\(require\('\.\/idApp'\)\.idApp\(app\)\)/);
  assert.doesNotMatch(main, /ai\.filo\.desktop/);
});
