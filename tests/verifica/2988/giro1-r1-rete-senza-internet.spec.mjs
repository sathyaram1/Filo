// Verifica #2988, rilievo 1: rete agganciata (Wi-Fi collegato al router) ma senza Internet, nessun nome si risolve.
// La home deve dire che manca la connessione, non «Non trovo … errore di battitura».
import { test, expect } from '../../fixtures/electron.mjs';

async function newtab(app) {
  const scadenza = Date.now() + 10_000;
  while (Date.now() < scadenza) {
    const w = app.windows().find((x) => x.url().startsWith('filo://newtab'));
    if (w) { await w.waitForLoadState('domcontentloaded'); return w; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('la home non si è aperta');
}

test('r1 Wi-Fi collegato ma senza Internet: «/google.com» dice che manca la connessione', async ({ app }) => {
  await app.evaluate(async () => {
    // Il computer vede la sua rete (come Windows con «Nessun accesso a Internet»), ma il DNS non risolve niente.
    globalThis.__sistemaFinto = { batteria: null, rete: { online: true, tipo: 'wifi', nome: 'Casa' }, bluetooth: null };
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__sistemaFinto);
    const dns = process.getBuiltinModule('node:dns');
    dns.promises.lookup = async (h) => {
      const e = new Error(`getaddrinfo ENOTFOUND ${h}`);
      e.code = 'ENOTFOUND';
      throw e;
    };
  });
  const page = await newtab(app);
  await page.locator('#input').fill('/google.com');
  await page.locator('#input').press('Enter');
  const ultima = page.locator('.dash-bubble').last();
  await expect(ultima).toContainText('connessione', { timeout: 8000 });
  await expect(ultima).not.toContainText('Non trovo');
});
