import { writeFileSync, mkdirSync } from 'node:fs';
import { test } from './fixtures/electron.mjs';

const PDF = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]/Contents 4 0 R>>endobj\n4 0 obj<</Length 34>>stream\n1 0 0 rg 20 20 160 160 re f\nendstream endobj\ntrailer<</Root 1 0 R>>';

test('esperimento', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const pieno = '<p>testo</p>'.repeat(300);
  const f = testServer.html(`<body style="background:#f0c">${pieno}<input value="cerca"></body>`, { pubblico: true });
  const f2 = testServer.html(`<body style="background:#f0c">${pieno}</body>`, { pubblico: true });
  const stesso = testServer.html('<body style="background:#0a0">girato</body>');
  const pdf = testServer.asset(PDF, 'application/pdf');
  const casi = {
    dieci: Array.from({ length: 10 }, () => `<iframe src="${f2}"></iframe>`).join(''),
    dieciConCampi: Array.from({ length: 10 }, () => `<iframe src="${f}"></iframe>`).join(''),
    girato: `<br><br><br><iframe src="${stesso}" style="transform:rotate(20deg)"></iframe>`,
    pdf: `<iframe src="${pdf}" width="400" height="300"></iframe><embed src="${pdf}" type="application/pdf" width="300" height="300">`,
  };
  mkdirSync('tests/.shots', { recursive: true });
  for (const [nome, html] of Object.entries(casi)) {
    const page = await testServer.openReady(openTab, `<!doctype html><title>${nome}</title><body>${html}</body>`);
    await page.waitForTimeout(2500);
    for (const m of ['fotoPerModello', 'fotoPerSegnalazione', 'fotoPerSegnalazione']) {
      const r = await app.evaluate(async ({ webContents }, { t, m }) => {
        const R = process.mainModule.require;
        const Foto = R('/tmp/filo-lavori/1/src/main/services/fotoDellaPagina.js');
        const C = R('/tmp/filo-lavori/1/src/main/services/campiNeiRiquadri.js');
        const wc = webContents.getAllWebContents().find((w) => w.getTitle() === t);
        const t0 = Date.now();
        const x = await Foto[m](wc);
        const ms = Date.now() - t0;
        const c = await C.campiSegretiFuoriPagina(wc, { inVista: true });
        return { ms, ok: x.ok, code: x.code, misurati: c.misurati, frame: wc.mainFrame.framesInSubtree.map((q) => q.url), png: x.img ? x.img.toDataURL() : '' };
      }, { t: nome, m });
      if (r.png) writeFileSync(`tests/.shots/zz-${nome}-${m}.png`, Buffer.from(r.png.split(',')[1], 'base64'));
      delete r.png;
      console.log(nome, m, JSON.stringify(r).slice(0, 700));
    }
  }
});
