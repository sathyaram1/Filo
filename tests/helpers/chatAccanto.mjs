// La chat della home accanto alla pagina (#2259), per le prove: dove sta e se è aperta. Spiegazione e Aiuto su un sito
// e sulle pagine di Filo (tranne home ed Editor) sono lei. Regole: patterns/spiegazione-e-aiuto-sono-la-chat-della-home-accanto-alla-pagina.md

import { expect } from '../fixtures/electron.mjs';

/** La pagina della chat accanto, pronta con la sua casella. */
export async function chatAccanto(app, { timeout = 15_000 } = {}) {
  let page = null;
  await expect.poll(() => {
    page = app.windows().find((p) => p.url().includes('accanto=1')) || null;
    return !!page;
  }, { timeout, message: 'la chat accanto alla pagina non si è aperta' }).toBe(true);
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#input')).toBeVisible({ timeout: 8000 });
  return page;
}

/** La spiegazione di una selezione è partita nella chat accanto, e porta `testo`. */
export async function spiegazioneAccanto(app, testo) {
  const chat = await chatAccanto(app);
  const ultima = chat.locator('.dash-bubble-user').last();
  await expect(ultima.locator('.dash-rif-anteprima')).toContainText(testo, { timeout: 10_000 });
  await expect(ultima).toContainText('Spiegami questo testo');
  expect(await accantoAperta(app), 'la chat accanto è a vista').toBe(true);
}

/** La X della chat accanto, se è aperta: la chat resta una per finestra, e chi la riapre la trova chiusa. */
export async function chiudiAccanto(app) {
  if (!await accantoAperta(app)) return;
  await (await chatAccanto(app)).locator('.dash-accanto-chiudi').click();
  await expect.poll(() => accantoAperta(app), { timeout: 5000, message: 'la X non ha chiuso la chat accanto' }).toBe(false);
}

/** Se la chat accanto della prima finestra è aperta e a vista. */
export const accantoAperta = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const c = w && w._filoTabs.chatAccanto;
  const v = c && c.vista && !c.vista.webContents.isDestroyed() ? c.vista : null;
  return !!(c && c.aperta && v && v.getVisible());
});
