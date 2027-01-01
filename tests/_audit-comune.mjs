import { join, isAbsolute } from 'node:path';
import { paginaDellaScheda } from './helpers/schede.mjs';
export const PDF = '/tmp/claude-0/-home-user-Filo/d043799b-9f53-5dd8-9f38-7b565a52722f/scratchpad/pdf';
export const SH = 'tests/.shots/audit';
export const davanti = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const t = tm.tabs.find((x) => x.id === tm.activeId);
  return { id: t.id, url: t.url, title: t.title, quante: tm.tabs.length, zoom: t.view.webContents.getZoomFactor() };
});
export const tm = (app, m, a) => app.evaluate(({ BrowserWindow }, [k, x]) => { const q = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; return Promise.resolve(q[k](x ?? q.activeId)).then(() => null); }, [m, a]);
export async function apri(app, nome, { canvas = true } = {}) {
  const u0 = isAbsolute(nome) || /^https?:/.test(nome) ? nome : join(PDF, nome);
  const t0 = Date.now();
  await app.evaluate((_e, u) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'NAVIGA', url: u }, { confirmed: true, parole: `apri ${u}` }), u0);
  let p = null;
  for (let i = 0; i < 100 && !p; i++) {
    const t = await davanti(app);
    if (decodeURIComponent(t.url).includes(u0.split('/').pop().slice(0, 6))) p = await paginaDellaScheda(app, t.id, (x) => x.url().startsWith('filo://pdf'));
    if (!p) await new Promise((r) => setTimeout(r, 50));
  }
  if (!p) throw new Error(`${nome} non si è aperto: ${JSON.stringify(await davanti(app))}`);
  if (canvas) await p.locator('.page canvas').first().waitFor({ state: 'visible', timeout: 15000 });
  p._ms = Date.now() - t0;
  p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('   [console]', m.text().slice(0, 200)); });
  p.on('pageerror', (e) => console.log('   [pageerror]', e.message.slice(0, 300)));
  return p;
}
export const num = (p) => p.locator('#numero').innerText({ timeout: 500 }).catch(() => '-');
export const foto = (p, n) => p.screenshot({ path: `${SH}/${n}.png` });
export const appunti = (app) => app.evaluate(({ clipboard }) => clipboard.readText());
export const passo = async (nome, f) => { try { const r = await f(); console.log(`# ${nome}:`, typeof r === 'string' ? r : JSON.stringify(r)); } catch (e) { console.log(`# ${nome} ERRORE:`, e.message.split('\n')[0].slice(0, 300)); } };
export const aspetta = (ms) => new Promise((r) => setTimeout(r, ms));
