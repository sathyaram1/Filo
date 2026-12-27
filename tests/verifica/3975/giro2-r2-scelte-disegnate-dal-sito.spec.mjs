// Le scelte che il sito scrive altrove, non sul pulsante premuto: dopo il riposo devono essere ancora lì.
import { test, expect } from '../../fixtures/electron.mjs';
import { ferme, tornaELeggi } from './aiuti.mjs';

const CASI = {
  quantita: { html: '<button id="meno">-</button><span id="x">1</span><button id="piu">+</button><script>piu.onclick = () => { x.textContent = +x.textContent + 1; };</script>',
    fai: async (g) => { for (let i = 0; i < 4; i++) await g.locator('#piu').click(); }, leggi: 'x.textContent', atteso: '5' },
  tendina: { html: `<div id="x" tabindex="0">Scegli un colore</div><div id="m"></div>
    <script>x.onclick = () => { m.innerHTML = '<ul><li id="rosso">Rosso</li><li>Blu</li></ul>'; rosso.onclick = () => { x.textContent = 'Rosso'; m.innerHTML = ''; }; };</script>`,
    fai: async (g) => { await g.locator('#x').click(); await g.locator('#rosso').click(); await expect(g.locator('#x')).toHaveText('Rosso'); }, leggi: 'x.textContent', atteso: 'Rosso' },
  stelle: { html: `<div id="x" data-voto="0"><span>*</span><span>*</span><span id="q">*</span></div><script>q.onclick = () => { x.dataset.voto = 3; x.className = 'voto-3'; };</script>`,
    fai: async (g) => { await g.locator('#q').click(); }, leggi: 'x.dataset.voto', atteso: '3' },
  ordine: { html: `<ul id="x" style="user-select:none"><li id="a">Primo</li><li id="b">Secondo</li></ul><script>let su; a.onpointerdown = () => { su = a; }; onpointerup = () => { if (su) { x.append(su); su = null; } };</script>`,
    fai: async (g) => { const b = await g.locator('#a').boundingBox(); await g.mouse.move(b.x + 5, b.y + 5); await g.mouse.down(); await g.mouse.move(b.x + 8, b.y + 60, { steps: 5 }); await g.mouse.up(); await expect(g.locator('#x li').first()).toHaveText('Secondo'); }, leggi: 'x.firstElementChild.id', atteso: 'b' },
  questionario: { html: `<h1>Quiz</h1><p id="d">Domanda 1</p><button id="s">Risposta A</button><script>let k = 1; s.onclick = () => { k++; d.textContent = 'Domanda ' + k; };</script>`,
    fai: async (g) => { for (let i = 0; i < 6; i++) await g.locator('#s').click(); }, leggi: 'd.textContent', atteso: 'Domanda 7' },
};

test('r2 quantità, tendina disegnata dal sito, voto a stelle, voci riordinate e questionario a passi sono ancora lì', async ({ app, openTab, testServer }) => {
  test.setTimeout(200_000);
  const nomi = Object.keys(CASI);
  for (const n of nomi) await CASI[n].fai(await testServer.openReady(openTab, `<!doctype html><title>${n}</title><body>${CASI[n].html}</body>`));
  await ferme(app, openTab, testServer, nomi);
  const letti = {};
  for (const n of nomi) letti[n] = await tornaELeggi(app, n, CASI[n].leggi);
  expect(letti).toEqual(Object.fromEntries(nomi.map((n) => [n, CASI[n].atteso])));
});
