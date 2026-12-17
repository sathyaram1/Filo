// Un sito vero su 127.0.0.1 che risponde per nome (i nomi li porta al loopback `hostInPiu` della fixture), con
// rimandi del server e file da scaricare; e la scheda attiva chiesta dal main, per le prove dei siti pericolosi.

import { createServer } from 'node:http';

export const MODULO = '<title>Accedi</title><form><input name="email" placeholder="Email">'
  + '<input type="password" id="pw" name="pw" placeholder="Password"><button>Accedi</button></form>';

// `strade(host, percorso, porta)` → { html } | { vai } | { file } | null (pagina generica).
export async function sitoConNomi(strade) {
  let porta = 0;
  const server = createServer((req, res) => {
    const host = String(req.headers.host || '').split(':')[0];
    const u = new URL(req.url, 'http://x');
    const r = strade(host, u.pathname, porta) || { html: `<title>${host}</title><p id="testo">${host}${u.pathname}</p>` };
    if (r.vai) { res.writeHead(302, { Location: r.vai }); res.end(); return; }
    if (r.file) {
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': 4, 'Content-Disposition': `attachment; filename="${r.file}"` });
      res.end('MZ00');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(r.html);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  porta = server.address().port;
  return { porta, chiudi: () => new Promise((ok) => { server.closeAllConnections?.(); server.close(ok); }) };
}

export const scheda = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const t = w._filoTabs.tabs.find((x) => x.id === w._filoTabs.activeId);
  return {
    url: t.view.webContents.getURL(),
    level: t.sbLevel || null,
    titolo: (t.sbAvviso && t.sbAvviso.message && t.sbAvviso.message.title) || null,
    riquadri: t.view.webContents.mainFrame.framesInSubtree.filter((f) => f !== t.view.webContents.mainFrame).map((f) => f.url),
  };
});

export const nellaScheda = (app, codice) => app.evaluate(({ BrowserWindow }, c) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  return w._filoTabs.tabs.find((x) => x.id === w._filoTabs.activeId).view.webContents.executeJavaScript(c);
}, codice);

export const fuocoAllaPagina = (app) => app.evaluate(({ BrowserWindow }) => {
  const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
  win.focus();
  win._filoTabs.tabs.find((t) => t.id === win._filoTabs.activeId).view.webContents.focus();
});

// Il clic del mouse al centro dell'elemento `sel` della pagina; con `dentro`, dell'elemento `dentro` del riquadro `sel`
// (della stessa origine, come un srcdoc).
export const clicVero = (app, sel, dentro = null) => app.evaluate(async ({ BrowserWindow }, { s, d }) => {
  const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
  const wc = win._filoTabs.tabs.find((t) => t.id === win._filoTabs.activeId).view.webContents;
  const r = await wc.executeJavaScript(`(() => { const el = document.querySelector(${JSON.stringify(s)});
    el.scrollIntoView({ block: 'center' }); const b = el.getBoundingClientRect();
    const i = ${JSON.stringify(d)} ? el.contentDocument.querySelector(${JSON.stringify(d)}).getBoundingClientRect() : null;
    return i ? { x: Math.round(b.x + i.x + i.width / 2), y: Math.round(b.y + i.y + i.height / 2) }
      : { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }; })()`);
  const p = { x: r.x, y: r.y, button: 'left', clickCount: 1 };
  wc.sendInputEvent({ type: 'mouseMove', x: p.x, y: p.y });
  wc.sendInputEvent({ type: 'mouseDown', ...p });
  wc.sendInputEvent({ type: 'mouseUp', ...p });
}, { s: sel, d: dentro });

export const finite = (app) => app.evaluate(() => globalThis.SN_SAFEBROWSE._settled());
