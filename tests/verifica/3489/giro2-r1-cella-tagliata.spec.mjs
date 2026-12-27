// Una tabella con le celle strette: si copre ciò che si legge del dato, e niente della colonna accanto.
import { test, expect } from '../../fixtures/electron.mjs';
import * as A from './aiuti.mjs';

const TABELLA = `<!doctype html><title>Elenco</title><style>body{font:16px sans-serif;margin:30px}.r{display:flex;height:30px;align-items:center}
.c{width:120px;flex:none;white-space:nowrap;overflow:hidden}.n{width:200px}</style>
<div class="r"><div class="c" id="corto">IT60 X054 2811 1010 0000 0123 456</div><div class="n" id="n1">FT-2026-0417</div></div>
<div class="r"><div class="c" id="mezzo">lucia.ferrandi@example.it</div><div class="n" id="n2">FT-2026-0418</div></div>
<div style="visibility:hidden">nascosta@example.it</div>
<div style="height:60px;overflow:auto;border:1px solid #999"><p style="margin:0;height:100px">Note della riga</p><p>sotto.la.piega@example.it</p></div>`;

const quanto = (st, r) => {
  let n = 0;
  for (let i = 0; i < 40; i++) {
    const x = r.x + (r.w * (i + 0.5)) / 40; const y = r.y + r.h / 2;
    if (st.coperture.some((c) => { const xs = c.p.map((q) => q[0]); const ys = c.p.map((q) => q[1]); return x >= Math.min(...xs) && x <= Math.max(...xs) && y >= Math.min(...ys) && y <= Math.max(...ys); })) n++;
  }
  return n / 40;
};

async function copri(app, openTab, testServer, avvisi) {
  await A.modello(app, {});
  const page = await testServer.openReady(openTab, TABELLA);
  const p = await A.catturaEApri(app, page, avvisi, 'Elenco');
  await A.proposta(p, 'Copri').click({ timeout: 15_000 });
  await A.ferma(p);
  const st = await A.stato(p);
  const dove = await page.evaluate(() => Object.fromEntries(['corto', 'mezzo', 'n1', 'n2'].map((id) => {
    const el = document.getElementById(id);
    const cella = el.getBoundingClientRect();
    const g = document.createRange(); g.selectNodeContents(el);
    const t = g.getBoundingClientRect();
    return [id, { x: t.left / innerWidth, y: t.top / innerHeight, w: (Math.min(t.right, cella.right) - t.left) / innerWidth, h: t.height / innerHeight }];
  })));
  return { st, dove, riga: await p.locator('.fp-coperti').innerText() };
}

test('r1: un IBAN tagliato dalla cella si copre per la parte che si legge', async ({ app, openTab, testServer, avvisi }) => {
  const { st, dove } = await copri(app, openTab, testServer, avvisi);
  expect(quanto(st, dove.corto)).toBeGreaterThan(0.9);
});

test('r1: coprire un’email tagliata dalla cella lascia leggibile la colonna accanto', async ({ app, openTab, testServer, avvisi }) => {
  const { st, dove } = await copri(app, openTab, testServer, avvisi);
  expect(quanto(st, dove.mezzo)).toBeGreaterThan(0.9);
  expect(quanto(st, dove.n2)).toBeLessThan(0.03);
});

test('r1: un’email che nella foto non si vede non si conta', async ({ app, openTab, testServer, avvisi }) => {
  const { riga } = await copri(app, openTab, testServer, avvisi);
  expect(riga).toContain('email');
  expect(riga).not.toContain('email (');
});
