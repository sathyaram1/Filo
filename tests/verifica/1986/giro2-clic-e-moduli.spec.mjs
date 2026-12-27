// #1986 giro 2: la pagina pronta si prende solo col clic sul suo link, da ogni strada; un modulo allo stesso indirizzo parte.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

test.use({ envInPiu: { FILO_PAGINA_PRONTA: '1' } });

async function sito(corpoInizio, { lento = 0 } = {}) {
  const richieste = [];
  const server = createServer((req, res) => {
    let corpo = '';
    req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      const scopo = req.headers['sec-purpose'] || '';
      richieste.push({ metodo: req.method, url: req.url, corpo, buio: /prerender/.test(scopo), davanti: !scopo });
      if (req.url === '/favicon.ico') { res.writeHead(404); res.end(); return; }
      setTimeout(() => {
        if (res.destroyed) return;
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        if (req.url === '/inizio') { res.end(`<!doctype html><title>inizio</title><body style="margin:0">${corpoInizio}</body>`); return; }
        res.end(`<!doctype html><title>${req.url}</title><h1 id="esito">${req.method} ${corpo}</h1>`);
      }, req.url === '/uno' && req.method === 'GET' ? lento : 0);
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return { origin: `http://127.0.0.1:${server.address().port}`, richieste,
    conta: (f) => richieste.filter((r) => r.url === '/uno' && f(r)).length,
    chiudi: () => new Promise((ok) => { server.closeAllConnections?.(); server.close(ok); }) };
}
const LINK = '<a id="uno" style="display:block;height:30px" href="/uno">pagina uno</a>';
const MODULO = '<form method="post" action="/uno" style="margin:0"><input type="hidden" name="p" value="mela"><button id="metti" style="display:block;height:30px">Metti</button></form>';

const davanti = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return tm.tabs.find((t) => t.id === tm.activeId).view.webContents
    .executeJavaScript('location.pathname + " " + ((document.getElementById("esito") || {}).textContent || "")').catch(() => null);
});
async function apri(app, openTab, s) {
  await app.evaluate(() => {
    globalThis.SN_PRECARICO_GIUDIZIO._perProve.usaModelloFinto(async () => JSON.stringify({ azioni: [] }));
    globalThis.SN_SISTEMA_MAIN.sullaBatteria = () => false;
  });
  const page = await openTab(`${s.origin}/inizio`);
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
  return page;
}
const buio = (s) => expect.poll(() => s.conta((r) => r.buio), { timeout: 15_000 }).toBe(1);

function caso({ inizio, azione, atteso, lento = 0, davantiGet = null, y = 10 }) {
  return async ({ app, openTab }) => {
    const s = await sito(inizio, { lento });
    try {
      const page = await apri(app, openTab, s);
      await page.mouse.move(20, y);
      await buio(s);
      if (!lento) await page.waitForTimeout(500);
      await azione(page);
      await expect.poll(() => davanti(app), { timeout: 15_000 }).toBe(atteso);
      if (davantiGet !== null) expect(s.conta((r) => r.davanti && r.metodo === 'GET')).toBe(davantiGet);
      if (/POST/.test(atteso)) expect(s.conta((r) => r.metodo === 'POST')).toBe(1);
    } finally { await s.chiudi(); }
  };
}
const clic = async (page) => { await page.mouse.down(); await page.mouse.up(); };

test('il modulo premuto da tastiera, col link pronto, arriva al sito', caso({
  inizio: LINK + MODULO, atteso: '/uno POST p=mela',
  azione: async (page) => { await page.evaluate(() => document.getElementById('metti').focus()); page.keyboard.press('Enter').catch(() => {}); },
}));

test('Invio sul link pronto prende la pagina pronta', caso({
  inizio: LINK, atteso: '/uno GET ', davantiGet: 0,
  azione: async (page) => { await page.evaluate(() => document.getElementById('uno').focus()); page.keyboard.press('Enter').catch(() => {}); },
}));

test('il clic sull\'immagine dentro al link prende la pagina pronta', caso({
  inizio: '<a id="uno" href="/uno"><b><i style="display:block;height:30px">uno</i></b></a>', atteso: '/uno GET ', davantiGet: 0, azione: clic,
}));

test('doppio clic su un link che aspetta la sua pagina: una richiesta sola', caso({
  inizio: LINK, atteso: '/uno GET ', davantiGet: 0, lento: 3000,
  azione: async (page) => { await clic(page); await page.waitForTimeout(150); await clic(page); },
}));

test('un sito occupato al clic: la pagina pronta si prende lo stesso', caso({
  inizio: `${LINK}<script>document.addEventListener('click', () => { const t = Date.now(); while (Date.now() - t < 500); }, true)</script>`,
  atteso: '/uno GET ', davantiGet: 0, azione: clic,
}));

test('il clic sul link fermato dal sito, poi subito il modulo: il modulo parte', caso({
  inizio: `${LINK}${MODULO}<script>document.getElementById('uno').addEventListener('click', (e) => e.preventDefault())</script>`,
  atteso: '/uno POST p=mela',
  azione: async (page) => { await clic(page); await page.mouse.move(20, 40); await clic(page); },
}));

const OMBRA = (dentro) => `<div id="ospite"></div><script>{
  const o = document.getElementById('ospite').attachShadow({ mode: 'open' });
  o.innerHTML = '${LINK}';
  ${dentro}
}</script>`;
test('un link dentro un componente prende la pagina pronta', caso({
  inizio: OMBRA(''), atteso: '/uno GET ', davantiGet: 0, azione: clic,
}));
test('r1 un link dentro un componente che al clic manda un modulo del componente: il modulo arriva', caso({
  inizio: OMBRA(`o.addEventListener('click', (e) => {
    e.preventDefault();
    const f = document.createElement('form');
    f.method = 'post'; f.action = '/uno'; f.innerHTML = '<input type="hidden" name="p" value="mela">';
    o.append(f); f.submit();
  });`),
  atteso: '/uno POST p=mela', azione: clic,
}));
test('un modulo dentro un componente, col link pronto fuori, arriva al sito', caso({
  inizio: `${LINK}<div id="ospite"></div><script>document.getElementById('ospite').attachShadow({ mode: 'open' }).innerHTML = '${MODULO}'</script>`,
  atteso: '/uno POST p=mela',
  azione: async (page) => { await page.mouse.move(20, 40); await clic(page); },
}));
