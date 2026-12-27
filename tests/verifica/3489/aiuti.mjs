// Aiuti delle prove del giro di verifica del #3489.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
require('../../../src/shared/fotoMetadati.js');
export const META = globalThis.SN_FOTO_METADATI;
export const SHOTS = 'tests/.shots';
export const MARCHI = join(process.cwd(), 'tests', 'fixtures', 'marchi');
export const PROV = join(process.cwd(), 'tests', 'fixtures', 'provenienza');

export async function premi(app, key, modifiers = []) {
  await app.evaluate(({ BrowserWindow }, { key, modifiers }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
    const wc = win._filoTabs.tabs.find((x) => x.id === win._filoTabs.activeId).view.webContents;
    wc.focus();
    wc.sendInputEvent({ type: 'keyDown', keyCode: key, modifiers });
    wc.sendInputEvent({ type: 'keyUp', keyCode: key, modifiers });
  }, { key, modifiers });
}
export const strumento = (p, id) => p.locator(`.fc-tasto[data-id="${id}"]`);
export const voce = (p, nome) => p.locator(`.fc-box button[aria-label="${nome}"]`);
export const proposta = (p, nome) => p.locator('.fp-proposte .fp-proposta', { hasText: nome });
export const proposte = (p) => p.locator('.fp-proposte .fp-proposta').allTextContents();
export const stato = (p) => p.evaluate(() => { const s = window.SN_FOTO_RITOCCO.attiva(); return s ? s.stato() : null; });
export const pronta = (p) => expect.poll(() => p.evaluate(() => !!window.SN_FOTO_RITOCCO?.attiva()?.pronta()), { timeout: 20_000 }).toBe(true);
export const ferma = (p) => expect.poll(() => p.evaluate(() => !!window.SN_FOTO_RITOCCO.attiva()?.ferma()), { timeout: 20_000 }).toBe(true);
export async function tira(p, da, a) {
  await p.mouse.move(...da); await p.mouse.down(); await p.mouse.move(...a, { steps: 6 }); await p.mouse.up();
}
export const cartella = () => { const d = join(cartellaTemporanea('foto-'), 'cantiere'); mkdirSync(d, { recursive: true }); return d; };
export const lettori = (app) => app.windows().filter((w) => w.url().includes('foto.html?f='));
export async function lettoreNuovo(app, prima, apri) {
  await apri();
  await expect.poll(() => lettori(app).filter((w) => !prima.includes(w)).length, { timeout: 20_000 }).toBe(1);
  const p = lettori(app).find((w) => !prima.includes(w));
  await pronta(p);
  return p;
}
export const apriFoto = (app, file) => lettoreNuovo(app, lettori(app), () => app.evaluate(({ BrowserWindow }, url) => {
  BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(url, { fileDelComputer: true });
}, pathToFileURL(file).href));

export const negliAppunti = (app, punto = [0.5, 0.5]) => app.evaluate(async ({ clipboard, nativeImage }, [fx, fy]) => {
  for (const v of await clipboard.read()) {
    if (!v.types.includes('image/png')) continue;
    const im = nativeImage.createFromBuffer(Buffer.from(await (await v.getType('image/png')).arrayBuffer()));
    const { width, height } = im.getSize();
    const i = (Math.floor(fy * height) * width + Math.floor(fx * width)) * 4;
    return { misure: [width, height], colore: [...im.toBitmap().subarray(i, i + 3)] };
  }
  return null;
}, punto);
export const copiaNegliAppunti = (app, file) => app.evaluate(async ({ clipboard, ClipboardItem, nativeImage }, f) => {
  await clipboard.write([new ClipboardItem({ 'image/png': new Blob([nativeImage.createFromPath(f).toPNG()], { type: 'image/png' }) })]);
}, file);

export async function modello(app, risposte = {}) {
  await app.evaluate(async (_e, risposte) => {
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, modelRegistry: { ...T.registry },
      models: { ...T.models, [globalThis.SN_CONST.ACTIONS.TRANSCRIBE_IMAGE]: Object.keys(T.registry)[0] },
    });
    globalThis.__chiamateFoto = [];
    globalThis.__risposteFoto = risposte;
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
      const sis = String(messages[0].content);
      const chi = /trovi i dati personali/.test(sis) ? 'dati' : /modifichi una foto/.test(sis) ? 'strumenti' : 'altro';
      globalThis.__chiamateFoto.push({ chi, messages: JSON.stringify(messages).slice(0, 6000) });
      const r = (globalThis.__risposteFoto[chi] || []).shift();
      return { text: r ? JSON.stringify(r) : '{}', model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
  }, risposte);
}
export const chiamate = (app) => app.evaluate(() => globalThis.__chiamateFoto || []);

// Cattura della scheda attiva dal suo menu e apertura dall'avviso.
export async function catturaEApri(app, page, avvisi, titolo) {
  await expect.poll(async () => {
    await page.mouse.click(5, 5);
    return app.evaluate(({ BrowserWindow }, titolo) => {
      const tab = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((t) => t.title === titolo);
      return tab.view.webContents.executeJavaScriptInIsolatedWorld(999, [{ code: '(async () => { await SN_ACTIONS.takeScreenshot(); return true; })()' }], true);
    }, titolo);
  }, { timeout: 20_000 }).toBe(true);
  const vista = await avvisi();
  const modifica = vista.locator('.shell-notif-action', { hasText: 'Modifica' });
  await expect(modifica.first()).toBeVisible({ timeout: 15_000 });
  return lettoreNuovo(app, lettori(app), () => modifica.first().click());
}
export const coloreFile = (app, f, punto) => app.evaluate(({ nativeImage }, { f, punto }) => {
  const im = nativeImage.createFromPath(f);
  const { width, height } = im.getSize();
  const i = (Math.floor(punto[1] * height) * width + Math.floor(punto[0] * width)) * 4;
  return { misure: [width, height], colore: [...im.toBitmap().subarray(i, i + 3)] };
}, { f, punto });
