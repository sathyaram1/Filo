// #2711 giro 1 — i collegamenti dell'utente (siti e programmi) stanno fra le app della griglia della home, come le app
// di Filo: chi li aveva sopra la chat li ritrova lì, quelli nuovi entrano lì, e si aprono, rinominano, eliminano e
// spostano come le altre app.

import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SHOTS = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '.shots');

async function nuovaHome(app, shell) {
  const prima = new Set(app.windows());
  await shell.evaluate(() => window.filoShell.tabs.open('filo://newtab/'));
  const scadenza = Date.now() + 10_000;
  while (Date.now() < scadenza) {
    const w = app.windows().find((x) => !prima.has(x) && x.url().startsWith('filo://newtab'));
    if (w) { await w.waitForLoadState('domcontentloaded'); return w; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('la home non si è aperta');
}

const griglia = (page) => page.locator('#altro .dash-altro-griglia.vista');
const collegamenti = (page) => griglia(page).locator('.dash-altro-app[data-collegamento]');
const menu = (page) => page.locator('.dash-menu');
const voceMenu = (page, t) => menu(page).locator('.dash-menu-voce', { hasText: t });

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
  // Sta nella stessa griglia delle app di Filo (Impostazioni), non in un posto a parte.
  await expect(griglia(page).locator('.dash-altro-app[data-id="settings"], .dash-altro-app[aria-label="Impostazioni"]')).toHaveCount(1);
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: resolve(SHOTS, '2711-giro1-migrazione.png') });
});

test('dal tasto destro sulla griglia si aggiunge un sito, entra fra le app e un clic lo apre', async ({ app, shell, testServer }) => {
  const url = testServer.html('<!doctype html><title>Sito di prova</title><h1>ciao</h1>');
  const page = await nuovaHome(app, shell);
  await expect(griglia(page)).toBeVisible();
  const vuota = griglia(page).locator('.dash-altro-cella.vuota').first();
  await vuota.click({ button: 'right' });
  await voceMenu(page, 'Aggiungi sito').click();
  const campo = page.locator('.dash-collegamento-campo input');
  await expect(campo).toBeFocused();
  await campo.fill(url);
  await campo.press('Enter');
  await expect(collegamenti(page)).toHaveCount(1);
  const c = collegamenti(page).first();
  await expect(c).toBeVisible();
  const host = new URL(url).hostname;
  const t0 = Date.now();
  await c.click();
  await expect.poll(() => app.windows().some((w) => w.url().startsWith(url)), { timeout: 8000 }).toBe(true);
  console.log(`apertura dal collegamento: ${Date.now() - t0} ms (${host})`);
});

test('rinomina, elimina e «Rimetti» riportano il collegamento al suo posto', async ({ app, shell }) => {
  const page = await nuovaHome(app, shell);
  await expect(griglia(page)).toBeVisible();
  await griglia(page).locator('.dash-altro-cella.vuota').first().click({ button: 'right' });
  await voceMenu(page, 'Aggiungi sito').click();
  await page.locator('.dash-collegamento-campo input').fill('youtube.com');
  await page.locator('.dash-collegamento-campo input').press('Enter');
  const c = collegamenti(page).first();
  await expect(c).toBeVisible();
  const id = await c.getAttribute('data-id');
  const posto = await c.locator('xpath=..').getAttribute('data-cella');

  await c.click({ button: 'right' });
  await voceMenu(page, 'Rinomina').click();
  const campo = page.locator('.dash-collegamento-campo input');
  await campo.fill('Video 🎬 <b>x</b>');
  await campo.press('Enter');
  await expect(griglia(page).locator(`.dash-altro-app[data-id="${id}"] .dash-altro-nome`)).toHaveText('Video 🎬 <b>x</b>');

  await griglia(page).locator(`.dash-altro-app[data-id="${id}"]`).click({ button: 'right' });
  await voceMenu(page, 'Elimina').click();
  await expect(collegamenti(page)).toHaveCount(0);
  await page.locator('button, [role="button"]', { hasText: 'Rimetti' }).first().click();
  await expect(collegamenti(page)).toHaveCount(1);
  const di = collegamenti(page).first();
  await expect(di.locator('.dash-altro-nome')).toHaveText('Video 🎬 <b>x</b>');
  expect(await di.locator('xpath=..').getAttribute('data-cella')).toBe(posto);
});

test('dalla chat: aggiungere e togliere un sito cambia la griglia della home aperta', async ({ app, shell }) => {
  const page = await nuovaHome(app, shell);
  await expect(griglia(page)).toBeVisible();
  const chat = (azione) => app.evaluate(async (_, a) => {
    const rq = process.mainModule.require;
    const A = rq(rq('node:path').join(process.cwd(), 'src/main/services/azioni/impostazioni.js'));
    return A.BARRA_SITI({ type: 'BARRA_SITI', ...a }, { sender: null });
  }, azione);
  const e1 = await chat({ operazione: 'aggiungi', elemento: 'wikipedia.org' });
  console.log('esito chat aggiungi', JSON.stringify(e1).slice(0, 300));
  await expect(collegamenti(page)).toHaveCount(1);
  await expect(collegamenti(page).first()).toHaveAttribute('aria-label', 'wikipedia.org');
  // «Spostalo in cima»: il collegamento va nel primo posto della griglia, davanti alle app di Filo.
  const e2 = await chat({ operazione: 'sposta', elemento: 'wikipedia', verso: 'inizio' });
  console.log('esito chat sposta', JSON.stringify(e2).slice(0, 300));
  await expect(griglia(page).locator('.dash-altro-cella[data-cella="0"] .dash-altro-app[data-collegamento]')).toHaveCount(1);
  const e3 = await chat({ operazione: 'togli', elemento: 'wikipedia' });
  console.log('esito chat togli', JSON.stringify(e3).slice(0, 300));
  await expect(collegamenti(page)).toHaveCount(0);
});
