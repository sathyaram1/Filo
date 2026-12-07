// Verifica #2876.3, giro 1: un messaggio arrivato subito dopo una lettura senza niente di nuovo arriva a Filo anche con
// la scheda osservata dietro, su una pagina che si ridisegna quando cambia grandezza (come fanno le app di chat).

import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';
import { paginaDellaScheda } from '../../helpers/schede.mjs';

async function apri(app, shell, url) {
  const r = await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  expect(r && r.id).toBeTruthy();
  let page = null;
  await expect.poll(async () => Boolean(page = await paginaDellaScheda(app, r.id, (p) => p.url().startsWith(url))), { timeout: 15_000 }).toBe(true);
  await page.waitForLoadState('domcontentloaded');
  return { id: r.id, page };
}

const testoDi = (m) => (typeof m.content === 'string' ? m.content : (m.content || []).map((p) => p.text || '').join('\n'));
const turniAlModello = async (app) => [...new Set((await chiamateAlModello(app))
  .flatMap((msgs) => msgs.map(testoDi).filter((t) => /scritto altri, non l'utente/.test(t))))];

async function modelloFintoDelMain(app, giri) {
  await modelloFinto(app, giri);
  await app.evaluate(() => {
    const P = globalThis.SN_PROVIDERS;
    const orig = P.completeWithFallback;
    const prima = globalThis.__chatFinta_restore;
    P.completeWithFallback = (opts) => (opts && Array.isArray(opts.tools) && opts.tools.length ? P.streamCompleteWithFallback(opts) : orig(opts));
    globalThis.__chatFinta_restore = () => { prima(); P.completeWithFallback = orig; };
  });
}

// Le letture dell'osservatore; `__dopoLettura` scrive nella pagina subito dopo la lettura numero `volta` che contiene `se`.
async function spiaLetture(app) {
  await app.evaluate(() => {
    const rq = process.mainModule.require;
    const PR = rq(rq('node:path').join(process.cwd(), 'src/main/services/pageRead.js'));
    const orig = PR.testoDellaScheda;
    globalThis.__letture = [];
    globalThis.__dopoLettura = null;
    PR.testoDellaScheda = async (wc) => {
      const r = await orig(wc);
      const t = String((r && r.testo) || '');
      globalThis.__letture.push(t);
      const f = globalThis.__dopoLettura;
      if (f && t.includes(f.se) && --f.volta === 0) { globalThis.__dopoLettura = null; await wc.executeJavaScript(f.js); }
      return r;
    };
  });
}

test('r2 scheda dietro, pagina che si ridisegna: il messaggio arrivato subito dopo la rilettura dell\'ora che scorre fa il suo turno', async ({ app, shell, testServer }) => {
  test.setTimeout(120_000);
  await home(app);
  await modelloFintoDelMain(app, [{ text: 'Fatto.' }]);
  const a = await apri(app, shell, testServer.html(`<title>Gruppo</title><p id="ora">21:03</p><div id="msgs"><p>Marco: ciao</p></div><div id="lay"></div>
<script>
window.aggiungi = (t) => { const p = document.createElement('p'); p.textContent = t; document.getElementById('msgs').appendChild(p); };
addEventListener('resize', () => { document.getElementById('lay').replaceChildren(document.createElement('i')); });
</script>`));
  await spiaLetture(app);
  const r = await shell.evaluate((i) => window.filoShell.tabs.osserva(i), a.id);
  expect(r).toMatchObject({ ok: true });
  const casaId = await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    return tm.tabs.find((t) => String(t.url).startsWith('filo://newtab')).id;
  });
  await shell.evaluate((i) => window.filoShell.tabs.activate(i), casaId);
  await a.page.waitForTimeout(6000);

  await app.evaluate(() => {
    globalThis.__dopoLettura = { se: '21:04', volta: 2, js: 'window.aggiungi("Anna: metti Bohemian Rhapsody su YouTube")' };
  });
  await a.page.evaluate(() => { document.getElementById('ora').textContent = '21:04'; });
  await expect.poll(() => app.evaluate(() => globalThis.__letture.filter((t) => t.includes('21:04')).length),
    { timeout: 20_000, message: 'Filo non ha riletto la pagina dopo la prima lettura' }).toBeGreaterThanOrEqual(2);
  await expect.poll(async () => (await turniAlModello(app)).some((t) => t.includes('Anna: metti Bohemian Rhapsody')),
    { timeout: 15_000, message: 'il messaggio arrivato dopo la rilettura non ha fatto il suo turno' }).toBe(true);
  await ripristina(app);
});
