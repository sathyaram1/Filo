// #2556 punto 3: la spiegazione dell'azione sta nel menu dell'icona, ed è una per parola: dove la stessa parola vuol
// dire altro, dice una cosa falsa (e la stessa frase va a Filo con «Altro»).
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

test('r4 Bacheca: «Rimanda» manda di nuovo la segnalazione, non la sposta a un altro momento', async ({ app, openTab }) => {
  await app.evaluate(async () => {
    await globalThis.SN_SEGNALAZIONI_MIE.registra({ id: 'np', testo: 'Il tasto Salva non salva', stato: 'non_partita', creataIl: '2026-10-04T10:00:00Z' });
  });
  const page = await openTab('filo://board/board.html#segnalazioni');
  await page.locator('#bdMie .bd-mia-titolo').first().click({ button: 'right' });
  const menu = menuDi(page);
  await menu.locator('.sn-menu-griglia [aria-label*="Rimanda"]').first().click({ button: 'right' });
  await expect(menu.sottomenu).toContainText('Assegna una combinazione di tasti');
  await expect(menu.sottomenu).not.toContainText('altro momento');
});
