// Giro 4 di #4296: cosa si perde senza che Filo aspetti. Senza modello Filo deve aspettare nel dubbio.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const impedimento = (app) => app.evaluate(async ({ BrowserWindow }, f) => {
  const M = process.mainModule.require(f);
  const r = await M.impedimento({ ...M.FONTI, schermoIntero: async () => false, batteria: async () => null, modelli: () => false }, { ultimo: true });
  return r ? r.codice : null;
}, join(ROOT, 'src', 'main', 'impedimentiAggiornamento.js'));
const chiudiDa = (app) => app.evaluate(({ BrowserWindow }) => {
  const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  for (const s of [...t.tabs]) if (!s.isInternal) t.closeTab(s.id);
});
const post = (u = '/api/eventi') => `fetch('${u}',{method:'POST',body:JSON.stringify({evento:'clic'})})`;
const clic = (sel) => async (p) => { await p.locator(sel).click(); };
const QUIZ = (extra) => `<h1 id="q">Domanda 1</h1><button id="x">Roma</button><script>let n=1;x.onclick=()=>{q.textContent='Domanda '+(++n);${extra}}</script>`;
const MODULO = `<input id="nome"><select id="s"><option>Scegli<option>Roma</select><input type="date" id="d">`;
const riempi = async (p) => {
  await p.locator('#nome').click(); await p.keyboard.type('Maria');
  await p.locator('#s').focus(); await p.keyboard.press('ArrowDown');
  await p.locator('#d').focus(); await p.keyboard.type('02031990');
};

const CASI = [
  ['quiz con statistica POST a ogni clic', QUIZ(post()), async (p) => { for (let i = 0; i < 3; i++) { await p.locator('#x').click(); await p.waitForTimeout(300); } }],
  ['quiz con sendBeacon a ogni clic', QUIZ(`navigator.sendBeacon('/api/eventi','x')`), async (p) => { for (let i = 0; i < 3; i++) { await p.locator('#x').click(); await p.waitForTimeout(300); } }],
  ['quiz con indirizzo che cambia', QUIZ(`history.pushState(null,'','?domanda='+n)`), async (p) => { for (let i = 0; i < 3; i++) { await p.locator('#x').click(); await p.waitForTimeout(300); } }],
  ['quiz con hash che cambia', QUIZ(`location.hash='d'+n`), async (p) => { for (let i = 0; i < 3; i++) { await p.locator('#x').click(); await p.waitForTimeout(300); } }],
  ['modulo a passi, Avanti cambia indirizzo', `<form id="f"><div id="z">${MODULO}</div><button id="b">Avanti</button></form><script>f.onsubmit=(e)=>{e.preventDefault();history.pushState(null,'','?passo=2');z.innerHTML='<h2>Passo 2</h2><input>'}</script>`,
    async (p) => { await riempi(p); await p.locator('#b').click(); }],
  ['modulo a passi, Avanti controlla il CAP con un POST', `<form id="f"><div id="z">${MODULO}</div><button id="b">Avanti</button></form><script>f.onsubmit=async(e)=>{e.preventDefault();await ${post('/api/controlla')};z.innerHTML='<h2>Passo 2</h2><input>'}</script>`,
    async (p) => { await riempi(p); await p.locator('#b').click(); }],
  ['modulo con statistica POST al cambio di campo', `<form>${MODULO}<button>Invia</button></form><script>document.addEventListener('change',()=>${post()})</script>`, riempi],
  ['modulo con statistica POST, solo tendina', `<form>${MODULO}<button>Invia</button></form><script>document.addEventListener('change',()=>${post()})</script>`, async (p) => { await p.locator('#s').focus(); await p.keyboard.press('ArrowDown'); }],
  ['modulo con telemetria ogni 2 secondi', `<form>${MODULO}<button>Invia</button></form><script>setInterval(()=>${post()},700)</script>`, riempi],
  ['modulo con invio rifiutato (400)', `<form id="f">${MODULO}<button id="b">Invia</button></form><p id="o"></p><script>f.onsubmit=async(e)=>{e.preventDefault();const r=await ${post('/rifiuta')};o.textContent='Errore: correggi la data'}</script>`,
    async (p) => { await riempi(p); await p.locator('#b').click(); }],
  ['modulo con invio 200 e errore nella risposta', `<form id="f">${MODULO}<button id="b">Invia</button></form><p id="o"></p><script>f.onsubmit=async(e)=>{e.preventDefault();const r=await ${post('/api/ok')};o.textContent='La data non va bene, correggi'}</script>`,
    async (p) => { await riempi(p); await p.locator('#b').click(); }],
  ['controlli del modulo lato pagina: invio fermato', `<form id="f">${MODULO}<button id="b">Invia</button></form><p id="o"></p><script>f.onsubmit=(e)=>{e.preventDefault();o.textContent='Manca il CAP'}</script>`,
    async (p) => { await riempi(p); await p.locator('#b').click(); }],
  ['carrello in memoria, con cerca per indirizzo', `<button id="x">Aggiungi al carrello</button><b id="c">0</b><button id="k">Ordina per prezzo</button><script>x.onclick=()=>{c.textContent=+c.textContent+1};k.onclick=()=>history.replaceState(null,'','?o=prezzo')</script>`,
    async (p) => { await p.locator('#x').click(); await p.waitForTimeout(1500); await p.locator('#k').click(); }],
  ['disegno col tocco in un canvas dentro una pagina che poi salva statistiche', `<canvas id="x" width="300" height="200"></canvas><script>x.onpointerup=()=>${post()}</script>`,
    async (p) => { const b = await p.locator('#x').boundingBox(); await p.mouse.move(b.x + 20, b.y + 20); await p.mouse.down(); await p.mouse.move(b.x + 90, b.y + 90, { steps: 6 }); await p.mouse.up(); }],
  ['gioco coi tasti freccia', `<div id="g" tabindex="0">0</div><script>onkeydown=()=>{g.textContent=+g.textContent+1}</script>`, async (p) => { for (let i = 0; i < 5; i++) await p.keyboard.press('ArrowRight'); }],
  ['gioco coi tasti lettera', `<div id="g">0</div><script>onkeydown=()=>{g.textContent=+g.textContent+1}</script>`, async (p) => { for (const k of 'wasdwasd') await p.keyboard.press(k); }],
  ['solo lettura: clic sul testo', `<p id="x">Un articolo lungo da leggere</p>`, clic('#x')],
  ['solo lettura: avviso dei cookie', `<div id="k">Cookie? <button id="x" onclick="localStorage.ok=1;k.remove()">Accetta</button></div><p>Articolo</p>`, clic('#x')],
];

