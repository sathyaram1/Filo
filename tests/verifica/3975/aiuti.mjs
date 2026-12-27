// Ore dopo: le schede con quei titoli sono ferme da cinque ore, tre altre sono state usate adesso, e Filo fa i suoi giri.
import { expect } from '../../fixtures/electron.mjs';

export async function ferme(app, openTab, testServer, titoli) {
  for (const n of ['uno', 'due', 'tre']) await openTab(testServer.html(`<title>recente ${n}</title><p>${n}</p>`));
  await openTab(testServer.html('<title>mai toccata</title><p>niente</p>'));
  const giro = () => app.evaluate(async ({ BrowserWindow }, titoli) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    tm.activate(tm.tabs[0].id);
    const alle = Date.now() - 5 * 3_600_000;
    for (const t of tm.tabs) {
      if (!titoli.some((x) => String(t.title).endsWith(x)) && t.title !== 'mai toccata') { t.lastActiveAt = Date.now(); continue; }
      Object.assign(t, { lastActiveAt: alle, _lasciataAlle: alle, lastInteractionAt: alle, _lettaDaFilo: 0, openedAt: new Date(alle).toISOString() });
    }
    tm._giroRiposo();
    await new Promise((r) => { setTimeout(r, 1500); });
    return !!tm.tabs.find((t) => t.title === 'mai toccata')._riposa;
  }, titoli);
  // Una mai toccata si addormenta: il giro è passato davvero.
  await expect.poll(giro, { timeout: 40_000 }).toBe(true);
  for (let i = 0; i < 4; i++) await giro();
  return app.evaluate(({ BrowserWindow }) => Object.fromEntries(BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.map((t) => [t.title, !!t._riposa])));
}

/** Torna sulla scheda come fa l'utente e legge la pagina. */
export function tornaELeggi(app, titolo, codice) {
  return app.evaluate(async ({ BrowserWindow }, { titolo, codice }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const t = tm.tabs.find((x) => x.title.endsWith(titolo));
    if (!t) return `scheda sparita: ${tm.tabs.map((x) => x.title).join(' | ')}`;
    tm.activate(t.id);
    await new Promise((r) => { setTimeout(r, 2500); });
    return t.view.webContents.executeJavaScript(codice);
  }, { titolo, codice });
}
