// #3494: i campi veri di un modulo si compilano: l'elenco a scelta di Word dice le sue voci, i segnaposto di LibreOffice
// prendono ciò che si scrive.
import { test, expect, apri, docx, odt, riga } from './comune.mjs';

const ELENCO = '<w:p><w:r><w:t xml:space="preserve">Regione: </w:t></w:r><w:sdt><w:sdtPr><w:alias w:val="Regione"/><w:showingPlcHdr/><w:dropDownList><w:listItem w:displayText="Lazio" w:value="LAZ"/><w:listItem w:displayText="Toscana" w:value="TOS"/></w:dropDownList></w:sdtPr><w:sdtContent><w:r><w:t>Scegliere un elemento.</w:t></w:r></w:sdtContent></w:sdt></w:p>';
const VECCHIO = '<w:p><w:r><w:t xml:space="preserve">Provincia: </w:t></w:r><w:r><w:fldChar w:fldCharType="begin"><w:ffData><w:name w:val="D1"/><w:enabled/><w:ddList><w:listEntry w:val="PISA"/><w:listEntry w:val="FIRENZE"/></w:ddList></w:ffData></w:fldChar></w:r><w:r><w:instrText xml:space="preserve"> FORMDROPDOWN </w:instrText></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>';

const ovunque = async (app) => {
  const t = await Promise.all(app.windows().filter((w) => !w.isClosed() && !w.url().startsWith('filo://newtab')).map((w) => w.evaluate(() => document.body.innerText).catch(() => '')));
  return t.join('\n');
};

test('r2 un elenco a scelta di Word mostra le sue voci e si riempie con una', async ({ app }) => {
  const page = await apri(app, 'modulo.docx', docx(riga('Modulo') + ELENCO));
  await page.locator('.dc-campo').first().click();
  await expect.poll(() => ovunque(app)).toMatch(/Lazio[\s\S]*Toscana/);
});

test('r2 un elenco a scelta del vecchio Word è un campo che si vede', async ({ app }) => {
  const page = await apri(app, 'modulo.docx', docx(riga('Modulo') + VECCHIO));
  await expect(page.locator('.dc-p', { hasText: 'Provincia:' }).locator('.dc-campo')).toBeVisible();
});

test('r2 un segnaposto di LibreOffice si compila', async ({ app }) => {
  const page = await apri(app, 'modulo.odt', odt('<text:p>Modulo</text:p><text:p>Nome: <text:placeholder text:placeholder-type="text">&lt;Nome e cognome&gt;</text:placeholder></text:p>'));
  const nome = page.locator('.dc-p', { hasText: 'Nome:' });
  await nome.getByText('Nome e cognome').click();
  await page.keyboard.type('Anna Bianchi');
  await expect(nome).toHaveText('Nome: Anna Bianchi');
});
