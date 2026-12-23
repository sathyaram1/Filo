// Esplorazione, da cancellare.
import { createServer } from 'node:http';
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { vistaAvviso, copertura } from '../../helpers/avvisoSito.mjs';

const ROSA = [255, 0, 200];
const ROSA_CSS = 'rgb(255,0,200)';

async function superaAvviso(app) {
  const coperta = async () => (await copertura(app).catch(() => null))?.coperta === true;
  const fine = Date.now() + 2500;
  while (!(await coperta())) { if (Date.now() > fine) return; await new Promise((r) => setTimeout(r, 100)); }
  await (await vistaAvviso(app)).getByRole('button', { name: 'Continua' }).click();
  await expect.poll(coperta, { timeout: 6000 }).toBe(false);
}

async function foto(app, page, nome, metodo = 'fotoPerSegnalazione') {
  const r = await app.evaluate(async ({ BrowserWindow }, { u, metodo: m }) => {
    const rq = process.mainModule.require;
    const F = rq(rq('node:path').join(process.cwd(), 'src/main/services/fotoDellaPagina.js'));
    for (const win of BrowserWindow.getAllWindows()) {
      const t = (win._filoTabs?.tabs || []).find((x) => x.view?.webContents?.getURL() === u);
      if (!t) continue;
      const da = Date.now();
      const f = F[m] || F.fotoPerModello;
      const e = await f(t.view.webContents);
      return { ok: e.ok, code: e.code, ms: Date.now() - da, url: e.ok ? e.img.toDataURL() : null };
    }
    return null;
  }, { u: page.url(), metodo });
  if (r?.url) { mkdirSync('tests/.shots', { recursive: true }); writeFileSync(`tests/.shots/2116.3-${nome}.png`, Buffer.from(r.url.slice(22), 'base64')); }
  return r;
}

async function quota(app, page, url, r, c) {
  const w = await page.evaluate(() => [innerWidth, innerHeight]);
  return app.evaluate(({ nativeImage }, { url: u, r: q, c: k, w: [W, H] }) => {
    const img = nativeImage.createFromDataURL(u); const { width, height } = img.getSize(); const b = img.toBitmap();
    const sx = width / W, sy = height / H; let n = 0, t = 0;
    for (let y = Math.round((q.y + 3) * sy); y < Math.round((q.y + q.height - 3) * sy); y++) for (let x = Math.round((q.x + 3) * sx); x < Math.round((q.x + q.width - 3) * sx); x++) {
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const i = (y * width + x) * 4; t++;
      if (Math.abs(b[i + 2] - k[0]) <= 30 && Math.abs(b[i + 1] - k[1]) <= 30 && Math.abs(b[i] - k[2]) <= 30) n++;
    }
    return Number((n / t).toFixed(3));
  }, { url, r, c, w });
}

const stile = 'width:200px;height:100px;border:0';

