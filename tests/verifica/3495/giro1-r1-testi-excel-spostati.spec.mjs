// #3495 giro 1, r1 — in un .xlsx salvato da Excel con qualche centinaio di righe ogni testo sta nella sua cella.

import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { zip } from '../../helpers/documentiFinti.mjs';

const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

// Come lo scrive Excel: i testi in un elenco a parte, e nelle celle il loro numero.
function xlsxDiExcel(righe) {
  const testi = [];
  const posti = new Map();
  const n = (t) => { if (!posti.has(t)) { posti.set(t, testi.length); testi.push(t); } return posti.get(t); };
  const dati = righe.map((r, i) => `<row r="${i + 1}">${r.map((t, c) => `<c r="${String.fromCharCode(65 + c)}${i + 1}" t="s"><v>${n(t)}</v></c>`).join('')}</row>`).join('');
  return zip({
    '[Content_Types].xml': '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
    'xl/workbook.xml': `<workbook xmlns="${NS}" xmlns:r="${REL}"><sheets><sheet name="Clienti" sheetId="1" r:id="r1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="r2" Type="${REL}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`,
    'xl/sharedStrings.xml': `<sst xmlns="${NS}" count="${testi.length}" uniqueCount="${testi.length}">${testi.map((t) => `<si><t>${t}</t></si>`).join('')}</sst>`,
    'xl/worksheets/sheet1.xml': `<worksheet xmlns="${NS}"><sheetData>${dati}</sheetData></worksheet>`,
  });
}

test('r1 l\'ultima riga di un elenco Excel da 3.000 clienti mostra il suo nome, la sua email e il suo indirizzo', async ({ app }) => {
  const righe = [['Nome', 'Email', 'Indirizzo'], ...Array.from({ length: 3000 }, (_, i) => [`Cliente ${i + 1}`, `persona${i + 1}@example.it`, `Via Garibaldi ${i + 1}`])];
  const file = join(cartellaInCasa('filo-foglio-'), 'clienti.xlsx');
  writeFileSync(file, xlsxDiExcel(righe));
  await home(app);
  await app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, file);
  const page = await aspettaFinestra(app, (w) => /^filo:\/\/foglio\//.test(w.url()), 'il foglio non si è aperto nel lettore');
  await expect(page.locator('#stato')).toContainText('3.000 righe');
  await page.locator('.fg-corpo .fg-c').first().click();
  await page.keyboard.press('ControlOrMeta+End');
  const ultima = page.locator('.fg-corpo .fg-riga[aria-rowindex="3001"]');
  await expect(ultima.locator('.fg-c')).toHaveText(['Cliente 3000', 'persona3000@example.it', 'Via Garibaldi 3000']);
});
