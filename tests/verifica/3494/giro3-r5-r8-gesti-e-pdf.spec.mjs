// Rilievi lievi del giro 3: trascinamento, uscita da un elenco, pagina orizzontale nel PDF, spazi sottolineati.
import { readFileSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { docx } from '../../helpers/documentiFinti.mjs';
import { apri, nuovo, posto, righe, salvaCopia } from './aiuti.mjs';

test('r5 — un Ctrl+Z annulla per intero una parola trascinata altrove', async ({ app }) => {
  const prima = ['Il signor Mario accetta', 'Fine corsa'];
  const page = await apri(app, nuovo('c.docx', docx(prima)));
  const m = await posto(page, 'Mario');
  const c = await posto(page, 'corsa');
  await page.mouse.dblclick(m.x, m.y);
  await page.mouse.move(m.x, m.y);
  await page.mouse.down();
  await page.mouse.move(m.x + 10, m.y + 5, { steps: 4 });
  await page.mouse.move(c.sinistra, c.y, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await righe(page))[1]).toContain('Mario');
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => righe(page)).toEqual(prima);
});

test('r6 — Invio su una voce vuota di un elenco esce dall’elenco', async ({ app }) => {
  const voce = (t) => `<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>${t}</w:t></w:r></w:p>`;
  const page = await apri(app, nuovo('c.docx', docx([voce('Uno'), voce('Due'), 'Fine'])));
  await page.locator('.dc-p', { hasText: 'Due' }).click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('fuori');
  const xml = await page.evaluate(() => { const e = [...document.querySelectorAll('.dc-corpo .dc-p')].find((p) => p.textContent.includes('fuori')); return getComputedStyle(e).display + e.className + e.outerHTML; });
  const dentro = await page.evaluate(() => { const e = [...document.querySelectorAll('.dc-corpo .dc-p')].find((p) => p.textContent.includes('Due')); return e.outerHTML.replace('Due', ''); });
  expect(xml.replace('fuori', '')).not.toContain(dentro.replace(/^<p|<\/p>$/g, '').slice(0, 120));
});

test('r7 — una pagina orizzontale esce orizzontale nel PDF', async ({ app }) => {
  const sez = (w, h, o = '') => `<w:p><w:pPr><w:sectPr><w:pgSz w:w="${w}" w:h="${h}"${o}/><w:pgMar w:top="1000" w:right="1000" w:bottom="1000" w:left="1000"/></w:sectPr></w:pPr></w:p>`;
  const page = await apri(app, nuovo('c.docx', docx(['Relazione', sez(11906, 16838), 'Tabella larga', sez(16838, 11906, ' w:orient="landscape"'), 'Fine'])));
  const pdf = readFileSync(await salvaCopia(app, page, 'PDF')).toString('latin1');
  const misure = [...pdf.matchAll(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)/g)].map((m) => Number(m[1]) > Number(m[2]));
  expect(misure).toContain(true);
});

test('r8 — uno spazio fatto di spazi sottolineati è un campo', async ({ app }) => {
  const page = await apri(app, nuovo('c.docx', docx([`<w:p><w:r><w:t xml:space="preserve">Telefono: </w:t></w:r><w:r><w:rPr><w:u w:val="single"/></w:rPr><w:t xml:space="preserve">${' '.repeat(40)}</w:t></w:r></w:p>`, 'Fine'])));
  await expect(page.locator('.dc-p').first().locator('.dc-campo')).toHaveCount(1);
});
