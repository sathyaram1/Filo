// Una parola in grassetto sostituita resta in grassetto: a mano, con «Sostituisci» e dalla casella.
import { test, expect, docx, apri } from './comune.mjs';
import { modelloFinto } from '../../helpers/chatFinta.mjs';

const T = (t, forma = '') => `<w:r>${forma && `<w:rPr>${forma}</w:rPr>`}<w:t xml:space="preserve">${t}</w:t></w:r>`;
const CONTRATTO = docx([`<w:p>${T('Il committente ')}${T('Mario Rossi', '<w:b/>')}${T(' affida il lavoro.')}</w:p>`]);
const peso = (page) => page.evaluate(() => {
  const w = document.createTreeWalker(document.querySelector('.dc-corpo'), NodeFilter.SHOW_TEXT);
  while (w.nextNode()) if (/Carlo/.test(w.currentNode.data)) return Number(getComputedStyle(w.currentNode.parentElement).fontWeight);
  return 0;
});

test('r2 a mano: selezionato il nome in grassetto, quello scritto sopra resta in grassetto', async ({ app }) => {
  const page = await apri(app, 'contratto.docx', CONTRATTO);
  const b = await page.getByText('Mario Rossi').boundingBox();
  await page.mouse.move(b.x + 1, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width - 1, b.y + b.height / 2, { steps: 5 });
  await page.mouse.up();
  expect(await page.evaluate(() => String(getSelection()))).toBe('Mario Rossi');
  await page.keyboard.type('Carlo Neri');
  await expect(page.locator('.dc-p')).toHaveText('Il committente Carlo Neri affida il lavoro.');
  expect(await peso(page)).toBeGreaterThanOrEqual(600);
});

test('r2 «Sostituisci»: il nome in grassetto resta in grassetto', async ({ app }) => {
  const page = await apri(app, 'contratto.docx', CONTRATTO);
  await page.locator('button[aria-label="Cerca e capitoli"]').click();
  await page.keyboard.type('Mario Rossi');
  await expect(page.getByText('1 di 1')).toBeVisible();
  await page.getByPlaceholder('Sostituisci con').fill('Carlo Neri');
  await page.getByRole('button', { name: 'Tutti' }).click();
  await expect(page.locator('.dc-p')).toHaveText('Il committente Carlo Neri affida il lavoro.');
  expect(await peso(page)).toBeGreaterThanOrEqual(600);
});

test('r2 casella: il nome in grassetto corretto da Filo resta in grassetto', async ({ app }) => {
  await modelloFinto(app, [{ text: JSON.stringify({ text: 'Fatto.', highlight: null, choices: null, collapse: false, status: 'done',
    formatta: [{ op: 'sostituisci', cerca: 'Mario Rossi', con: 'Carlo Neri' }] }) }]);
  const page = await apri(app, 'contratto.docx', CONTRATTO);
  await page.locator('[placeholder^="Chiedi al"]').first().click();
  await page.keyboard.type('il committente è Carlo Neri');
  await page.keyboard.press('Enter');
  await expect(page.locator('.dc-p')).toHaveText('Il committente Carlo Neri affida il lavoro.', { timeout: 20_000 });
  expect(await peso(page)).toBeGreaterThanOrEqual(600);
});
