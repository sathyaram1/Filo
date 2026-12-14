// Verifica #3211 giro 1: i passi dell'utente su pagine più vicine ai siti veri. Una chat con la casella tenuta dallo
// stato della pagina (come React) che manda all'Invio; il compositore di reddit annidato in due ombre, in una pagina
// in inglese, con la frase della segnalazione.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi, nelMondoDelMenu } from '../../helpers/menuContestuale.mjs';
import { riquadroDelSegno, segniDi } from '../../helpers/segniDelCorrettore.mjs';
import { batti } from '../../helpers/tastiera.mjs';

async function correttore(app, automatica) {
  await app.evaluate(async (_e, automatica) => {
    await globalThis.SN_STORAGE.updateSettings({
      featureFlags: { spellcheck: true, spellcheckContext: false },
      correttore: { modelloErrori: false, automatica },
    });
  }, automatica);
}

async function pronta(app, page) {
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await expect.poll(() => nelMondoDelMenu(app, page, 'globalThis.SN_DIZIONARIO.sbagliata("quseta")'), { timeout: 20_000 }).toBe(true);
}

// La casella non dichiara la lingua, e la pagina tiene il testo in uno stato suo aggiornato dagli input: all'Invio
// manda lo stato, non il valore del campo.
const CHAT_CON_STATO = `<!doctype html><meta charset="utf-8">
<body style="margin:0;padding:20px;font:16px sans-serif">
  <div id="log"></div>
  <textarea id="ta" style="display:block;width:760px;height:80px;font:22px monospace"></textarea>
  <script>
    let stato = '';
    const ta = document.getElementById('ta');
    ta.addEventListener('input', () => { stato = ta.value; });
    ta.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.shiftKey) return;
      e.preventDefault();
      const p = document.createElement('p'); p.textContent = stato; document.getElementById('log').appendChild(p);
      stato = ''; ta.value = '';
    });
  </script>
</body>`;

test('chat con la casella tenuta dallo stato della pagina: «Ci vediamo da marco» e «Non so perchè» mandati con Invio arrivano corretti', async ({ app, openTab, testServer }) => {
  await correttore(app, true);
  const page = await testServer.openReady(openTab, CHAT_CON_STATO, { pubblico: true });
  await pronta(app, page);
  const mandati = () => page.locator('#log p').allTextContents();
  await page.locator('#ta').click();
  await batti(page, 'Non so perchè');
  await page.keyboard.press('Enter');
  await expect.poll(mandati).toEqual(['Non so perché']);
  await batti(page, 'Va bene');
  await page.keyboard.press('Enter');
  await expect.poll(mandati).toEqual(['Non so perché', 'Va bene']);
});

const CAMPO = '<div id="ce" slot="rte" contenteditable="true" role="textbox" data-lexical-editor="true" spellcheck="true" style="user-select:text;white-space:pre-wrap;width:600px;min-height:80px;font:18px sans-serif;border:1px solid #999;padding:8px"><p><br></p></div>';
// Il compositore dentro l'ombra di un altro componente, col campo nella sua ombra o nel suo slot.
const REDDIT = (dove) => `<!doctype html><html lang="en"><meta charset="utf-8"><body style="margin:20px">
<comment-composer-host id="esterno"></comment-composer-host>
<script>
  customElements.define('shreddit-composer', class extends HTMLElement {
    constructor() { super(); this.attachShadow({ mode: 'open' }).innerHTML = ${JSON.stringify(dove === 'ombra' ? CAMPO : '<div><slot name="rte"></slot></div>')}; }
  });
  customElements.define('comment-composer-host', class extends HTMLElement {
    constructor() { super(); this.attachShadow({ mode: 'open' }).innerHTML = '<div><shreddit-composer id="host">${dove === 'ombra' ? '' : CAMPO.replace(/'/g, "\\'")}</shreddit-composer></div>'; }
  });
</script></body></html>`;

const campoReddit = (page) => page.locator('#esterno').locator('#ce');

for (const dove of ['ombra', 'slot']) {
  test(`compositore di reddit annidato in due componenti (campo nel${dove === 'ombra' ? "l'ombra" : 'lo slot'}): la parola segnata porta la correzione col tasto destro, niente zigzag del browser`, async ({ app, openTab, testServer }) => {
    await correttore(app, false);
    const page = await testServer.openReady(openTab, REDDIT(dove), { pubblico: true });
    await pronta(app, page);
    await campoReddit(page).click();
    await batti(page, 'non funziona il corretore. le parole vengono sottolineate ma dopo un click non compare la corezione ');
    const segno = segniDi(page, '.sn-spell-overlay .sn-errore', { hasText: 'corretore' });
    await expect(segno).toHaveCount(1, { timeout: 8000 });
    const zigzag = await campoReddit(page).evaluate((el) => [el, el.querySelector('p')]
      .map((n) => getComputedStyle(n, '::spelling-error').textDecorationLine));
    expect(zigzag).toEqual(['none', 'none']);
    const b = await riquadroDelSegno(segno);
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' });
    const menu = menuDi(page);
    await expect(menu.pannelli.first()).toBeVisible({ timeout: 5000 });
    await expect(menu.primaCorrezione).toContainText('correttore', { timeout: 4000 });
    await menu.primaCorrezione.locator('.sn-menu-correction-main').click();
    await expect.poll(() => campoReddit(page).innerText()).toContain('il correttore.');
  });
}
