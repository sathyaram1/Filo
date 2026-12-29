// Rilievi lievi del giro 3: parole e paragrafi spostati, spazi da riempire sottolineati, più di cinquanta campi in una
// volta. (r10, uscire da un elenco con Invio, non ha una prova: i documenti finti non sanno fare gli elenchi numerati.)
import { test, expect } from '../../fixtures/electron.mjs';
import { docx } from '../../helpers/documentiFinti.mjs';
import { modelloFinto } from '../../helpers/chatFinta.mjs';
import { apri, nuovo, posto, righe } from './aiuti.mjs';

const R = (t, forma = '') => `<w:r>${forma ? `<w:rPr>${forma}</w:rPr>` : ''}${t === '\t' ? '<w:tab/><w:tab/><w:tab/>' : `<w:t xml:space="preserve">${t}</w:t>`}</w:r>`;

test('r6 — un Ctrl+Z annulla per intero una parola trascinata altrove', async ({ app }) => {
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

test('r7 — una clausola tagliata e incollata più giù resta un paragrafo, col suo grassetto', async ({ app }) => {
  const page = await apri(app, nuovo('c.docx', docx([`<w:p>${R('Clausola ')}${R('importante', '<w:b/>')}${R(' da spostare')}</w:p>`, 'Seconda', 'Terza'])));
  await page.locator('.dc-p').first().click();
  await page.keyboard.press('Home');
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('ControlOrMeta+x');
  await expect.poll(() => righe(page)).toEqual(['Seconda', 'Terza']);
  await page.locator('.dc-p').last().click();
  await page.keyboard.press('Home');
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(() => righe(page)).toEqual(['Seconda', 'Clausola importante da spostare', 'Terza']);
  await expect(page.getByText('importante', { exact: true })).toHaveCSS('font-weight', '700');
});

for (const [nome, vuoto] of [['spazi sottolineati', ' '.repeat(40)], ['tabulazioni sottolineate', '\t']]) {
  test(`r8 — un posto da riempire fatto di ${nome} è un campo`, async ({ app }) => {
    const page = await apri(app, nuovo('c.docx', docx([`<w:p>${R('Telefono: ')}${R(vuoto, '<w:u w:val="single"/>')}</w:p>`, 'Fine'])));
    await expect(page.locator('.dc-p').first().locator('.dc-campo')).toHaveCount(1);
  });
}

test('r9 — chiesto di compilare sessanta campi, o sono pieni tutti o Filo dice quali mancano', async ({ app }) => {
  const n = Array.from({ length: 60 }, (_, i) => i + 1);
  await modelloFinto(app, [{ text: JSON.stringify({ text: 'Fatto.', highlight: null, choices: null, collapse: false, status: 'done', formatta: n.map((i) => ({ op: 'riempi', campo: i, valore: `v${i}` })) }) }]);
  const page = await apri(app, nuovo('c.docx', docx(n.map((i) => `Voce ${i}: ____________`))));
  await page.locator('[placeholder^="Chiedi al"]').first().click();
  await page.keyboard.type('compila');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await righe(page))[0], { timeout: 15_000 }).toContain('v1');
  expect((await righe(page)).filter((r) => /: _+$/.test(r))).toEqual([]);
});
