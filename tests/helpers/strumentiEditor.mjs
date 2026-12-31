// Gli strumenti dell'Editor nel pannello di destra e la sua chat, l'Aiuto (#1433), mossi coi gesti dell'utente.
// Le prove li aprono, li aggiungono e li regolano da qui; dal main si semina solo quello che c'era prima della prova.

import { expect } from '@playwright/test';
import { menuDi } from './menuContestuale.mjs';

export const EDITOR = 'filo://editor/editor.html';

export const strumento = (page, id) => page.locator(`.pd-elemento[data-elemento="${id}"]`);
export const pannelloAperto = (page) => page.evaluate(() => document.documentElement.classList.contains('pd-aperto'));

// Aperto col tasto resta aperto finché non si clicca fuori: aperto col clic si chiude al primo passaggio del puntatore
// sul foglio, anche quello di un riquadro che si chiude sotto il cursore fermo.
export async function apriPannello(page) {
  await page.waitForSelector('.pd-pannello', { state: 'attached' });
  if (!(await pannelloAperto(page))) await page.keyboard.press('Control+Backslash');
  await expect.poll(() => pannelloAperto(page)).toBe(true);
}

// Gli strumenti come li conserva il main, scritti prima di aprire (o ricaricare) l'Editor. In fondo c'è sempre
// l'ingranaggio, che non sta fra quelli di partenza: vederlo vuol dire che la pagina ha letto questi.
export async function seminaStrumenti(app, elementi, config = {}) {
  const lista = [...elementi.filter((id) => id !== 'settings'), 'settings'];
  await app.evaluate((_e, v) => globalThis.SN_STORAGE.setRaw('sn_pannelli_app', v), { editor: { elementi: lista, config, migrato: true } });
}
export async function aspettaStrumenti(page) {
  await page.waitForSelector('#doc');
  await page.waitForSelector('.pd-elemento[data-elemento="settings"]', { state: 'attached' });
}

// Un documento che dice «ciao mondo», con nel pannello gli strumenti scelti e le loro regolazioni. La pagina si
// ricarica: gli addInitScript messi prima (tastiera, sistema finti) valgono da qui.
export async function apriDocConStrumenti(app, page, elementi, config = {}) {
  await seminaStrumenti(app, elementi, config);
  await page.evaluate(() => {
    const now = new Date().toISOString();
    const raw = {
      id: 'file-tasti', meta: { title: 'Tasti', created: now, modified: now, version: 1 },
      content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'ciao mondo' }] }] },
      comments: [],
    };
    localStorage.setItem('filo.editor.collection', JSON.stringify({ version: 2, activeId: raw.id, files: [raw] }));
  });
  await page.reload();
  await aspettaStrumenti(page);
  await expect(page.locator('#doc')).toBeVisible();
}

export const strumentiSalvati = (app) => app.evaluate(async () => {
  const v = await globalThis.SN_STORAGE.getRaw('sn_pannelli_app', null);
  return (v && v.editor) || null;
});

