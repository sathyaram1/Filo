// #2557, secondo riallineamento: con Sicurezza aperta, la cronologia accesa o spenta altrove (qui come lo fa la chat)
// deve portarsi dietro il menu «Cosa ci finisce» e la frase, non solo la casella.

import { test, expect } from '../../fixtures/electron.mjs';

const metti = (app, v) => app.evaluate(async (_e, tieni) => {
  await globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.UPDATE_SETTINGS, settings: { security: { cronologiaAppunti: tieni } } }, { url: 'filo://newtab/' });
}, v);

for (const [da, a] of [[false, true], [true, false]]) {
  test(`r1 cronologia ${a ? 'riaccesa' : 'spenta'} da un'altra parte: menu e frase della pagina aperta la seguono`, async ({ app, openTab }) => {
    await metti(app, da);
    const sec = await openTab('filo://security/');
    const casella = sec.locator('#sec-clip-tieni');
    const riga = sec.locator('#sec-clip-scelta-riga');
    await expect(casella).toBeChecked({ checked: da });
    await expect(riga).toBeVisible({ visible: da });
    await metti(app, a);
    await expect(casella).toBeChecked({ checked: a });
    await sec.locator('#sec-clipboard').screenshot({ path: `tests/.shots/2557-g7-r1-${a}.png` });
    await expect.soft(riga).toBeVisible({ visible: a });
    await expect.soft(sec.locator('#sec-clip-empty')).toContainText(a ? 'nessun testo o immagine' : 'La cronologia è spenta');
  });
}
