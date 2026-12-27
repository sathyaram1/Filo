// #3494: «Mai password, codici e numeri di carta»: un segreto scritto in un modulo non resta fra i dati ricordati.
import { test, expect, apri, docx, riga } from './comune.mjs';

test('r10 un codice d’accesso scritto in un modulo non si ricorda', async ({ app }) => {
  const nomi = ['Nome e cognome', 'Codice di accesso', 'Chiave wifi', 'Parola d’ordine', 'Codice CVV2'];
  const page = await apri(app, 'modulo.docx', docx(nomi.map((n) => riga(`${n}: ____________________`)).join('')));
  await page.locator('.dc-campo').first().click();
  for (const v of ['Anna Bianchi', 'SEGRETO-1', 'SEGRETO-2', 'SEGRETO-3', '987']) { await page.keyboard.type(v); await page.keyboard.press('Tab'); }
  const ricordati = async () => {
    const r = await page.evaluate(() => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.DOCUMENTO_RICORDI }));
    return r.voci.map((v) => v.valore);
  };
  // Il nome dice che la memoria ha lavorato: solo allora l'assenza dei segreti vale.
  await expect.poll(ricordati, { timeout: 15_000 }).toContain('Anna Bianchi');
  await page.waitForTimeout(1500);
  expect((await ricordati()).filter((v) => /SEGRETO|987/.test(v))).toEqual([]);
});
