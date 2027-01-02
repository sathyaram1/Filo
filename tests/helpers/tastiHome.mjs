// I tasti della home (#2372) per gli spec: la ricerca nel filo si apre dal suo tasto, Impostazioni e Profilo sono tasti
// della griglia delle app (#2781). Una strada sola, così uno spec non riscrive i selettori a mano.
import { expect } from '@playwright/test';

// La home intera: finché l'accoglienza non si chiude la home del primo incontro tiene solo la sinistra (#1661), e i
// tasti stanno in «altro». Va chiamata prima di aprire la home.
export async function homeIntera(app) {
  await app.evaluate(async () => { await chrome.storage.local.set({ filo_onboarding: { done: true } }); });
}

// La home di chi l'aveva già sistemata prima della griglia unica (#4310): un'icona per posto, e le carte sotto la griglia.
// Una disposizione che lo spec ha già cambiato resta (riavvii compresi). → true se l'ha scritta: la home va ricaricata.
export async function grigliaDiPrima(app) {
  return app.evaluate(async () => {
    const C = globalThis.SN_CARTE_HOME;
    const chiave = globalThis.SN_CONST.STORAGE_KEYS.FILO_CARTE_HOME;
    const ora = (await chrome.storage.local.get(chiave))[chiave];
    if (ora && !ora.partenza) return false;
    // File è arrivata dopo (#4486): qui sta nel «+», e i posti sono quelli di allora.
    const p = C.predefinitaDiPrima();
    const griglia = p.griglia.filter((id) => id !== 'file').concat(null).slice(0, C.CELLE);
    await chrome.storage.local.set({ [chiave]: { ...p, griglia, riposti: [...p.riposti, 'file'], versione: C.VERSIONE } });
    return true;
  });
}

// La stessa, su una home già aperta: torna quando è ridisegnata.
export async function conLeCarteSotto(app, page) {
  if (await grigliaDiPrima(app)) await page.reload();
  await expect(page.locator('#tieni .dash-carta').first()).toBeVisible({ timeout: 15_000 });
  return page;
}

export const TASTO = (id) => `:is(#altro, #altroFuori) .dash-altro-app[data-tasto="1"][data-id="${id}"]`;

// Il campo della ricerca, aperta col clic sul suo tasto come farebbe l'utente; se il tasto non è in vista (nel «+», o la
// home del primo incontro) la si apre come la apre «cerca nel filo» dalla chat.
export async function campoRicerca(page) {
  const campo = page.locator('#cercaInput');
  if (await campo.isVisible().catch(() => false)) return campo;
  const tasto = page.locator(`.dash-altro-griglia.vista .dash-altro-app[data-id="cerca"]`);
  if (await tasto.isVisible().catch(() => false)) await tasto.click();
  else await page.evaluate(() => window.SN_DASH_CERCA.apri());
  await expect(campo).toBeVisible({ timeout: 10_000 });
  return campo;
}

// Il tasto di un comando della shell (impostazioni, profilo): se sta nel «+» il «+» si apre prima.
export async function tastoHome(page, id) {
  const b = page.locator(TASTO(id)).first();
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  if (!(await b.isVisible().catch(() => false))) {
    await page.locator('#altroPiu').click();
    await expect(b).toBeVisible();
  }
  return b;
}
