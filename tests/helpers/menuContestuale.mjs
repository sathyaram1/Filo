// Dove sta il menu del tasto destro, per le prove: l'unico punto che lo sa (#1052). Gli spec lo trovano da qui, mai
// con un selettore sulla pagina, perché il menu uscirà dalla pagina del sito in uno strato di Filo sopra la scheda.
// Sentinella: tests/unit/menuSoloDallAiuto.test.mjs (il marcatore per lo script del sito che cerca il menu sta lì).

import { createRequire } from 'node:module';

const { MONDO: MONDO_CONTENT_SCRIPT } = createRequire(import.meta.url)('../../src/preload/mondo-esente.js');

function paginaDi(scheda) {
  if (typeof scheda.context === 'function') return scheda;
  if (typeof scheda.page === 'function') return scheda.page();
  if (typeof scheda.owner === 'function') return scheda.owner().page();
  return null;
}

// Con lo strato acceso (di serie, #1055) il menu sta nella vista filo://menu/ sopra la scheda, qualunque riquadro
// l'abbia aperto, anche sulle pagine di Filo (#1055.1); spento (`test.use({ stratoDelMenu: false })`), nel documento
// della scheda (o del riquadro, se è un Frame). Con più finestre c'è uno strato per finestra: qui il primo, e
// `stratoConMenu` trova quello col menu aperto.
const STRATO = 'filo://menu/';
// Le viste di Filo che non sono schede (la shell e le sue viste, lo strato dei riquadri con l'Aiuto sopra un sito): il
// main non apre loro lo strato del menu, e il menu resta nel loro documento.
const NON_SCHEDE = /^filo:\/\/(shell|riquadri|src)\//;
export function superficieDelMenu(scheda) {
  const pagina = paginaDi(scheda);
  if (pagina && pagina.url().startsWith(STRATO)) return pagina;
  if (pagina && NON_SCHEDE.test(pagina.url())) return scheda;
  const strato = pagina && pagina.context().pages().find((p) => p.url().startsWith(STRATO));
  return strato || scheda;
}

/**
 * Porta davanti la scheda di `pagina`: lo strato sta sopra la scheda davanti, e un tasto destro dato a una di dietro
 * (che l'utente non può dare) apre il menu nel suo documento come riserva.
 */
export function davanti(app, pagina) {
  return app.evaluate(({ BrowserWindow }, u) => {
    for (const w of BrowserWindow.getAllWindows()) {
      const t = w._filoTabs?.tabs.find((x) => x.view.webContents.getURL() === u);
      if (t) { w._filoTabs.activate(t.id); return; }
    }
  }, pagina.url());
}

/** Lo strato che ha un menu aperto, fra quelli di tutte le finestre: si passa a `menuDi` al posto della scheda. */
export async function stratoConMenu(scheda, { timeout = 5000 } = {}) {
  const fine = Date.now() + timeout;
  for (;;) {
    for (const p of paginaDi(scheda).context().pages().filter((x) => x.url().startsWith(STRATO))) {
      if (await p.locator('.sn-menu').count().catch(() => 0)) return p;
    }
    if (Date.now() > fine) throw new Error('nessuno strato ha un menu aperto');
    await new Promise((ok) => setTimeout(ok, 100));
  }
}

/**
 * Il menu del tasto destro di una scheda (Page, Frame o FrameLocator), dovunque sia disegnato.
 * `locator(sel)` cerca nella superficie del menu con i selettori di oggi (`.sn-menu-item`…); `valuta(fn, arg)` esegue
 * nel documento dove il menu è disegnato (non su un FrameLocator). La cronologia degli appunti sta in un'ombra chiusa:
 * si legge con `statoCronologia`.
 */
