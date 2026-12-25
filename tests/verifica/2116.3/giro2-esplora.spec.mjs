// #2116.3 giro 2, esplorazione: la carta scritta in rosso dentro un contenuto di un altro sito, in tante forme; nello
// screenshot non deve restare un pixel rosso, e il fondo rosa del contenuto si deve vedere.
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { apri, manda, quota, ROSA, ROSA_CSS, STILE, VIDEO } from './aiuto.mjs';

const CAMPO = '<input id="n" autocomplete="cc-number" value="4111 1111 1111 1111" style="color:rgb(255,0,0);background:#fff;font:bold 20px sans-serif;width:215px;margin:6px;border:0">';
const DOC = (extra = '') => `<!doctype html><body style="margin:0;background:${ROSA_CSS}">${extra}${CAMPO}</body>`;

const rossi = (app, url) => app.evaluate(({ nativeImage }, u) => {
  const img = nativeImage.createFromDataURL(u); const b = img.toBitmap(); let n = 0;
  for (let i = 0; i < b.length; i += 4) if (b[i + 2] > 200 && b[i + 1] < 90 && b[i] < 90) n++;
  return n;
}, url);

const f = (u, st = '', id = 'f') => `<iframe id="${id}" src="${u}" style="${STILE};${st}"></iframe>`;
const scene = {
  semplice: (s, u) => f(u),
  'zoom css sul riquadro': (s, u) => f(u, 'zoom:0.6'),
  'zoom css sul contenitore': (s, u) => `<div style="zoom:1.5">${f(u)}</div>`,
  'scala sul riquadro': (s, u) => f(u, 'transform:scale(.7);transform-origin:0 0'),
  'scala sul contenitore': (s, u) => `<div style="transform:scale(1.4);transform-origin:0 0">${f(u, 'padding:9px;border:5px solid #000')}</div>`,
  annidato: (s, u) => f(s.html(`<!doctype html><body style="margin:10px;background:${ROSA_CSS}"><iframe src="${u}" style="width:220px;height:60px;border:3px solid #000"></iframe>`, { pubblico: true })),
  'annidato due volte e scorso': (s, u) => f(s.html(`<!doctype html><body style="margin:10px;background:${ROSA_CSS}"><div style="height:300px"></div><iframe src="${s.html(DOC('<div style="height:200px"></div>') + '<script>scrollTo(0,170)</script>')}" style="width:220px;height:60px;border:0"></iframe><script>setTimeout(()=>scrollTo(0,9999),300)</script>`, { pubblico: true })),
  'sandbox con script': (s, u) => `<iframe id="f" sandbox="allow-scripts" src="${u}" style="${STILE}"></iframe>`,
  'srcdoc sandbox': () => `<iframe id="f" sandbox="allow-scripts" srcdoc='${DOC()}' style="${STILE}"></iframe>`,
  'data url': () => `<iframe id="f" src="data:text/html,${encodeURIComponent(DOC())}" style="${STILE}"></iframe>`,
  'campo in un componente chiuso': (s) => f(s.html(`<!doctype html><body style="margin:0;background:${ROSA_CSS}"><div id="o"></div><script>o.attachShadow({mode:'closed'}).innerHTML=${JSON.stringify(CAMPO)}</script>`, { pubblico: true })),
  'numero nel testo del riquadro, stesso documento': (s) => f(s.html(DOC('<b style="color:rgb(255,0,0);background:#fff;font-size:20px">4111 1111 1111 1111</b><br>'), { pubblico: true })),
  'dialogo in primo piano': (s, u) => `<dialog id="d">${f(u)}</dialog><script>d.showModal()</script>`,
  'fixed in basso a destra': (s, u) => f(u, 'position:fixed;right:0;bottom:0'),
  'riquadro che si muove': (s, u) => `<style>@keyframes m{from{margin-left:0}to{margin-left:300px}}</style>${f(u, 'animation:m .8s linear infinite alternate')}`,
  'rtl con barra a sinistra': (s, u) => `<div dir="rtl">${f(s.html(`<!doctype html><html dir="rtl"><body style="margin:0;background:${ROSA_CSS}">${CAMPO}<div style="height:900px"></div>`, { pubblico: true }))}</div>`,
};

