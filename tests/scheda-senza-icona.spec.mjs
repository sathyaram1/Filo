// #1460, #4472 — la scheda di un sito senza icona mostrava un posto vuoto, come un'icona che non si è caricata. Mostra
// l'iniziale del sito, e quando poi arriva su un sito che un'icona ce l'ha l'iniziale se ne va.

import { test, expect } from './fixtures/electron.mjs';

const PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';

// L'icona di una scheda: 'iniziale', 'sua' (quella della pagina), 'globo' o 'carica'.
const iconaDi = (shell, titolo) => shell.evaluate((t) => {
  const s = [...document.querySelectorAll('#tabs .tab')].find((x) => x.querySelector('.title')?.textContent === t);
  const ico = s?.querySelector('.favicon, .spinner');
  if (!ico || ico.className.includes('spinner')) return 'carica';
  const dato = /url\("(.*)"\)/.exec(ico.style.backgroundImage)?.[1] || '';
  if (!dato) return 'globo';
  return dato.startsWith('data:image/svg+xml') && atob(dato.split(',')[1]).includes('<text') ? 'iniziale' : 'sua';
}, titolo);

test('la scheda che passa da un sito senza icona a uno con l\'icona perde l\'iniziale', async ({ shell, openTab, testServer }) => {
  const icona = testServer.asset(Buffer.from(PNG_B64, 'base64'), 'image/png');
  const con = testServer.html(`<!doctype html><meta charset="utf-8"><title>Arrivo</title><link rel="icon" href="${icona}"><p>x</p>`);
  const pagina = await openTab(testServer.html('<!doctype html><meta charset="utf-8"><title>Partenza</title><p>x</p>'));
  await expect.poll(() => iconaDi(shell, 'Partenza'), { timeout: 15_000 }).toBe('iniziale');
  await pagina.goto(con);
  await expect.poll(() => iconaDi(shell, 'Arrivo'), { timeout: 15_000, message: 'arrivata l\'icona, l\'iniziale doveva andarsene' }).toBe('sua');
});
