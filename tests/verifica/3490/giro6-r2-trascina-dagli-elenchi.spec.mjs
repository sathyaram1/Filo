// Giro 6, rilievo 2: dagli elenchi della colonna del lettore PDF il trascinamento non parte.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { pdf } from '../../helpers/documentiFinti.mjs';
import { disponibili, finestraASchermo, sulloSchermo, trascina } from '../../helpers/gestiVeri.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { paginaDellaScheda } from '../../helpers/schede.mjs';

async function dispensaAperta(app) {
  await home(app);
  const file = join(cartellaTemporanea('giro6-'), 'dispensa.pdf');
  writeFileSync(file, pdf(Array.from({ length: 12 }, (_, i) => [`Capitolo ${i + 1} della dispensa`, 'La buona fede del terzo'])));
  await app.evaluate((_e, u) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'NAVIGA', url: u }, { confirmed: true, parole: `apri ${u}` }), file);
  let p = null;
  await expect.poll(async () => {
    const t = await app.evaluate(({ BrowserWindow }) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      const x = tm.tabs.find((y) => y.id === tm.activeId);
      return { id: x.id, url: x.url };
    });
    if (!t.url.includes('dispensa.pdf')) return false;
    return Boolean(p = await paginaDellaScheda(app, t.id, (x) => x.url().startsWith('filo://pdf/')));
  }, { timeout: 15_000 }).toBe(true);
  await expect(p.locator('.page canvas').first()).toBeVisible({ timeout: 15_000 });
  await finestraASchermo(app);
  return p;
}

async function trascinaInCasella(app, p, sel) {
  await expect(p.locator(sel).first()).toBeVisible();
  await p.waitForTimeout(800);
  trascina(await sulloSchermo(app, p, p, sel), await sulloSchermo(app, p, p, '#domanda'));
}

test('r2 una riga trovata con Cerca si trascina nella casella', async ({ app }) => {
  test.skip(!disponibili(), 'servono i gesti veri del sistema');
  const p = await dispensaAperta(app);
  await p.keyboard.press('Control+f');
  await p.keyboard.type('buona fede');
  await expect(p.locator('.pdf-voce.pdf-trovato, .pdf-risultati .pdf-voce, .pdf-lista .pdf-voce').first()).toBeVisible({ timeout: 5000 });
  await trascinaInCasella(app, p, '.pdf-lista .pdf-voce:visible >> nth=2');
  await expect(p.locator('#domanda')).toHaveValue(/dispensa\.pdf, p\. 3/, { timeout: 3000 });
});

test('r2 una miniatura si trascina nella casella', async ({ app }) => {
  test.skip(!disponibili(), 'servono i gesti veri del sistema');
  const p = await dispensaAperta(app);
  await p.evaluate(() => document.querySelector('.pd-striscia').click());
  await p.locator('.pd-piu').click();
  await p.locator('.pd-voce[data-elemento=miniature]').click();
  await trascinaInCasella(app, p, '.pdf-miniatura[data-p="3"]');
  await expect(p.locator('#domanda')).toHaveValue(/dispensa\.pdf, p\. 3/, { timeout: 3000 });
});
