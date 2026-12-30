// Electron mancante o a metà scarico davanti agli unit (#1420): nessuna prova lancia install.js, chi apre il motore esce
// col comando per rimetterlo, le prove di sola logica girano, l'avviso compare una volta. Regole: scripts/lib/motore-electron.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';

import { REPO_ROOT } from '../../scripts/run-unit-tests.mjs';
import { statoDelMotore, comandoPerIlMotore, binarioPer, testiDelMotore, cartellaDiElectron } from '../../scripts/lib/motore-electron.mjs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { TETTO_ATTESA_MS } from '../helpers/attese.mjs';

const LANCIATORE = join(REPO_ROOT, 'scripts', 'run-unit-tests.mjs');
const VERSIONE = '44.10.2';
// Il vero index.js di Electron, dove lo trova chi gira qui (una copia del repo può avere node_modules più su). Solo
// risolto, mai eseguito: eseguito, scaricherebbe il motore.
const INDEX_VERO = join(cartellaDiElectron(REPO_ROOT), 'index.js');

// Su Mac il binario sta in fondo a Electron.app.
const metti = (f) => { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, ''); };

/** Un pacchetto electron finto col vero index.js e un install.js che lascia un segno se parte. */
function pacchetto(casa, { percorso = null, inDist = null, binario = false } = {}) {
  const el = join(casa, 'node_modules', 'electron');
  mkdirSync(join(el, 'dist'), { recursive: true });
  writeFileSync(join(el, 'package.json'), JSON.stringify({ name: 'electron', version: VERSIONE, main: 'index.js' }));
  writeFileSync(join(el, 'index.js'), readFileSync(INDEX_VERO, 'utf8'));
  writeFileSync(join(el, 'install.js'), `require('fs').writeFileSync(${JSON.stringify(join(casa, 'install-partito'))}, ''); process.exit(1);\n`);
  if (percorso !== null) writeFileSync(join(el, 'path.txt'), percorso);
  if (inDist !== null) writeFileSync(join(el, 'dist', 'version'), inDist);
  if (binario) metti(join(el, 'dist', binarioPer()));
  return el;
}

/** Due prove nella cartella: una apre il motore come fa chi lo lancia, una chiede il modulo come un file di src/main. */
function prove(casa) {
  const dir = join(casa, 'prove');
  mkdirSync(dir, { recursive: true });
  const testa = "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { createRequire } from 'node:module';\n"
    + "import { spawnSync } from 'node:child_process';\nconst require = createRequire(import.meta.url);\n";
  writeFileSync(join(dir, 'a-motore.test.mjs'), `${testa}test('apre il motore', () => {\n`
    + "  const r = spawnSync(require('electron'), ['--version']);\n  if (r.error) throw r.error;\n});\n");
  // promisify(execFile) lontano dal motore dà ancora { stdout, stderr }: col precaricato dava solo stdout.
  writeFileSync(join(dir, 'b-logica.test.mjs'), `${testa}import { execFile } from 'node:child_process';\n`
    + "import { promisify } from 'node:util';\ntest('sola logica', async () => {\n"
    + "  assert.equal(typeof require('electron'), 'string');\n  assert.equal(1 + 1, 2);\n"
    + "  const { stdout, stderr } = await promisify(execFile)(process.execPath, ['-e', 'console.log(42)']);\n"
    + "  assert.equal(stdout.trim(), '42');\n  assert.equal(stderr, '');\n});\n");
  return dir;
}

function corsa(casa, el, extra = {}, args = []) {
  const env = { ...process.env, FILO_UNIT_DIR: join(casa, 'prove'), FILO_UNIT_ELECTRON: el, ...extra };
  delete env.NODE_TEST_CONTEXT;
  if (!('ELECTRON_OVERRIDE_DIST_PATH' in extra)) delete env.ELECTRON_OVERRIDE_DIST_PATH;
  return spawnSync(process.execPath, [LANCIATORE, ...args], { env, cwd: REPO_ROOT, encoding: 'utf8', timeout: TETTO_ATTESA_MS });
}

const comando = comandoPerIlMotore({ versione: VERSIONE }).replace(/[.]/g, '\\.');

test('Electron mancante: nessun install.js parte, chi apre il motore esce col comando, la logica passa, l\'avviso una volta', () => {
  senzaMotore({});
});

test('Electron a metà scarico: nessun install.js parte, chi apre il motore esce col comando, la logica passa, l\'avviso una volta', () => {
  senzaMotore({ percorso: binarioPer(), inDist: VERSIONE });
});

function senzaMotore(opzioni) {
  {
    const casa = cartellaTemporanea('filo-motore-mancante-');
    try {
      const el = pacchetto(casa, opzioni);
      prove(casa);
      for (const [modo, extra] of [['un gruppo', {}], ['a gruppi', { FILO_UNIT_TETTO_RIGA: '1' }]]) {
        const r = corsa(casa, el, extra);
        const uscita = `${r.stdout}\n${r.stderr}`;
        assert.equal(existsSync(join(casa, 'install-partito')), false, `${modo}: una prova ha lanciato install.js\n${uscita}`);
        assert.equal((uscita.match(/\[test:unit\] Electron non è pronto/g) || []).length, 1, `${modo}: l'avviso una volta\n${uscita}`);
        assert.match(uscita, new RegExp(`\\[test:unit\\] Electron non è pronto: .*Rimettilo con \`${comando}\``));
        assert.match(r.stdout, /^ok \d+ - sola logica$/m, `${modo}\n${uscita}`);
        assert.match(r.stdout, /^not ok \d+ - apre il motore$/m, `${modo}\n${uscita}`);
        assert.match(r.stdout, new RegExp(`Questa prova apre Electron, che non è pronto: .*Rimettilo con \`${comando}\` e rilancia`), uscita);
        assert.equal(r.status, 1);
      }
    } finally {
      togliCartella(casa);
    }
  }
}

