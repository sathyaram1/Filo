// #892.2 — un comando che sovrascrive un file che c'è già: il contenuto di prima va nel cestino e si ritrova. Scritto a
// mano nella home parte; proposto da Filo, qui senza guardiano, chiede un OK e dice cosa succede al file.

import { test, expect } from './fixtures/electron.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm } from './helpers/confirm.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

async function newtabPage(app) {
  let win = null;
  await expect.poll(() => {
    win = app.windows().find((w) => w.url().startsWith('filo://newtab')) || null;
    return Boolean(win);
  }, { timeout: 10_000 }).toBe(true);
  await win.waitForLoadState('domcontentloaded');
  await expect(win.locator('#input')).toBeVisible({ timeout: 8_000 });
  await expect.poll(() => win.evaluate(() => window.SN_DASH_TERMINALE?.isEnabled?.() === true), { timeout: 8_000 }).toBe(true);
  return win;
}

function dueFile() {
  const dir = cartellaTemporanea('filo-892-2-');
  const nuovo = path.join(dir, 'bozza.txt');
  const vecchio = path.join(dir, 'lettera.txt');
  writeFileSync(nuovo, 'testo nuovo');
  writeFileSync(vecchio, 'testo da tenere');
  return { dir, nuovo, vecchio };
}

// `cp` è anche l'alias di Copy-Item in PowerShell: lo stesso comando vale su ogni sistema.
const copia = (da, a) => `cp "${da}" "${a}"`;

const TRASH = path.join(os.homedir(), '.local', 'share', 'Trash', 'files');
function nelCestinoCEra() {
  if (process.platform !== 'linux' || !existsSync(TRASH)) return;
  const dentro = readdirSync(TRASH).filter((n) => n.startsWith('lettera')).map((n) => readFileSync(path.join(TRASH, n), 'utf8'));
  expect(dentro, 'nel cestino c\'è il testo di prima').toContain('testo da tenere');
}

test('scritto a mano: la copia sopra un file che c\'è già parte, e il file di prima si ritrova nel cestino', async ({ app }) => {
  const { dir, nuovo, vecchio } = dueFile();
  const page = await newtabPage(app);
  const input = page.locator('#input');

  await input.fill(`/${copia(nuovo, vecchio)}`);
  await input.press('Enter');
  await expect.poll(() => (existsSync(vecchio) ? readFileSync(vecchio, 'utf8') : ''), { timeout: 12_000 }).toBe('testo nuovo');
  nelCestinoCEra();

  const terzo = path.join(dir, 'copia.txt');
  await input.fill(`/${copia(nuovo, terzo)}`);
  await input.press('Enter');
  await expect.poll(() => existsSync(terzo), { timeout: 12_000 }).toBe(true);
  await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
});

test('proposto da Filo: sovrascrivere chiede col suo rischio, la copia su un file nuovo con un OK semplice', async ({ app, openTab }) => {
  const { dir, nuovo, vecchio } = dueFile();
  await openTab('filo://newtab/');
  const esegui = (comando, opzioni = {}) => app.evaluate((_e, [a, o]) => globalThis.SN_EXECUTE_FILO_ACTION(a, o),
    [{ type: 'ESEGUI_COMANDO', comando, ...(opzioni.confirmed ? { _cwd: '~' } : {}) }, { sender: { url: 'filo://newtab/' }, ...opzioni }]);

  const sopra = await esegui(copia(nuovo, vecchio));
  expect(sopra.executed, 'senza un sì non parte').toBe(false);
  expect(sopra.needsConfirm, 'chiede prima di partire').toBeTruthy();
  const testo = JSON.stringify(sopra.parti || sopra.describe || '');
  expect(testo, 'il popup dice perché').toMatch(/sostituisce un file che c'è già: prima lo sposto nel cestino/);
  expect(testo, 'e quale file va nel cestino').toContain(JSON.stringify(vecchio).slice(1, -1));
  expect(readFileSync(vecchio, 'utf8')).toBe('testo da tenere');

  // #1313 — col sì il file di prima va nel cestino del sistema, poi il comando lo sostituisce: il contenuto si ritrova.
  const sostituito = await esegui(copia(nuovo, vecchio), { confirmed: true });
  expect(sostituito.executed, JSON.stringify(sostituito.output)).toBe(true);
  expect(readFileSync(vecchio, 'utf8')).toBe('testo nuovo');
  expect(sostituito.output.cestinati, 'il file di prima è passato dal cestino').toEqual([vecchio]);
  nelCestinoCEra();

  const terzo = path.join(dir, 'copia.txt');
  const nuova = await esegui(copia(nuovo, terzo));
  expect(nuova.executed).toBe(false);
  expect(nuova.needsConfirm, 'una copia su un file nuovo resta una modifica che si rimedia: un OK').toBe(2);
  expect(JSON.stringify(nuova.parti || nuova.describe || '')).not.toMatch(/sovrascrive/);
  expect(existsSync(terzo)).toBe(false);
  const fatta = await esegui(copia(nuovo, terzo), { confirmed: true });
  expect(fatta.executed).toBe(true);
  expect(existsSync(terzo)).toBe(true);
});
