// Esplorazione: in quale passo si blocca la mail lunga annidata, col correttore acceso o spento.
import { test, expect } from '../../fixtures/electron.mjs';

function mailLunga(blocchi, righe) {
  const r = (n, k) => Array.from({ length: n }, (_, i) => `Riga ${k}.${i} del messaggio precedente, con qualche parola in più.`).join('<br>');
  let storico = '';
  for (let k = 0; k < blocchi; k++) storico = `<blockquote><div>Il ${k} ha scritto:</div><div>${r(righe, k)}</div>${storico}</blockquote>`;
  return `<div id="ed" contenteditable="true"><div>Ciao, ti rispondo qui sotto.</div>${storico}<div><br></div></div>`;
}

for (const [nome, blocchi, righe, acceso] of [
  ['spento 40x200', 40, 200, false],
  ['acceso 40x200', 40, 200, true],
  ['acceso 5x1600', 5, 1600, true],
]) {
  test(nome, async ({ app, openTab, testServer }) => {
    test.setTimeout(150_000);
    await app.evaluate(async (a) => {
      await globalThis.SN_STORAGE.updateSettings({ featureFlags: { spellcheck: a, spellcheckContext: false }, correttore: { modelloErrori: false } });
    }, acceso);
    const page = await testServer.openReady(openTab, `<!doctype html><meta charset="utf-8"><body lang="it">${mailLunga(blocchi, righe)}</body>`, { pubblico: true });
    let t = Date.now();
    const passo = (n) => { console.log(`${nome}: ${n} ${Date.now() - t} ms`); t = Date.now(); };
    await page.evaluate(() => document.getElementById('ed').focus());
    passo('focus');
    await page.evaluate(() => {
      const r = document.createRange();
      r.selectNodeContents(document.getElementById('ed'));
      r.collapse(false);
      getSelection().removeAllRanges();
      getSelection().addRange(r);
    });
    passo('cursore in fondo');
    await page.keyboard.type('Una prova.', { delay: 30 });
    passo('10 lettere');
    expect(true).toBe(true);
  });
}
