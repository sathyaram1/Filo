// La barra dell'indirizzo di Ctrl/Cmd+L (#1476.1) sta in una vista sopra la scheda: qui la si trova, si guarda dove sta
// e chi ha la tastiera, e si preme come preme la tastiera vera, nel webContents che ha il fuoco.

export async function paginaBarraIndirizzo(app, ms = 10_000) {
  const fine = Date.now() + ms;
  while (Date.now() < fine) {
    const p = app.windows().find((w) => { try { return w.url().startsWith('filo://shell/barra-indirizzo.html'); } catch (_) { return false; } });
    if (p) return p;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('la barra dell\'indirizzo non è nata');
}

export function statoBarraIndirizzo(app) {
  return app.evaluate(({ BrowserWindow, webContents }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const tm = w._filoTabs;
    const b = tm.barraIndirizzo;
    const tab = tm.tabs.find((t) => t.id === tm.activeId);
    const v = b.vista;
    const figli = w.contentView.children;
    const col = webContents.getFocusedWebContents();
    return {
      aperta: !!b.aperta,
      // Aperta e col campo già pronto: niente più tasti trattenuti.
      pronta: !!b.aperta && b.trattenuti === null,
      visibile: !!v && v.getVisible() && v.getBounds().width > 0,
      sopra: !!v && figli.indexOf(v) > figli.indexOf(tab.view),
      bordi: v ? v.getBounds() : null,
      pagina: tab.view.getBounds(),
      tastiera: v && col === v.webContents ? 'barra' : col === tab.view.webContents ? 'pagina' : col === w.webContents ? 'shell' : 'altro',
      schede: tm.tabs.map((t) => t.url),
      attiva: tm.activeId,
      url: tab.url,
    };
  });
}

// Il fuoco nella pagina davanti, come dopo un clic dell'utente.
export function tastieraAllaPagina(app) {
  return app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    w.focus();
    w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents.focus();
  });
}

// Tasti uno dopo l'altro, tutti nello stesso giro, ognuno a chi ha la tastiera in quel momento.
export function batti(app, tasti) {
  return app.evaluate(({ webContents }, lista) => {
    for (const t of lista) {
      const wc = webContents.getFocusedWebContents();
      if (!wc) throw new Error('nessun webContents ha la tastiera');
      const { k, m = [] } = typeof t === 'string' ? { k: t } : t;
      wc.sendInputEvent({ type: 'keyDown', keyCode: k, modifiers: m });
      if (k.length === 1 && !m.includes('control')) wc.sendInputEvent({ type: 'char', keyCode: k, modifiers: m });
      const poi = webContents.getFocusedWebContents() || wc;
      poi.sendInputEvent({ type: 'keyUp', keyCode: k, modifiers: m });
    }
  }, tasti);
}

export const CTRL_L = { k: 'L', m: ['control'] };
export const CTRL_C = { k: 'C', m: ['control'] };
