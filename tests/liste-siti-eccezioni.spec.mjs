// Lista dei siti bloccati su tutte le strade ed eccezioni per sito (#1813: #1277, #1276, #576.2).
// Rete finta: tests/helpers/reteFinta.mjs.

import { test, expect, lista, apri, contaAvvisi } from './helpers/reteFinta.mjs';

const finestrelle = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
  .filter((w) => !w._filoTabs && w.isVisible() && w.webContents.getURL() !== '' && !/^filo:/.test(w.webContents.getURL()) || (!w._filoTabs && w.isVisible() && w.webContents.getURL() === ''))
  .map((w) => w.webContents.getURL()));

async function finestrellaRimbalzata(app, shell, rete, { privacy = false, liste = false } = {}) {
  if (liste) {
    await app.evaluate(() => { globalThis.__filoAdblock.setDomainsForTest(['tracker.test']); });
    await lista(shell, [], { useAdblockLists: true });
  } else await lista(shell, ['blocked.test']);
  if (privacy) {
    await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { cookies: { mode: 'privacy' } } } }));
    await shell.waitForTimeout(400);
  }
  const host = liste ? 'tracker.test' : 'blocked.test';
  const bersaglio = rete.pagina(host, '/', '<h1>SITO DELLA LISTA</h1>');
  const accesso = rete.rimbalzo('sito.test', '/oauth/authorize', bersaglio) + '?client_id=a&response_type=code';
  const pagina = rete.pagina('articolo.test', '/', `<button id="b" onclick="window.open('${accesso}', 'accesso', 'width=500,height=400')">accedi</button>`);
  await apri(app, shell, pagina);
  const avvisi = await contaAvvisi(app);
  const prima = await finestrelle(app);
  await app.windows().find((w) => w.url().includes('articolo.test')).click('#b');
  await shell.waitForTimeout(2500);
  return { prima, dopo: await finestrelle(app), avvisi: await avvisi() };
}

for (const variante of [{}, { privacy: true }, { liste: true }]) {
  test(`finestrella d'accesso rimbalzata sul sito della lista si chiude da sola ${JSON.stringify(variante)}`, async ({ app, shell, rete }) => {
    const r = await finestrellaRimbalzata(app, shell, rete, variante);
    console.log('ESITO', JSON.stringify(r));
    expect(r.dopo).toEqual(r.prima);
    expect(r.avvisi.length).toBeGreaterThan(0);
  });
}
