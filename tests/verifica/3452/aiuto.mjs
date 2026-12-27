// Aiuti delle prove del giro (#3452): modello, motore di ricerca e sito dell'ente finti; il resto è Filo vero.
import { expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { menuDi, davanti } from '../../helpers/menuContestuale.mjs';

export const SHOTS = 'tests/.shots/giro2';
mkdirSync(SHOTS, { recursive: true });
export const PAGINA = 'filo://ricorrenti/ricorrenti.html';
export const INPS = 'https://www.inps.it/assegno-unico';
export const s = (name, args) => ({ name, args });

export async function prepara(app) {
  await homeIntera(app);
  await app.evaluate(async ({ safeStorage }, INPS) => {
    safeStorage.isEncryptionAvailable = () => true;
    safeStorage.getSelectedStorageBackend = () => 'gnome_libsecret';
    safeStorage.encryptString = (x) => Buffer.from(Buffer.from(String(x)).toString('base64').split('').reverse().join(''));
    safeStorage.decryptString = (b) => Buffer.from(String(b).split('').reverse().join(''), 'base64').toString();
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models: { ...T.models }, modelRegistry: T.registry });
    const g = globalThis.__ric = { copioni: { giro: [], bonus: [], confronto: [], scrittura: [], avvio: [] }, chiamate: [], uscite: [], cerca: [], scarto: 0 };
    const FUNZIONI = [['bonus', 'Cerchi bonus, sussidi'], ['confronto', 'Confronti i requisiti'], ['scrittura', 'tenere d\'occhio qualcosa'], ['avvio', 'preparare la ricerca dei bonus'], ['giro', 'ti ha lasciato un compito']];
    g.vero = globalThis.SN_PROVIDERS.completeWithFallback;
    globalThis.SN_PROVIDERS.completeWithFallback = async (x) => {
      const { attempts, messages, tools, signal } = x;
      const base = { provider: attempts[0].provider, model: attempts[0].model, servedBy: 'DeepInfra', usage: { promptTokens: 2000, completionTokens: 50, costUsd: g.costo || 0.01 } };
      const f = FUNZIONI.find(([, y]) => String(messages[0].content).includes(y));
      if (!f) return { ...base, text: JSON.stringify({ message: '', suggestions: [] }) };
      g.chiamate.push(JSON.parse(JSON.stringify({ funzione: f[0], messages, tools })));
      let giro = g.copioni[f[0]].shift();
      if (giro && giro.dopo) { await new Promise((r) => setTimeout(r, giro.dopo)); giro = giro.poi; }
      if (giro === 'vero') return g.vero(x);
      if (giro === 'aspetta') await new Promise((_, no) => signal.addEventListener('abort', () => no(new Error('aborted'))));
      if (giro === 'rotto') throw new Error('rete giù');
      const detto = typeof giro === 'string' ? giro : giro ? '' : 'niente';
      return { ...base, text: detto, toolCalls: Array.isArray(giro) ? giro.map((c, i) => ({ id: `${f[0]}${g.chiamate.length}_${i}`, name: c.name, arguments: JSON.stringify(c.args) })) : [] };
    };
    const L = globalThis.SN_LETTURA_PAGINE._dip;
    const pubblico = L.pubblico;
    L.pubblico = async (h) => (h === 'sito-pubblico.test' ? undefined : pubblico(h));
    const rendi = L.rendi;
    L.rendi = async (url, o) => (/^https:\/\/([^/]+\.)?(inps|torino|gov)\.it\//.test(url) || url === INPS
      ? { ok: true, url, html: `<html><head><title>Un ente</title></head><body><main><h1>Una pagina</h1><p>${'Spetta a chi ha figli minorenni. '.repeat(12)}</p></main></body></html>` }
      : rendi(url, o));
    const vero = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      const u = String(url && url.url ? url.url : url);
      if (u.startsWith('https://html.duckduckgo.com/')) {
        const voci = g.cerca.map((x) => `<a rel="nofollow" class="result__a" href="${x}">Una pagina</a><a class="result__snippet" href="x">qualcosa</a>`).join('');
        return new Response(`<html><body>${voci}</body></html>`, { status: 200, headers: { 'content-type': 'text/html' } });
      }
      if (g.rispondi && /openrouter\.ai/.test(u)) { const r = g.rispondi(u, init); if (r) return r; }
      return vero(url, init);
    };
    const R = globalThis.SN_RIFLESSIONE;
    const ora = () => Date.now() + g.scarto;
    const sera = () => Math.max(ora() + 1000, R.apre(R.giornoDi(ora()), '22:00') + 60000);
    globalThis.SN_RIFLESSIONE_MAIN.imposta({ adesso: sera, fermo: () => 1200, batteria: async () => null });
    globalThis.SN_COMPITI_RICORRENTI_MAIN.imposta({ adesso: ora, stima: async () => g.costo || 0.01 });
  }, INPS);
}
export const copione = (app, funzione, giri) => app.evaluate((_e, { funzione, giri }) => { globalThis.__ric.copioni[funzione].push(...giri); }, { funzione, giri });
export const chiamate = (app, funzione) => app.evaluate((_e, f) => globalThis.__ric.chiamate.filter((c) => c.funzione === f), funzione);
export const compiti = (app) => app.evaluate(() => globalThis.SN_COMPITI_RICORRENTI_MAIN.tutti());
export const fatto = (page) => expect(page.locator('.ric-gira')).toHaveCount(0, { timeout: 20_000 });
export const compito = (page, nome) => page.locator('.ric-compito', { hasText: nome });
export async function menuSu(app, page, dove, voce) {
  await davanti(app, page);
  await dove.click({ button: 'right' });
  await expect.poll(() => menuDi(page).scritte()).toContain(voce);
  await menuDi(page).scegli(voce);
}
export async function tema(page, t) {
  await page.evaluate((theme) => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme } }), t);
  await expect(page.locator('html')).toHaveAttribute('data-sn-theme', t);
}
// Il cerca bonus avviato coi dati dati e coi bonus trovati dal copione.
export async function avviaBonus(app, page, profilo, bonus, valuta = []) {
  await copione(app, 'avvio', [[s('profilo', profilo)], 'Segnato.']);
  await page.locator('#bonusDetto').fill('ecco i miei dati');
  await page.locator('#bonusDetto').press('Enter');
  await expect(page.locator('.ric-dato')).toHaveCount(Object.keys(profilo).length);
  await expect(page.locator('.ric-chat [data-di="assistant"]')).toHaveCount(1);
  const fonti = [...new Set(bonus.map((b) => b.fonte))];
  await copione(app, 'bonus', [fonti.map((url) => s('leggi', { url })), bonus.map((b) => s('bonus', b))]);
  if (valuta.length) await copione(app, 'confronto', [valuta.map((v) => s('valuta', v))]);
  await page.getByRole('button', { name: 'Comincia a cercare' }).click();
  await expect(page.locator('.ric-risultato')).toHaveCount(bonus.length, { timeout: 30_000 });
  await fatto(page);
}
