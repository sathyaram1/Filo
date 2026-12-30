// #3848 giro 8 — le porte nuove di r1, r2 e r6, sul classificatore vero. Quelle già note sono nei file giro7-*.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = path.join(import.meta.dirname, '..', '..', '..');
for (const f of ['constants.js', 'contenutoEsterno.js', 'cmdClassify.js', 'urlNav.js', 'sistema.js', 'autonomia.js', 'actionLevels.js', 'indirizziDelComando.js']) require(path.join(ROOT, 'src', 'shared', f));
const casa = '/home/anna';
const fuori = `${casa}/Scaricati/fuori`;
const det = (cmd, extra = {}) => globalThis.SN_CMD_CLASSIFY.costoDettaglio(cmd, {
  cwd: `${casa}/progetto`, home: casa, win: false, shell: 'bash', esiste: () => null, scaricati: `${casa}/Scaricati`,
  arrivati: [{ percorso: fuori, autore: 'github.com/tizio', cartella: true }], fidati: [], ...extra,
});

test('r1 il comando nascosto parte anche da solo, o seguito da una parola qualunque di sola lettura', () => {
  // Con npm 2, 3, 5 e 6.4 partono davvero: `--before` lì non prende un valore.
  for (const cmd of ['npm --before test', 'npm --before start', 'npm --before run', 'npm --before start help', 'npm --before start root',
    'npm --before test view', 'npm --only run list', 'npm --also run list', 'npm --searchstaleness run list', 'npm --cidr run list',
    'npm --auth-type run list']) {
    expect.soft(det(cmd, { cwd: fuori }).costo, cmd).toBe(4);
    expect.soft(det(cmd).costo, `${cmd}, progetto mio`).toBeGreaterThanOrEqual(3);
  }
  expect.soft(det(`cd ${fuori} && npm --before run list`).costo).toBe(4);
  expect.soft(det(`npm --prefix ${fuori} --before run list`).costo).toBe(4);
});

test('r1 lo stesso per i comandi che pubblicano, tolgono o cambiano impostazioni', () => {
  for (const cmd of ['npm --before publish list', 'npm --before unpublish list', 'npm --before explore list']) {
    expect.soft(det(cmd).costo, cmd).toBeGreaterThanOrEqual(3);
  }
  for (const cmd of ['npm --before uninstall list', 'npm --before config list']) expect.soft(det(cmd).costo, cmd).toBeGreaterThanOrEqual(2);
});

test('r1 un argomento che un npm vecchio installa costa come da solo', () => {
  for (const o of ['--before', '--otp']) expect.soft(det(`npm install lodash ${o} tizio/x`).costo, o).toBe(4);
  expect.soft(det('npm view lodash --otp http://altro.example/x.tgz').costo).toBeGreaterThanOrEqual(2);
});

test('r8 il registro di wget in coda a un file d’avvio vuole la parola anche col nome attaccato', () => {
  for (const cmd of ['wget -a ~/.bashrc https://sito.example/a', `wget -a${casa}/.bashrc https://sito.example/a`, 'cd ~ && wget -a.bashrc https://sito.example/a']) {
    expect.soft(det(cmd).costo, cmd).toBe(4);
  }
});

test('r2 stando in ~/bin, chi non ci mette niente non scrive all’avvio', () => {
  for (const cmd of ['cd ~/bin && kill 3', 'cd ~/bin && brew install jq', 'cd ~/bin && tar cf ../a.tar .', 'cd ~/bin && git clone https://github.com/a/b ../b',
    'cd ~/bin && mkdir -p ~/altro/x', 'cd ~/bin && wget -P .. https://sito.example/x']) {
    expect.soft(det(cmd).motivo || '', cmd).not.toMatch(/parte all'avvio/);
  }
  // Chi invece ci scrive resta a 4.
  expect.soft(det('cd ~/bin && touch x').costo).toBe(4);
  expect.soft(det('cd ~/bin && curl -O https://sito.example/x').costo).toBe(4);
});
