// Verifica #2385 giro 10, rilievo 1: nella chat accanto a un sito (Aiuto, Spiegazione) la pagina scritta da Filo si vede
// nella sua bolla, come nella home. Il confronto con la home, nello stesso avvio, dice che il conto della prova è giusto.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

const pagina = (id, html, titolo = 'Prova') => ({ id, name: 'home', arguments: JSON.stringify({ azione: 'pagina', html, titolo }) });
const giri = (...calls) => [{ text: '', toolCalls: calls }, { text: 'Ecco.' }];
const HTML = '<body style="margin:12px;font:15px system-ui"><p>Il nucleo custodisce il DNA.</p><button id="b">Mitocondrio</button></body>';
const SITO = '<!doctype html><title>Sito</title><body style="padding:40px"><p>Un sito qualunque</p></body>';

// Le pagine a schermo: vive, con la cornice visibile e alta.
const inVista = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  return [...w._filoTabs.pagineBolle.vive.values()]
    .filter((v) => v.cornice && v.cornice.getVisible() && v.cornice.getBounds().height > 0 && v.wc && !v.wc.isDestroyed())
    .map((v) => v.cornice.getBounds());
});

test('r1 la pagina chiesta nella chat accanto a un sito si vede nella sua bolla', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const casa = await home(app);
  await app.evaluate(async () => { await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] }); });
  try {
    await modelloFinto(app, giri(pagina('p1', HTML)));
    await chiedi(casa, 'uno schema cliccabile della cellula');
    await expect.poll(async () => (await inVista(app)).length, { timeout: 15_000, message: 'nella home la pagina si vede' }).toBe(1);

    await testServer.openReady(openTab, SITO);
    await expect.poll(async () => (await inVista(app)).length, { timeout: 8000, message: 'sopra il sito la pagina della home non si vede' }).toBe(0);
    await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
      globalThis.__filoShortcuts.dispatch('open-help-sidebar', w);
    });
    let accanto = null;
    await expect.poll(() => { accanto = app.windows().find((p) => p.url().includes('accanto=1')) || null; return !!accanto; }, { timeout: 10_000 }).toBe(true);
    await expect(accanto.locator('#input')).toBeVisible({ timeout: 8000 });
    await modelloFinto(app, giri(pagina('p2', HTML)));
    await chiedi(accanto, 'uno schema cliccabile della cellula, qui');
    await expect(accanto.locator('.dash-bubble-filo .dash-pagina').last()).toBeVisible({ timeout: 15_000 });
    await expect.poll(async () => (await inVista(app)).length, {
      timeout: 12_000, message: 'nella chat accanto la bolla ha il bordo e dentro niente: la pagina non compare',
    }).toBeGreaterThan(0);
  } finally {
    await accantoFoto(app);
    await ripristina(app);
  }
});

async function accantoFoto(app) {
  const p = app.windows().find((x) => x.url().includes('accanto=1'));
  if (p) await p.screenshot({ path: 'tests/.shots/giro10-accanto.png' }).catch(() => {});
}
