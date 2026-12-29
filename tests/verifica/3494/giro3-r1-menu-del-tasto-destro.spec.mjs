// Ciò che il menu del tasto destro scrive o formatta nel documento deve restare: a schermo, riaprendo, nella copia.
import { test, expect } from '../../fixtures/electron.mjs';
import { docx } from '../../helpers/documentiFinti.mjs';
import { apri, chiudi, dalMenu, nuovo, righe } from './aiuti.mjs';

test('r1 — più righe incollate dal tasto destro si ritrovano riaprendo il documento', async ({ app }) => {
  const file = nuovo('c.docx', docx(['Il signor Mario accetta', 'Fine corsa', 'Terzo testo']));
  let page = await apri(app, file);
  await app.evaluate(({ clipboard }) => clipboard.writeText('riga uno\nriga due\nriga tre'));
  await dalMenu(app, page, 'corsa', 'Incolla');
  const attese = ['Il signor Mario accetta', 'Fine riga uno', 'riga due', 'riga tre', 'Terzo testo'];
  await expect.poll(() => righe(page)).toEqual(attese);
  await chiudi(app);
  page = await apri(app, file);
  expect(await righe(page)).toEqual(attese);
});

test('r1 — il grassetto messo dal tasto destro resta riaprendo, e nel menu c’è una volta sola', async ({ app }) => {
  const file = nuovo('c.docx', docx(['Il signor Mario accetta', 'Fine corsa']));
  let page = await apri(app, file);
  await dalMenu(app, page, 'Mario', 'Grassetto');
  const peso = () => page.evaluate(() => { const w = document.createTreeWalker(document.querySelector('.dc-corpo'), 4); for (let n = w.nextNode(); n; n = w.nextNode()) if (n.data.includes('Mario')) return getComputedStyle(n.parentElement).fontWeight; return ''; });
  await expect.poll(peso).toBe('700');
  const menu = app.windows().find((w) => w.url().startsWith('filo://menu'));
  expect(await menu.locator('[aria-label="Grassetto"]').count()).toBeLessThan(2);
  await chiudi(app);
  page = await apri(app, file);
  expect(await peso()).toBe('700');
});
