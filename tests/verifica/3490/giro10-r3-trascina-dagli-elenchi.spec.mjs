import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { disponibili, finestraASchermo, sulloSchermo, trascina } from '../../helpers/gestiVeri.mjs';
import { apri } from './aiuti.mjs';

async function dispensa(app) {
  await home(app);
  const p = await apri(app, Array.from({ length: 12 }, (_, i) => ({ testi: [[72, 700, 14, `Capitolo ${i + 1}`], [72, 660, 12, 'La buona fede del terzo']] })), 'dispensa.pdf');
  await finestraASchermo(app);
  return p;
}

async function inCasella(app, p, sel) {
  await expect(p.locator(sel).first()).toBeVisible();
  await p.waitForTimeout(800);
  trascina(await sulloSchermo(app, p, p, sel), await sulloSchermo(app, p, p, '#domanda'));
  await expect(p.locator('#domanda')).toHaveValue(/dispensa\.pdf, p\. 3/, { timeout: 3000 });
}

test('r3 — una riga trovata con Cerca si trascina nella casella', async ({ app }) => {
  test.skip(!disponibili(), 'servono i gesti veri del sistema');
  const p = await dispensa(app);
  await p.keyboard.press('Control+f');
  await p.keyboard.type('buona fede');
  await inCasella(app, p, '.pdf-risultato >> nth=2');
});

test('r3 — una miniatura si trascina nella casella', async ({ app }) => {
  test.skip(!disponibili(), 'servono i gesti veri del sistema');
  const p = await dispensa(app);
  await p.evaluate(() => document.querySelector('.pd-striscia').click());
  await p.locator('.pd-piu').click();
  await p.locator('.pd-voce[data-elemento=miniature]').click();
  await inCasella(app, p, '.pdf-miniatura[data-p="3"]');
});
