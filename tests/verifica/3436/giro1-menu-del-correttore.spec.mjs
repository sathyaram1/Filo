// #3436 — «Incolla» dal menu del correttore scrive nel punto del clic: su un errore segnato da Filo, nella parola di una
// casella di una riga, in un campo ricco, in un blocco aperto (shadow root aperto) e in uno sigillato.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const CAMPI = '<textarea id="ta" lang="it" style="display:block;width:600px;height:60px;font:20px sans-serif"></textarea>'
  + '<div id="ce" lang="it" contenteditable="true" style="width:600px;height:60px;font:20px sans-serif;border:1px solid #999;margin-top:20px"></div>'
  + '<input id="in" lang="it" style="display:block;width:600px;font:20px sans-serif;margin-top:20px">';
const pagina = (modo) => `<!doctype html><html lang="it"><meta charset="utf-8"><body style="margin:0;padding:40px"><div id="host"></div><script>
  const h = document.getElementById('host');
  const r = ${modo === 'piatto' ? 'h' : `h.attachShadow({ mode: '${modo}' })`};
  r.innerHTML = ${JSON.stringify(CAMPI)};
  const q = (id) => r.querySelector('#' + id);
  window.__testo = (id) => (q(id).value ?? q(id).textContent).replace(/\\u00a0/g, ' ');
  window.__punto = (id, x) => { const b = q(id).getBoundingClientRect(); return { x: b.left + x, y: b.top + 16 }; };
</script></body></html>`;

for (const modo of ['piatto', 'open', 'closed']) {
  for (const id of ['ta', 'ce', 'in']) {
    test(`${modo} ${id}: Incolla dal menu su una parola sbagliata la sostituisce lì, senza toccare il resto`, async ({ app, openTab, testServer }) => {
      await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ featureFlags: { spellcheck: true, spellcheckContext: false } }));
      const page = await testServer.openReady(openTab, pagina(modo));
      const menu = menuDi(page);
      const inizio = await page.evaluate((i) => window.__punto(i, 20), id);
      await page.mouse.click(inizio.x, inizio.y);
      await page.keyboard.type('Ciao qwertzuiop mondo ');
      await app.evaluate(({ clipboard }) => clipboard.writeText('caro'));
      const p = await page.evaluate((i) => window.__punto(i, 90), id);
      // In una casella di una riga Filo non segna la parola: la correzione la dà il controllo rapido, qui spento.
      const segnata = id !== 'in' || modo === 'closed';
      await expect.poll(async () => {
        await page.keyboard.press('Escape');
        await page.mouse.click(p.x, p.y, { button: 'right' });
        await expect(menu.principale).toBeVisible();
        return !segnata || menu.primaCorrezione.waitFor({ state: 'visible', timeout: 1000 }).then(() => true, () => false);
      }, { timeout: 20000 }).toBe(true);
      await expect(menu.incolla).toBeVisible();
      await menu.incolla.click();
      await expect.poll(() => page.evaluate((i) => window.__testo(i), id), { timeout: 5000 }).toContain('caro');
      const t = await page.evaluate((i) => window.__testo(i), id);
      console.log(modo, id, JSON.stringify(t));
      // Incolla scrive sulla parola cliccata o al suo interno, mai all'inizio o in fondo al campo.
      expect(t).toMatch(/^Ciao \S*caro\S* mondo\s*$/);
    });
  }
}
