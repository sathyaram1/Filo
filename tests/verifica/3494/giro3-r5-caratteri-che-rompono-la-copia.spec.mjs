// L'a capo dentro un titolo di PowerPoint arriva dagli appunti come carattere 11: in un documento Word non può stare.
import { test, expect } from '../../fixtures/electron.mjs';
import { docx, odt } from '../../helpers/documentiFinti.mjs';
import { apri, chiudi, nuovo, righe, salvaCopia } from './aiuti.mjs';

for (const [nome, fai] of [['c.docx', docx], ['c.odt', odt]]) {
  test(`r4 — incollato un testo con un a capo di PowerPoint, la copia si apre (${nome})`, async ({ app }) => {
    const page = await apri(app, nuovo(nome, fai(['Primo', 'Secondo'])));
    await page.locator('.dc-p').nth(1).click();
    await page.keyboard.press('End');
    await page.evaluate(() => navigator.clipboard.writeText(' titolo\u000bsottotitolo'));
    await page.keyboard.press('ControlOrMeta+v');
    await expect.poll(async () => (await righe(page)).join(' ')).toContain('sottotitolo');
    const copia = await salvaCopia(app, page);
    await chiudi(app);
    const p2 = await apri(app, copia);
    expect((await righe(p2)).join(' ')).toMatch(/titolo.*sottotitolo/);
  });
}
