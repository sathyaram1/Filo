// #3123 — il compositore dei commenti di reddit: un campo ricco (Lexical) messo in un componente web, in una pagina in
// inglese. Le parole sbagliate si segnano, e il tasto destro su una di loro porta la correzione in cima al menu.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi, nelMondoDelMenu } from './helpers/menuContestuale.mjs';
import { riquadroDelSegno, segniDi } from './helpers/segniDelCorrettore.mjs';
import { batti } from './helpers/tastiera.mjs';

const CAMPO = '<div id="ce" slot="rte" contenteditable="true" role="textbox" aria-multiline="true" data-lexical-editor="true" spellcheck="true" style="user-select:text;white-space:pre-wrap;word-break:break-word;width:600px;min-height:80px;font:18px sans-serif;border:1px solid #999;padding:8px"><p><br></p></div>';
const pagina = (dove) => `<!doctype html><html lang="en"><meta charset="utf-8"><body style="margin:20px">
<shreddit-composer id="host"></shreddit-composer>
<script>
  customElements.define('shreddit-composer', class extends HTMLElement {
    constructor() { super(); this.attachShadow({ mode: 'open' }).innerHTML = ${JSON.stringify(dove === 'ombra' ? CAMPO : '<div><slot name="rte"></slot></div>')}; }
  });
  ${dove === 'ombra' ? '' : `document.getElementById('host').innerHTML = ${JSON.stringify(CAMPO)};`}
</script></body></html>`;

const campo = (page, dove) => (dove === 'ombra' ? page.locator('#host').locator('#ce') : page.locator('#ce'));

for (const dove of ['slot', 'ombra']) {
  test(`compositore di un componente web (${dove === 'slot' ? 'campo nello slot' : 'campo nell\'ombra'}): il tasto destro sulla parola segnata porta la correzione`, async ({ app, openTab, testServer }) => {
    await app.evaluate(async () => {
      await globalThis.SN_STORAGE.updateSettings({
        featureFlags: { spellcheck: true, spellcheckContext: false },
        correttore: { modelloErrori: false, automatica: false },
      });
    });
    const page = await testServer.openReady(openTab, pagina(dove), { pubblico: true });
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
    await expect.poll(() => nelMondoDelMenu(app, page, 'globalThis.SN_DIZIONARIO.sbagliata("quseta")'), { timeout: 20_000 }).toBe(true);
    await campo(page, dove).click();
    await batti(page, 'non funziona il corretore, le parole vengono sottolineate ');
    const segno = segniDi(page, '.sn-spell-overlay .sn-errore', { hasText: 'corretore' });
    await expect(segno).toHaveCount(1, { timeout: 8000 });
    // Lo zigzag del browser si spegne anche dentro il componente: le parole le segna Filo, e il menu segue lui.
    const zigzag = await campo(page, dove).evaluate((el) => [el, el.querySelector('p') || el.firstChild?.parentElement]
      .map((n) => getComputedStyle(n, '::spelling-error').textDecorationLine));
    console.log('ZIGZAG', dove, JSON.stringify(zigzag), await page.evaluate(() => { const d = document.createElement('div'); d.contentEditable = 'true'; document.body.appendChild(d); const h = document.createElement('div'); document.body.appendChild(h); const c = document.createElement('div'); c.contentEditable = 'true'; h.attachShadow({ mode: 'open' }).appendChild(c); return JSON.stringify([getComputedStyle(d, '::spelling-error').textDecorationLine, getComputedStyle(c, '::spelling-error').textDecorationLine]); }));
    const b = await riquadroDelSegno(segno);
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' });
    const menu = menuDi(page);
    await expect(menu.pannelli.first()).toBeVisible({ timeout: 5000 });
    await expect(menu.primaCorrezione).toContainText('correttore', { timeout: 4000 });
    await menu.primaCorrezione.locator('.sn-menu-correction-main').click();
    await expect.poll(() => campo(page, dove).innerText()).toContain('il correttore,');
  });
}
