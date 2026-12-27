// #3494: chi riceve un documento commentato legge il commento fermandosi, o cliccando, sulla frase evidenziata.
import { test, expect, apri, docx, riga } from './comune.mjs';

const CORPO = `${riga('Contratto')}<w:p><w:commentRangeStart w:id="0"/><w:r><w:t>Consegna entro trenta giorni</w:t></w:r><w:commentRangeEnd w:id="0"/><w:r><w:commentReference w:id="0"/></w:r></w:p>`;

test('r3 il commento si legge dalla frase a cui è legato', async ({ app }) => {
  const page = await apri(app, 'revisione.docx', docx(CORPO, { commento: 'Meglio sessanta, chiedi a Lucia' }));
  const frase = page.locator('.dc-p', { hasText: 'Consegna entro' });
  await frase.getByText('trenta').hover();
  await page.waitForTimeout(1200);
  const visto = () => page.getByText('Meglio sessanta, chiedi a Lucia').filter({ visible: true }).count();
  if (!(await visto())) await frase.getByText('trenta').click();
  await expect.poll(visto).toBeGreaterThan(0);
});
