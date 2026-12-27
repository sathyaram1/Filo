// #3494: chiesto a Filo un paragrafo in più, nel documento arriva un paragrafo, non parole incollate a quello di prima.
import { test, expect, apri, docx, riga } from './comune.mjs';
import { modelloFinto } from '../../helpers/chatFinta.mjs';

test('r7 un paragrafo aggiunto dalla chat è un paragrafo', async ({ app }) => {
  await modelloFinto(app, [{ text: JSON.stringify({ text: 'Aggiunto.', highlight: null, choices: null, collapse: false, status: 'done',
    formatta: [{ op: 'sostituisci', cerca: 'Consegna entro trenta giorni', con: 'Consegna entro trenta giorni\nPagamento alla consegna' }] }) }]);
  const page = await apri(app, 'contratto.docx', docx(['Contratto', 'Consegna entro trenta giorni', 'Fine'].map(riga).join('')));
  await page.locator('[placeholder^="Chiedi al"]').first().click();
  await page.keyboard.type('aggiungi sotto la consegna una riga: pagamento alla consegna');
  await page.keyboard.press('Enter');
  await expect(page.locator('.dc-p', { hasText: 'Pagamento alla consegna' })).toBeVisible();
  await expect(page.locator('.dc-p', { hasText: 'Pagamento alla consegna' })).toHaveText('Pagamento alla consegna');
});
