// r2 — una scelta o un avanzamento che la pagina tiene per sé, senza un campo riconosciuto, ferma l'aggiornamento.
import { test, expect } from '../../fixtures/electron.mjs';
import { impedimento, chiudiSiti } from './giro3-aiuti.mjs';

const clic = (p) => p.locator('#x').click();
const firma = async (p) => {
  const b = await p.locator('#x').boundingBox();
  await p.mouse.move(b.x + 20, b.y + 20);
  await p.mouse.down();
  await p.mouse.move(b.x + 120, b.y + 60, { steps: 8 });
  await p.mouse.up();
};

test('r2 data dal calendario, quantità col «+», risposta disegnata, quiz a passi, firma: Filo aspetta', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const persi = [];
  for (const [cosa, html, gesto] of [
    ['data scelta nel calendario della pagina', '<form><input id="d" name="nascita" readonly placeholder="Data di nascita"><table><tr><td id="x" style="cursor:pointer">12</td></tr></table></form><script>x.onclick=()=>{d.value="12/03/1990"}</script>', clic],
    ['quantità cambiata col «+»', '<form><input type="number" id="n" value="1"><button type="button" id="x">+</button></form><script>x.onclick=()=>{n.value=+n.value+1}</script>', clic],
    ['risposta disegnata come pulsante', '<h1>Quali sintomi hai?</h1><button id="x" aria-pressed="false" onclick="this.setAttribute(\'aria-pressed\',\'true\')">Febbre</button>', clic],
    ['riquadro scelto in un modulo', '<form><h1>Scegli il piano</h1><div id="x" onclick="this.classList.add(\'scelto\')">Pro</div><button>Avanti</button></form>', clic],
    ['quiz a passi, alla terza domanda', '<h1 id="q">Domanda 1 di 10</h1><button id="x">Roma</button><script>let n=1;x.onclick=()=>{n++;q.textContent="Domanda "+n+" di 10"}</script>', async (p) => { await clic(p); await clic(p); }],
    ['firma disegnata in un modulo', '<form><input name="nome"><canvas id="x" width="300" height="100"></canvas></form><script>const c=x.getContext("2d");x.onpointerdown=(e)=>c.moveTo(e.offsetX,e.offsetY);x.onpointermove=(e)=>{if(e.buttons){c.lineTo(e.offsetX,e.offsetY);c.stroke()}}</script>', firma],
  ]) {
    const p = await testServer.openReady(openTab, `<title>Modulo</title><body>${html}`);
    await gesto(p);
    await p.waitForTimeout(1500);
    if (!await impedimento(app)) persi.push(cosa);
    await chiudiSiti(app);
  }
  expect(persi, 'si perdono, aggiornando').toEqual([]);
});