export function menuDi(scheda) {
  const superficie = superficieDelMenu(scheda);
  const locator = (sel, opzioni) => superficie.locator(sel, opzioni);
  const voce = (testo) => locator('.sn-menu-item, .sn-menu-griglia .sn-menu-row-btn:not(.sn-menu-row-overflow)', { hasText: testo });
  const piu = locator('.sn-menu-griglia .sn-menu-row-overflow');
  // Il gesto dell'utente: un'azione rara sta dietro il «+», e prima di cliccarla si apre il «+» (#2555).
  // Un nome che non è un'icona è una variante: sta nel menu di un'icona dello stesso verbo, e la si cerca lì.
  // Il menu di un'icona si chiude con la freccia a sinistra (Esc chiuderebbe tutto): sennò copre le icone accanto.
  async function chiudiSub() {
    const prima = locator('.sn-menu-sub .sn-menu-item').first();
    if (!(await prima.isVisible().catch(() => false))) return;
    await prima.press('ArrowLeft');
    await locator('.sn-menu-sub').first().waitFor({ state: 'detached', timeout: 2000 }).catch(() => {});
  }
  // Apre uno dopo l'altro i menu delle icone che hanno varianti, finché uno ha `testo`: la voce, col suo menu aperto.
  async function fraLeVarianti(testo) {
    const conVarianti = locator('.sn-menu:not(.sn-menu-sub) .sn-menu-griglia [data-sn-varianti="1"]:not([data-sn-verbo="paste"])');
    for (let i = 0, n = await conVarianti.count(); i < n; i++) {
      await scegli(conVarianti.nth(i), { button: 'right' });
      await locator('.sn-menu-sub').first().waitFor({ state: 'visible', timeout: 2000 }).catch(() => {});
      const sub = locator('.sn-menu-sub .sn-menu-item', { hasText: testo }).first();
      if (await sub.isVisible().catch(() => false)) return sub;
      await chiudiSub();
    }
    return null;
  }
  async function scegli(icona, opzioni) {
    if (typeof icona === 'string') {
      await locator('.sn-menu:not(.sn-menu-sub) .sn-menu-griglia').first().waitFor({ state: 'attached', timeout: 5000 }).catch(() => {});
      if (!(await voce(icona).count())) {
        const sub = await fraLeVarianti(icona);
        if (sub) return sub.click(opzioni);
      }
    }
    const v = typeof icona === 'string' ? voce(icona).first() : icona;
    await v.waitFor({ state: 'attached' });
    if (!(await v.isVisible()) && await v.evaluate((b) => !!b.closest('.sn-menu-altro'))) {
      await piu.click();
      // Una voce appena scoperta conta un clic solo dopo mezzo secondo (RITARDO_MS in src/content/vistoDavvero.js).
      await new Promise((ok) => setTimeout(ok, 600));
    }
    await v.click(opzioni);
  }
  // Una variante sta nel menu della sua icona, che si apre col tasto destro sull'icona.
  async function variante(icona, testo) {
    await scegli(icona, { button: 'right' });
    await locator('.sn-menu-sub .sn-menu-item', { hasText: testo }).first().click();
  }
  return {
    superficie,
    locator,
    valuta: (fn, arg) => superficie.evaluate(fn, arg),
    /** Il mouse sopra il menu (la rotella su un'icona o sul menu): quello dello strato, se il menu sta lì. */
    mouse: (superficie.mouse || paginaDi(scheda)?.mouse || null),
    /**
     * La tastiera del menu aperto (frecce, Invio, tasto singolo, Maiusc+F10 su un'icona). Nello strato è la sua: dal vero
     * il main gli passa i tasti dati alla scheda, ma i tasti del protocollo di debug non passano dal main. Anche Esc: dato
     * alla scheda arriva prima ai suoi ascoltatori, che dal vero non lo vedrebbero.
     */
    tastiera: (superficie.keyboard || paginaDi(scheda)?.keyboard || null),
    /** Ogni pannello del menu aperto, principale e sottomenu. */
    pannelli: locator('.sn-menu'),
    principale: locator('.sn-menu:not(.sn-menu-sub)'),
    /** La prima voce del pannello principale: la prima icona della griglia, che sta sempre in cima (#1434, #2555). */
    primaVoce: locator('.sn-menu:not(.sn-menu-sub) .sn-menu-griglia .sn-menu-row-btn:visible').first(),
    /** La prima proposta del correttore: il primo testo del menu, subito sotto la griglia delle icone (#2555). */
    primaCorrezione: locator('.sn-menu:not(.sn-menu-sub) > .sn-menu-griglia + .sn-menu-correction'),
    /** Le voci: le icone della griglia (il nome sta nell'icona, nascosto alla vista) e le voci scritte dei sottomenu. */
    voci: locator('.sn-menu-item, .sn-menu-griglia .sn-menu-row-btn:not(.sn-menu-row-overflow)'),
    voce,
    /** Clic su una voce per il suo nome, aprendo prima il «+» se sta fra le rare. */
    scegli,
    /** Tasto destro sull'icona (nome o locator) e clic sulla variante col testo dato. */
    variante,
    /** Le voci scritte dalla pagina come le elencava il menu a testo: ogni icona seguita dalle sue varianti. */
    vociScritte: async () => {
      const icone = locator('.sn-menu:not(.sn-menu-sub) .sn-menu-griglia .sn-menu-row-btn:not(.sn-menu-row-overflow):not([data-sn-icon-id])');
      const out = [];
      for (let i = 0, n = await icone.count(); i < n; i++) {
        const b = icone.nth(i);
        out.push(await b.getAttribute('aria-label'));
        if ((await b.getAttribute('data-sn-varianti')) !== '1') continue;
        await scegli(b, { button: 'right' });
        await locator('.sn-menu-sub').first().waitFor({ state: 'visible', timeout: 2000 });
        out.push(...(await locator('.sn-menu-sub .sn-menu-item').allTextContents()).map((t) => t.trim()));
        await chiudiSub();
      }
      return out;
    },
    /** Vero se `testo` è un'icona del menu o una variante nel menu di un'icona (che resta aperto). */
    haVoce: async (testo) => (await voce(testo).count()) > 0 || !!(await fraLeVarianti(testo)),
    /** I nomi delle icone del menu principale, in ordine, anche quelle dietro il «+» (per `expect.poll`). */
    nomi: () => locator('.sn-menu:not(.sn-menu-sub) .sn-menu-griglia .sn-menu-row-btn:not(.sn-menu-row-overflow)')
      .evaluateAll((els) => els.map((e) => e.getAttribute('aria-label'))),
    /** I nomi delle sole voci scritte dalla pagina (senza un id della disposizione): le azioni del suo menu, in ordine. */
    scritte: () => locator('.sn-menu:not(.sn-menu-sub) .sn-menu-griglia .sn-menu-row-btn:not(.sn-menu-row-overflow):not([data-sn-icon-id])')
      .evaluateAll((els) => els.map((e) => e.getAttribute('aria-label'))),
    /** Un'icona della griglia per il suo verbo dell'elenco unico (`copy`, `save`…). */
    icona: (verbo) => locator(`.sn-menu-griglia [data-sn-verbo="${verbo}"]`),
    /** L'icona Incolla: il tasto destro su di lei apre la cronologia degli appunti. */
    incolla: locator('.sn-menu-griglia [data-sn-verbo="paste"]'),
    /** Il «+» che apre le azioni rare nello stesso menu. */
    piu,
    nome: locator('.sn-menu-nome'),
    sottomenu: locator('.sn-menu-sub'),
  };
}

