import { test, expect } from '../../fixtures/electron.mjs';
import { readFileSync } from 'node:fs';
import { quanti, ricarica, scrive } from '../../helpers/editorDelSito.mjs';

test.describe.configure({ mode: 'parallel' });
const OUT = process.env.FILO_ED_OUT;
const pulito = (t) => (t || '').replace(/[\u200b-\u200d\u2060\ufeff]/g, '').replace(/\u00a0/g, ' ').replace(/\n+/g, '\n').trim();
const stato = async (page) => {
  const r = await page.evaluate(() => ({ visto: document.getElementById('box') ? document.getElementById('box').innerText : null, modello: window.modello() }));
  return { visto: r.visto == null ? null : pulito(r.visto), modello: pulito(r.modello) };
};
for (const nome of ['lexical', 'ck', 'slate', 'draft', 'pm', 'quill']) {
  for (const righe of [['testo di Filo'], ['prima riga mia', 'seconda riga mia']]) {
    test(`${nome} ${righe.length} righe`, async ({ app, openTab, testServer }) => {
      const js = testServer.asset(readFileSync(`${OUT}/${nome}.js`), 'text/javascript');
      const page = await testServer.openReady(openTab, `<!doctype html><html><head><meta charset="utf-8"><title>x</title></head><body style="padding:24px"><h2>Il post del giorno sulle torte di mele</h2>
        <div id="box" contenteditable="true" role="textbox" aria-label="Scrivi un commento" style="width:420px;min-height:60px;border:1px solid #999"></div><script src="${js}"></script></body></html>`);
      await page.waitForFunction(() => window.modello);
      await page.waitForTimeout(400);
      await scrive(page, app, righe[0]);
      if (righe[1]) { await page.keyboard.press('Enter'); await page.keyboard.type(righe[1]); await page.waitForTimeout(1500); }
      const T = righe.join('\n');
      expect(await stato(page)).toEqual({ visto: T, modello: T });
      await ricarica(page);
      await expect.poll(async () => (await stato(page)).modello, { timeout: 9000 }).toBe(T);
      await page.waitForTimeout(1500);
      await page.evaluate(() => window.accanto('bozza del sito'));
      await page.waitForTimeout(4000);
      const s = await stato(page);
      console.log(nome, righe.length, JSON.stringify(s), await quanti(app));
      expect(s.visto).toBe(s.modello);
      expect(s.modello).toBe('bozza del sito');
    });
  }
}
