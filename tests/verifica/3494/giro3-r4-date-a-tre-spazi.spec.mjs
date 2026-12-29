// Una data divisa in giorno, mese e anno dalle barre: è una data sola, non tre campi in cui il primo prende tutto.
import { test, expect } from '../../fixtures/electron.mjs';
import { docx } from '../../helpers/documentiFinti.mjs';
import { apri, chiudi, nuovo, righe } from './aiuti.mjs';

const intera = (t) => (t.match(/\d+/g) || []).map(Number).join('/');

test('r3 — «Compila coi tuoi dati» non rovina le date scritte con le barre', async ({ app }) => {
  let page = await apri(app, nuovo('uno.docx', docx(['Cognome ____________________ Nome ____________________', 'Data di nascita ____________________', 'Codice fiscale ____________________'])));
  await page.locator('.dc-campo').first().click();
  for (const v of ['Bianchi', 'Anna', '01/02/1980', 'BNCNNA80A41G702X']) { await page.keyboard.type(v); await page.keyboard.press('Tab'); }
  await expect.poll(() => page.evaluate(async () => ((await chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.DOCUMENTO_RICORDI })).voci || []).length), { timeout: 15_000 }).toBeGreaterThan(3);
  await chiudi(app);

  for (const data of ['Data di nascita: ___/___/______', 'nato a ______________ il __/__/____']) {
    page = await apri(app, nuovo('due.docx', docx(['Cognome: ____________ Nome: ____________', data])));
    await page.locator('.dc-proposta[data-proposta="compila"]').click();
    await expect.poll(async () => (await righe(page))[0]).toContain('Bianchi');
    // Compilata per intero o lasciata vuota: mai la data intera dentro uno dei tre spazi.
    const r = (await righe(page))[1];
    expect(['', '1/2/1980']).toContain(intera(r));
    if (intera(r)) expect(r).not.toMatch(/_/);
    await chiudi(app);
  }
});
