// Verifica #1687, giro 1, rilievo 1: al confine fra le due disposizioni la casella non salta a ogni tasto.

import { test, expect } from '../../fixtures/electron.mjs';
import { EDITOR, apriAiuto } from '../../helpers/strumentiEditor.mjs';

const CASELLA = '.sn-sidebar-input textarea';
const LUNGA = 'Riassumi il secondo paragrafo in tre righe, poi dimmi se il tono è adatto a una lettera formale da mandare al direttore domani mattina e correggi gli errori.';

test('r1 scrivendo e cancellando una lettera dove i tasti scendono sotto, microfono e invio restano dove sono', async ({ app, openTab }) => {
  const page = await openTab(EDITOR);
  await page.waitForSelector('#doc');
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito).setContentSize(1280, 800));
  await apriAiuto(app, page);
  const sotto = () => page.evaluate(() => {
    const form = document.querySelector('.sn-sidebar-input');
    const ta = form.querySelector('textarea');
    const invio = form.querySelector('button[type="submit"]');
    return invio.getBoundingClientRect().top >= ta.getBoundingClientRect().bottom - 1;
  });
  // Il primo carattere con cui i tasti scendono sotto.
  const testo = Array.from({ length: 10 }, () => LUNGA).join(' ');
  let lo = 0, hi = testo.length;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    await page.fill(CASELLA, testo.slice(0, m));
    if (await sotto()) hi = m; else lo = m;
  }
  expect(hi).toBeLessThan(testo.length);
  await page.fill(CASELLA, testo.slice(0, hi));
  await page.locator(CASELLA).focus();
  await page.locator(CASELLA).press('End');
  expect(await sotto()).toBe(true);
  const posizioni = [];
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('Backspace');
    posizioni.push(await sotto());
    await page.keyboard.type(testo[hi - 1]);
    posizioni.push(await sotto());
  }
  // Coi tasti sotto la richiesta si legge intera anche una lettera più corta: risalire accanto è un salto inutile.
  expect(posizioni).toEqual([true, true, true, true, true, true]);
});
