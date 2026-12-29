// Il PDF ha le pagine del documento: tante quante sullo schermo, della loro misura, mai una striscia di testo in cima a un foglio vuoto.
import { readFileSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { docx } from '../../helpers/documentiFinti.mjs';
import { apri, nuovo, salvaCopia } from './aiuti.mjs';

const SEZ = (w, h, o = '') => `<w:sectPr><w:pgSz w:w="${w}" w:h="${h}"${o}/><w:pgMar w:top="1417" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr>`;
const BORDI = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((x) => `<w:${x} w:val="single" w:sz="4"/>`).join('');
const cella = (t) => `<w:tc><w:p><w:r><w:rPr><w:sz w:val="22"/></w:rPr><w:t>${t}</w:t></w:r></w:p></w:tc>`;
const tabella = (n) => `<w:tbl><w:tblPr><w:tblBorders>${BORDI}</w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="4000"/><w:gridCol w:w="4000"/></w:tblGrid>${Array.from({ length: n }, (_, i) => `<w:tr>${cella(`socio ${i}`)}${cella(`quota ${i}`)}</w:tr>`).join('')}</w:tbl>`;
const fogli = (file) => [...readFileSync(file).toString('latin1').matchAll(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)/g)].map((m) => ({ w: Number(m[1]), h: Number(m[2]) }));

test('r3 — una tabella coi bordi che a schermo sta in tre pagine esce in tre pagine', async ({ app }) => {
  const page = await apri(app, nuovo('c.docx', docx(['Elenco dei soci', tabella(130), 'Fine', SEZ(11906, 16838)])));
  await expect(page.locator('.dc-pagina')).toHaveCount(3);
  expect(fogli(await salvaCopia(app, page, 'PDF'))).toHaveLength(3);
});

test('r3 — aggiunte poche righe a una pagina piena, il testo scala e non nasce un foglio quasi vuoto', async ({ app }) => {
  const riga = 'Il fornitore si obbliga a consegnare la merce nei tempi concordati e risponde dei ritardi. ';
  const page = await apri(app, nuovo('c.docx', docx([...Array.from({ length: 50 }, (_, i) => `${i}. ${riga.repeat(2)}`), SEZ(11906, 16838)])));
  // Nella seconda pagina c'è posto per le righe che non stanno più nella prima.
  await expect(page.locator('.dc-pagina')).toHaveCount(2);
  await page.locator('.dc-corpo .dc-p').nth(1).click();
  await page.keyboard.press('End');
  for (let i = 0; i < 4; i++) { await page.keyboard.press('Enter'); await page.keyboard.type(`Riga aggiunta ${i}`); }
  expect(fogli(await salvaCopia(app, page, 'PDF'))).toHaveLength(2);
});

test('r3 — una pagina orizzontale esce orizzontale', async ({ app }) => {
  const sez = (...a) => `<w:p><w:pPr>${SEZ(...a)}</w:pPr></w:p>`;
  const page = await apri(app, nuovo('c.docx', docx(['Relazione', sez(11906, 16838), 'Tabella larga', sez(16838, 11906, ' w:orient="landscape"'), 'Fine'])));
  expect(fogli(await salvaCopia(app, page, 'PDF')).map((f) => f.w > f.h)).toContain(true);
});
