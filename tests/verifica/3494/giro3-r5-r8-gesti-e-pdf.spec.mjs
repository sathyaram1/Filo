// Rilievi lievi del giro 3: trascinamento, pagina orizzontale nel PDF, spazi sottolineati. (r6, uscire da un elenco
// con Invio, non ha una prova: l'aiuto che crea i documenti finti non sa fare gli elenchi numerati.)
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
