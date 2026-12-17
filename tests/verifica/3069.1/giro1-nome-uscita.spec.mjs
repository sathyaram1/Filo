// Verifica #3069.1 giro 1: la riga del nome nel menu della linguetta segue il puntatore vero, mandato dal main come
// lo manda il sistema (mouseMove, poi mouseLeave all'uscita dalla finestra), non come evento scritto nella pagina.
import { test, expect } from '../../fixtures/electron.mjs';
import { tastoDestro } from '../../helpers/menuLinguetta.mjs';
import { menuAperto } from '../../helpers/barra.mjs';

const PAGINA = '<!doctype html><title>Ricette di casa</title><body><p>x</p></body>';

const puntatore = (app, ev) => app.evaluate(({ BrowserWindow }, ev) => {
  const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html'));
  m.webContents.sendInputEvent(ev);
}, ev);

const stato = (m) => m.evaluate(() => {
  const n = document.querySelector('.nome');
  const celle = [...document.querySelectorAll('.cella')].map((c) => {
    const r = c.getBoundingClientRect();
    return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
  });
  const menu = document.querySelector('.menu').getBoundingClientRect();
  return { nome: n.textContent, alta: n.getBoundingClientRect().height, celle,
    bordo: { x: Math.max(1, Math.round(menu.left) - 3), y: Math.max(1, Math.round(menu.top) - 3) },
    dentroVuoto: { x: Math.round(menu.right) - 2, y: Math.round(menu.bottom) - 2 } };
});

async function apri(app, shell) {
  const id = await shell.evaluate(() => [...document.querySelectorAll('.tab')].find((t) => /Ricette/.test(t.textContent))?.getAttribute('data-id'));
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  const m = await menuAperto(app);
  expect(m, 'il menu della linguetta non si è aperto').toBeTruthy();
  await m.waitForFunction(() => document.querySelectorAll('.cella').length > 1);
  return m;
}

test('«solo al passaggio»: icona, seconda icona, uscita dalla finestra: la riga si apre, segue e si richiude', async ({ app, shell, testServer, openTab }) => {
  await testServer.openReady(openTab, PAGINA);
  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ menuIcone: { nome: 'passaggio' } }));
  const m = await apri(app, shell);
  const s = await stato(m);
  expect(s.alta).toBe(0);
  await puntatore(app, { type: 'mouseMove', ...s.celle[0] });
  await expect.poll(async () => (await stato(m)).alta).toBeGreaterThan(0);
  const primo = (await stato(m)).nome;
  await puntatore(app, { type: 'mouseMove', ...s.celle[1] });
  await expect.poll(async () => (await stato(m)).nome).not.toBe(primo);
  expect((await stato(m)).alta, 'fra due icone la riga resta aperta').toBeGreaterThan(0);
  await puntatore(app, { type: 'mouseLeave', x: -5, y: -5 });
  await expect.poll(async () => (await stato(m)).alta, { timeout: 3000, message: 'uscito dalla finestra, la riga resta aperta' }).toBe(0);
  // Di nuovo su un'icona e poi sul bordo vuoto dentro la finestra.
  await puntatore(app, { type: 'mouseEnter', ...s.celle[0] });
  await puntatore(app, { type: 'mouseMove', ...s.celle[0] });
  await expect.poll(async () => (await stato(m)).alta).toBeGreaterThan(0);
  await puntatore(app, { type: 'mouseMove', ...s.bordo });
  await expect.poll(async () => (await stato(m)).alta, { timeout: 3000, message: 'sul bordo vuoto, la riga resta aperta' }).toBe(0);
});

test('«sempre»: uscito il puntatore dalla finestra, la riga torna al titolo della scheda', async ({ app, shell, testServer, openTab }) => {
  await testServer.openReady(openTab, PAGINA);
  const m = await apri(app, shell);
  const s = await stato(m);
  expect(s.nome).toBe('Ricette di casa');
  await puntatore(app, { type: 'mouseMove', ...s.celle[1] });
  await expect.poll(async () => (await stato(m)).nome).not.toBe('Ricette di casa');
  await puntatore(app, { type: 'mouseLeave', x: -5, y: -5 });
  await expect.poll(async () => (await stato(m)).nome, { timeout: 3000 }).toBe('Ricette di casa');
});
