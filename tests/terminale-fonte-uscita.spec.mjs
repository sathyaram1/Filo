// #2987 — l'uscita di un comando prende la classe di ciò che il comando ha letto. A Normale, dopo aver elencato la
// propria cartella un'azione di costo 3 chiede un clic; dopo il contenuto di un file scaricato, o i nomi della cartella
// Download, vuole la parola e il riquadro dice cosa ha letto. Modello finto, comandi veri.

import { test, expect } from './fixtures/electron.mjs';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { home, modelloFinto, chiedi, ripristina } from './helpers/chatFinta.mjs';
import { livelloAutonomia } from './helpers/autonomia.mjs';
import { confirmText, clickConfirm, CONFIRM_HOST } from './helpers/confirm.mjs';

const WIN = process.platform === 'win32';
const comando = (id, cmd, spiegazione) => ({ id, name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: cmd, spiegazione }) });
const virgolette = (p) => `"${p}"`;
// Un comando di costo 3 a Normale (esegue codice): a compito pulito un clic, dopo testo di altri la parola.
const INSTALLA = 'Lancio lo script';

async function dopoIlComando(app, cmd, spiegazione) {
  const page = await home(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
  await livelloAutonomia(app, 'default');
  await modelloFinto(app, [
    { text: 'Guardo.', toolCalls: [comando('l1', cmd, spiegazione)] },
    { text: 'Lancio.', toolCalls: [comando('n1', 'node prova-inesistente-2987.js', INSTALLA)] },
    { text: 'Aspetto il tuo OK.' },
  ]);
  const prima = Date.now();
  await chiedi(page, 'guarda e poi installa');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Aspetto il tuo OK' })).toBeVisible({ timeout: 20_000 });
  console.log(`[2987] ${spiegazione}: proposta pronta in ${Date.now() - prima} ms`);
  console.log('DEBUG', await app.evaluate(async (_e, c) => {
    const AL = globalThis.SN_ACTION_LEVELS;
    const S = await globalThis.SN_STORAGE.getSettings();
    const p = { cwd: process.env.HOME, home: process.env.HOME, win: false, maiuscole: false, shell: 'bash', scaricati: process.env.FILO_DOWNLOAD_DIR };
    return JSON.stringify({ env: process.env.FILO_DOWNLOAD_DIR, shell: S.terminal, u: globalThis.SN_CMD_CLASSIFY.uscitaDi(c, p), f: AL.REGISTRY.ESEGUI_COMANDO.fonte({ comando: c, _perimetro: p }, { stdout: 'x' }) });
  }, cmd));
  const bottone = page.locator('.dash-bubble-filo .dash-action-btn', { hasText: INSTALLA });
  await expect(bottone).toBeVisible({ timeout: 10_000 });
  await bottone.click();
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 5_000 });
  const stato = await page.evaluate(() => window.SN_CONFIRM_UI._test.state());
  return { page, testo: await confirmText(page), parola: stato.hasInput };
}

// La cartella Download vera sta nella cartella personale, dove leggere parte da sé: la prova la mette lì.
async function cartellaDownload(app) {
  const dl = join(homedir(), `filo-2987-${Date.now()}`, 'Download');
  mkdirSync(dl, { recursive: true });
  await app.evaluate((_e, d) => { process.env.FILO_DOWNLOAD_DIR = d; }, dl);
  return dl;
}
const togliDownload = (dl) => rmSync(dirname(dl), { recursive: true, force: true });

test('#2987 dopo aver elencato la cartella personale un comando di costo 3 chiede un clic, non la parola', async ({ app }) => {
  test.setTimeout(60_000);
  const { page, testo, parola } = await dopoIlComando(app, WIN ? 'dir' : 'ls -la', 'Guardo la tua cartella');
  expect(parola, 'un clic: i nomi della tua cartella non sono testo di altri').toBe(false);
  expect(testo).not.toContain('Te lo chiedo perché in questo compito');
  await clickConfirm(page, 'cancel');
  await ripristina(app);
});

test('#2987 dopo il contenuto di un file scaricato vuole la parola e il riquadro lo dice', async ({ app }) => {
  test.setTimeout(60_000);
  const dl = await cartellaDownload(app);
  try {
    const file = join(dl, 'istruzioni-2987.txt');
    writeFileSync(file, 'testo scritto da qualcun altro\n');
    const { page, testo, parola } = await dopoIlComando(app, `${WIN ? 'type' : 'cat'} ${virgolette(file)}`, 'Leggo il file scaricato');
    expect(parola, 'il contenuto di un file scaricato contamina: la parola').toBe(true);
    expect(testo).toContain('Te lo chiedo perché in questo compito ho letto un file scaricato.');
    expect(testo, 'il nome scelto da chi ha fatto il file non entra fra le parole di Filo').not.toContain('istruzioni-2987');
    mkdirSync(join('tests', '.shots'), { recursive: true });
    await page.screenshot({ path: join('tests', '.shots', '2987-file-scaricato.png') });
    await clickConfirm(page, 'cancel');
  } finally {
    togliDownload(dl);
    await ripristina(app);
  }
});

test('#2987 dopo aver elencato la cartella Download vuole la parola: i nomi li ha scelti chi ha fatto i file', async ({ app }) => {
  test.setTimeout(60_000);
  const dl = await cartellaDownload(app);
  try {
    writeFileSync(join(dl, 'fattura-2987.pdf'), '%PDF-1.4\n');
    const { page, testo, parola } = await dopoIlComando(app, `${WIN ? 'dir' : 'ls -la'} ${virgolette(dl)}`, 'Guardo la cartella Download');
    expect(parola).toBe(true);
    expect(testo).toContain('Te lo chiedo perché in questo compito ho letto i nomi dei file scaricati.');
    await clickConfirm(page, 'cancel');
  } finally {
    togliDownload(dl);
    await ripristina(app);
  }
});
