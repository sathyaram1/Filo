// #2987 — l'uscita di un comando prende la classe di ciò che il comando ha letto. A Normale un'azione di costo 3 chiede
// un clic (D-122, #1908); dopo il contenuto di un file scaricato, o i nomi della cartella Download, la striscia del
// riquadro dice cosa ha letto, dopo la propria cartella no. Modello finto, comandi veri.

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
// Un comando di costo 3 a Normale (esegue codice): un clic; dopo testo di altri il riquadro lo nomina.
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
  const bottone = page.locator('.dash-bubble-filo .dash-action-btn', { hasText: INSTALLA });
  await expect(bottone).toBeVisible({ timeout: 10_000 });
  await bottone.click();
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 5_000 });
  const stato = await page.evaluate(() => window.SN_CONFIRM_UI._test.state());
  return { page, testo: await confirmText(page), parola: stato.hasInput, striscia: stato.striscia };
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
  const { page, testo, parola, striscia } = await dopoIlComando(app, WIN ? 'dir' : 'ls -la', 'Guardo la tua cartella');
  expect(parola, 'un clic').toBe(false);
  expect(striscia, 'i nomi della tua cartella non sono testo di altri').toBe('');
  expect(testo).not.toContain('Te lo chiedo perché in questo compito');
  await clickConfirm(page, 'cancel');
  await ripristina(app);
});

test('#2987 dopo il contenuto di un file scaricato chiede un clic e la striscia del riquadro lo dice', async ({ app }) => {
  test.setTimeout(60_000);
  const dl = await cartellaDownload(app);
  try {
    const file = join(dl, 'istruzioni-2987.txt');
    writeFileSync(file, 'testo scritto da qualcun altro\n');
    const { page, testo, parola, striscia } = await dopoIlComando(app, `${WIN ? 'type' : 'cat'} ${virgolette(file)}`, 'Leggo il file scaricato');
    expect(parola, 'sotto il costo 4 un clic, anche dopo una lettura (D-122)').toBe(false);
    expect(striscia).toContain('In questo compito ho letto testo di altri: un file scaricato.');
    expect(`${testo}\n${striscia}`, 'il nome scelto da chi ha fatto il file non entra fra le parole di Filo').not.toContain('istruzioni-2987');
    mkdirSync(join('tests', '.shots'), { recursive: true });
    await page.screenshot({ path: join('tests', '.shots', '2987-file-scaricato.png') });
    await clickConfirm(page, 'cancel');
  } finally {
    togliDownload(dl);
    await ripristina(app);
  }
});

test('#2987 dopo aver elencato la cartella Download la striscia lo dice: i nomi li ha scelti chi ha fatto i file', async ({ app }) => {
  test.setTimeout(60_000);
  const dl = await cartellaDownload(app);
  try {
    writeFileSync(join(dl, 'fattura-2987.pdf'), '%PDF-1.4\n');
    const { page, parola, striscia } = await dopoIlComando(app, `${WIN ? 'dir' : 'ls -la'} ${virgolette(dl)}`, 'Guardo la cartella Download');
    expect(parola).toBe(false);
    expect(striscia).toContain('In questo compito ho letto testo di altri: i nomi dei file scaricati.');
    await clickConfirm(page, 'cancel');
  } finally {
    togliDownload(dl);
    await ripristina(app);
  }
});
