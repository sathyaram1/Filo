// #2903 giro 1: i tre moduli passati su richiesta (spiegazioni, gettoni delle schede, immagini della segnalazione)
// a pagina pronta non sono caricati, e al primo uso dal mondo del preload arrivano interi e funzionanti.

import { test, expect } from '../../fixtures/electron.mjs';

const inAttesa = (page) => page.evaluate(() => (document.documentElement.dataset.filoSuRichiesta || '').split(',').filter(Boolean));

async function nelPreload(app, url, code) {
  return app.evaluate(async ({ BrowserWindow }, { url, code }) => {
    for (const w of BrowserWindow.getAllWindows()) {
      for (const t of (w._filoTabs && w._filoTabs.tabs) || []) {
        const wc = t.view.webContents;
        if (wc.getURL() === url) return wc.executeJavaScriptInIsolatedWorld(999, [{ code }]);
      }
    }
    throw new Error('scheda non trovata: ' + url);
  }, { url, code });
}

test('sul sito i tre moduli aspettano, e al primo uso arrivano funzionanti', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<!doctype html><meta charset="utf-8"><title>Prova</title><p>Una frase.</p>');
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  const url = page.url();
  expect(await inAttesa(page)).toEqual(expect.arrayContaining(['SN_ALLEGATI_SEGNALAZIONE', 'SN_SCHEDE_IN_CHAT', 'SN_SPIEGAZIONI']));

  const esito = await nelPreload(app, url, `(() => {
    const S = globalThis.SN_SPIEGAZIONI, G = globalThis.SN_SCHEDE_IN_CHAT, A = globalThis.SN_ALLEGATI_SEGNALAZIONE;
    const div = document.createElement('div');
    document.body.appendChild(div);
    const stacca = S && S.attacca(div);
    return {
      spiegazioni: !!S && typeof S.attacca === 'function' && typeof stacca === 'function',
      schede: !!G && typeof G.nellaBolla === 'function' && typeof G.normalizza === 'function',
      allegati: !!A && typeof A === 'object',
      stessoOggetto: globalThis.SN_SPIEGAZIONI === S && globalThis.SN_SCHEDE_IN_CHAT === G,
    };
  })()`);
  expect(esito).toEqual({ spiegazioni: true, schede: true, allegati: true, stessoOggetto: true });
  expect(await inAttesa(page)).not.toEqual(expect.arrayContaining(['SN_SPIEGAZIONI']));
  for (const n of ['SN_ALLEGATI_SEGNALAZIONE', 'SN_SCHEDE_IN_CHAT', 'SN_SPIEGAZIONI']) expect(await inAttesa(page)).not.toContain(n);
});
