// Una tabella coi puntini in fondo alle celle: si copre ciò che si legge del dato, e niente della colonna accanto.
import { test, expect } from '../../fixtures/electron.mjs';
import * as A from './aiuti.mjs';

const TABELLA = `<!doctype html><title>Elenco</title><style>body{font:16px sans-serif;margin:30px}.r{display:flex;height:30px;align-items:center}
.c{width:170px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.n{width:200px}</style>
<div class="r"><div class="c" id="corta">lucia.ferrandi@example.it</div><div class="n" id="n1">FT-2026-0417</div></div>
<div class="r"><div class="c" id="lunga">amministrazione.fatture.ferrandi@studio-dentistico.example.it</div><div class="n" id="n2">FT-2026-0418</div></div>
<div class="r"><div class="c">Tel. 347 555 0142</div><div class="n">FT-2026-0419</div></div>
<div style="visibility:hidden">nascosta@example.it</div>
<div style="height:60px;overflow:auto;border:1px solid #999"><p style="margin:0;height:100px">Note della riga</p><p id="sotto">sotto.la.piega@example.it</p></div>`;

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
  await expect(A.proposta(p, 'Copri')).toBeVisible({ timeout: 15_000 });
  console.log('proposta', await A.proposte(p));
  await A.proposta(p, 'Copri').click();
  await A.ferma(p);
  await p.screenshot({ path: `${A.SHOTS}/giro2-r1.png` });
  const st = await A.stato(p);
  const dove = await page.evaluate(() => Object.fromEntries(['corta', 'lunga', 'n1', 'n2'].map((id) => {
    const el = document.getElementById(id);
    const cella = el.getBoundingClientRect();
    const g = document.createRange(); g.selectNodeContents(el);
    const t = g.getBoundingClientRect();
    return [id, { x: t.left / innerWidth, y: t.top / innerHeight, w: (Math.min(t.right, cella.right) - t.left) / innerWidth, h: t.height / innerHeight }];
  })));
  const righe = await p.locator('.fp-coperti').innerText();
  console.log(righe, Object.entries(dove).map(([k, r]) => `${k} ${quanto(st, r)}`));
  return { st, dove, righe };
}

test('r1: un’email tagliata coi puntini si copre per la parte che si legge', async ({ app, openTab, testServer, avvisi }) => {
  const { st, dove } = await copri(app, openTab, testServer, avvisi);
  expect(quanto(st, dove.lunga)).toBeGreaterThan(0.9);
});

test('r1: coprire un’email tagliata lascia leggibile la colonna accanto', async ({ app, openTab, testServer, avvisi }) => {
  const { st, dove } = await copri(app, openTab, testServer, avvisi);
  expect(quanto(st, dove.corta)).toBeGreaterThan(0.9);
  expect(quanto(st, dove.n1)).toBe(0);
});

test('r1: un dato che nella foto non si vede non si copre e non si conta', async ({ app, openTab, testServer, avvisi }) => {
  const { righe } = await copri(app, openTab, testServer, avvisi);
  expect(righe).toContain('email (2)');
});
