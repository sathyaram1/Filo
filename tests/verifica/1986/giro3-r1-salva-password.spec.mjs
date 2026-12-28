// #1986 giro 3 (riallineamento), rilievo 1: dopo un accesso riuscito senza cambiare pagina, «Salvo la password?» (#1762)
// arriva anche se il primo clic prende la pagina già pronta, come arriva con la pagina pronta spenta.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { riempi } from '../../helpers/cassaforte.mjs';
import { spiaAvvisiDellaBarra } from '../../helpers/avvisiDellaBarra.mjs';

test.use({ envInPiu: { FILO_PAGINA_PRONTA: '1' } });

const ACCESSO = `<a id="uno" style="display:block;height:30px" href="/uno">il tuo profilo</a>
  <form id="f" onsubmit="setTimeout(() => f.remove(), 200); return false"><input id="u" name="username"><input id="p" name="password" type="password"><button>Entra</button></form>`;

function caso(modo) {
  return async ({ app, openTab }) => {
    const buio = [];
    const server = createServer((req, res) => {
      if (/prerender/.test(req.headers['sec-purpose'] || '')) buio.push(req.url);
      if (req.url === '/favicon.ico') { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(`<!doctype html><title>${req.url}</title><body style="margin:0">${req.url === '/accedi' ? ACCESSO : '<h1>Ciao anna</h1>'}</body>`);
    });
    await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
    try {
      await riempi(app);
      await app.evaluate(async (_e, m) => {
        globalThis.SN_PRECARICO_GIUDIZIO._perProve.usaModelloFinto(async () => JSON.stringify({ azioni: [] }));
        globalThis.SN_SISTEMA_MAIN.sullaBatteria = () => false;
        await globalThis.SN_STORAGE.updateSettings({ precarico: { paginaPronta: m } });
      }, modo);
      const spia = await spiaAvvisiDellaBarra(app);
      const page = await openTab(`http://127.0.0.1:${server.address().port}/accedi`);
      await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
      await page.waitForTimeout(3000);
      await page.click('#u'); await page.keyboard.type('anna');
      await page.click('#p'); await page.keyboard.type('Gatto-Blu-47!');
      await page.keyboard.press('Enter');
      await page.waitForSelector('#f', { state: 'detached' });
      await page.mouse.move(20, 12);
      if (modo === 'mai') await page.waitForTimeout(1800);
      else await expect.poll(() => buio, { timeout: 3500 }).toEqual(['/uno']);
      // Il modulo è sparito da più di un giro di guardia, e da meno dei quattro secondi dopo cui Filo chiede da sé.
      await page.waitForTimeout(300);
      await page.mouse.down(); await page.mouse.up();
      await expect.poll(async () => (await spia.testi()).filter((t) => /Salvo la password di anna/.test(t)).length, { timeout: 12_000 }).toBe(1);
      console.log('buio', modo, buio);
    } finally { server.closeAllConnections?.(); await new Promise((ok) => server.close(ok)); }
  };
}

test('r1 con la pagina pronta Filo chiede se salvare la password dopo il clic', caso('spina'));
test('r1 confronto: con la pagina pronta spenta lo chiede', caso('mai'));
