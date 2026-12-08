// Verifica #2988.1, giro 1, rilievo 1: il computer (o il router) ricorda ancora l'indirizzo di uno dei nomi di prova
// dai minuti prima che la linea cadesse, ma Internet non arriva. La home deve dire che manca la connessione.
// La rete vera la spegne l'emulazione della sessione; il DNS del main ricorda solo www.google.com.

import { test, expect } from '../../fixtures/electron.mjs';

const ultimaDiFilo = (page) => page.locator('.dash-bubble-filo').last();

test('r1 linea caduta da poco, un nome di prova ancora ricordato: la home dice che manca la connessione', async ({ app, openTab }) => {
  await app.evaluate(async () => {
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => ({ rete: { online: true, tipo: 'wifi', nome: 'Casa' } }));
  });
  const page = await openTab('filo://newtab/');
  const input = page.locator('#input');
  await expect(input).toBeVisible({ timeout: 8_000 });

  await app.evaluate(async ({ session }) => {
    session.defaultSession.resolveProxy = async () => 'DIRECT';
    session.defaultSession.enableNetworkEmulation({ offline: true });
    process.getBuiltinModule('node:dns').promises.lookup = async (h) => {
      // Risposta rimasta in memoria da prima della caduta: il nome si trova, ma la connessione non parte.
      if (h === 'www.google.com') return { address: '10.255.255.1', family: 4 };
      const e = new Error(`getaddrinfo ENOTFOUND ${h}`);
      e.code = 'ENOTFOUND';
      throw e;
    };
  });

  await input.fill('/sito-di-prova.invalid');
  await input.press('Enter');
  await expect(page.locator('.dash-bubble-filo')).not.toHaveCount(0, { timeout: 15_000 });
  await expect(ultimaDiFilo(page)).toContainText('Non c’è connessione a Internet', { timeout: 15_000 });
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Non trovo' })).toHaveCount(0);
});
