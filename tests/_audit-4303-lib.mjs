import { expect } from './fixtures/electron.mjs';
import { batti, tastieraAllaPagina } from './helpers/barraIndirizzo.mjs';
import { captureCompositeElectron } from './agent/driver.mjs';
import { mkdirSync } from 'node:fs';

export const OUT = '/tmp/filo-lavori/1/tests/.shots/4303';
mkdirSync(OUT, { recursive: true });
export const shot = (app, n) => captureCompositeElectron(app, `${OUT}/${n}.png`).catch((e) => console.log('shot', n, e.message));
export const log = (...a) => console.log('   >>', ...a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))));

export const stato = (app, incognito = false) => app.evaluate(({ BrowserWindow, webContents }, inc) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !!x._filoIncognito === inc);
  const tm = w._filoTabs;
  const c = tm.chatAccanto;
  const t = tm.tabs.find((x) => x.id === tm.activeId);
  const f = webContents.getFocusedWebContents();
  return {
    barra: !!(c && c.barraVisibile()), colonna: !!(c && c.visibile()), bordi: c && c.vista ? c.vista.getBounds() : null,
    fuoco: f ? (f === t.view.webContents ? 'pagina' : c && c.vista && f === c.vista.webContents ? 'chat' : f === w.webContents ? 'shell' : f.getURL()) : null,
    url: t.url, trattenuti: undefined,
  };
}, incognito);

export async function prepara(app) {
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.chatAccanto._vista(); });
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.chatAccanto.pronta), { timeout: 15000 }).toBe(true);
  await tastieraAllaPagina(app);
  return app.windows().find((p) => p.url().includes('accanto=1'));
}
export const chatDi = (app) => app.windows().find((p) => p.url().includes('accanto=1'));
export const val = async (app) => { const c = chatDi(app); return c ? c.locator('#input').inputValue().catch(() => null) : null; };
export const T = (s) => [...s].map((c) => (c === ' ' ? 'Space' : c));
export const scrivi = async (app, s, ms = 0) => {
  if (!ms) return batti(app, T(s));
  for (const k of T(s)) { await batti(app, [k]); await new Promise((r) => setTimeout(r, ms)); }
};
export const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
export async function esito(app, nome) {
  await dorme(700);
  const s = await stato(app);
  log(nome, '| barra', s.barra, '| colonna', s.colonna, '| fuoco', s.fuoco, '| testo', await val(app));
  return s;
}
export const fidati = (shell) => shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { safeBrowse: { trustedSites: ['127.0.0.1', 'localhost'] } } } }));
export { batti, tastieraAllaPagina, expect };
