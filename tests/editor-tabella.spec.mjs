// #3493 — le righe copiate da una tabella entrano nell'Editor in colonne, si salvano così e si tolgono. Senza, i valori
// arrivavano uno accanto all'altro e una cella vuota spostava quelli dopo.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const incolla = (page, html, testo) => page.evaluate(([h, t]) => {
  const dt = new DataTransfer();
  dt.setData('text/html', h);
  dt.setData('text/plain', t);
  document.getElementById('doc').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
}, [html, testo]);
const celle = (page) => page.evaluate(() => [...document.querySelectorAll('#doc > table tr')].map((r) => [...r.cells].map((c) => c.innerText.trim())));
const cella = (page, r, c) => page.locator('#doc table tr').nth(r).locator('th, td').nth(c);

const HTML = '<table><thead><tr><th>campione</th><th>peso</th><th>luogo</th></tr></thead><tbody><tr><td>A</td><td></td><td>Trento</td></tr><tr><td>B</td><td>9,1</td><td>Pisa</td></tr></tbody></table>';
const TESTO = 'campione\tpeso\tluogo\nA\t\tTrento\nB\t9,1\tPisa';
const RIGHE = [['campione', 'peso', 'luogo'], ['A', '', 'Trento'], ['B', '9,1', 'Pisa']];

test('la tabella incollata a metà di una frase resta in colonne, si cambia, si ritrova riaprendo e si toglie', async ({ openTab }) => {
  const page = await openTab('filo://editor/editor.html');
  await page.locator('#doc').click();
  await page.keyboard.type('prima dopo');
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft');
  await incolla(page, HTML, TESTO);
  await expect.poll(() => celle(page)).toEqual(RIGHE);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('#doc table')).toHaveCount(0);
  await expect(page.locator('#doc')).toContainText('prima dopo');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect.poll(() => celle(page)).toEqual(RIGHE);

  await cella(page, 1, 1).click();
  await page.keyboard.type('12,5');
  await page.keyboard.press('Enter');
  await page.keyboard.type('circa');
  const cambiate = [RIGHE[0], ['A', '12,5\ncirca', 'Trento'], RIGHE[2]];
  await expect.poll(async () => (await celle(page)).map((r) => r.map((x) => x.replace(/\n+/g, '\n')))).toEqual(cambiate);
  await expect.poll(() => page.evaluate(() => (localStorage.getItem('filo.editor.collection') || JSON.stringify({ ...localStorage })).includes('circa'))).toBe(true);
  await page.screenshot({ path: 'tests/.shots/editor-tabella.png' }).catch(() => {});
  await page.reload();
  await expect.poll(() => celle(page)).toEqual(cambiate);
  await expect(page.locator('#doc')).toContainText('prima');
  await expect(page.locator('#doc')).toContainText('dopo');
  expect(await page.evaluate(() => window.SN_AIUTO_APP.documento().testo)).toContain('B\t9,1\tPisa');

  await cella(page, 2, 0).click({ button: 'right' });
  await menuDi(page).getByText('Togli la tabella').or(menuDi(page).getByLabel('Togli la tabella')).first().click();
  await expect(page.locator('#doc table')).toHaveCount(0);
  await expect(page.locator('#doc')).toContainText('dopo');
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => celle(page)).toEqual(cambiate);
});

test('una pagina impaginata a tabelle, una cella sola o un elenco non diventano una tabella', async ({ openTab }) => {
  const page = await openTab('filo://editor/editor.html');
  await page.locator('#doc').click();
  await incolla(page, '<table><tr><td>solo questa</td></tr></table>', 'solo questa');
  await expect(page.locator('#doc')).toContainText('solo questa');
  await incolla(page, '<p>Un articolo</p><table><tr><td>a</td><td>b</td></tr></table>', 'Un articolo\na\tb');
  await expect(page.locator('#doc')).toContainText('Un articolo');
  await expect(page.locator('#doc table')).toHaveCount(0);
});