for (const [nome, fa] of Object.entries(scene)) {
  test(`esplora: ${nome}`, async ({ app, openTab, testServer }) => {
    test.setTimeout(90_000);
    const u = testServer.html(DOC(), { pubblico: true });
    const page = await apri(app, openTab, testServer, fa(testServer, u));
    const { url, ms } = await manda(app, page);
    mkdirSync('tests/.shots/2116.3', { recursive: true });
    if (url) writeFileSync(`tests/.shots/2116.3/${nome.replace(/\W+/g, '-')}.png`, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
    const box = await page.locator('#f').boundingBox();
    const r = url ? { rossi: await rossi(app, url), rosa: await quota(app, page, url, box, ROSA) } : 'NON PARTITA';
    console.log(`ESITO ${nome}: ${JSON.stringify(r)} ${ms} ms`);
    expect(url).toBeTruthy();
    expect(r.rossi).toBe(0);
    expect(r.rosa).toBeGreaterThan(0.2);
  });
}

for (const z of [0.67, 1.5]) {
  test(`esplora: zoom della pagina ${z}`, async ({ app, openTab, testServer }) => {
    test.setTimeout(90_000);
    const page = await apri(app, openTab, testServer, f(testServer.html(DOC(), { pubblico: true })));
    await app.evaluate(({ BrowserWindow }, [u, zz]) => {
      for (const w of BrowserWindow.getAllWindows()) for (const t of w._filoTabs?.tabs || []) if (t.view?.webContents?.getURL() === u) t.view.webContents.setZoomFactor(zz);
    }, [page.url(), z]);
    await new Promise((r) => setTimeout(r, 700));
    const { url, ms } = await manda(app, page);
    if (url) writeFileSync(`tests/.shots/2116.3/zoom-${z}.png`, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
    console.log(`ESITO zoom ${z}: rossi ${url && await rossi(app, url)} ${ms} ms`);
    expect(url).toBeTruthy();
    expect(await rossi(app, url)).toBe(0);
  });
}

for (const [nome, corpo, st] of [
  ['pdf in iframe', (u) => `<iframe id="f" src="${u}" style="width:300px;height:300px"></iframe>`],
  ['pdf in embed', (u) => `<embed id="f" src="${u}" type="application/pdf" style="width:300px;height:300px">`],
]) {
  test(`esplora: video accanto a un ${nome}`, async ({ app, openTab, testServer }) => {
    test.setTimeout(90_000);
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]/Contents 4 0 R>>endobj\n4 0 obj<</Length 30>>stream\n1 0 0.8 rg 0 0 200 200 re f\nendstream endobj\ntrailer<</Root 1 0 R>>\n');
    const u = testServer.asset(pdf, 'application/pdf').replace(testServer.origin, testServer.originPubblico);
    const page = await apri(app, openTab, testServer, `<iframe id="video" src="${testServer.html(VIDEO, { pubblico: true })}" style="${STILE}"></iframe> ${corpo(u)}`);
    await new Promise((r) => setTimeout(r, 1500));
    const telai = await app.evaluate(({ BrowserWindow }, x) => {
      for (const w of BrowserWindow.getAllWindows()) for (const t of w._filoTabs?.tabs || []) if (t.view?.webContents?.getURL() === x) return t.view.webContents.mainFrame.framesInSubtree.map((q) => q.url);
    }, page.url());
    const { url, ms } = await manda(app, page);
    if (url) writeFileSync(`tests/.shots/2116.3/${nome.replace(/ /g, '-')}.png`, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
    console.log(`ESITO ${nome}: ${ms} ms telai ${JSON.stringify(telai)} video rosa ${url && await quota(app, page, url, await page.locator('#video').boundingBox(), ROSA)}`);
    expect(url).toBeTruthy();
    expect(await quota(app, page, url, await page.locator('#video').boundingBox(), ROSA)).toBeGreaterThan(0.8);
  });
}

test('esplora: venti contenuti di altri siti', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const page = await apri(app, openTab, testServer, Array.from({ length: 20 }, (_, i) => `<iframe id="v${i}" src="${testServer.html(VIDEO, { pubblico: true })}" style="width:100px;height:60px;border:0"></iframe>`).join(''));
  const { url, ms } = await manda(app, page);
  console.log(`ESITO venti: ${ms} ms ${await quota(app, page, url, await page.locator('#v3').boundingBox(), ROSA)}`);
  expect(await quota(app, page, url, await page.locator('#v3').boundingBox(), ROSA)).toBeGreaterThan(0.8);
});
