// Giro 7: la parola trovata si legge poco (r2), i commenti di altri escono dal foglio o doppi (r3), il foglio orizzontale si apre tagliato a sinistra (r4).
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { pdf } from '../../helpers/documentiFinti.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { paginaDellaScheda } from '../../helpers/schede.mjs';

async function apri(app, dati) {
  await home(app);
  const file = join(cartellaTemporanea('giro7-'), 'documento.pdf');
  writeFileSync(file, dati);
  await app.evaluate((_e, u) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'NAVIGA', url: u }, { confirmed: true, parole: `apri ${u}` }), file);
  let p = null;
  await expect.poll(async () => {
    const t = await app.evaluate(({ BrowserWindow }) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      const x = tm.tabs.find((y) => y.id === tm.activeId);
      return { id: x.id, url: x.url };
    });
    if (!t.url.includes('documento.pdf')) return false;
    return Boolean(p = await paginaDellaScheda(app, t.id, (x) => x.url().startsWith('filo://pdf/')));
  }, { timeout: 15_000 }).toBe(true);
  await expect(p.locator('.page canvas').first()).toBeVisible({ timeout: 15_000 });
  return p;
}

function assembla(oggetti) {
  let out = '%PDF-1.4\n';
  const pos = [];
  oggetti.forEach((o, i) => { pos.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${oggetti.length + 1}\n0000000000 65535 f \n${pos.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}`;
  return `${out}trailer\n<< /Size ${oggetti.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
}
const testo = (t) => { const c = `BT /F1 14 Tf 72 500 Td (${t}) Tj ET`; return `<< /Length ${c.length} >>\nstream\n${c}\nendstream`; };
const pagina = (w, h, contenuto, resto = '') => `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contenuto} 0 R ${resto} >>`;
const FONT = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';

test('r2 la parola trovata con Ctrl+F si legge bene', async ({ app }) => {
  const p = await apri(app, pdf([['La buona fede del terzo']]));
  await p.keyboard.press('Control+f');
  await p.keyboard.type('fede');
  await expect(p.locator('.pdf-risultato').first()).toBeVisible();
  await p.waitForTimeout(600);
  const r = await p.evaluate(() => {
    const s = [...document.querySelectorAll('.textLayer span')].find((x) => x.textContent.includes('fede'));
    const n = s.firstChild;
    const g = document.createRange();
    const i = n.data.indexOf('fede');
    g.setStart(n, i); g.setEnd(n, i + 4);
    const b = g.getBoundingClientRect();
    return { x: b.x, y: b.y, width: b.width, height: b.height };
  });
  const foto = (await p.screenshot({ clip: r })).toString('base64');
  const contrasto = await p.evaluate(async (b64) => {
    const im = new Image();
    im.src = `data:image/png;base64,${b64}`;
    await im.decode();
    const c = document.createElement('canvas');
    c.width = im.width; c.height = im.height;
    const x = c.getContext('2d');
    x.drawImage(im, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    const f = (v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
    const conta = new Map();
    let buio = 1;
    for (let i = 0; i < d.length; i += 4) {
      const l = 0.2126 * f(d[i]) + 0.7152 * f(d[i + 1]) + 0.0722 * f(d[i + 2]);
      buio = Math.min(buio, l);
      conta.set(l, (conta.get(l) || 0) + 1);
    }
    const sfondo = [...conta].sort((a, b) => b[1] - a[1])[0][0];
    return (sfondo + 0.05) / (buio + 0.05);
  }, foto);
  expect(contrasto, 'contrasto fra le lettere e il colore che le segna').toBeGreaterThan(4.5);
});

for (const [come, riquadro] of [['col suo riquadro', true], ['senza', false]]) {
  test(`r3 il commento lasciato da altri sul margine si legge intero, una volta sola (${come})`, async ({ app }) => {
    const nota = 'Chiedere al legale se il recesso vale anche per il deposito cauzionale';
    const p = await apri(app, Buffer.from(assembla([
      '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [4 0 R] /Count 1 >>', FONT,
      pagina(595, 842, 5, `/Annots [6 0 R${riquadro ? ' 7 0 R' : ''}]`), testo('Il recesso costa 300 euro'),
      `<< /Type /Annot /Subtype /Text /Rect [520 700 540 720] /Contents (${nota})${riquadro ? ' /T (Giulia Bianchi) /C [1 1 0] /F 4 /P 4 0 R /Popup 7 0 R' : ' /QuadPoints [520 700 540 700 520 720 540 720]'} >>`,
      '<< /Type /Annot /Subtype /Popup /Rect [560 600 760 720] /Parent 6 0 R /Open false /P 4 0 R >>',
    ]), 'latin1'));
    await p.locator('.annotationLayer .textAnnotation').first().hover();
    const aperti = p.locator('.annotationLayer .popup:visible');
    await expect(aperti.first()).toContainText('deposito cauzionale');
    await p.waitForTimeout(600);
    expect.soft(await aperti.count(),'il commento compare una volta').toBe(1);
    const r = await aperti.first().evaluate((e) => ({ destra: e.getBoundingClientRect().right, schermo: innerWidth }));
    expect(r.destra, 'e sta tutto sullo schermo').toBeLessThanOrEqual(r.schermo);
  });
}

test('r4 un foglio orizzontale fra quelli verticali si apre dal suo lato sinistro', async ({ app }) => {
  const p = await apri(app, Buffer.from(assembla([
    '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [4 0 R 6 0 R 8 0 R 10 0 R] /Count 4 >>', FONT,
    pagina(595, 842, 5), testo('Verticale'), pagina(595, 842, 7), testo('Verticale'),
    pagina(842, 595, 9), testo('Tabella dei consumi'), pagina(595, 842, 11), testo('Verticale'),
  ]), 'latin1'));
  await p.locator('#numero').click();
  await p.locator('#numeroScritto').fill('3');
  await p.keyboard.press('Enter');
  await expect(p.locator('#numero')).toHaveText('3 di 4');
  await p.waitForTimeout(800);
  const sinistra = await p.locator('.page[data-page-number="3"]').evaluate((e) => e.getBoundingClientRect().left);
  expect(sinistra, 'il bordo sinistro del foglio è sullo schermo').toBeGreaterThanOrEqual(0);
});
