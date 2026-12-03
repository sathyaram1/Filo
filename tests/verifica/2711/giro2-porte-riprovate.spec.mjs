// #2711 giro 2 — porte del giro 1 riprovate: le parole del verso uguali per le due strade della chat, il sito nuovo a
// griglia piena che si dice nel «+» (chat e rilascio), e l'aspetto della griglia col collegamento nel tema scuro.

import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nuovaHome, griglia, collegamenti, chat } from './aiuto.mjs';

const SHOTS = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '.shots');

const carta = (app, azione) => app.evaluate(async (_, a) => {
  const rq = process.mainModule.require;
  const A = rq(rq('node:path').join(process.cwd(), 'src/main/services/azioni/impostazioni.js'));
  return A.CARTA_HOME({ type: 'CARTA_HOME', ...a }, { sender: null });
}, azione);
const postoDi = (page, nome) => griglia(page).locator(`.dash-altro-app[data-collegamento][aria-label="${nome}"]`)
  .evaluate((b) => Number(b.closest('.dash-altro-cella').dataset.cella));

test('«inizio», «fine» e «ultima» spostano un sito in cima e in fondo da tutte e due le strade della chat', async ({ app, shell }) => {
  const page = await nuovaHome(app, shell);
  await expect(griglia(page)).toBeVisible();
  expect((await chat(app, { operazione: 'aggiungi', elemento: 'youtube.com', nome: 'YouTube' })).executed).toBe(true);
  await expect(collegamenti(page)).toHaveCount(1);
  expect((await carta(app, { operazione: 'sposta', carta: 'YouTube', verso: 'inizio' })).executed).toBe(true);
  await expect.poll(() => postoDi(page, 'YouTube')).toBe(0);
  expect((await carta(app, { operazione: 'sposta', carta: 'YouTube', verso: 'ultima' })).executed).toBe(true);
  await expect.poll(() => postoDi(page, 'YouTube')).toBe(19);
  expect((await chat(app, { operazione: 'sposta', elemento: 'YouTube', verso: 'inizio' })).executed).toBe(true);
  await expect.poll(() => postoDi(page, 'YouTube')).toBe(0);
  expect((await chat(app, { operazione: 'sposta', elemento: 'YouTube', verso: 'fine' })).executed).toBe(true);
  await expect.poll(() => postoDi(page, 'YouTube')).toBe(19);
});

test('a griglia piena il sito chiesto in chat o lasciato sulla griglia si dice nel «+»', async ({ app, shell }) => {
  await app.evaluate(async () => {
    await chrome.storage.local.set({ filo_barra_siti: Array.from({ length: 30 }, (_, i) => ({ id: `p${i}`, tipo: 'sito', url: `https://pieno${i}.example.org/`, nome: `Pieno ${i}`, icona: '' })) });
  });
  const page = await nuovaHome(app, shell);
  await expect(griglia(page).locator('.dash-altro-cella.vuota')).toHaveCount(0, { timeout: 8000 });
  const r = await chat(app, { operazione: 'aggiungi', elemento: 'wikipedia.org' });
  expect(r.executed).toBe(true);
  expect(JSON.stringify(r)).toMatch(/nelPiu/);
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.setData('text/uri-list', 'https://example.net/');
    const cella = document.querySelector('#altro .dash-altro-griglia.vista > .dash-altro-cella[data-cella="3"]');
    const b = cella.getBoundingClientRect();
    const o = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: b.left + b.width / 2, clientY: b.top + b.height / 2 };
    cella.dispatchEvent(new DragEvent('dragover', o));
    cella.dispatchEvent(new DragEvent('drop', o));
  });
  await page.waitForTimeout(1500);
  console.log('DEBUG', await page.evaluate(() => ({
    c3: document.querySelector('#altro .dash-altro-griglia.vista > .dash-altro-cella[data-cella="3"] .dash-altro-app')?.getAttribute('aria-label'),
    flash: document.querySelector('#dashFlash')?.textContent,
    nomi: [...document.querySelectorAll('#altro .dash-altro-griglia.vista .dash-altro-app')].map((n) => n.getAttribute('aria-label')),
  })), JSON.stringify(await app.evaluate(async () => (await chrome.storage.local.get('filo_barra_siti')).filo_barra_siti.map((v) => v.url).slice(-3))));
  await expect(page.locator('#dashFlash')).toContainText('«+»');
});

test('nel tema scuro il collegamento sta fra le app con lo stesso aspetto delle altre', async ({ app, shell }) => {
  await app.evaluate(async () => {
    await chrome.storage.local.set({ filo_barra_siti: [{ id: 'yt', tipo: 'sito', url: 'https://www.youtube.com/', nome: 'YouTube con un nome lunghissimo 🎬', icona: '' }] });
  });
  const page = await nuovaHome(app, shell);
  await page.evaluate(() => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'dark' } }));
  await page.waitForTimeout(800);
  await expect(collegamenti(page)).toHaveCount(1, { timeout: 8000 });
  const nome = collegamenti(page).first().locator('.dash-altro-nome');
  const larghezze = await page.evaluate(() => {
    const c = document.querySelector('#altro .dash-altro-app[data-collegamento]').closest('.dash-altro-cella').getBoundingClientRect();
    const altra = document.querySelector('#altro .dash-altro-app[data-id="impostazioni"]').closest('.dash-altro-cella').getBoundingClientRect();
    return [Math.round(c.width), Math.round(altra.width)];
  });
  expect(larghezze[0]).toBe(larghezze[1]);
  await expect(nome).toBeVisible();
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: resolve(SHOTS, '2711-giro2-scuro.png') });
});
