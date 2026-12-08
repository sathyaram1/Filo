// Verifica #1816 giro 2, rilievo 3 (era il quinto del giro 1, ancora aperto): il tasto destro e il controllo prima del
// clic leggono la destinazione di un rinvio con regole diverse, e su href.li il menu tace dove il clic avvisa.
import { test, expect } from '../../fixtures/electron.mjs';

test('r3 un rinvio che il controllo prima del clic sa leggere avvisa anche dal tasto destro', async ({ app }) => {
  const r = await app.evaluate(() => {
    const SB = globalThis.SN_SAFEBROWSE;
    const link = 'https://href.li/?https://paypal.support/';
    const t = SB.tipoLink(link);
    return {
      destinazione: t && t.destinazione,
      clic: t && t.destinazione ? SB.checkSync(t.destinazione, {}).level : null,
      menu: globalThis.SN_LINK_SOSPETTO.analizza(link),
    };
  });
  expect(r.clic, 'il controllo prima del clic non legge più href.li').toBe('sospetto');
  expect(r.menu.length, `il menu tace su ${r.destinazione}`).toBeGreaterThan(0);
});
