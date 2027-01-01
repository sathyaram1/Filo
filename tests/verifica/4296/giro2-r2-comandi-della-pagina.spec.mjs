// Un ordinamento, un menu aperto, il tema della pagina non sono lavoro a metà: non devono fermare l'aggiornamento.

import { test, expect } from '../../fixtures/electron.mjs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const impedimento = (app) => app.evaluate(async (_e, f) => {
  const M = process.mainModule.require(f);
  const r = await M.impedimento({ ...M.FONTI, schermoIntero: async () => false, batteria: async () => null, modelli: () => false });
  return r ? r.codice : null;
}, join(ROOT, 'src', 'main', 'impedimentiAggiornamento.js'));

const giu = async (p) => { await p.locator('#x').focus(); await p.keyboard.press('ArrowDown'); };
const clic = (p) => p.locator('#x').click();
for (const [cosa, html, gesto] of [
  ['«ordina per» che ridisegna i risultati', `<select id="x"><option>Consigliati<option>Prezzo crescente</select><ul id="l"><li>a<li>b</ul>
    <script>x.onchange=()=>{history.replaceState(null,'','?sort=prezzo');l.innerHTML='<li>b<li>a<li>c'}</script>`, giu],
  ['un filtro che ridisegna i risultati', `<label><input type="checkbox" id="x">Solo disponibili</label><ul id="l"><li>a<li>b</ul>
    <script>x.onchange=()=>{history.pushState(null,'','?disp=1');l.innerHTML='<li>b'}</script>`, clic],
  ['un capitolo aperto nell\'indice di una guida', '<nav><input type="checkbox" id="n" style="position:absolute;opacity:0"><label id="x" for="n">Guida</label><ul><li>Uno</ul></nav><p>testo</p>', clic],
]) {
  test(`r2 non ferma l'aggiornamento: ${cosa}`, async ({ app, openTab, testServer }) => {
    const p = await testServer.openReady(openTab, `<title>Sito</title>${html}`);
    await gesto(p);
    await p.waitForTimeout(3500);
    expect(await impedimento(app)).toBe(null);
  });
}
