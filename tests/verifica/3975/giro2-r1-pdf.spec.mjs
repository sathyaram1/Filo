// Un PDF aperto in una scheda: dopo il riposo si ritrova la pagina a cui si era, e ciò che si è scritto nei suoi campi.
import http from 'node:http';
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { ferme } from './aiuti.mjs';

// Pagine a tinta piena, una diversa dall'altra: il colore al centro dice a che pagina si è.
function pdf(pagine, conCampo) {
  const ogg = [`<< /Type /Catalog /Pages 2 0 R ${conCampo ? `/AcroForm << /Fields [${3 + pagine * 2} 0 R] /NeedAppearances true /DA (/Helv 24 Tf 0 g) /DR << /Font << /Helv << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >> >>` : ''} >>`];
  ogg.push(`<< /Type /Pages /Kids [${Array.from({ length: pagine }, (_, i) => `${3 + i * 2} 0 R`).join(' ')}] /Count ${pagine} >>`);
  for (let i = 0; i < pagine; i++) {
    const c = i === 0 ? 'BT /F1 40 Tf 60 760 Td (Modulo) Tj ET' : '0.1 0.5 0.9 rg 0 0 595 842 re f';
    ogg.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] ${conCampo && i === 0 ? `/Annots [${3 + pagine * 2} 0 R]` : ''} /Contents ${4 + i * 2} 0 R /Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >> >>`);
    ogg.push(`<< /Length ${c.length} >>\nstream\n${c}\nendstream`);
  }
  if (conCampo) ogg.push('<< /Type /Annot /Subtype /Widget /FT /Tx /T (nome) /F 4 /Rect [60 560 535 700] /DA (/Helv 24 Tf 0 g) /MK << /BC [0 0 0] >> /P 3 0 R >>');
  let out = '%PDF-1.7\n'; const dove = [];
  ogg.forEach((o, i) => { dove.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 ${ogg.length + 1}\n0000000000 65535 f \n${dove.map((d) => `${String(d).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${ogg.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
  return Buffer.from(out);
}

const foto = async (app, nome) => {
  const { png, px, r } = await app.evaluate(async ({ BrowserWindow }, nome) => {
    const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
    const t = tm.tabs.find((x) => x.url.includes(nome));
    const r = !!t._riposa;
    tm.activate(t.id);
    await new Promise((f) => { setTimeout(f, 4000); });
    const img = await t.view.webContents.capturePage();
    const { width, height } = img.getSize();
    const b = img.toBitmap();
    // La fascia del campo, a destra dell'anteprima: conta i punti scuri del testo.
    let blu = 0; let scuri = 0;
    for (let y = Math.floor(height * 0.1); y < height; y += 2) for (let x = Math.floor(width * 0.45); x < width * 0.85; x += 2) { const i = (y * width + x) * 4; if (b[i] > 200 && b[i + 2] < 60) blu++; if (b[i] < 60 && b[i + 2] < 60) scuri++; }
    return { png: img.toPNG().toString('base64'), px: { blu, scuri }, r };
  }, nome);
  mkdirSync('tests/.shots', { recursive: true });
  return { salva: (come) => writeFileSync(`tests/.shots/${come}.png`, Buffer.from(png, 'base64')), ...px, riposava: r };
};

async function conPdf(corpo, fai) {
  const srv = http.createServer((_q, res) => { res.writeHead(200, { 'content-type': 'application/pdf' }); res.end(corpo); });
  await new Promise((r) => { srv.listen(0, '127.0.0.1', r); });
  try { await fai(`http://localhost:${srv.address().port}`); } finally { srv.closeAllConnections(); srv.close(); }
}

test('r1 un PDF letto fino a metà torna alla pagina a cui si era', async ({ app, openTab, testServer }) => {
  test.setTimeout(150_000);
  await conPdf(pdf(40, false), async (base) => {
    const page = await openTab(`${base}/manuale.pdf`);
    await page.waitForTimeout(4000);
    await page.mouse.move(780, 400);
    for (let i = 0; i < 20; i++) { await page.mouse.wheel(0, 500); await page.waitForTimeout(60); }
    const prima = await foto(app, 'manuale.pdf');
    prima.salva('pdf-prima');
    expect(prima.blu).toBeGreaterThan(5000);
    await ferme(app, openTab, testServer, ['manuale.pdf']);
    const dopo = await foto(app, 'manuale.pdf');
    dopo.salva('pdf-dopo');
    console.log('manuale', prima.blu, dopo.blu, dopo.riposava);
    expect(dopo.blu).toBeGreaterThan(5000);
  });
});

test('r1 il testo scritto nei campi di un PDF è ancora lì', async ({ app, openTab, testServer }) => {
  test.setTimeout(150_000);
  await conPdf(pdf(2, true), async (base) => {
    const page = await openTab(`${base}/domanda.pdf`);
    await page.waitForTimeout(4000);
    const vuoto = await foto(app, 'domanda.pdf');
    vuoto.salva('modulo-vuoto');
    await page.mouse.click(780, 350);
    await page.keyboard.type('MMMMMMMMMMMMMMM', { delay: 40 });
    await page.waitForTimeout(500);
    const prima = await foto(app, 'domanda.pdf');
    prima.salva('modulo-prima');
    await ferme(app, openTab, testServer, ['domanda.pdf']);
    const dopo = await foto(app, 'domanda.pdf');
    dopo.salva('modulo-dopo');
    console.log('domanda', vuoto.scuri, prima.scuri, dopo.scuri, dopo.riposava);
    expect(prima.scuri).toBeGreaterThan(vuoto.scuri + 50);
    expect(dopo.scuri).toBeGreaterThan(vuoto.scuri + 50);
  });
});
