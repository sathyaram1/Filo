// Ciò che serve alle prove del giro 9 di #3490: PDF fatti al volo, e il lettore aperto.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { paginaDellaScheda } from '../../helpers/schede.mjs';

const scritta = (t) => `(${t.replace(/[\\()]/g, '\\$&')})`;

// `pagine`: { w, h, testi: [[x, y, corpo, testo]], nota: { posto: [x0, y0, x1, y1], testo } }, la nota è un commento di altri.
export function pdf(pagine) {
  const o = [null, '<< /Type /Catalog /Pages 2 0 R >>', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'];
  const id = (i) => 4 + i * 2;
  o[2] = `<< /Type /Pages /Kids [${pagine.map((_, i) => `${id(i)} 0 R`).join(' ')}] /Count ${pagine.length} >>`;
  pagine.forEach(({ w = 595, h = 842, testi = [], nota = null, link = [] }, i) => {
    const corpo = testi.map(([x, y, s, t]) => `BT 0 g /F1 ${s} Tf ${x} ${y} Td ${scritta(t)} Tj ET`).join(' ');
    const note = nota ? [`<< /Type /Annot /Subtype /Text /Rect [${nota.posto.join(' ')}] /Contents ${scritta(nota.testo)} /T (Giulia) /C [1 1 0] /F 4 /P ${id(i)} 0 R >>`] : [];
    for (const [a, b, c, d, p] of link) note.push(`<< /Type /Annot /Subtype /Link /Rect [${a} ${b} ${c} ${d}] /Border [0 0 0] /Dest [${id(p - 1)} 0 R /XYZ 0 800 0] >>`);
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

export async function vaiPagina(p, n) {
  await p.locator('#numero').click();
  await p.locator('#numeroScritto').fill(String(n));
  await p.keyboard.press('Enter');
  await expect(p.locator('#numero')).toHaveText(new RegExp(`^${n} `));
}
