import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect } from './fixtures/electron.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';

export const SHOTS = 'tests/.shots';
export const MARCHI = join(process.cwd(), 'tests', 'fixtures', 'marchi');
export const nella = (p, id) => p.locator(`.gp-app[data-id="${id}"]`);
export const ordine = (p) => p.evaluate(() => [...document.querySelectorAll('.gp-app')].map((n) => n.dataset.id).join(' '));
export const html = (p) => p.evaluate(() => document.documentElement.className);
export const aperta = (p) => p.evaluate(() => document.documentElement.classList.contains('pd-aperto'));
export const nome = (p) => p.locator('.gp-nome').textContent();
export const stato = (p) => p.evaluate(() => JSON.parse(JSON.stringify(window.SN_FOTO_RITOCCO.attiva().stato())));
export const pronta = (p) => expect.poll(() => p.evaluate(() => !!window.SN_FOTO_RITOCCO?.attiva()?.pronta()), { timeout: 15_000 }).toBe(true);
export function copiaFoto(n, come = n) {
  const d = join(cartellaTemporanea('foto-'), 'cantiere'); mkdirSync(d, { recursive: true });
  const f = join(d, come); copyFileSync(join(MARCHI, n), f); return f;
}
export async function apri(app, file) {
  const prima = app.windows().filter((w) => w.url().includes('foto.html?f='));
  await app.evaluate(({ BrowserWindow }, url) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(url, { fileDelComputer: true }); }, pathToFileURL(file).href);
  let p = null;
  await expect.poll(() => !!(p = app.windows().find((w) => w.url().includes('foto.html?f=') && !prima.includes(w))), { timeout: 20_000 }).toBe(true);
  await pronta(p);
  return p;
}
export const misura = (app, w, h) => app.evaluate(({ BrowserWindow }, [w, h]) => { const x = BrowserWindow.getAllWindows().find((y) => y._filoTabs); x.setMinimumSize(200, 200); x.setContentSize(w, h); }, [w, h]);
export async function barra(p) { if (!await aperta(p)) await p.locator('.pd-striscia').click(); await expect.poll(() => aperta(p)).toBe(true); await p.waitForTimeout(350); }
export const centro = async (l) => { const b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
export async function porta(p, da, a, off = [0, 0]) {
  const d = Array.isArray(da) ? da : await centro(da); const t = Array.isArray(a) ? a : await centro(a);
  await p.mouse.move(...d); await p.mouse.down(); await p.mouse.move(t[0] + off[0], t[1] + off[1], { steps: 10 }); await p.waitForTimeout(80); await p.mouse.up(); await p.waitForTimeout(300);
}
export async function premi(app, key, modifiers = []) {
  await app.evaluate(({ BrowserWindow }, { key, modifiers }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
    const wc = win._filoTabs.tabs.find((x) => x.id === win._filoTabs.activeId).view.webContents;
    wc.focus(); wc.sendInputEvent({ type: 'keyDown', keyCode: key, modifiers }); wc.sendInputEvent({ type: 'keyUp', keyCode: key, modifiers });
  }, { key, modifiers });
}
export const menu = (p) => p.evaluate(() => [...document.querySelectorAll('.fc-box')].map((n) => [...n.querySelectorAll('button, input, [role=button]')].map((b) => (b.getAttribute('aria-label') || b.innerText || b.type) + (b.disabled ? '(off)' : '')).join(', ')).join(' || ') || 'nessun menu');
export const vm = (p, n) => p.locator(`.fc-box button[aria-label="${n}"]`).first();
export const azione = (app, a) => app.evaluate(async (_e, a) => { try { return JSON.stringify(await globalThis.SN_EXECUTE_FILO_ACTION({ type: 'PANNELLO_APP', app: 'foto', ...a })); } catch (e) { return 'ERR ' + e.message; } }, a);
export const avvisi = (p) => p.evaluate(() => [...document.querySelectorAll('.sn-toast, .sn-msg, .sn-toasts > *')].map((n) => n.innerText.replace(/\n/g, ' | ')));
