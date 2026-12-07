// #1707.1 giro 2, rilievo 1: un gestore unico per dieci eventi sul documento che smista per tipo e passa il tasto
// destro a una funzione che da fuori non si raggiunge (codice in un modulo o in una chiusura, campo freccia che chiama un metodo).
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const TIPI = "['click', 'dblclick', 'mousedown', 'mouseup', 'mouseover', 'mouseout', 'keydown', 'keyup', 'focusin', 'contextmenu']";
const vociDelSito = (page) => menuDi(page).locator('.sn-menu-griglia [data-sn-verbo="siteMenu"]', { hasText: /^Menu di/ });

const PAGINA = (script, tipo = '') => `<!doctype html><html><head><meta charset="utf-8"><meta property="og:site_name" content="App chiusa">
<style>#menu-suo { position: fixed; width: 160px; height: 120px; background: #eee; border: 1px solid #999 }</style></head>
<body style="margin:0;padding:40px;font:16px sans-serif">
  <div id="area" style="width:420px;height:200px;background:#cde">la tela</div><div id="menu-suo" hidden>menu</div>
<script>window.aperture = 0;</script>
<script${tipo}>
  ${script}
</script></body></html>`;

const MOSTRA = `function mostra(e) { e.preventDefault(); const m = document.getElementById('menu-suo'); m.style.left = e.clientX + 'px'; m.style.top = e.clientY + 'px'; m.hidden = false; window.aperture++; }`;

const FORME = {
  'modulo con switch che chiama una sua funzione': [`
  ${MOSTRA}
  function apriMenu(e) { mostra(e); }
  function tutto(e) { switch (e.type) { case 'contextmenu': apriMenu(e); break; case 'click': document.getElementById('menu-suo').hidden = true; } }
  ${TIPI}.forEach((t) => document.addEventListener(t, tutto));`, ' type="module"'],
  'chiusura con switch che chiama una sua funzione': [`
  (function () {
    ${MOSTRA}
    function apriMenu(e) { mostra(e); }
    function tutto(e) { switch (e.type) { case 'contextmenu': apriMenu(e); break; case 'click': document.getElementById('menu-suo').hidden = true; } }
    ${TIPI}.forEach((t) => document.addEventListener(t, tutto));
  })();`, ''],
  'campo freccia della classe con switch che chiama un suo metodo': [`
  (function () {
    ${MOSTRA}
    class Eventi {
      gestisci = (e) => { switch (e.type) { case 'contextmenu': this.apriMenu(e); break; case 'click': this.chiudi(); break; } };
      constructor() { ${TIPI}.forEach((t) => document.addEventListener(t, this.gestisci)); }
      apriMenu(e) { mostra(e); }
      chiudi() { document.getElementById('menu-suo').hidden = true; }
    }
    new Eventi();
  })();`, ''],
};

for (const [nome, [script, tipo]] of Object.entries(FORME)) {
  test(`r1 gestore unico che smista, ${nome}: la voce c'è e apre il menu del sito`, async ({ openTab, testServer }) => {
    const page = await testServer.openReady(openTab, PAGINA(script, tipo));
    await page.locator('#area').click({ button: 'right', position: { x: 60, y: 50 } });
    await expect(menuDi(page).locator('.sn-menu')).toBeVisible();
    await expect(vociDelSito(page)).toHaveText(['Menu di App chiusa']);
    expect(await page.evaluate(() => window.aperture)).toBe(0);
    await vociDelSito(page).click();
    await expect(page.locator('#menu-suo')).toBeVisible();
  });
}
