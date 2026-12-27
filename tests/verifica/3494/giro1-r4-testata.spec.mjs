// #3494: ciò che si scrive nella testata non sparisce in silenzio: resta, o Filo dice che lì non si scrive.
import { test, expect, apri, docx, riga } from './comune.mjs';

test('r4 scrivere nella testata lascia il testo o lo dice', async ({ app }) => {
  const page = await apri(app, 'contratto.docx', docx(riga('Contratto') + riga('Consegna entro trenta giorni'), { testata: 'Studio Legale Bianchi' }));
  await page.locator('.dc-testata').first().getByText('Studio Legale Bianchi').click();
  await page.keyboard.type('XYZ');
  await expect.poll(async () => (await page.locator('.dc-testata').first().innerText()).includes('XYZ')
    || (await page.locator('#stato').isVisible())
    || (await page.getByText(/testata|intestazione/i).filter({ visible: true }).count()) > 0).toBe(true);
});
