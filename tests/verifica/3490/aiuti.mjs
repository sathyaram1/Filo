// Ciò che serve alle prove del giro 1 di #3490: PDF fatti al volo con pagine, note e collegamenti, e il lettore aperto.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { paginaDellaScheda } from '../../helpers/schede.mjs';

const scritta = (t) => `(${t.replace(/[\\()]/g, '\\$&')})`;

// `pagine`: { w, h, testi: [[x, y, corpo, testo]], link: [[x0, y0, x1, y1, pagina da 1]], figura }.
export function pdf(pagine) {
  const o = [null, '<< /Type /Catalog /Pages 2 0 R >>', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'];
  const id = (i) => 4 + i * 2;
  o[2] = `<< /Type /Pages /Kids [${pagine.map((_, i) => `${id(i)} 0 R`).join(' ')}] /Count ${pagine.length} >>`;
  pagine.forEach(({ w = 595, h = 842, testi = [], link = [], figura = false }, i) => {
    const corpo = (figura ? '0.2 0.4 0.7 rg 60 60 400 600 re f ' : '')
      + testi.map(([x, y, s, t]) => `BT 0 g /F1 ${s} Tf ${x} ${y} Td ${scritta(t)} Tj ET`).join(' ');
    const note = link.map(([a, b, c, d, p]) => `<< /Type /Annot /Subtype /Link /Rect [${a} ${b} ${c} ${d}] /Border [0 0 0] /Dest [${id(p - 1)} 0 R /XYZ 0 800 0] >>`);
    o[id(i)] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Contents ${id(i) + 1} 0 R /Resources << /Font << /F1 3 0 R >> >> /Annots [${note.join(' ')}] >>`;
    o[id(i) + 1] = `<< /Length ${corpo.length} >>\nstream\n${corpo}\nendstream`;
  });
  let out = '%PDF-1.4\n';
  const posti = [];
  for (let k = 1; k < o.length; k++) { posti[k] = out.length; out += `${k} 0 obj\n${o[k]}\nendobj\n`; }
  const xref = out.length;
  out += `xref\n0 ${o.length}\n0000000000 65535 f \n${posti.slice(1).map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}`;
  return Buffer.from(`${out}trailer\n<< /Size ${o.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`, 'latin1');
}

export const davanti = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const t = tm.tabs.find((x) => x.id === tm.activeId);
  return { id: t.id, url: t.url, quante: tm.tabs.length };
});

export async function lettoreDi(app, nome) {
  let p = null;
  await expect.poll(async () => {
    const t = await davanti(app);
    if (!t.url.includes(nome)) return false;
    return Boolean(p = await paginaDellaScheda(app, t.id, (x) => x.url().startsWith('filo://pdf/')));
  }, { timeout: 15_000, message: `${nome} non si è aperto nel lettore` }).toBe(true);
  await expect(p.locator('.page canvas').first()).toBeAttached({ timeout: 15_000 });
  return p;
}

export async function apri(app, pagine, nome = 'prova.pdf') {
  const file = join(cartellaTemporanea('verifica-3490-'), nome);
  writeFileSync(file, pdf(pagine));
  await app.evaluate((_e, u) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'NAVIGA', url: u }, { confirmed: true, parole: `apri ${u}` }), file);
  return lettoreDi(app, nome);
}

// Pagina del sito, visore, riquadro del visore e foglio: quattro. Poi il tempo che il foglio si disegni, che da qui non si vede.
export async function visoreNelRiquadro(pagina) {
  await expect.poll(() => pagina.frames().length, { timeout: 15_000 }).toBeGreaterThan(3);
  await pagina.waitForTimeout(1_500);
}

// Le voci dei menu del tasto destro aperti adesso, sia quello di Filo sia la finestrella di riserva.
export const vociAperte = async (app) => (await Promise.all(app.windows().filter((w) => /^(data:|filo:\/\/menu)/.test(w.url()))
  .map((w) => w.evaluate(() => [...document.querySelectorAll('button')].map((b) => b.textContent.trim() || b.getAttribute('aria-label') || '')).catch(() => [])))).flat();

export const appunti =(app) => app.evaluate(({ clipboard }) => clipboard.readText());

export async function vaiPagina(p, n) {
  await p.locator('#numero').click();
  await p.locator('#numeroScritto').fill(String(n));
  await p.keyboard.press('Enter');
  await expect(p.locator('#numero')).toHaveText(new RegExp(`^${n} `));
}