// Con più finestre ci sono più strati (la finestrella di accesso ha il suo): il menu di quello che ne ha uno aperto.
export async function menuDelloStratoAperto(app) {
  const w = await stratoAperto(app);
  return w ? menuDi(w) : null;
}

// La pagina dello strato che ha un menu aperto, o null: con `quandoConta(app, strato, …)` e `menuDi(strato)`.
export async function stratoAperto(app) {
  for (const w of app.windows().filter((x) => x.url().startsWith('filo://menu/'))) {
    if (await w.locator('.sn-menu').count()) return w;
  }
  return null;
}

/** Il menu è aperto (almeno un pannello a schermo). */
export async function menuAperto(scheda) {
  return (await menuDi(scheda).pannelli.count()) > 0;
}

// Esegue `codice` (un'espressione come testo, o una funzione senza argomenti) nel mondo dove vive il menu: lo strato se
// ci ha un menu aperto (lì stanno SN_MENU, SN_VISTO e la cronologia degli appunti), sennò quello dei content script della
// scheda, isolato sui siti e la pagina stessa su filo:// (SN_DIZIONARIO, SN_SPELL…).
export async function nelMondoDelMenu(app, scheda, codice) {
  if (typeof codice === 'function') codice = `(${codice})()`;
  const superficie = superficieDelMenu(scheda);
  const nelloStrato = superficie !== scheda && superficie.url().startsWith('filo://menu/');
  if (nelloStrato && await superficie.locator('.sn-menu').count()) return superficie.evaluate(codice);
  const dove = nelloStrato ? scheda : superficie;
  const url = typeof dove.url === 'function' ? dove.url() : '';
  if (url.startsWith('filo://')) return dove.evaluate(codice);
  return app.evaluate(async ({ BrowserWindow }, { u, mondo, codice }) => {
    for (const win of BrowserWindow.getAllWindows()) {
      const tab = (win._filoTabs?.tabs || []).find((t) => {
        try { return t.view?.webContents?.getURL() === u; } catch (_) { return false; }
      });
      if (tab) return tab.view.webContents.executeJavaScriptInIsolatedWorld(mondo, [{ code: codice }]);
    }
    return null;
  }, { u: url, mondo: MONDO_CONTENT_SCRIPT, codice });
}

