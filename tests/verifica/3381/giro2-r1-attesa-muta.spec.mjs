// #3381 giro 2, rilievo 1 — un file preso da un altro paese: prima di farlo ripartire Filo presenta la password al
// fornitore chiedendo un indirizzo che non esiste, e finché il fornitore non risponde (fino a 5 secondi) la riga resta
// com'era. Su main cambiava in un decimo di secondo.
import { test, expect } from '../../fixtures/electron.mjs';
import { request as httpRequest } from 'node:http';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { ascolta, sitoDelFile, impostaFornitore, conLaScheda, apriDallaFrancia, elenco, riga, chiedi, scarica } from '../../helpers/fileDaUnPaese.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

// Un fornitore vero ci mette secondi a dire che un nome non esiste: lo chiede alla macchina nell'altro paese.
function fornitoreLento(msSuNiente) {
  return ascolta((req, res) => {
    if (!/^Basic /.test(String(req.headers['proxy-authorization'] || ''))) {
      res.writeHead(407, { 'Proxy-Authenticate': 'Basic realm="fornitore"' }); res.end(); return;
    }
    const u = new URL(req.url);
    if (u.hostname !== '127.0.0.1') { setTimeout(() => { try { res.writeHead(502); res.end(); } catch (_) {} }, msSuNiente); return; }
    const headers = { ...req.headers };
    delete headers['proxy-authorization'];
    const fuori = httpRequest({ host: u.hostname, port: u.port, path: u.pathname + u.search, method: req.method, headers }, (r) => {
      res.writeHead(r.statusCode, r.headers); r.on('error', () => res.destroy()); r.pipe(res);
    });
    fuori.on('error', () => { try { res.writeHead(502); res.end(); } catch (_) {} });
    req.pipe(fuori);
  });
}

for (const chiusa of [false, true]) {
  test(`r1 scheda ${chiusa ? 'chiusa' : 'aperta'}: al clic su «Riprova» la riga riparte subito, anche se il fornitore è lento`, async ({ app, shell, openTab }) => {
    test.setTimeout(120_000);
    const proxy = await fornitoreLento(8000);
    const sito = await sitoDelFile('muto.pdf', 'occupato');
    try {
      await impostaFornitore(app, proxy.port);
      const { tabId, page } = await apriDallaFrancia(app, openTab, sito.pagina);
      const { id } = await scarica(shell, page, 'muto.pdf', 'interrupted');
      sito.stato.modo = 'subito';
      if (chiusa) await conLaScheda(app, tabId, 'closeTab');
      const t0 = Date.now();
      const risposta = chiedi(shell, 'riprova', id);
      await expect.poll(async () => (await riga(shell, id)).state, { timeout: 15000, intervals: [50] }).not.toBe('interrupted');
      const dopo = Date.now() - t0;
      await risposta;
      expect(dopo).toBeLessThan(1500);
      await expect.poll(async () => (await riga(shell, id)).state, { timeout: 20000 }).toBe('completed');
    } finally { await sito.close(); await proxy.close(); }
  });
}

test('r1 un’immagine salvata, tolta dall’elenco mentre «Riprova» sceglie da dove uscire, non torna e non scende', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const proxy = await fornitoreLento(3000);
  let cade = true;
  const srv = await ascolta((req, res) => {
    if (req.url === '/pagina') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end('<!doctype html><html><body style="padding:40px"><img id="pic" src="/i.png" width="80" height="80"></body></html>'); return; }
    if (req.url !== '/i.png') { res.writeHead(404); res.end(); return; }
    const mozza = req.headers['sec-fetch-dest'] !== 'image' && cade;
    res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store', 'Content-Length': mozza ? PNG.length * 10 : PNG.length });
    if (mozza) { res.write(PNG); setTimeout(() => res.destroy(), 100); return; }
    res.end(PNG);
  });
  try {
    await impostaFornitore(app, proxy.port);
    const { page } = await apriDallaFrancia(app, openTab, `${srv.base}/pagina`, '#pic');
    await page.locator('#pic').click({ button: 'right' });
    await menuDi(page).locator('.sn-menu button', { hasText: 'Salva immagine come' }).click();
    let r = null;
    await expect.poll(async () => { r = (await elenco(shell)).find((x) => x.url.endsWith('/i.png')); return r && r.state; }, { timeout: 30000 }).toBe('interrupted');
    cade = false;
    const risposta = chiedi(shell, 'riprova', r.id);
    await page.waitForTimeout(500);
    await chiedi(shell, 'remove', r.id);
    await risposta;
    await page.waitForTimeout(4000);
    expect((await elenco(shell)).map((x) => [x.filename, x.state])).toEqual([]);
  } finally { await srv.close(); await proxy.close(); }
});