test('esplora: compagni del video', async ({ app, openTab, testServer }) => {
  test.setTimeout(400_000);
  const appeso = createServer((req, res) => { if (/lento/.test(req.url)) { res.writeHead(200, { 'content-type': 'text/html' }); res.write('<body>inizio'); } });
  await new Promise((r) => appeso.listen(0, '127.0.0.1', r));
  const porta = appeso.address().port;
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  const rosa = `<!doctype html><body style="margin:0;background:${ROSA_CSS}">ok</body>`;
  const video = testServer.html(rosa, { pubblico: true });
  const vietato = testServer.html(rosa, { pubblico: true, headers: { 'X-Frame-Options': 'DENY' } });
  const pdf = testServer.asset(Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF'), 'application/pdf');
  const png = testServer.asset(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8Dwn4EIAAAuAgH/8o0P5QAAAABJRU5ErkJggg==', 'base64'), 'image/png');
  const campo = testServer.html(`<!doctype html><body style="margin:0;background:${ROSA_CSS}"><input id="q" placeholder="Cerca" value="pizza"></body>`, { pubblico: true });
  const csp = testServer.html(`<!doctype html><body style="margin:0;background:${ROSA_CSS}"><input id="q" placeholder="Cerca" value="pizza"></body>`, { pubblico: true, headers: { 'Content-Security-Policy': "script-src 'none'; sandbox" } });
  const casi = {
    niente: '',
    vuoto: `<iframe id="c" style="${stile}"></iframe>`,
    srcdocSandbox: `<iframe id="c" sandbox srcdoc="${esc(rosa)}" style="${stile}"></iframe>`,
    srcdocSandboxScript: `<iframe id="c" sandbox="allow-scripts" srcdoc="${esc(`<body style="background:${ROSA_CSS}"><input value="ciao">`)}" style="${stile}"></iframe>`,
    dataSandbox: `<iframe id="c" sandbox src="data:text/html,<body style='background:${ROSA_CSS}'>x" style="${stile}"></iframe>`,
    data: `<iframe id="c" src="data:text/html,<body style='background:${ROSA_CSS}'><input value=ciao>" style="${stile}"></iframe>`,
    vuotoSandbox: `<iframe id="c" sandbox style="${stile}"></iframe>`,
    aboutBlankSandbox: `<iframe id="c" sandbox src="about:blank" style="${stile}"></iframe>`,
    aboutBlankSandboxScript: `<iframe id="c" sandbox="allow-scripts" src="about:blank" style="${stile}"></iframe>`,
    xfo: `<iframe id="c" src="${vietato}" style="${stile}"></iframe>`,
    pdf: `<iframe id="c" src="${pdf}" style="${stile}"></iframe>`,
    embedPdf: `<embed id="c" src="${pdf}" type="application/pdf" style="${stile}">`,
    objectHtml: `<object id="c" data="${video}" type="text/html" style="${stile}"></object>`,
    img: `<iframe id="c" src="${png}" style="${stile}"></iframe>`,
    appeso: `<iframe id="c" src="http://127.0.0.1:${porta}/x" style="${stile}"></iframe>`,
    lento: `<iframe id="c" src="http://sito-pubblico.test:${porta}/lento" style="${stile}"></iframe>`,
    nascosto: `<iframe id="c" src="${campo}" style="display:none"></iframe>`,
    campo: `<iframe id="c" src="${campo}" style="${stile}"></iframe>`,
    campoSandbox: `<iframe id="c" sandbox src="${campo}" style="${stile}"></iframe>`,
    campoCsp: `<iframe id="c" src="${csp}" style="${stile}"></iframe>`,
    javascript: `<iframe id="c" src="javascript:''" style="${stile}"></iframe>`,
    dieci: Array.from({ length: 10 }, () => `<iframe src="${campo}" style="width:90px;height:40px;border:0"></iframe>`).join(''),
  };
  const solo = process.env.CASI ? process.env.CASI.split(',') : Object.keys(casi);
  for (const nome of solo) {
    const page = await openTab(testServer.html(`<!doctype html><title>${nome}</title><body style="margin:0"><iframe id="video" src="${video}" style="${stile}"></iframe> ${casi[nome]}</body>`));
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 }).catch(() => {});
    await new Promise((r) => setTimeout(r, 1800));
    const r = await foto(app, page, `caso-${nome}`);
    const v = r?.ok ? await quota(app, page, r.url, await page.locator('#video').boundingBox(), ROSA) : '-';
    const bb = r?.ok && await page.locator('#c').first().boundingBox({ timeout: 300 }).catch(() => null);
    const c = bb ? await quota(app, page, r.url, bb, ROSA) : '-';
    const g = bb ? await quota(app, page, r.url, bb, [128, 128, 128]) : '-';
    console.log(`CASO ${nome.padEnd(24)} ok=${r?.ok} code=${r?.code || ''} ms=${r?.ms} video=${v} compagno rosa=${c} grigio=${g}`);
  }
  appeso.closeAllConnections(); appeso.close();
});