test('con ELECTRON_OVERRIDE_DIST_PATH il controllo guarda la cartella scelta: senza binario lì, stesso avviso e nessun install.js', () => {
  const casa = cartellaTemporanea('filo-motore-scelto-');
  try {
    const el = pacchetto(casa, { percorso: binarioPer(), inDist: VERSIONE, binario: true });
    prove(casa);
    const altrove = join(casa, 'altrove');
    mkdirSync(altrove);
    const r = corsa(casa, el, { ELECTRON_OVERRIDE_DIST_PATH: altrove });
    const uscita = `${r.stdout}\n${r.stderr}`;
    assert.equal(existsSync(join(casa, 'install-partito')), false);
    assert.match(uscita, /Electron non è pronto: ELECTRON_OVERRIDE_DIST_PATH porta a .*altrove, e lì il binario non c'è/);
    assert.match(r.stdout, /^ok \d+ - sola logica$/m, uscita);
    assert.match(r.stdout, /Questa prova apre Electron, che non è pronto/, uscita);
  } finally {
    togliCartella(casa);
  }
});

test('il motore pronto non cambia niente: nessun avviso, e le prove vedono l\'ambiente di sempre', () => {
  const casa = cartellaTemporanea('filo-motore-pronto-');
  try {
    const el = pacchetto(casa, { percorso: binarioPer(), inDist: VERSIONE, binario: true });
    const dir = join(casa, 'prove');
    mkdirSync(dir);
    writeFileSync(join(dir, 'a.test.mjs'), "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\n"
      + "test('ambiente', () => { assert.equal(process.env.ELECTRON_OVERRIDE_DIST_PATH, undefined); assert.equal(process.env.FILO_MOTORE_NON_PRONTO, undefined); });\n");
    // Lanciato da una prova di una corsa senza motore: l'avviso di quella corsa non vale per questa.
    const r = corsa(casa, el, { FILO_MOTORE_NON_PRONTO: 'dalla corsa di fuori' });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.doesNotMatch(`${r.stdout}${r.stderr}`, /Electron non è pronto/);
  } finally {
    togliCartella(casa);
  }
});

test('i controlli del motore: versione in dist, path.txt esatto, binario; il comando giusto per la macchina', () => {
  const casa = cartellaTemporanea('filo-motore-stato-');
  try {
    const el = pacchetto(casa);
    const stato = (env = {}) => statoDelMotore({ cartella: el, env, platform: process.platform });
    assert.match(stato().motivo, new RegExp(`il binario di Electron ${VERSIONE.replace(/\./g, '\\.')} non è scaricato`));
    writeFileSync(join(el, 'dist', 'version'), '43.0.0');
    assert.match(stato().motivo, /c'è Electron 43\.0\.0, il pacchetto è il 44\.10\.2/);
    writeFileSync(join(el, 'dist', 'version'), `v${VERSIONE}`);
    assert.match(stato().motivo, /path\.txt manca o è sbagliato/);
    writeFileSync(join(el, 'path.txt'), `${binarioPer()}\n`);
    assert.match(stato().motivo, /path\.txt manca o è sbagliato/, 'esatto, come lo vuole l\'installatore');
    writeFileSync(join(el, 'path.txt'), binarioPer());
    assert.match(stato().motivo, /manca il binario/);
    metti(join(el, 'dist', binarioPer()));
    assert.deepEqual(stato(), { pronto: true, motivo: '', dist: join(el, 'dist'), versione: VERSIONE });
    assert.equal(statoDelMotore({ cartella: join(casa, 'non-ce') }).motivo, 'il pacchetto electron non è installato');
    assert.equal(statoDelMotore({ cartella: null }).pronto, false);
  } finally {
    togliCartella(casa);
  }
  assert.equal(comandoPerIlMotore({ versione: '1.0.0', platform: 'linux', arch: 'x64' }), 'node scripts/ensure-electron.mjs');
  assert.equal(comandoPerIlMotore({ versione: '1.0.0', platform: 'win32', arch: 'x64' }), 'node node_modules/electron/install.js');
  assert.equal(comandoPerIlMotore({ versione: '1.0.0', platform: 'darwin', arch: 'arm64' }), 'node node_modules/electron/install.js');
  assert.equal(comandoPerIlMotore({ versione: null }), 'npm ci');
  assert.equal(binarioPer('win32'), 'electron.exe');
  assert.equal(binarioPer('darwin'), 'Electron.app/Contents/MacOS/Electron');
  const { avviso, perLaProva } = testiDelMotore({ motivo: 'x', versione: null });
  assert.match(avviso, /nessuna prova lo scarica\. Rimettilo con `npm ci`/);
  assert.match(perLaProva, /^Questa prova apre Electron, che non è pronto: x\. Rimettilo con `npm ci` e rilancia\.$/);
});
