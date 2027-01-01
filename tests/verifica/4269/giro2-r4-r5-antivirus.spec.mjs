// r4, r5 — togliere un antivirus di prova: la sua finestra si annuncia, e dopo il riavvio l'allarme segue lo stato vero.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { windowsFinto, mettiSis, proponi, bolla } from './finto.mjs';

const mcafee = { installati: [{ id: 'p-mc', nome: 'McAfee LiveSafe', togli: '"C:\\Program Files\\McAfee\\MSC\\mcuihost.exe" /body:misp /id:uninstall' }], offerte: { windows: [], driver: [] } };
async function togli(app) {
  const casa = await home(app);
  await proponi(app, {});
  const d = bolla(casa, 'programmi');
  await d.locator('input').check();
  await d.getByRole('button', { name: 'Togli quelli scelti' }).click();
  return { casa, d };
}

test('r4 chi si toglie solo con la sua finestra: il messaggio dice di seguirla', async ({ app }) => {
  await windowsFinto(app, { ...mcafee, lento: 4000 });
  const { d } = await togli(app);
  await expect(d).toContainText('tolgo McAfee LiveSafe');
  await expect(d).toContainText(/finestra/i, { timeout: 2000 });
});

test('r5 dopo il riavvio, con l\'antivirus di Windows acceso, l\'allarme se ne va', async ({ app }) => {
  await windowsFinto(app, { ...mcafee, esiti: { 'p-mc': { ok: true, letto: true, difesa: false } } });
  const { casa } = await togli(app);
  const r = bolla(casa, 'resoconto');
  await expect(r).toContainText('non risulta acceso', { timeout: 15_000 });
  await mettiSis(app, { avviato: Date.now() + 1000 });
  await app.evaluate(() => globalThis.SN_SALUTE_MAIN.controlla());
  await expect(r).not.toContainText('non risulta acceso', { timeout: 5000 });
});
