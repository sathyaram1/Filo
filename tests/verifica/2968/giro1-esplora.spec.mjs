// Esplorazione della verifica di #2968: il selettore del sistema (Wayland) chiuso senza scelta, e richiesto due volte.
import { test, expect, _electron as electron } from '@playwright/test';
import { rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { argomentiScala } from '../../helpers/scala.mjs';
import { chiudiApp } from '../../fixtures/electron.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const esiti = [];
const PAGINA = `<!doctype html><meta charset="utf-8"><title>Riunione</title>
<button id="b" style="position:fixed;top:200px;left:200px">Presenta</button>
<script>
  const m = (x) => fetch('/esito?m=' + encodeURIComponent(x));
  document.getElementById('b').addEventListener('click', () => navigator.mediaDevices.getDisplayMedia({ video: true }).then(
    (s) => m('schermo:' + s.getTracks().map((t) => t.kind).sort().join(',')), (e) => m('schermo:' + e.name)));
</script>`;
let server; let origine; let app; let shell; let userData;

test.beforeAll(async () => {
  server = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/esito') { esiti.push(u.searchParams.get('m')); res.end('ok'); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(PAGINA);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  origine = `http://127.0.0.1:${server.address().port}`;
});
test.afterAll(async () => { try { server.closeAllConnections?.(); } catch (_) {} await new Promise((ok) => server.close(ok)); });
test.beforeEach(async () => {
  esiti.length = 0;
  userData = cartellaTemporanea('filo-test-2968-');
  app = await electron.launch({ args: [...argomentiScala, '.'], cwd: APP_ROOT, env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' } });
  shell = await primaFinestra(app);
  await shell.waitForLoadState('domcontentloaded');
  // Il selettore finto: risponde quando la prova lo decide, con lo schermo o con null (chiuso senza scegliere).
  await app.evaluate(({ app: a }) => {
    const F = process.mainModule.require(process.mainModule.require('node:path').join(a.getAppPath(), 'src', 'main', 'services', 'fontiSchermo.js'));
    const { elenca } = F;
    globalThis.__aperture = 0;
    F.selettore = () => 'wayland';
    F.dalSelettore = () => new Promise((ok) => {
      globalThis.__aperture++;
      globalThis.__rispondi = async (scegli) => {
        if (!scegli) { ok(null); return; }
        for (let i = 0; i < 4; i++) {
          const { schermi } = await elenca({ anteprima: { width: 1, height: 1 } });
          if (schermi[0]) { ok(schermi[0].sorgente); return; }
          await new Promise((t) => setTimeout(t, 500));
        }
        ok(null);
      };
    });
  });
});
test.afterEach(async () => { await chiudiApp(app); try { rmSync(userData, { recursive: true, force: true }); } catch (_) {} });

const barra = () => shell.locator('#permesso-bar');
const paginaDi = () => app.windows().find((w) => w.url().startsWith(origine));
const aperture = () => app.evaluate(() => globalThis.__aperture);
const rispondi = (scegli) => app.evaluate((_e, s) => globalThis.__rispondi(s), scegli);

async function apriPagina() {
  await shell.evaluate((u) => window.filoShell.tabs.open(u), origine + '/');
  await expect.poll(() => Boolean(paginaDi()), { timeout: 10_000 }).toBe(true);
  const p = paginaDi();
  await p.waitForLoadState('domcontentloaded');
  return p;
}

test('selettore chiuso senza scegliere: il sito riceve no, e la volta dopo si richiede e la scelta arriva', async () => {
  test.setTimeout(60_000);
  const pagina = await apriPagina();
  await pagina.locator('#b').click();
  await expect(barra()).toBeVisible({ timeout: 10_000 });
  await barra().locator('.permesso-fonte[data-tipo="selettore"]').hover();
  await shell.waitForTimeout(800);
  await shell.screenshot({ path: 'tests/.shots/2968-verifica-riquadro.png' });
  await barra().locator('.permesso-fonte[data-tipo="selettore"]').click();
  await expect.poll(aperture).toBe(1);
  await rispondi(false);
  await expect.poll(() => esiti.slice(), { timeout: 10_000 }).toEqual(['schermo:NotAllowedError']);
  await pagina.locator('#b').click();
  await expect(barra()).toBeVisible({ timeout: 10_000 });
  await barra().locator('.permesso-fonte[data-tipo="selettore"]').click();
  await expect.poll(aperture).toBe(2);
  await rispondi(true);
  await expect.poll(() => esiti.slice(), { timeout: 15_000 }).toEqual(['schermo:NotAllowedError', 'schermo:video']);
});

test('mentre il selettore è aperto il sito richiede: niente seconda domanda né secondo selettore, e la prima scelta arriva', async () => {
  test.setTimeout(60_000);
  const pagina = await apriPagina();
  await pagina.locator('#b').click();
  await expect(barra()).toBeVisible({ timeout: 10_000 });
  await barra().locator('.permesso-fonte[data-tipo="selettore"]').click();
  await expect.poll(aperture).toBe(1);
  await expect(barra()).toBeHidden();
  await pagina.locator('#b').click();
  await pagina.waitForTimeout(1500);
  await expect(barra()).toBeHidden();
  expect(await aperture()).toBe(1);
  await rispondi(true);
  await expect.poll(() => esiti.includes('schermo:video'), { timeout: 15_000 }).toBe(true);
  await pagina.waitForTimeout(1500);
  expect(await aperture()).toBe(1);
  await shell.screenshot({ path: 'tests/.shots/2968-verifica-dopo.png' });
});

test('la scheda cambia pagina mentre il selettore è aperto: la pagina nuova non riceve lo schermo', async () => {
  test.setTimeout(60_000);
  const pagina = await apriPagina();
  await pagina.locator('#b').click();
  await expect(barra()).toBeVisible({ timeout: 10_000 });
  await barra().locator('.permesso-fonte[data-tipo="selettore"]').click();
  await expect.poll(aperture).toBe(1);
  await pagina.evaluate(() => { location.href = '/altra'; });
  await pagina.waitForURL(/\/altra$/);
  await rispondi(true);
  await pagina.waitForTimeout(1500);
  await expect(shell.locator('.tab .tab-permessi .segno[data-parte="schermo"]')).toHaveCount(0);
  // Chi ha chiesto è andato via: la pagina vecchia non registra niente, la nuova non ha chiesto.
  expect(esiti.filter((e) => e === 'schermo:video')).toEqual([]);
});