test('esplora: segreti nei riquadri', async ({ app, openTab, testServer }) => {
  test.setTimeout(400_000);
  const carta = testServer.html(`<!doctype html><body style="margin:0;background:${ROSA_CSS}"><input id="n" autocomplete="cc-number" value="4111 1111 1111 1111" style="font-size:20px;width:240px"><p id="p">4111 1111 1111 1111</p></body>`, { pubblico: true });
  const mostra = testServer.html(`<!doctype html><body style="margin:0;background:${ROSA_CSS}"><input id="n" type="password" style="font-size:20px;width:240px"><button id="m" onclick="n.type='text'">mostra</button></body>`, { pubblico: true });
  const annidato = testServer.html(`<!doctype html><body style="margin:0"><iframe src="${carta.replace('sito-pubblico.test', '127.0.0.1')}" style="width:300px;height:100px;border:0;margin:10px"></iframe></body>`, { pubblico: true });
  const eco = testServer.html(`<!doctype html><body style="margin:0;background:${ROSA_CSS}"><b id="p" style="font:20px monospace">4111 1111 1111 1111</b></body>`, { pubblico: true });
  const st = 'width:320px;height:120px;border:0';
  const casi = {
    base: `<iframe id="c" src="${carta}" style="${st}"></iframe>`,
    scala: `<iframe id="c" src="${carta}" style="${st};transform:scale(.7);transform-origin:0 0"></iframe>`,
    zoomCss: `<div style="zoom:1.5"><iframe id="c" src="${carta}" style="${st}"></iframe></div>`,
    ombraAperta: `<div id="o"></div><script>o.attachShadow({mode:'open'}).innerHTML='<iframe id="c" src="${carta}" style="${st}"></iframe>'</script>`,
    ombraChiusa: `<div id="o"></div><script>o.attachShadow({mode:'closed'}).innerHTML='<iframe id="c" src="${carta}" style="${st}"></iframe>'</script>`,
    annidato: `<iframe id="c" src="${annidato}" style="${st}"></iframe>`,
    object: `<object id="c" data="${carta}" type="text/html" style="${st}"></object>`,
    ecoDallaPagina: `<input autocomplete="cc-number" value="4111 1111 1111 1111"><iframe id="c" src="${eco}" style="${st}"></iframe>`,
    mostra: `<iframe id="c" src="${mostra}" style="${st}"></iframe>`,
    mostraIncolla: `<iframe id="c" src="${mostra}" style="${st}"></iframe>`,
  };
  const solo = process.env.CASI2 ? process.env.CASI2.split(',') : Object.keys(casi);
  for (const nome of solo) {
    const page = await openTab(testServer.html(`<!doctype html><title>${nome}</title><body style="margin:0"><h1>Cassa</h1>${casi[nome]}</body>`));
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 }).catch(() => {});
    await superaAvviso(app);
    if (nome.startsWith('mostra')) {
      const f = page.frameLocator('#c');
      if (nome === 'mostra') { await f.locator('#n').click(); await page.keyboard.type('Gatto.Rosso.77'); }
      else await f.locator('#n').evaluate((el) => { el.value = 'Gatto.Rosso.77'; });
      await f.locator('#m').click();
    }
    await new Promise((r) => setTimeout(r, 1000));
    for (const zoom of nome === 'base' ? [1, 1.5] : [1]) {
      if (zoom !== 1) await app.evaluate(({ BrowserWindow }, { u, z }) => { for (const w of BrowserWindow.getAllWindows()) for (const t of w._filoTabs?.tabs || []) if (t.view?.webContents?.getURL() === u) t.view.webContents.setZoomFactor(z); }, { u: page.url(), z: zoom });
      await new Promise((r) => setTimeout(r, 400));
      const r = await foto(app, page, `segreto-${nome}-${zoom}`);
      console.log(`SEGRETO ${nome} zoom=${zoom} ok=${r?.ok} code=${r?.code || ''} ms=${r?.ms}`);
    }
  }
});
