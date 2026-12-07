// #1707.1 giro 1, rilievo 1 — un gestore unico per dieci eventi sul documento che smista per tipo senza un metodo
// col tasto destro nel nome (switch, campo freccia della classe): sul tasto destro annulla il menu e mostra il suo.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const TIPI = "['click', 'dblclick', 'mousedown', 'mouseup', 'mouseover', 'mouseout', 'keydown', 'keyup', 'focusin', 'contextmenu']";
const vociDelSito = (page) => menuDi(page).locator('.sn-menu-griglia [data-sn-verbo="siteMenu"]', { hasText: /^Menu di/ });

const PAGINA = (script) => `<!doctype html><html><head><meta charset="utf-8"><meta property="og:site_name" content="App smista">
<style>#menu-suo { position: fixed; width: 160px; height: 120px; background: #eee; border: 1px solid #999 }</style></head>
<body style="margin:0;padding:40px;font:16px sans-serif">
  <div id="area" style="width:420px;height:200px;background:#cde">la tela</div><div id="menu-suo" hidden>menu</div>
<script>
  window.aperture = 0;
  function mostra(e) { e.preventDefault(); const m = document.getElementById('menu-suo'); m.style.left = e.clientX + 'px'; m.style.top = e.clientY + 'px'; m.hidden = false; window.aperture++; }
  ${script}
</script></body></html>`;

const FORME = {
  'oggetto con switch che chiama un suo metodo': `
  class Eventi {
    constructor() { const h = this.handleEvent.bind(this); ${TIPI}.forEach((t) => document.addEventListener(t, h)); }
    handleEvent(e) { switch (e.type) { case 'contextmenu': this.apriMenu(e); break; case 'click': this.chiudi(); break; } }
    apriMenu(e) { mostra(e); e.preventDefault(); }
    chiudi() { document.getElementById('menu-suo').hidden = true; }
  }
  new Eventi();`,
  'campo freccia della classe che smista per nome': `
  class Eventi {
    gestisci = (e) => { const f = this['on' + e.type]; if (f) f.call(this, e); };
    constructor() { ${TIPI}.forEach((t) => document.addEventListener(t, this.gestisci)); }
    oncontextmenu(e) { e.preventDefault(); mostra(e); }
    onclick() { document.getElementById('menu-suo').hidden = true; }
  }
  new Eventi();`,
  'funzione con switch che chiama una funzione': `
  function apriMenu(e) { e.preventDefault(); mostra(e); }
  function tutto(e) { switch (e.type) { case 'contextmenu': apriMenu(e); break; case 'click': document.getElementById('menu-suo').hidden = true; } }
  ${TIPI}.forEach((t) => document.addEventListener(t, tutto));`,
};

for (const [nome, script] of Object.entries(FORME)) {
  test(`r1 gestore unico che smista, ${nome}: la voce c'è e apre il menu del sito`, async ({ openTab, testServer }) => {
    const page = await testServer.openReady(openTab, PAGINA(script));
    await page.locator('#area').click({ button: 'right', position: { x: 60, y: 50 } });
    await expect(menuDi(page).locator('.sn-menu')).toBeVisible();
    await expect(vociDelSito(page)).toHaveText(['Menu di App smista']);
    expect(await page.evaluate(() => window.aperture)).toBe(0);
    await vociDelSito(page).click();
    await expect(page.locator('#menu-suo')).toBeVisible();
  });
}
