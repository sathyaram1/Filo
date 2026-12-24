// Giro 2, rilievo 2: una scheda sospesa, quando ci si torna, ha ancora ciò che il sito teneva per quella sola scheda.
import { test, expect } from '../../fixtures/electron.mjs';

const sullaScheda = (app, fn, arg) => app.evaluate(new Function('e', 'a', `
  const w = e.BrowserWindow.getAllWindows().find((x) => x._filoTabs);
  const tm = w._filoTabs;
  const t = tm.tabs.find((x) => x.id === a.id) || tm.tabs.find((x) => x.url === a.url);
  return (${fn})(tm, t);
`), arg);

test('r2 l’accesso tenuto per la sola scheda c’è ancora dopo la sospensione', async ({ app, openTab, testServer }) => {
  const url = testServer.html('<title>Area riservata</title><h1></h1><script>document.querySelector("h1").textContent = sessionStorage.getItem("accesso") ? "Bentornato" : "Accedi";</script>');
  const pagina = await openTab(url);
  await pagina.evaluate(() => sessionStorage.setItem('accesso', 'si'));
  await pagina.reload();
  await expect(pagina.locator('h1')).toHaveText('Bentornato');

  const id = await sullaScheda(app, '(tm, t) => t.id', { url });
  await sullaScheda(app, "(tm) => { const h = tm.tabs.find((t) => String(t.url).startsWith('filo://newtab')); if (h) tm.activate(h.id); else tm.openTab('filo://newtab/', { activate: true }); }", { url, id });
  await expect.poll(() => sullaScheda(app, '(tm, t) => tm.motivoSospensione(t)', { url, id })).toBe(null);
  expect(await sullaScheda(app, '(tm, t) => tm.sospendiScheda(t.id).ok', { url, id })).toBe(true);
  await sullaScheda(app, '(tm, t) => { tm.activate(t.id); }', { url, id });

  const titolo = () => sullaScheda(app, "async (tm, t) => (t._rinviata || t.loading ? '' : t.view.webContents.executeJavaScript('(document.querySelector(\"h1\") || {}).textContent || \"\"'))", { url, id });
  await expect.poll(titolo, { timeout: 15_000 }).not.toBe('');
  expect(await titolo()).toBe('Bentornato');
});