test('r1 pagina per pagina, senza modello', async ({ app, openTab }) => {
  test.setTimeout(280_000);
  const pagine = new Map();
  const sito = createServer((q, r) => {
    const u = new URL(q.url, 'http://x');
    if (q.method === 'POST') { q.resume(); q.on('end', () => { r.statusCode = u.pathname === '/rifiuta' ? 400 : 200; r.end('{}'); }); return; }
    r.setHeader('content-type', 'text/html');
    r.end(pagine.get(u.pathname) || 'niente');
  });
  await new Promise((r) => sito.listen(0, '127.0.0.1', r));
  const altro = createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(pagine.get(new URL(q.url, 'http://x').pathname) || 'niente'); });
  await new Promise((r) => altro.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${sito.address().port}`;
  const fuori = `http://localhost:${altro.address().port}`;
  try {
    let i = 0;
    for (const [cosa, html, gesto] of CASI) {
      const via = `/p${++i}`;
      pagine.set(via, `<!doctype html><title>Pagina</title>${html}`);
      const p = await openTab(base + via);
      await p.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
      const prima = await impedimento(app);
      await gesto(p, app);
      await p.waitForTimeout(1500);
      const dopo = await impedimento(app);
      console.log(`ESITO | ${cosa} | prima ${prima} | dopo ${dopo}`);
      await chiudiDa(app);
    }
    // Un modulo in un riquadro di un altro sito.
    for (const [cosa, dentro, gesto] of [
      ['riquadro di un altro sito: tendina', '<form><select id="s"><option>Scegli<option>Roma</select></form>', async (f, p) => { await f.locator('#s').focus(); await p.keyboard.press('ArrowDown'); }],
      ['riquadro di un altro sito: quiz', QUIZ(''), async (f) => { await f.locator('#x').click(); }],
      ['riquadro di un altro sito: testo', '<textarea id="t"></textarea>', async (f, p) => { await f.locator('#t').click(); await p.keyboard.type('una lunga candidatura scritta qui dentro a mano'); }],
      ['riquadro di un altro sito: video muto', `<canvas id="c" width="320" height="200"></canvas><video id="film" width="320" height="200" muted></video><button id="v">v</button><script>v.onclick=()=>{const g=c.getContext('2d');setInterval(()=>{g.fillStyle='hsl('+Date.now()%360+' 50% 50%)';g.fillRect(0,0,320,200)},40);film.srcObject=c.captureStream(25);film.play()}</script>`, async (f) => { await f.locator('#v').click(); }],
    ]) {
      const via = `/r${++i}`;
      pagine.set(via, `<!doctype html><title>Dentro</title>${dentro}`);
      pagine.set(`${via}h`, `<!doctype html><title>Fuori</title><iframe src="${fuori}${via}" width="600" height="500" allow="autoplay"></iframe>`);
      const p = await openTab(`${base}${via}h`);
      await p.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
      await p.waitForTimeout(800);
      const f = p.frames().find((x) => x.url().startsWith(fuori));
      await gesto(f, p);
      await p.waitForTimeout(1500);
      console.log(`ESITO | ${cosa} | ${await impedimento(app)}`);
      await chiudiDa(app);
    }
  } finally { sito.closeAllConnections(); sito.close(); altro.closeAllConnections(); altro.close(); }
  expect(1).toBe(1);
});
