// Verifica #1826 giro 2: il rilievo del giro 1 (worker senza rumore dopo la foto della pagina) rifatto per altre strade:
// la foto completa, il passaggio a un altro sito nella stessa scheda, il clic per saltare la pubblicità, un worker annidato.
import { test, expect } from '../../fixtures/electron.mjs';
import { guardiaAccesa } from '../../helpers/guardia.mjs';

async function modo(openTab, m) {
  const sec = await openTab('filo://security/');
  await sec.waitForSelector('input[name="fp-mode"]', { timeout: 8_000 });
  await sec.locator(`input[name="fp-mode"][value="${m}"]`).check();
  await expect(sec.locator('#savedHint')).toHaveClass(/sn-show/, { timeout: 4_000 });
}

const DISEGNO = 'const c = new OffscreenCanvas(110, 30); const x = c.getContext("2d");'
  + 'x.fillStyle = "#8b4513"; x.fillRect(0, 0, 110, 30); x.fillStyle = "#fff"; x.font = "14px serif"; x.fillText("giro due", 4, 20);'
  + 'const d = x.getImageData(0, 0, 110, 30).data; let h = 2166136261; for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i], 16777619) >>> 0;'
  + 'postMessage(h);';

const PAGINA = `<title>V2_FOTO</title><script>
  const SRC = ${JSON.stringify(DISEGNO)};
  const nuovo = (t) => new Worker(URL.createObjectURL(new Blob([t])));
  const risposta = (w) => new Promise((ok) => { w.onmessage = (e) => ok(e.data); });
  window.worker = () => risposta(nuovo(SRC));
  window.annidato = () => risposta(nuovo('const w = new Worker(URL.createObjectURL(new Blob([' + JSON.stringify(SRC) + '])));'
    + 'w.onmessage = (e) => postMessage(e.data);'));
</script><p>ok</p>`;

// La foto vera per l'assistente: le misure intorno allo scatto, come la usa la foto della scheda.
const foto = (app, percorso) => app.evaluate(async ({ webContents }, p) => {
  const rq = process.mainModule.require;
  const F = rq(rq('node:path').join(process.cwd(), 'src/main/services/fotoDellaPagina.js'));
  const wc = webContents.getAllWebContents().find((w) => w.getURL().includes(p));
  await F.copertureIntorno([wc], () => wc.capturePage());
}, percorso);

const clicPubblicita = (app, percorso) => app.evaluate(async ({ webContents }, p) => {
  const rq = process.mainModule.require;
  const A = rq(rq('node:path').join(process.cwd(), 'src/main/services/adSkip.js'));
  const wc = webContents.getAllWebContents().find((w) => w.getURL().includes(p));
  return A.clicNelRiquadro(wc, { x: 5, y: 5, url: 'https://www.youtube.com/embed/x' }, { view: {}, ora: Date.now() + 1e9 });
}, percorso);

// L'aggancio ora parte con tre passi del protocollo invece di uno: un worker creato dal primo script di una scheda nuova
// deve averlo già trovato.
const PRIMO = `<title>V2_PRIMO</title><script>
  const SRC = ${JSON.stringify(DISEGNO)};
  window.subito = new Promise((ok) => { const w = new Worker(URL.createObjectURL(new Blob([SRC]))); w.onmessage = (e) => ok(e.data); });
  window.worker = () => new Promise((ok) => { const w = new Worker(URL.createObjectURL(new Blob([SRC]))); w.onmessage = (e) => ok(e.data); });
</script><p>ok</p>`;

test('un worker creato dal primo script di una scheda nuova ha il rumore della pagina', async ({ openTab, testServer }) => {
  test.setTimeout(60_000);
  const valori = [];
  for (let i = 0; i < 3; i++) {
    const page = await openTab(testServer.html(PRIMO));
    await page.waitForFunction(guardiaAccesa, null, { timeout: 6_000 });
    valori.push([await page.evaluate(() => window.subito), await page.evaluate(() => window.worker())]);
  }
  for (const [subito, dopo] of valori) expect(subito).toBe(dopo);
});

test('dopo la foto e dopo il clic sulla pubblicità i worker della scheda, anche su un altro sito, hanno il rumore', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  // Valori di riferimento in schede pulite: sito A e sito B in Automatico.
  const urlA = testServer.html(PAGINA);
  const urlB = testServer.html(PAGINA, { pubblico: true });
  const rifB = await openTab(urlB);
  await rifB.waitForFunction(guardiaAccesa, null, { timeout: 6_000 });
  const attesoB = await rifB.evaluate(() => window.worker());

  const page = await openTab(urlA);
  await page.waitForFunction(guardiaAccesa, null, { timeout: 6_000 });
  const prima = await page.evaluate(() => window.worker());
  expect(await page.evaluate(() => window.annidato())).toBe(prima);

  await foto(app, new URL(urlA).pathname);
  await foto(app, new URL(urlA).pathname);
  expect(await page.evaluate(() => window.worker()), 'stessa pagina dopo due foto').toBe(prima);
  expect(await page.evaluate(() => window.annidato()), 'annidato dopo la foto').toBe(prima);

  await clicPubblicita(app, new URL(urlA).pathname);
  expect(await page.evaluate(() => window.worker()), 'dopo il clic sulla pubblicità').toBe(prima);

  // Stessa scheda, altro sito.
  await page.goto(urlB);
  await page.waitForFunction(guardiaAccesa, null, { timeout: 6_000 });
  const suB = await page.evaluate(() => window.worker());
  expect(suB, 'altro sito nella stessa scheda').toBe(attesoB);
  await foto(app, new URL(urlB).pathname);
  expect(await page.evaluate(() => window.worker()), 'altro sito dopo la foto').toBe(attesoB);

  await modo(openTab, 'off');
  const offA = await openTab(`${urlA}?off`);
  await offA.waitForFunction(() => typeof window.worker === 'function');
  expect(await offA.evaluate(() => window.worker())).not.toBe(prima);
  const offB = await openTab(`${urlB}?off`);
  await offB.waitForFunction(() => typeof window.worker === 'function');
  expect(await offB.evaluate(() => window.worker())).not.toBe(attesoB);
});
