// I gesti sulla cronologia degli appunti del menu del tasto destro. Dove sta il pannello lo sa solo
// tests/helpers/menuContestuale.mjs: qui si apre e si aspetta, senza cercarlo.

import { expect } from '../fixtures/electron.mjs';
import { menuDi, statoCronologia } from './menuContestuale.mjs';
import { CONFIRM_HOST } from './confirm.mjs';

export { statoCronologia };

/** La forma formattata che sta negli appunti di sistema, '' se non c'è. */
export const htmlNegliAppunti = (app) => app.evaluate(async ({ clipboard }) => {
  for (const v of await clipboard.read()) if (v.types.includes('text/html')) return (await v.getType('text/html')).text();
  return '';
});

// Tasto destro vero sul campo, poi il tasto destro sull'icona Incolla, il cui menu è la cronologia (#2555): ritorna lo
// stato del pannello aperto.
export async function apriCronologia(app, page, campo) {
  await page.locator(campo).click({ button: 'right' });
  const menu = menuDi(page);
  await expect(menu.pannelli.first()).toBeVisible();
  const incolla = menu.incolla;
  await expect(incolla).toBeVisible();
  await incolla.click({ button: 'right' });
  return cronologiaPronta(app, page);
}

// Il pannello aperto, quando ogni sua voce a schermo conterebbe un clic: il browser deve averla vista scoperta (#589.11).
export async function cronologiaPronta(app, page) {
  const pronta = (s) => !!s && s.voci.every((v) => v.pronta !== false) && s.svuotaPronta !== false;
  await expect.poll(async () => pronta(await statoCronologia(app, page)), { timeout: 5000 }).toBe(true);
  return statoCronologia(app, page);
}

// Il clic su un punto del pannello (`voce.rimuovi`, `voce.incolla`, `svuota`): i punti sono nei px dello strato sopra la
// scheda, e un clic dato alla scheda non lo raggiunge (#3094). `volte: 2` è il doppio clic di una mano, fermo sul punto.
export async function cliccaNellaCronologia(page, punto, { volte = 1, pausa = 200 } = {}) {
  const mouse = menuDi(page).mouse;
  await mouse.move(punto.x, punto.y);
  for (let i = 0; i < volte; i++) {
    if (i) await new Promise((ok) => setTimeout(ok, pausa));
    await mouse.down();
    await mouse.up();
  }
}

// La conferma di «Svuota cronologia» si apre nello strato del menu, che è un documento di Filo e non del sito (#592.6):
// la pagina dove risponderle.
export async function confermaDellaCronologia(page) {
  const strato = menuDi(page).superficie;
  await expect(strato.locator(CONFIRM_HOST)).toBeVisible();
  return strato;
}

// La tastiera del menu aperto: i tasti dati alla scheda dal protocollo di prova non passano dal main allo strato.
export function tastieraDellaCronologia(page) {
  return menuDi(page).tastiera;
}

// Testi delle voci visibili, null a pannello chiuso (comodo con expect.poll).
export async function testiCronologia(app, page) {
  const s = await statoCronologia(app, page);
  return s ? s.voci.map((v) => v.testo) : null;
}
