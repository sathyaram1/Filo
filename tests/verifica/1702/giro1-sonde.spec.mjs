// Verifica #1702, giro 1: sonde sulle letture lunghe dalla chat di Filo (file dell'Editor da solo con una finestra
// piccola, documento dal disco oltre il suo tetto). Modello finto: helpers/modelloConFinestra.

import { test, expect } from '../../fixtures/electron.mjs';
import { modelloConFinestra } from '../../helpers/modelloConFinestra.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const NEWTAB = 'filo://newtab/';
const MARCHI = ['INIZIO', 'FINE', 'ALFA'];
const modello = (app, opzioni) => modelloConFinestra(app, { ...opzioni, marchi: MARCHI });

let CASA;
test.beforeAll(() => { CASA = cartellaInCasa('filo-verifica-1702-'); });
test.afterAll(() => { if (CASA) rmSync(CASA, { recursive: true, force: true }); });

async function fileDellEditor(app, id, testo) {
  await app.evaluate(async (_e, { id, testo }) => {
    await globalThis.chrome.storage.local.set({
      'filo.editor.collection': {
        version: 2, activeId: id,
        files: [{ id, meta: { title: 'Tesi', modified: new Date().toISOString() }, content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: testo }] }] } }],
      },
    });
  }, { id, testo });
}

async function chiedi(page, testo) {
  await page.locator('#input').fill(testo);
  await page.locator('#sendBtn').click();
}

const ERRORE = 'più testo di quanto il modello riesca';

for (const caso of [{ listino: false }, { listino: true }]) {
  test(`un file dell'Editor lungo letto da solo con un modello a finestra piccola (listino ${caso.listino}): risposta con l'inizio e l'avviso`, async ({ app, openTab }) => {
    test.setTimeout(120_000);
    const page = await openTab(NEWTAB);
    await fileDellEditor(app, 'tesi-1', `MARCHIO_INIZIO ${'Capitolo della tesi sul bilancio del comune. '.repeat(3000)} MARCHIO_FINE`);
    await modello(app, { posto: 30000, listino: caso.listino, piani: [{ strumenti: [{ nome: 'LEGGI_FILE', args: { fileId: 'tesi-1' } }] }, { finale: 'RISPOSTA_SOLO' }] });
    await chiedi(page, 'di cosa parla la mia tesi?');
    const bolla = page.locator('.dash-bubble-filo', { hasText: /RISPOSTA_SOLO|più testo di quanto/ });
    await expect(bolla).toBeVisible({ timeout: 60_000 });
    await expect(bolla).toContainText('RISPOSTA_SOLO');
    await expect(bolla).toContainText('visti: INIZIO');
    await expect(bolla).toContainText(/solo l'inizio|ho letto i primi/);
    await expect(page.locator('.dash-bubble-filo', { hasText: ERRORE })).toHaveCount(0);
  });
}

test('un file dell\'Editor oltre il tetto con un modello da 128.000 token: la risposta arriva e l\'utente sa cosa manca', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  const page = await openTab(NEWTAB);
  const testo = `MARCHIO_INIZIO ${'Capitolo della tesi sul bilancio del comune. '.repeat(8200)} MARCHIO_FINE`;
  await fileDellEditor(app, 'tesi-1', testo);
  await modello(app, { finestra: 128000, listino: true, piani: [{ strumenti: [{ nome: 'LEGGI_FILE', args: { fileId: 'tesi-1' } }] }, { finale: 'RISPOSTA_GRANDE' }] });
  await chiedi(page, 'di cosa parla la mia tesi?');
  const bolla = page.locator('.dash-bubble-filo', { hasText: /RISPOSTA_GRANDE|più testo di quanto/ });
  await expect(bolla).toBeVisible({ timeout: 90_000 });
  await expect(bolla).toContainText('RISPOSTA_GRANDE');
  await expect(bolla).toContainText('visti: INIZIO');
  await expect(bolla).toContainText(/solo l'inizio|ho letto i primi/);
});

test('un documento dal disco più lungo del suo tetto: lo dice Filo sotto la risposta', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const page = await openTab(NEWTAB);
  const percorso = join(CASA, 'contratto.txt');
  writeFileSync(percorso, `MARCHIO_INIZIO\n${'Clausola del contratto di affitto con importi e scadenze. '.repeat(1200)}\nMARCHIO_FINE`);
  await modello(app, { posto: 900000, piani: [{ strumenti: [{ nome: 'LEGGI_DOCUMENTO', args: { percorso } }] }, { finale: 'RISPOSTA_DISCO' }] });
  await chiedi(page, 'come finisce il contratto?');
  const bolla = page.locator('.dash-bubble-filo', { hasText: 'RISPOSTA_DISCO' });
  await expect(bolla).toBeVisible({ timeout: 60_000 });
  await expect(bolla).toContainText(/visti: [^)]*FINE|ho letto i primi|solo l'inizio/);
});
