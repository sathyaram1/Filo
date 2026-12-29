// #1986 giro 3 (riallineamento), esplorazione: le novità di main sulla scheda che ha preso la pagina pronta.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

test.use({ envInPiu: { FILO_PAGINA_PRONTA: '1' } });

const LINK = '<a id="uno" style="display:block;height:30px" href="/uno">pagina uno</a>';

async function vai({ app, openTab }, corpo, poi) {
  const buio = [];
  const server = createServer((req, res) => {
    if (/prerender/.test(req.headers['sec-purpose'] || '')) buio.push(req.url);
    if (req.url === '/favicon.ico') { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(`<!doctype html><title>titolo ${req.url}</title><body style="margin:0">${corpo[req.url] || '<h1>altra</h1>'}</body>`);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  try {
    await app.evaluate(() => {
      globalThis.SN_PRECARICO_GIUDIZIO._perProve.usaModelloFinto(async () => JSON.stringify({ azioni: [] }));
      globalThis.SN_SISTEMA_MAIN.sullaBatteria = () => false;
    });
    const page = await openTab(`http://127.0.0.1:${server.address().port}/inizio`);
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
    await page.mouse.move(20, 12);
    await expect.poll(() => buio, { timeout: 15_000 }).toEqual(['/uno']);
    await page.waitForTimeout(600);
    await page.mouse.down(); await page.mouse.up();
    await expect.poll(() => nella(app, 'location.pathname')).toBe('/uno');
    await expect.poll(() => nella(app, 'document.documentElement.dataset.filoContentReady || ""'), { timeout: 10_000 }).toBe('1');
    await poi();
  } finally { server.closeAllConnections?.(); await new Promise((ok) => server.close(ok)); }
}
const nella = (app, codice) => app.evaluate(({ BrowserWindow }, c) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return tm.tabs.find((x) => x.id === tm.activeId).view.webContents.executeJavaScript(c).catch(() => null);
}, codice);
const clicVero = (app, y) => app.evaluate(async ({ BrowserWindow }, yy) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const wc = tm.tabs.find((x) => x.id === tm.activeId).view.webContents;
  for (const type of ['mouseMove', 'mouseDown', 'mouseUp']) { wc.sendInputEvent({ type, x: 20, y: yy, button: 'left', clickCount: 1 }); await new Promise((ok) => setTimeout(ok, 40)); }
}, y);
const schede = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.map((t) => { try { return new URL(t.url).pathname; } catch (_) { return t.url; } }));

test('dalla pagina presa pronta un link in un\'altra scheda si apre, e una scheda aperta dallo script al clic si giudica', async ({ app, openTab }) => {
  await vai({ app, openTab }, {
    '/inizio': LINK,
    '/uno': '<a href="/due" target="_blank" style="display:block;height:30px">due</a><button style="display:block;height:30px" onclick="window.open(\'/tre\')">tre</button>',
  }, async () => {
    await clicVero(app, 12);
    await expect.poll(() => schede(app), { timeout: 15_000 }).toContain('/due');
    await app.evaluate(({ BrowserWindow }) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      tm.activate(tm.tabs.find((t) => /\/uno$/.test(t.url)).id);
    });
    await clicVero(app, 45);
    await expect.poll(() => schede(app), { timeout: 15_000 }).toContain('/tre');
  });
});

const PAGINA_CHE_CHIEDE = `<p id="buio"></p><script>document.getElementById('buio').textContent = String(document.prerendering);
  addEventListener('prerenderingchange', () => { window.accesa = 1; }, true);</script>
  <button style="display:block;height:30px" onclick="window.risposta = confirm('Vuoi?')">chiedi</button>`;

test('nella pagina presa pronta una conferma del sito si apre e la risposta arriva', async ({ app, openTab }) => {
  const visti = [];
  app.context().on('page', (p) => p.on('dialog', (d) => { visti.push(d.message()); d.accept().catch(() => {}); }));
  for (const p of app.context().pages()) p.on('dialog', (d) => { visti.push(d.message()); d.accept().catch(() => {}); });
  await vai({ app, openTab }, { '/inizio': LINK, '/uno': PAGINA_CHE_CHIEDE }, async () => {
    expect(await nella(app, 'document.getElementById("buio").textContent')).toBe('true');
    expect(await nella(app, 'window.accesa')).toBe(1);
    const y = await nella(app, 'Math.round(document.querySelector("button").getBoundingClientRect().top + 10)');
    await clicVero(app, y);
    await expect.poll(() => nella(app, 'window.risposta'), { timeout: 10_000 }).toBe(true);
    expect(visti).toEqual(['Vuoi?']);
  });
});

test('nella pagina presa pronta la richiesta di un permesso arriva all\'utente e alert e notifiche tornano quelli del browser', async ({ app, openTab }) => {
  await vai({ app, openTab }, {
    '/inizio': LINK,
    '/uno': '<button style="display:block;height:30px" onclick="navigator.geolocation.getCurrentPosition(() => { window.r = \'si\' }, (e) => { window.r = \'no \' + e.code })">dove</button><iframe srcdoc="<p>annuncio</p>"></iframe>',
  }, async () => {
    expect(await nella(app, '[String(alert), String(Notification), String(HTMLMediaElement.prototype.play), document.prerendering, Object.hasOwn(document, "prerendering")]'))
      .toEqual(['function alert() { [native code] }', 'function Notification() { [native code] }', 'function play() { [native code] }', false, false]);
    await clicVero(app, 12);
    await new Promise((ok) => setTimeout(ok, 1500));
    // Nessuno ha risposto: la domanda è ancora aperta, non rifiutata di nascosto.
    expect(await nella(app, 'window.r || "aspetta"')).toBe('aspetta');
    const testi = await app.evaluate(async ({ webContents }) => {
      const out = [];
      for (const w of webContents.getAllWebContents()) { try { out.push(await w.executeJavaScript('document.body.innerText')); } catch (_) {} }
      return out.join('\n');
    });
    console.log('PERMESSO', testi.split('\n').filter((r) => /posizion/i.test(r)));
    expect(testi).toMatch(/posizion/i);
  });
});

test('un avviso da un riquadro di un altro sito, al buio, butta la pagina e non compare a schermo', async ({ app, openTab }) => {
  const visti = [];
  app.context().on('page', (p) => p.on('dialog', (d) => { visti.push(d.message()); d.accept().catch(() => {}); }));
  await vai({ app, openTab }, {
    '/inizio': LINK, '/uno': '<iframe id="r" src="/due"></iframe>',
    '/due': '<script>if (parent.document.prerendering) { window.top.provato = 1; alert("dal riquadro"); }</script>due',
  }, async () => {
    expect(visti).toEqual([]);
  });
});
