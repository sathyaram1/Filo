// #2711 giro 1 — aiuti comuni alle prove del giro: la home nuova, la griglia delle app, il menu e la mossa della chat.

import { menuDi } from '../../helpers/menuContestuale.mjs';

export async function nuovaHome(app, shell) {
  const prima = new Set(app.windows());
  await shell.evaluate(() => window.filoShell.tabs.open('filo://newtab/'));
  const scadenza = Date.now() + 10_000;
  while (Date.now() < scadenza) {
    const w = app.windows().find((x) => !prima.has(x) && x.url().startsWith('filo://newtab'));
    if (w) { await w.waitForLoadState('domcontentloaded'); return w; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('la home non si è aperta');
}

export const griglia = (page) => page.locator('#altro .dash-altro-griglia.vista');
export const collegamenti = (page) => griglia(page).locator('.dash-altro-app[data-collegamento]');

// «Aggiungi sito…» dal tasto destro su `dove`, poi l'indirizzo scritto nel campo.
export async function aggiungiSito(page, dove, indirizzo) {
  await dove.click({ button: 'right' });
  await menuDi(page).scegli('Aggiungi sito');
  const campo = page.locator('.dash-collegamento-campo input');
  await campo.fill(indirizzo);
  await campo.press('Enter');
}

// L'azione BARRA_SITI della chat, dallo stesso punto in cui la esegue Filo.
export const chat = (app, azione) => app.evaluate(async (_, a) => {
  const rq = process.mainModule.require;
  const A = rq(rq('node:path').join(process.cwd(), 'src/main/services/azioni/impostazioni.js'));
  return A.BARRA_SITI({ type: 'BARRA_SITI', ...a }, { sender: null });
}, azione);
