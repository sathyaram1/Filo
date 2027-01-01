// Un elenco scritto nella pagina Sicurezza di Filo è già salvato: non deve fermare l'aggiornamento.
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '../../fixtures/electron.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const impedimento = (app) => app.evaluate(async (_e, f) => {
  const M = process.mainModule.require(f);
  const r = await M.impedimento({ ...M.FONTI, schermoIntero: async () => false, batteria: async () => null, modelli: () => false }, { ultimo: true });
  return r && r.codice;
}, join(ROOT, 'src', 'main', 'impedimentiAggiornamento.js'));

test('r2 un sito aggiunto all\'elenco dei bloccati, già salvato, non ferma l\'aggiornamento', async ({ app, openTab }) => {
  const p = await openTab('filo://security/security.html');
  const campo = p.locator('#sec-siteblock-blacklist');
  await p.evaluate(() => { for (let x = document.querySelector('#sec-siteblock-blacklist'); x; x = x.parentElement) if (x.tagName === 'DETAILS') x.open = true; });
  await campo.click();
  expect(await impedimento(app)).toBe(null);
  await p.keyboard.type('esempio.it');
  await p.keyboard.press('Tab');
  await expect.poll(() => app.evaluate(async () => JSON.stringify(await globalThis.SN_STORAGE.getSettings()).includes('esempio.it')), { timeout: 10_000 }).toBe(true);
  await expect.poll(() => impedimento(app), { timeout: 10_000, message: 'aspetta un testo già salvato' }).toBe(null);
});
