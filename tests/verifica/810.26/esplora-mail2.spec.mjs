// Esplorazione: da cosa dipende il blocco al focus della mail lunga annidata, col correttore spento.
import { test, expect } from '../../fixtures/electron.mjs';

function mailLunga(blocchi, righe) {
  const r = (n, k) => Array.from({ length: n }, (_, i) => `Riga ${k}.${i} del messaggio precedente, con qualche parola in più.`).join('<br>');
  let storico = '';
  for (let k = 0; k < blocchi; k++) storico = `<blockquote><div>Il ${k} ha scritto:</div><div>${r(righe, k)}</div>${storico}</blockquote>`;
  return `<div id="ed" contenteditable="true"><div>Ciao, ti rispondo qui sotto.</div>${storico}<div><br></div></div>`;
}

for (const [nome, blocchi, righe, ce] of [
  ['40x20 annidata', 40, 20, true],
  ['5x1600 annidata', 5, 1600, true],
  ['40x200 non modificabile', 40, 200, false],
]) {
  test(`spento ${nome}`, async ({ app, openTab, testServer }) => {
    test.setTimeout(100_000);
    await app.evaluate(async () => {
      await globalThis.SN_STORAGE.updateSettings({ featureFlags: { spellcheck: false } });
    });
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
