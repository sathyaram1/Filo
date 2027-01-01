// r4 — ciò che è già arrivato al sito, o una ricerca che ha già dato i risultati, non ferma l'aggiornamento.
import { test, expect } from '../../fixtures/electron.mjs';
import { impedimento, chiudiSiti } from './giro3-aiuti.mjs';

const TESTO = 'un messaggio abbastanza lungo scritto a mano';
const manda = (p) => p.locator('#b').click();

test('r4 modulo mandato che resta aperto, voce spuntata e salvata, ricerca di un volo: Filo si aggiorna', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const fermi = [];
  const post = (corpo) => `await fetch(location.href,{method:'POST',body:JSON.stringify(${corpo})})`;
  for (const [cosa, html, gesto] of [
    ['messaggio mandato, il modulo resta con «Inviato»', `<form id="f"><textarea id="u"></textarea><button id="b">Invia</button></form><p id="o"></p><script>f.onsubmit=async(e)=>{e.preventDefault();${post('[u.value]')};o.textContent='Inviato'}</script>`,
      async (p) => { await p.locator('#u').click(); await p.keyboard.type(TESTO); await manda(p); }],
    ['impostazione salvata, il modulo resta', `<form id="f"><select id="s"><option>a<option>b</select><button id="b">Salva</button></form><p id="o"></p><script>f.onsubmit=async(e)=>{e.preventDefault();${post('[s.value]')};o.textContent='Salvato'}</script>`,
      async (p) => { await p.locator('#s').focus(); await p.keyboard.press('ArrowDown'); await manda(p); }],
    ['mandato da un pulsante fuori da un modulo', `<div id="q"><textarea id="u"></textarea><select id="s"><option>a<option>b</select><button id="b">Invia</button></div><script>b.onclick=async()=>{${post('[u.value,s.value]')};q.innerHTML='<h1>Grazie</h1>'}</script>`,
      async (p) => { await p.locator('#u').click(); await p.keyboard.type(TESTO); await p.locator('#s').focus(); await p.keyboard.press('ArrowDown'); await manda(p); }],
    ['voce spuntata in una lista che si salva da sola', `<ul><li><input type="checkbox" id="x" onchange="fetch(location.href,{method:'POST',body:'fatto=1'})"> Latte</ul>`, (p) => p.locator('#x').click()],
    ['ricerca di un volo coi risultati', `<form id="f"><input type="date" id="x"><button id="b">Cerca voli</button></form><ul id="l"><li>a<li>b</ul><script>f.onsubmit=(e)=>{e.preventDefault();history.pushState(null,'','?d='+x.value);l.innerHTML='<li>c<li>d'}</script>`,
      async (p) => { await p.locator('#x').focus(); await p.keyboard.type('02032027'); await manda(p); }],
  ]) {
    const p = await testServer.openReady(openTab, `<title>Sito</title><body>${html}`);
    await gesto(p);
    await p.waitForTimeout(4500);
    if (await impedimento(app)) fermi.push(cosa);
    await chiudiSiti(app);
  }
  expect(fermi, 'aspettano una cosa già arrivata').toEqual([]);
});
