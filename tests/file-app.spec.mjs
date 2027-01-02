// #4486 — l'app File: le cartelle del computer nella colonna della home e a tutta scheda, con la barra che chiede e cerca.
// Le operazioni sui file e i loro limiti stanno in tests/unit/cartelle*.test.mjs; qui c'è ciò che fa chi la usa.

import { join } from 'node:path';
import { mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { test, expect } from './fixtures/electron.mjs';
import { home, modelloFinto, guardianoPassa, chiamateAlModello, chiedi } from './helpers/chatFinta.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { pdf } from './helpers/documentiFinti.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const BASE = cartellaTemporanea('filo-app-file-');
const POSTI = join(BASE, 'posti');
const DOC = join(BASE, 'Documenti');
const DOW = join(BASE, 'Download');
const DES = join(BASE, 'Desktop');
test.use({ envInPiu: { FILO_POSTI_DIR: POSTI, FILO_DOCUMENTI_DIR: DOC, FILO_DOWNLOAD_DIR: DOW, FILO_SCRIVANIA_DIR: DES } });

test.beforeEach(() => {
  rmSync(BASE, { recursive: true, force: true });
  for (const d of ['Immagini', 'Musica', 'Video']) mkdirSync(join(POSTI, d), { recursive: true });
  for (const d of [join(DOC, 'Casa'), DOW, DES]) mkdirSync(d, { recursive: true });
  writeFileSync(join(DOC, 'appunti.txt'), 'Il rogito si firma il 12 marzo.');
  writeFileSync(join(DOC, 'contratto casa.pdf'), pdf([['Contratto di locazione', 'Canone mensile 700 euro'], ['Seconda pagina', 'Il rogito vermiglio si firma a marzo']]));
  writeFileSync(join(DOW, 'appunti.txt'), 'un altro testo');
});

const riga = (p, nome) => p.locator('.file-riga', { hasText: nome }).first();
const posto = (p, nome) => p.locator('.file-posto', { hasText: nome });
const scelti = (p) => p.evaluate(() => [...document.querySelectorAll('.file-riga.scelta')].map((r) => r.querySelector('.file-nome').textContent));
const inScheda = (p) => p.evaluate(() => SN_DASH_FILE.inScheda());
const avviso = (p) => p.locator('.file-avviso.vista');
const nomi = (d) => readdirSync(d).sort();

async function apriFile(p) {
  await p.locator('#altroPiu').click();
  await p.locator('#altroFuori [data-id="file"]').click();
  await expect(posto(p, 'Documenti')).toBeVisible();
}

test('dalla griglia si entra in una cartella, un clic su un file lo porta a tutta scheda già scelto, Esc ridà la home con la frase a metà', async ({ app }) => {
  const p = await home(app);
  await p.locator('#input').fill('una frase a metà, zqx');
  await apriFile(p);
  expect(await p.locator('.file-posto').allInnerTexts()).toEqual(expect.arrayContaining(['Desktop', 'Documenti', 'Download', 'Immagini', 'Musica', 'Video']));
  await posto(p, 'Documenti').click();
  await expect(riga(p, 'appunti.txt')).toBeVisible();
  expect(await inScheda(p)).toBe(false);
  const schede = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.length);
  const quante = await schede();

  await riga(p, 'appunti.txt').click();
  await expect.poll(() => inScheda(p)).toBe(true);
  expect(await schede()).toBe(quante);
  expect(await scelti(p)).toEqual(['appunti.txt']);
  await expect(p.locator('.file-strato.vista')).toContainText('Il rogito si firma il 12 marzo.');

  // Con le frecce il documento segue la riga.
  await p.keyboard.press('ArrowDown');
  await expect.poll(() => scelti(p)).toEqual(['contratto casa.pdf']);
  await expect(p.locator('.file-strato.vista .file-pagina canvas').first()).toBeVisible();

  // Un file nuovo arrivato da fuori compare da solo.
  writeFileSync(join(DOC, 'da fuori.txt'), 'x');
  await expect(riga(p, 'da fuori.txt')).toBeVisible();

  await p.locator('.file-testa button[title^="Torna"], .file-testa button[title*="colonna"]').first().click();
  await expect.poll(() => inScheda(p)).toBe(false);
  await expect(p.locator('#input')).toHaveValue('una frase a metà, zqx');
});

