// Esplorazione: quanto costa focus e scrittura in fondo alla mail lunga, col correttore acceso o spento.
import { test, expect } from '../../fixtures/electron.mjs';

function mailLunga(blocchi, righe) {
  const r = (n, k) => Array.from({ length: n }, (_, i) => `Riga ${k}.${i} del messaggio precedente, con qualche parola in più.`).join('<br>');
  let storico = '';
  for (let k = 0; k < blocchi; k++) storico = `<blockquote><div>Il ${k} ha scritto:</div><div>${r(righe, k)}</div>${storico}</blockquote>`;
  return `<div id="ed" contenteditable="true"><div>Ciao, ti rispondo qui sotto.</div>${storico}<div><br></div></div>`;
}

for (const [nome, acceso, blocchi, righe] of [
  ['spento 8000', false, 40, 200],
  ['acceso 1000', true, 5, 200],
  ['acceso 2000', true, 10, 200],
  ['acceso 4000 piatto', true, 1, 4000],
]) {
  test(`mail ${nome}`, async ({ app, openTab, testServer }) => {
    test.setTimeout(150_000);
    await app.evaluate(async (a) => {
      await globalThis.SN_STORAGE.updateSettings({
        featureFlags: { spellcheck: a, spellcheckContext: false },
        correttore: { modelloErrori: false },
      });
    }, acceso);
    const page = await testServer.openReady(openTab, `<!doctype html><meta charset="utf-8"><body lang="it">${mailLunga(blocchi, righe)}</body>`, { pubblico: true });
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
    const t0 = Date.now();
    await page.locator('#ed').focus();
    await page.evaluate(() => {
      const ed = document.getElementById('ed');
      const r = document.createRange();
      r.selectNodeContents(ed);
      r.collapse(false);
      getSelection().removeAllRanges();
      getSelection().addRange(r);
      window.__lunghi = [];
      new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lunghi.push(Math.round(e.duration)); }).observe({ type: 'longtask' });
    });
    const tFocus = Date.now() - t0;
    const t1 = Date.now();
    await page.keyboard.type('Una prova.', { delay: 30 });
    const tScrivi = Date.now() - t1;
    const lunghi = await page.evaluate(() => window.__lunghi);
    console.log(`${nome}: focus ${tFocus} ms, 10 lettere ${tScrivi} ms, lunghi max ${Math.max(0, ...lunghi)} (${lunghi.length})`);
    expect(true).toBe(true);
  });
}
