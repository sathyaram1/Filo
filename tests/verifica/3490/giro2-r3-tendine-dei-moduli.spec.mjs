import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { lettoreDi } from './aiuti.mjs';

function modulo() {
  const corpo = 'BT /F1 12 Tf 60 706 Td (Taglia) Tj ET';
  const o = [null,
    '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [6 0 R] /DA (/F1 11 Tf 0 g) /DR << /Font << /F1 3 0 R >> >> >> >>',
    '<< /Type /Pages /Kids [4 0 R] /Count 1 >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 5 0 R /Resources << /Font << /F1 3 0 R >> >> /Annots [6 0 R] >>',
    `<< /Length ${corpo.length} >>\nstream\n${corpo}\nendstream`,
    '<< /Type /Annot /Subtype /Widget /FT /Ch /Ff 131072 /T (taglia) /Opt [(S) (M) (L)] /V (M) /DA (/F1 11 Tf 0 g) /Rect [180 700 260 718] /F 4 /P 4 0 R >>'];
  let out = '%PDF-1.4\n';
  const posti = [];
  for (let k = 1; k < o.length; k++) { posti[k] = out.length; out += `${k} 0 obj\n${o[k]}\nendobj\n`; }
  const xref = out.length;
  out += `xref\n0 ${o.length}\n0000000000 65535 f \n${posti.slice(1).map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}`;
  return Buffer.from(`${out}trailer\n<< /Size ${o.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`, 'latin1');
}

test('r3 — la tendina di un modulo sta nel suo campo ed è chiara come il foglio, anche col tema scuro', async ({ app }) => {
  await home(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ theme: 'dark' }));
  const file = join(cartellaTemporanea('verifica-3490-'), 'modulo.pdf');
  writeFileSync(file, modulo());
  await app.evaluate((_e, u) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'NAVIGA', url: u }, { confirmed: true, parole: `apri ${u}` }), file);
  const p = await lettoreDi(app, 'modulo.pdf');
  await expect(p.locator('.annotationLayer select')).toBeAttached();
  await p.waitForTimeout(600);
  // Ciò che si vede nel campo: la tendina del PDF, o quella che Filo ci mette sopra.
  const vista = await p.evaluate(() => {
    const campo = document.querySelector('.annotationLayer select').closest('section');
    const c = campo.getBoundingClientRect();
    const chi = [...campo.querySelectorAll('select, button')].find((e) => { const r = e.getBoundingClientRect(); return r.width > 5 && r.height > 5 && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).opacity !== '0'; });
    const [r, g, b, a = 1] = getComputedStyle(chi).backgroundColor.match(/[\d.]+/g).map(Number);
    return { campo: c.height, vista: chi.getBoundingClientRect().height, luce: a < 0.1 ? 255 : (r + g + b) / 3 };
  });
  expect(vista.vista, 'alta quanto il campo').toBeLessThanOrEqual(vista.campo + 2);
  expect(vista.luce, 'chiara come gli altri campi').toBeGreaterThan(150);
});