test('la barra trova un file dal nome scritto male e dalla frase che contiene, e una domanda va a Filo con la cartella e il file scelto', async ({ app }) => {
  test.setTimeout(90_000);
  const p = await home(app);
  await modelloFinto(app, [{ text: 'Parla di un rogito.' }]);
  await guardianoPassa(app);
  await p.evaluate((d) => SN_DASH_FILE.apri({ p: d }), DOC);
  await riga(p, 'appunti.txt').click();
  await expect.poll(() => inScheda(p)).toBe(true);

  // Il nome, con un errore: il tasto è la lente, e Invio porta al file senza mandare niente a un modello.
  await p.keyboard.type('contrato casa');
  await expect(riga(p, 'contratto casa.pdf')).toBeVisible();
  await expect(p.locator('#sendBtn')).toHaveAttribute('title', /file/i);
  await p.keyboard.press('Enter');
  await expect.poll(() => scelti(p)).toEqual(['contratto casa.pdf']);
  await expect(p.locator('#input')).toHaveValue('');
  expect(await chiamateAlModello(app)).toHaveLength(0);

  // La frase dentro al PDF: il documento è già sulla sua pagina, con la frase segnata.
  await p.keyboard.type('rogito vermiglio');
  await expect(riga(p, 'contratto casa.pdf')).toContainText('rogito vermiglio', { timeout: 15_000 });
  await expect(p.locator('.file-strato.vista .file-segno')).toBeVisible({ timeout: 10_000 });
  expect(await p.locator('.file-strato.vista .file-pagine').evaluate((n) => n.scrollTop)).toBeGreaterThan(100);

  // Esc rimette l'elenco e il file di prima.
  await p.keyboard.press('Escape');
  await expect(riga(p, 'appunti.txt')).toBeVisible();
  await riga(p, 'appunti.txt').click();

  // Una domanda non trova niente: va a Filo, che sa dove si è.
  await p.keyboard.type('riassumilo per favore');
  await p.waitForTimeout(500);
  expect(await scelti(p)).toEqual(['appunti.txt']);
  await p.keyboard.press('Enter');
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 15_000 }).toBe(1);
  const detto = JSON.stringify((await chiamateAlModello(app))[0].at(-1));
  expect(detto).toContain(JSON.stringify(DOC).slice(1, -1).replaceAll('\\', '\\\\'));
  expect(detto).toContain('appunti.txt');
  expect(detto, 'il contenuto non parte da solo').not.toContain('si firma il 12 marzo');
  await expect(p.locator('#bubbles')).toContainText('Parla di un rogito.');
});

test('incollare dove il nome c’è già non copre niente, e spostare, cestinare e rinominare si annullano', async ({ app }) => {
  test.setTimeout(90_000);
  const p = await home(app);
  await p.evaluate((d) => SN_DASH_FILE.apri({ p: d, tutta: true }), DOW);
  await riga(p, 'appunti.txt').click();
  await p.keyboard.press('Control+c');
  await expect(avviso(p)).toBeVisible();
  await posto(p, 'Documenti').click();
  await expect(riga(p, 'contratto casa.pdf')).toBeVisible();
  await p.keyboard.press('Control+v');
  await expect.poll(() => nomi(DOC).filter((n) => n.startsWith('appunti'))).toHaveLength(2);
  expect(readFileSync(join(DOC, 'appunti.txt'), 'utf8')).toBe('Il rogito si firma il 12 marzo.');
  await expect(avviso(p)).toContainText('C’era già un file con quel nome');
  await p.keyboard.press('Control+z');
  await expect.poll(() => nomi(DOC).filter((n) => n.startsWith('appunti'))).toEqual(['appunti.txt']);

  // Trascinato su un posto si sposta, e torna indietro.
  const b = await posto(p, 'Desktop').boundingBox();
  const cdp = await p.context().newCDPSession(p);
  const data = { items: [], files: [join(DOC, 'appunti.txt')], dragOperationsMask: 19 };
  for (const type of ['dragEnter', 'dragOver', 'drop']) await cdp.send('Input.dispatchDragEvent', { type, x: b.x + 20, y: b.y + 10, data });
  await expect.poll(() => nomi(DES)).toEqual(['appunti.txt']);
  expect(nomi(DOC)).not.toContain('appunti.txt');
  await expect(avviso(p)).toContainText('Desktop');
  await p.keyboard.press('Control+z');
  await expect.poll(() => nomi(DOC)).toContain('appunti.txt');

  await riga(p, 'appunti.txt').click();
  await p.keyboard.press('F2');
  await p.keyboard.type('verbale');
  await p.keyboard.press('Enter');
  await expect.poll(() => nomi(DOC)).toContain('verbale.txt');
  await p.keyboard.press('Control+z');
  await expect.poll(() => nomi(DOC)).toContain('appunti.txt');

  await riga(p, 'appunti.txt').click({ button: 'right' });
  await menuDi(p).scegli('Sposta nel cestino');
  await expect.poll(() => nomi(DOC)).not.toContain('appunti.txt');
  await p.keyboard.press('Control+z');
  await expect.poll(() => nomi(DOC)).toContain('appunti.txt');
});

test('«apri i Download» porta a quella cartella nella stessa scheda, e una cartella cancellata mentre è aperta lo dice e dà la strada', async ({ app }) => {
  test.setTimeout(60_000);
  const p = await home(app);
  await modelloFinto(app, [{ text: '', toolCalls: [{ id: 'a1', name: 'file', arguments: JSON.stringify({ azione: 'apri_cartella', cartella: 'Download' }) }] }, { text: 'Ecco.' }]);
  await guardianoPassa(app);
  await chiedi(p, 'apri i Download');
  await expect(p.locator('.file-strada')).toHaveText(/Download/, { timeout: 15_000 });
  await expect(riga(p, 'appunti.txt')).toBeVisible();

  await p.evaluate((d) => SN_DASH_FILE.apri({ p: d }), join(DOC, 'Casa'));
  await expect(p.locator('.file-stato')).toContainText('Cartella vuota.');
  rmSync(join(DOC, 'Casa'), { recursive: true });
  await expect(p.locator('.file-stato')).toContainText('non c’è più', { timeout: 10_000 });
  await p.locator('.file-stato button').first().click();
  await expect(riga(p, 'contratto casa.pdf')).toBeVisible();
});