// Le tastiere e i sistemi finti: valgono dal prossimo caricamento della pagina (apriDocConStrumenti).
const lettere = Object.fromEntries([...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((c) => [`Key${c}`, c.toLowerCase()]));
const cifre = Object.fromEntries([...'1234567890'].map((d) => [`Digit${d}`, d]));
export const US = { ...lettere, ...cifre, Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\',
  Semicolon: ';', Quote: '\'', Backquote: '`', Comma: ',', Period: '.', Slash: '/', IntlBackslash: '<' };
export const IT = { ...lettere, ...cifre, Minus: '\'', Equal: 'ì', BracketLeft: 'è', BracketRight: '+', Backslash: 'ù',
  Semicolon: 'ò', Quote: 'à', Backquote: '\\', Comma: ',', Period: '.', Slash: '-', IntlBackslash: '<' };
export const FR = { ...lettere, KeyQ: 'a', KeyA: 'q', KeyW: 'z', KeyZ: 'w', KeyM: ',', Semicolon: 'm',
  Digit1: '&', Digit2: 'é', Digit3: '"', Digit4: '\'', Digit5: '(', Digit6: '-', Digit7: 'è', Digit8: '_', Digit9: 'ç', Digit0: 'à',
  Minus: ')', Equal: '=', BracketLeft: '^', BracketRight: '$', Backslash: '*', Quote: 'ù', Backquote: '²',
  Comma: ';', Period: ':', Slash: '!', IntlBackslash: '<' };

export async function tastiera(page, layout) {
  await page.addInitScript((voci) => {
    const mappa = new Map(voci);
    Object.defineProperty(navigator.keyboard, 'getLayoutMap', { configurable: true, value: async () => mappa });
  }, Object.entries(layout));
}

// L'Editor chiede il sistema a SN_TASTI.piattaforma() e lo passa alle regole: basta cambiare quella.
export async function sistema(page, plat) {
  await page.addInitScript((p) => {
    let tasti;
    Object.defineProperty(window, 'SN_TASTI', {
      configurable: true,
      get: () => tasti,
      set: (v) => { tasti = v; if (v) { v.piattaforma = () => p; v.suMac = () => p === 'darwin'; } },
    });
  }, plat);
}

// Un tasto come lo manda quella tastiera: key e code scelti, modificatori Alt=1, Ctrl=2, Meta=4, Shift=8. Con `text`
// (solo senza Ctrl né Cmd) lo scrive anche, come un tasto vero.
export async function premi(page, { key, code, modifiers, text }) {
  const s = await page.context().newCDPSession(page);
  try {
    await s.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key, code, modifiers, ...(text ? { text } : {}) });
    await s.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, modifiers });
  } finally { await s.detach().catch(() => {}); }
}

// Dal «+»: la voce del catalogo cliccata va in fondo al pannello; il secondo clic sul «+» chiude il catalogo.
export async function aggiungiStrumento(page, id) {
  await apriPannello(page);
  await page.click('.pd-piu');
  await page.click(`.pd-catalogo .pd-voce[data-elemento="${id}"]`);
  await expect(strumento(page, id)).toHaveCount(1);
  await page.click('.pd-piu');
  await expect(page.locator('.pd-catalogo')).toBeHidden();
}

// Dove si fa il tasto destro su uno strumento: sui campi di testo resta il menu del testo.
const BERSAGLIO = { 'search-replace': '[data-sr="all"]', font: '.ed-font-button' };

// Le regolazioni di uno strumento: dall'ingranaggio, che li elenca tutti, o dal tasto destro sullo strumento nel
// pannello. Senza `via`, l'ingranaggio se c'è.
export async function apriImpostazioni(page, id, { via } = {}) {
  await apriPannello(page);
  if (!via) via = (await strumento(page, 'settings').count()) ? 'ingranaggio' : 'menu';
  if (via === 'menu') {
    await strumento(page, id).locator(BERSAGLIO[id] || '.pd-contenuto').first().click({ button: 'right' });
    await menuDi(page).scegli('Impostazioni di');
  } else {
    await strumento(page, 'settings').locator('.ed-strumenti-btn').click();
    await page.locator(`#overlay [data-strumento="${id}"]`).click();
  }
  await expect(page.locator('#cfgSave')).toBeVisible();
}

// L'assistente della scheda davanti: nell'Editor è la chat del documento (l'icona della barra), altrove la guida sulla
// pagina che la chat della home apre (#2259: l'icona lì apre la chat stessa).
export async function apriAiuto(app, page) {
  await page.waitForFunction(() => document.documentElement.dataset.filoContentScripts === '1' && typeof window.SN_SIDEBAR?.open === 'function');
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    globalThis.__filoShortcuts.dispatch('guida-sulla-pagina', w, 'chat');
  });
  await expect(page.locator('.sn-sidebar-input textarea')).toBeVisible();
}
export async function chiediAllAiuto(page, domanda) {
  await page.fill('.sn-sidebar-input textarea', domanda);
  await page.press('.sn-sidebar-input textarea', 'Enter');
}
