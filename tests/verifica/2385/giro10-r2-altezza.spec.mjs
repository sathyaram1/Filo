// Verifica #2385 giro 10, rilievo 2: la pagina è alta quanto il contenuto anche scritta nei modi comuni: senza la riga del
// doctype, o col corpo alto quanto la finestra (min-height: 100vh, height: 100%). Il contenuto è sempre lo stesso.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

const pagina = (id, html, titolo = 'Prova') => ({ id, name: 'home', arguments: JSON.stringify({ azione: 'pagina', html, titolo }) });
const DENTRO = '<h3>Convertitore</h3><p>Metri in piedi</p><input value="12"> <button>Converti</button>';
const FORME = {
  'col doctype e senza altezze': `<!doctype html><html><body>${DENTRO}</body></html>`,
  'senza doctype': `<html><body>${DENTRO}</body></html>`,
  'min-height 100vh e un margine interno': `<!doctype html><html><head><style>body{margin:0;min-height:100vh;padding:20px}</style></head><body>${DENTRO}</body></html>`,
  'min-height 100vh': `<!doctype html><html><head><style>body{min-height:100vh}</style></head><body>${DENTRO}</body></html>`,
  'height 100% e contenuto al centro': `<!doctype html><html><head><style>html,body{height:100%}body{display:flex;align-items:center;justify-content:center}</style></head><body><div>${DENTRO}</div></body></html>`,
};

for (const [nome, html] of Object.entries(FORME)) {
  test(`r2 un convertitore di quattro righe non occupa tutta la colonna: ${nome}`, async ({ app }) => {
    const page = await home(app);
    try {
      await modelloFinto(app, [{ text: '', toolCalls: [pagina('p1', html)] }, { text: 'Ecco.' }]);
      await chiedi(page, 'un convertitore');
      const posto = page.locator('.dash-pagina').first();
      await expect(posto).toBeVisible({ timeout: 15_000 });
      await page.waitForTimeout(3000);
      // Il contenuto è alto un centinaio di pixel: con margini e un'altezza di partenza generosa sta sotto i 260.
      expect((await posto.boundingBox()).height, 'la pagina è cresciuta da sola fino a riempire la colonna').toBeLessThan(260);
    } finally {
      await ripristina(app);
    }
  });
}
