// #2711 giro 1 — i collegamenti dell'utente stanno fra le app della griglia della home, come le app di Filo: chi li
// aveva sopra la chat li ritrova lì, quelli nuovi entrano lì (dal tasto destro, trascinati, dalla chat), e si aprono,
// rinominano, eliminano e rimettono come le altre app. Porte provate e chiuse in questo giro.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nuovaHome, griglia, collegamenti, aggiungiSito, chat } from './aiuto.mjs';

const SHOTS = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '.shots');

test('chi aveva YouTube sopra la chat lo ritrova fra le app della home, e sopra la chat non c\'è più', async ({ app, shell }) => {
  // Com'era su main: la voce salvata nella barra dei siti, la disposizione delle carte senza collegamenti.
  await app.evaluate(async () => {
    await chrome.storage.local.set({ filo_barra_siti: [{ id: 'vyt1', tipo: 'sito', url: 'https://www.youtube.com/', nome: 'YouTube', icona: '' }] });
  });
  const page = await nuovaHome(app, shell);
  await expect(collegamenti(page)).toHaveCount(1, { timeout: 8000 });
  const yt = collegamenti(page).first();
  await expect(yt).toHaveAttribute('aria-label', 'YouTube');
  await expect(yt).toBeVisible();
  await expect(page.locator('#barraSiti')).toHaveCount(0);
  await expect(griglia(page).locator('.dash-altro-app[aria-label="Impostazioni"]')).toHaveCount(1);
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: resolve(SHOTS, '2711-giro1-migrazione.png') });
});

test('dal tasto destro sulla griglia si aggiunge un sito, entra nel posto cliccato e un clic lo apre', async ({ app, shell, testServer }) => {
  const url = testServer.html('<!doctype html><title>Sito di prova</title><h1>ciao</h1>');
  const page = await nuovaHome(app, shell);
  // Le voci del computer prendono il loro posto appena il computer le dice: si sceglie il posto dopo.
  await expect(griglia(page).locator('.dash-altro-app[aria-label="Profilo"]')).toBeVisible();
  await page.waitForTimeout(1500);
  const scelta = griglia(page).locator('.dash-altro-cella.vuota').nth(2);
  const posto = await scelta.getAttribute('data-cella');
  await aggiungiSito(page, scelta, url);
  await expect(griglia(page).locator(`.dash-altro-cella[data-cella="${posto}"] .dash-altro-app[data-collegamento]`)).toHaveCount(1);
  const t0 = Date.now();
  await collegamenti(page).first().click();
  await expect.poll(() => app.windows().some((w) => w.url().startsWith(url)), { timeout: 8000 }).toBe(true);
  expect(Date.now() - t0).toBeLessThan(5000);
});

test('un indirizzo sbagliato non entra e lo dice; un collegamento trascinato da una pagina entra nel posto in cui lo lasci', async ({ app, shell }) => {
  const page = await nuovaHome(app, shell);
  await expect(griglia(page).locator('.dash-altro-app[aria-label="Profilo"]')).toBeVisible();
  await page.waitForTimeout(1500);
  await aggiungiSito(page, griglia(page).locator('.dash-altro-cella.vuota').first(), 'ciao mondo <b>');
  await expect(page.getByText(/non è l'indirizzo di un sito/)).toBeVisible();
  await expect(collegamenti(page)).toHaveCount(0);

  const cella = await griglia(page).locator('.dash-altro-cella.vuota').nth(1).getAttribute('data-cella');
  await page.evaluate((c) => {
    const dest = document.querySelector(`#altro .dash-altro-griglia.vista > .dash-altro-cella[data-cella="${c}"]`);
    const dt = new DataTransfer();
    dt.setData('text/uri-list', 'https://example.org/pagina');
    const r = dest.getBoundingClientRect();
    const o = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + 5, clientY: r.top + 5 };
    dest.dispatchEvent(new DragEvent('dragenter', o));
    dest.dispatchEvent(new DragEvent('dragover', o));
    dest.dispatchEvent(new DragEvent('drop', o));
  }, cella);
  await expect(griglia(page).locator(`.dash-altro-cella[data-cella="${cella}"] .dash-altro-app[data-collegamento="sito"]`)).toHaveCount(1);
});

test('rinomina, elimina e «Rimetti» riportano il collegamento al suo posto; trascinato nella chat ne scrive l\'indirizzo', async ({ app, shell }) => {
  const page = await nuovaHome(app, shell);
  await aggiungiSito(page, griglia(page).locator('.dash-altro-cella.vuota').first(), 'youtube.com');
  const c = collegamenti(page).first();
  await expect(c).toBeVisible();
  const id = await c.getAttribute('data-id');
  const posto = await c.locator('xpath=..').getAttribute('data-cella');

  await c.click({ button: 'right' });
  await menuDi(page).scegli('Rinomina');
  const campo = page.locator('.dash-collegamento-campo input');
  await campo.fill('Video 🎬 <b>x</b>');
  await campo.press('Enter');
  await expect(griglia(page).locator(`.dash-altro-app[data-id="${id}"] .dash-altro-nome`)).toHaveText('Video 🎬 <b>x</b>');

  const scritto = await page.evaluate(() => {
    const b = document.querySelector('#altro .dash-altro-app[data-collegamento]');
    const ta = document.querySelector('textarea');
    const dt = new DataTransfer();
    b.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
    const r = ta.getBoundingClientRect();
    const o = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + 20, clientY: r.top + 10 };
    ta.dispatchEvent(new DragEvent('dragenter', o));
    ta.dispatchEvent(new DragEvent('dragover', o));
    ta.dispatchEvent(new DragEvent('drop', o));
    b.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
    return ta.value;
  });
  expect(scritto).toContain('youtube.com');

  await griglia(page).locator(`.dash-altro-app[data-id="${id}"]`).click({ button: 'right' });
  await menuDi(page).scegli('Elimina');
  await expect(collegamenti(page)).toHaveCount(0);
  await page.locator('button:visible', { hasText: 'Rimetti' }).first().click();
  await expect(collegamenti(page)).toHaveCount(1);
  const di = collegamenti(page).first();
  await expect(di.locator('.dash-altro-nome')).toHaveText('Video 🎬 <b>x</b>');
  expect(await di.locator('xpath=..').getAttribute('data-cella')).toBe(posto);
});

test('dalla chat: aggiungere, spostare in cima e togliere un sito cambiano la griglia della home aperta', async ({ app, shell }) => {
  const page = await nuovaHome(app, shell);
  await expect(griglia(page)).toBeVisible();
  expect((await chat(app, { operazione: 'aggiungi', elemento: 'wikipedia.org' })).executed).toBe(true);
  await expect(collegamenti(page)).toHaveCount(1);
  await expect(collegamenti(page).first()).toHaveAttribute('aria-label', 'wikipedia.org');
  expect((await chat(app, { operazione: 'sposta', elemento: 'wikipedia', verso: 'inizio' })).executed).toBe(true);
  await expect(griglia(page).locator('.dash-altro-cella[data-cella="0"] .dash-altro-app[data-collegamento]')).toHaveCount(1);
  expect((await chat(app, { operazione: 'togli', elemento: 'wikipedia' })).executed).toBe(true);
  await expect(collegamenti(page)).toHaveCount(0);
});
