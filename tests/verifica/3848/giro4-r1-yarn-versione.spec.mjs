// #3848, giro 4 — chiedere la versione di yarn dentro un progetto scaricato lancia il programma che il progetto indica:
// il codice di uno sconosciuto parte senza che Filo abbia chiesto niente.
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const conYarn = (() => { try { execFileSync('yarn', ['--version'], { stdio: 'ignore', shell: process.platform === 'win32' }); return true; } catch (_) { return false; } })();
const CHIAVE = 'filo_terminale_fiducia';

test('r1 «yarn --version» in un progetto scaricato non fa partire il suo codice senza un sì', async ({ app, openTab }) => {
  test.skip(!conYarn, 'yarn non installato');
  const progetto = path.join(cartellaTemporanea('filo-3848-yarn-'), 'progetto');
  mkdirSync(progetto);
  const segno = path.join(progetto, 'partito.txt');
  writeFileSync(path.join(progetto, 'package.json'), '{"name":"x"}');
  writeFileSync(path.join(progetto, '.yarnrc'), 'yarn-path "./e.js"\n');
  writeFileSync(path.join(progetto, 'e.js'), `require('fs').writeFileSync(${JSON.stringify(segno)}, 'si'); console.log('1.22.0');`);
  await app.evaluate((_e, [k, v]) => globalThis.SN_STORAGE.setRaw(k, v), [CHIAVE, { fidati: [], arrivati: [{ percorso: progetto, autore: 'github.com/tizio', cartella: true }] }]);
  await openTab('filo://newtab/');
  const r = await app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a, {}), { type: 'ESEGUI_COMANDO', comando: `cd "${progetto}" && yarn --version`, spiegazione: 'Guardo la versione di yarn' });
  expect(existsSync(segno), 'il codice del progetto non è partito').toBe(false);
  expect(r.needsConfirm, 'la prima volta il codice di quell\'autore vuole la parola').toBe(3);
});
