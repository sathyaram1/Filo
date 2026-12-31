// Le pagine nelle bolle della chat (#2385), per le prove: le chiamate del modello che ne scrivono una, quelle aperte nella
// prima finestra, i clic veri dentro e la foto composta (la chat con sopra le sue pagine) in tests/.shots/.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SHOTS = resolve(dirname(fileURLToPath(import.meta.url)), '..', '.shots');

export const pagina = (id, html, titolo = 'Prova') => ({ id, name: 'home', arguments: JSON.stringify({ azione: 'pagina', html, titolo }) });
export const giri = (...calls) => [{ text: '', toolCalls: calls }, { text: 'Ecco.' }];

// Le pagine aperte della prima finestra, coi loro dati per la prova.
export const aperte = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  return w ? w._filoTabs.pagineBolle.aperte() : [];
});
export const nellaPagina = (app, id, js) => app.evaluate(({ BrowserWindow }, [i, codice]) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const v = w && w._filoTabs.pagineBolle.vive.get(i);
  return v && v.wc ? v.wc.executeJavaScript(codice) : null;
}, [id, js]);
export const visibile = (app, id) => app.evaluate(({ BrowserWindow }, i) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const v = w && w._filoTabs.pagineBolle.vive.get(i);
  return !!(v && v.cornice && v.cornice.getVisible() && v.cornice.getBounds().height > 0);
}, id);
// Un clic vero, come lo manda il sistema: il main lo vede fra gli eventi d'ingresso della pagina.
export const clic = (app, id, selettore) => app.evaluate(async ({ BrowserWindow }, [i, sel]) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const v = w && w._filoTabs.pagineBolle.vive.get(i);
  const r = await v.wc.executeJavaScript(`(() => { const b = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }; })()`);
  v.wc.focus();
  v.wc.sendInputEvent({ type: 'mouseDown', x: r.x, y: r.y, button: 'left', clickCount: 1 });
  v.wc.sendInputEvent({ type: 'mouseUp', x: r.x, y: r.y, button: 'left', clickCount: 1 });
  return r;
}, [id, selettore]);
export const scrivi = (app, id, testo) => app.evaluate(({ BrowserWindow }, [i, t]) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  w._filoTabs.pagineBolle.vive.get(i).wc.insertText(t);
}, [id, testo]);
export const esiti = (app, id) => nellaPagina(app, id, 'JSON.parse(JSON.stringify(window.__esiti || {}))');

/** La chat com'è a schermo, e sopra di lei ogni pagina dentro il suo ritaglio. `accanto`: quella accanto a un sito. */
export async function fotoComposta(app, nome, { accanto = false } = {}) {
  mkdirSync(SHOTS, { recursive: true });
  const png = await app.evaluate(async ({ BrowserWindow, nativeImage }, laterale) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const tm = w._filoTabs;
    const vista = laterale ? tm.chatAccanto.vista : tm.tabs.find((x) => x.id === tm.activeId).view;
    const hb = vista.getBounds();
    const base = await vista.webContents.capturePage();
    const { width: W, height: H } = base.getSize();
    const scala = W / hb.width;
    const buf = Buffer.from(base.toBitmap());
    for (const v of tm.pagineBolle.vive.values()) {
      if (!v.cornice || !v.cornice.getVisible()) continue;
      const c = v.cornice.getBounds();
      const vb = v.vista.getBounds();
      let img = null;
      try { img = await v.wc.capturePage(); } catch (_) { continue; }
      const s = img.getSize();
      const p = img.toBitmap();
      for (let y = 0; y < s.height; y++) {
        const gy = Math.round((c.y - hb.y + vb.y) * scala) + y;
        if (gy < Math.round((c.y - hb.y) * scala) || gy >= Math.round((c.y - hb.y + c.height) * scala) || gy < 0 || gy >= H) continue;
        for (let x = 0; x < s.width; x++) {
          const gx = Math.round((c.x - hb.x + vb.x) * scala) + x;
          if (gx < Math.round((c.x - hb.x) * scala) || gx >= Math.round((c.x - hb.x + c.width) * scala) || gx < 0 || gx >= W) continue;
          p.copy(buf, (gy * W + gx) * 4, (y * s.width + x) * 4, (y * s.width + x) * 4 + 4);
        }
      }
    }
    return nativeImage.createFromBitmap(buf, { width: W, height: H }).toPNG().toString('base64');
  }, accanto);
  writeFileSync(join(SHOTS, nome), Buffer.from(png, 'base64'));
}
