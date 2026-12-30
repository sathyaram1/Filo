// #3069.1: nei menu a icone della finestra (qui la linguetta) la riga del nome segue il puntatore vero: uscito dalle
// icone, «solo al passaggio» si richiude e «sempre» torna a dire la scheda, come nei menu delle pagine.
import { test, expect } from './fixtures/electron.mjs';
import { tastoDestro } from './helpers/menuLinguetta.mjs';
import { menuAperto } from './helpers/barra.mjs';

const stato = (m) => m.evaluate(() => {
  const n = document.querySelector('.nome');
  const c = document.querySelector('.cella');
  const r = c.getBoundingClientRect();
  const menu = document.querySelector('.menu').getBoundingClientRect();
  return { nome: n.textContent, alta: n.getBoundingClientRect().height, cx: r.x + r.width / 2, cy: r.y + r.height / 2,
    bordoX: Math.max(1, menu.left - 4), bordoY: Math.max(1, menu.top - 4) };
});

async function apriLinguetta(app, shell) {
  const id = await shell.evaluate(() => [...document.querySelectorAll('.tab')].find((t) => /Notizie/.test(t.textContent))?.getAttribute('data-id'));
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  const m = await menuAperto(app);
  expect(m, 'il menu della linguetta non si è aperto').toBeTruthy();
  await m.waitForFunction(() => document.querySelector('.cella'));
  return m;
}

const PAGINA = '<!doctype html><title>Notizie del giorno</title><body><p>x</p></body>';

test('«solo al passaggio»: uscito il puntatore dalle icone, sul bordo o fuori dalla finestra, la riga si richiude', async ({ app, shell, testServer, openTab }) => {
  await testServer.openReady(openTab, PAGINA);
  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ menuIcone: { nome: 'passaggio' } }));
  const m = await apriLinguetta(app, shell);
  const prima = await stato(m);
  expect(prima.alta).toBe(0);
  // Sul bordo vuoto della finestra.
  await m.mouse.move(prima.cx, prima.cy);
  await expect.poll(async () => (await stato(m)).alta).toBeGreaterThan(0);
  await m.mouse.move(prima.bordoX, prima.bordoY);
  await expect.poll(async () => (await stato(m)).alta, { timeout: 3000 }).toBe(0);
  // Dall'icona dritto fuori dalla finestra.
  await m.mouse.move(prima.cx, prima.cy);
  await expect.poll(async () => (await stato(m)).alta).toBeGreaterThan(0);
  await m.mouse.move(-40, -40);
  await expect.poll(async () => (await stato(m)).alta, { timeout: 3000 }).toBe(0);
});

test('«sempre»: uscito il puntatore dalle icone, la riga torna a dire la scheda', async ({ app, shell, testServer, openTab }) => {
  await testServer.openReady(openTab, PAGINA);
  const m = await apriLinguetta(app, shell);
  const prima = await stato(m);
  expect(prima.nome).toBe('Notizie del giorno');
  await m.mouse.move(prima.cx, prima.cy);
  await expect.poll(async () => (await stato(m)).nome).not.toBe('Notizie del giorno');
  await m.mouse.move(prima.bordoX, prima.bordoY);
  await expect.poll(async () => (await stato(m)).nome, { timeout: 3000 }).toBe('Notizie del giorno');
  await m.mouse.move(prima.cx, prima.cy);
  await expect.poll(async () => (await stato(m)).nome).not.toBe('Notizie del giorno');
  await m.mouse.move(-40, -40);
  await expect.poll(async () => (await stato(m)).nome, { timeout: 3000 }).toBe('Notizie del giorno');
  await m.screenshot({ path: 'tests/.shots/menu-finestra-nome-uscita.png' });
});
