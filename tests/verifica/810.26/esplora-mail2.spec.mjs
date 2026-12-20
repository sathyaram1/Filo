// Esplorazione: da cosa dipende il blocco al focus della mail lunga annidata, col correttore spento.
import { test, expect } from '../../fixtures/electron.mjs';

function mailLunga(blocchi, righe) {
  const r = (n, k) => Array.from({ length: n }, (_, i) => `Riga ${k}.${i} del messaggio precedente, con qualche parola in più.`).join('<br>');
  let storico = '';
  for (let k = 0; k < blocchi; k++) storico = `<blockquote><div>Il ${k} ha scritto:</div><div>${r(righe, k)}</div>${storico}</blockquote>`;
  return `<div id="ed" contenteditable="true"><div>Ciao, ti rispondo qui sotto.</div>${storico}<div><br></div></div>`;
}

for (const [nome, blocchi, righe, ce] of [
  ['spento 40x200', 40, 200, true, false],
  ['acceso 40x200', 40, 200, true, true],
  ['acceso 5x1600', 5, 1600, true, true],
]) {
  test(`${nome}`, async ({ app, openTab, testServer }) => {
    test.setTimeout(150_000);
    await app.evaluate(async (a) => {
      await globalThis.SN_STORAGE.updateSettings({ featureFlags: { spellcheck: a, spellcheckContext: false }, correttore: { modelloErrori: false } });
    }, arguments[0] === undefined ? false : false);
    let html = mailLunga(blocchi, righe);
    if (!ce) html = html.replace('contenteditable="true"', 'tabindex="0"');
    const t0 = Date.now();
    const page = await testServer.openReady(openTab, `<!doctype html><meta charset="utf-8"><body lang="it">${html}</body>`, { pubblico: true });
    const tApri = Date.now() - t0;
    const t1 = Date.now();
    await page.evaluate(() => document.getElementById('ed').focus());
    const tFocus = Date.now() - t1;
    console.log(`${nome}: apertura ${tApri} ms, focus ${tFocus} ms`);
    expect(true).toBe(true);
  });
}