// Lo stato del pannello della cronologia degli appunti: { voci: [{ testo, incolla, rimuovi, tolta, miniatura,
// fuocoRimuovi }], vuoto, cerca, svuota, riquadro, lista, sfondo } | null a pannello chiuso.
export function statoCronologia(app, scheda) {
  return nelMondoDelMenu(app, scheda, 'globalThis.SN_MENU?._test?.cronologia() ?? null');
}

// Aspetta che un clic sulla voce del menu (`selettore`) conti: una voce appena comparsa (menu appena aperto, «+» appena
// premuto) per qualche decina di ms non ha la risposta del browser sulla sua visibilità, e un clic lì si perde (#2801).
export async function quandoConta(app, scheda, selettore) {
  const { expect } = await import('@playwright/test');
  const codice = `(() => {
    const T = globalThis.SN_FILO_UI && globalThis.SN_FILO_UI._test;
    const sel = ${JSON.stringify(selettore)};
    const el = T ? T.trova(sel) : document.querySelector(sel);
    if (!el) return false;
    return !globalThis.SN_VISTO || globalThis.SN_VISTO._test.pronta(el);
  })()`;
  await expect.poll(() => nelMondoDelMenu(app, scheda, codice), { message: `il clic su ${selettore} non conterebbe` }).toBe(true);
}

/** Il font-family calcolato delle voci della cronologia aperta (#1342), null a pannello chiuso. */
export function carattereCronologia(app, scheda) {
  return nelMondoDelMenu(app, scheda, `(() => {
    const T = globalThis.SN_FILO_UI && globalThis.SN_FILO_UI._test;
    const el = T ? T.trova('.sn-menu-history-paste') : document.querySelector('.sn-menu-history-paste');
    return el ? getComputedStyle(el).fontFamily : null;
  })()`);
}

// Lo strato del menu sopra la scheda (#1053, acceso di serie dal #1055). La sua pagina
// filo://menu/ fuori dal documento del sito, e lo stato visto dal main: aperto, punto (px della scheda), area, e se la
// vista è a schermo, in cima alle viste della finestra e dove dice l'area.
export async function paginaDelloStrato(app) {
  const { expect } = await import('@playwright/test');
  let pagina = null;
  await expect.poll(() => Boolean(pagina = app.windows().find((w) => w.url().startsWith('filo://menu/')) || null),
    { message: 'lo strato del menu non è nato', timeout: 0, intervals: [100] }).toBe(true);
  return pagina;
}

export function statoDelloStrato(app) {
  return app.evaluate(({ BrowserWindow, webContents }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && w._filoTabs.strato);
    if (!win) return null;
    const strato = win._filoTabs.strato;
    const s = strato.stato();
    const v = strato.vista;
    const figli = win.contentView.children || [];
    return {
      ...s,
      visibile: !!v && v.getVisible(),
      // Sopra tutte le viste, barra laterale a parte (#871: la si raggiunge anche a menu aperto).
      inCima: !!v && figli.indexOf(v) >= 0 && figli.slice(figli.indexOf(v) + 1).every((x) => x === win._filoTabs.barra?.vista),
      bounds: v ? v.getBounds() : null,
      tastiera: !!v && webContents.getFocusedWebContents() === v.webContents,
    };
  });
}
