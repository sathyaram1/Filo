// Dalla pagina alla sua scheda, compresa una che nessuno vede ancora perché è in giudizio (#3254): è l'unico posto che
// unisce `tabs` e `inGiudizio`. Chi ha bisogno della scheda che l'utente può vedere (un menu, un avviso, il fuoco)
// cerca apposta solo in `tabs`. Sentinella: tests/unit/schedaDellaPagina.test.mjs.

'use strict';

/** Tutte le schede di un gestore, prima quelle in vista. PURA. */
function schede(tm) {
  return [...((tm && tm.tabs) || []), ...((tm && tm.inGiudizio) || [])];
}

/** La scheda di `tm` che mostra la pagina `wc`, o null. */
function schedaIn(tm, wc) {
  if (!wc) return null;
  return schede(tm).find((t) => { try { return t.view.webContents === wc; } catch (_) { return false; } }) || null;
}

/** { win, tm, tab } della pagina fra tutte le finestre, o null. */
function trova(wc, finestre = null) {
  for (const win of finestre || require('electron').BrowserWindow.getAllWindows()) {
    const tm = win && win._filoTabs;
    const tab = tm ? schedaIn(tm, wc) : null;
    if (tab) return { win, tm, tab };
  }
  return null;
}

module.exports = { schede, schedaIn, trova };
