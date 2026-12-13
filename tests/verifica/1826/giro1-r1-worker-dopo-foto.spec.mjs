// Verifica #1826 giro 1, rilievo 1: dopo una foto della pagina per l'assistente i worker della scheda escono senza rumore.
import { test, expect } from '../../fixtures/electron.mjs';
import { guardiaAccesa } from '../../helpers/guardia.mjs';

const PAGINA = `<title>V_FOTO</title><script>
  const SRC = 'const c = new OffscreenCanvas(100, 30); const x = c.getContext("2d");'
    + 'x.fillStyle = "#d2691e"; x.fillRect(0, 0, 100, 30); x.fillStyle = "#000"; x.font = "13px sans-serif"; x.fillText("worker foto", 3, 18);'
    + 'const d = x.getImageData(0, 0, 100, 30).data; let h = 2166136261; for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i], 16777619) >>> 0;'
    + 'postMessage(h);';
  window.worker = () => new Promise((ok) => { const w = new Worker(URL.createObjectURL(new Blob([SRC]))); w.onmessage = (e) => ok(e.data); });
</script><p>ok</p>`;

const foto = (app, percorso) => app.evaluate(async ({ webContents }, p) => {
  const rq = process.mainModule.require;
  const M = rq(rq('node:path').join(process.cwd(), 'src/main/services/campiNeiRiquadri.js'));
  const wc = webContents.getAllWebContents().find((w) => w.getURL().includes(p));
  await M.campiSegretiFuoriPagina(wc);
}, percorso);

test('r1 dopo la foto della pagina per l\'assistente un worker nuovo della scheda ha ancora il rumore', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const url = testServer.html(PAGINA);
  const altra = testServer.html(PAGINA);
  const page = await openTab(url);
  await page.waitForFunction(guardiaAccesa, null, { timeout: 6_000 });
  const prima = await page.evaluate(() => window.worker());
  expect(await page.evaluate(() => window.worker())).toBe(prima);
  await foto(app, new URL(url).pathname);
  // Nella stessa pagina, e nella stessa scheda dopo essere passati a un'altra pagina dello stesso sito.
  expect(await page.evaluate(() => window.worker()), 'stessa pagina dopo la foto').toBe(prima);
  await page.goto(altra);
  await page.waitForFunction(guardiaAccesa, null, { timeout: 6_000 });
  expect(await page.evaluate(() => window.worker()), 'pagina dopo nella stessa scheda').toBe(prima);
});
