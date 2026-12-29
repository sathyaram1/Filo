// Il PDF ha le pagine del documento: tante quante sullo schermo, della loro misura, mai una striscia di testo in cima a un foglio vuoto.
import { readFileSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { docx } from '../../helpers/documentiFinti.mjs';
import { apri, nuovo, salvaCopia } from './aiuti.mjs';

const SEZ = (w, h, o = '') => `<w:sectPr><w:pgSz w:w="${w}" w:h="${h}"${o}/><w:pgMar w:top="1000" w:right="1000" w:bottom="1000" w:left="1000"/></w:sectPr>`;
const cella = (t) => `<w:tc><w:p><w:r><w:t>${t}</w:t></w:r></w:p></w:tc>`;
const tabella = (n) => `<w:tbl><w:tblGrid><w:gridCol w:w="4000"/><w:gridCol w:w="4000"/></w:tblGrid>${Array.from({ length: n }, (_, i) => `<w:tr>${cella(`socio ${i}`)}${cella(`quota ${i}`)}</w:tr>`).join('')}</w:tbl>`;
const fogli = (file) => [...readFileSync(file).toString('latin1').matchAll(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)/g)].map((m) => ({ w: Number(m[1]), h: Number(m[2]) }));

test('r3 — una tabella di due pagine e mezza esce in tre pagine', async ({ app }) => {
  const page = await apri(app, nuovo('c.docx', docx(['Elenco dei soci', tabella(150), 'Fine', SEZ(11906, 16838)])));
  expect(fogli(await salvaCopia(app, page, 'PDF'))).toHaveLength(3);
});

test('r3 — aggiunte poche righe a una pagina piena, la pagina dopo non esce quasi vuota', async ({ app }) => {
  const riga = 'Il fornitore si obbliga a consegnare la merce nei tempi concordati e risponde dei ritardi. ';
  const page = await apri(app, nuovo('c.docx', docx([...Array.from({ length: 60 }, (_, i) => `${i}. ${riga.repeat(2)}`), SEZ(11906, 16838)])));
  const prima = await page.locator('.dc-pagina').count();
  await page.locator('.dc-corpo .dc-p').nth(1).click();
  await page.keyboard.press('End');
  for (let i = 0; i < 4; i++) { await page.keyboard.press('Enter'); await page.keyboard.type(`Riga aggiunta ${i}`); }
  // Quattro righe entrano nello spazio che avanza in fondo: nessun foglio in più.
  expect(fogli(await salvaCopia(app, page, 'PDF'))).toHaveLength(prima);
});

test('r3 — una pagina orizzontale esce orizzontale', async ({ app }) => {
  const sez = (...a) => `<w:p><w:pPr>${SEZ(...a)}</w:pPr></w:p>`;
  const page = await apri(app, nuovo('c.docx', docx(['Relazione', sez(11906, 16838), 'Tabella larga', sez(16838, 11906, ' w:orient="landscape"'), 'Fine'])));
  expect(fogli(await salvaCopia(app, page, 'PDF')).map((f) => f.w > f.h)).toContain(true);
});
