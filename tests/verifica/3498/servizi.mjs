// I servizi finti delle prove di verifica di #3498: Wikimedia risponde a livello HTTP, il resto è quello vero di Filo.
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { modelloFinto } from '../../helpers/chatFinta.mjs';

export const SHOTS = join(process.cwd(), 'tests', '.shots');
mkdirSync(SHOTS, { recursive: true });

export const strumento = (name, argomenti, text = '') => ({ text, toolCalls: [{ id: `c${Math.random().toString(36).slice(2)}`, name, arguments: JSON.stringify(argomenti) }] });
export const cerca = (query, sfondo = 'metti') => strumento('web', { azione: 'immagini', query, sfondo });
export const sfondoDi = (page) => page.evaluate(() => {
  const url = (e) => (/filo:\/\/icone\/[^")]+/.exec(getComputedStyle(document.documentElement, e).backgroundImage) || [''])[0];
  return url('::before') || url(null);
});
export const token = (app) => app.evaluate(async () => ((await globalThis.SN_STORAGE.getSettings()).themeTokens || {})['home.sfondo'] || '');
export const miniature = (page) => page.locator('.filo-galleria-sfondi .filo-galleria-img');
export const imposta = (app, pezzo) => app.evaluate((_e, p) => globalThis.SN_STORAGE.updateSettings(p), pezzo);

/** `foto`: [{ w, h, titolo }] i risultati di Commons. `schermo`: la misura dello schermo. */
export async function servizi(app, giri, { foto, schermo = { larghezza: 1280, altezza: 800 } } = {}) {
  await modelloFinto(app, giri);
  await app.evaluate(async ({ nativeImage }, { foto, schermo }) => {
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({ models: { ...T.models }, modelRegistry: T.registry });
    const quadro = (k, w = 1600, h = 1000) => {
      const buf = Buffer.alloc(w * h * 4);
      for (let y = 0; y < h; y++) {
        const terra = y > h * (0.6 + 0.08 * Math.sin(k));
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          buf[i] = terra ? (40 + 37 * k) % 255 : 230 - (y * 160 / h); buf[i + 1] = terra ? (110 + 15 * k) % 255 : 170; buf[i + 2] = terra ? 60 : (90 + 30 * k) % 255; buf[i + 3] = 255;
        }
      }
      return nativeImage.createFromBitmap(buf, { width: w, height: h });
    };
    globalThis.__quadro = quadro;
    const catalogo = foto || Array.from({ length: 7 }, (_, k) => ({ w: 1600, h: 1000, titolo: `Prato ${k + 1}` }));
    const D = globalThis.__filoImmaginiDelleRisposte._dip;
    D.schermo = () => schermo;
    D.tavily = async () => [];
    globalThis.__scaricate = [];
    globalThis.__richieste = [];
    const vero = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      const u = String((url && url.url) || url);
      if (u.startsWith('https://commons.wikimedia.org/')) {
        globalThis.__richieste.push(u);
        if (globalThis.__commonsGiu) throw new TypeError('fetch failed');
        const pages = catalogo.map((f, k) => ({
          index: k + 1, title: `File:${f.titolo}.jpg`,
          imageinfo: [{
            url: `https://upload.wikimedia.org/f-${k}.jpg`, thumburl: `https://upload.wikimedia.org/f-${k}.jpg`, width: f.w, height: f.h, thumbwidth: f.w, thumbheight: f.h, mime: 'image/jpeg',
            descriptionurl: `https://commons.wikimedia.org/wiki/File:F_${k}.jpg`,
            extmetadata: { Artist: { value: f.autore || `<a href="x">Autrice ${k + 1}</a>` }, LicenseShortName: { value: 'CC BY-SA 4.0' }, LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/4.0' } },
          }],
        }));
        return new Response(JSON.stringify({ query: { pages } }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return vero(url, init);
    };
    D.scarica = async (url) => {
      globalThis.__scaricate.push(url);
      const k = Number((/f-(\d+)/.exec(url) || [0, 0])[1]);
      const f = catalogo[k] || { w: 1600, h: 1000 };
      if (globalThis.__scaricaLento) await new Promise((r) => setTimeout(r, globalThis.__scaricaLento));
      return new Response(quadro(k, f.veraW || f.w, f.veraH || f.h).toJPEG(80), { status: 200 });
    };
    globalThis.__disegni = [];
    globalThis.__guardate = [];
    globalThis.__gruppi = 0;
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, modalities, messages, tools, proporzioni, risoluzione }) => {
      const esito = { model: attempts[0].model, provider: attempts[0].provider, usage: {} };
      if (Array.isArray(modalities) && modalities.includes('image')) {
        globalThis.__disegni.push({ testo: messages.map((m) => m.content).join('\n'), proporzioni, risoluzione });
        if (globalThis.__pittoreRotto) throw Object.assign(new Error('Provider returned error'), { status: 502 });
        if (globalThis.__pittoreLento) await new Promise((r) => setTimeout(r, globalThis.__pittoreLento));
        return { ...esito, text: '', images: [quadro(globalThis.__disegni.length + 3).toDataURL()] };
      }
      const parti = messages.flatMap((m) => (Array.isArray(m.content) ? m.content : []));
      const viste = parti.filter((p) => p.type === 'image_url').map((p) => ({ ...nativeImage.createFromDataURL(p.image_url.url).getSize(), byte: p.image_url.url.length }));
      if (viste.length) {
        globalThis.__gruppi += 1;
        globalThis.__testoGuardate = parti.filter((p) => p.type === 'text').map((p) => p.text).join('|');
        globalThis.__guardate.push(...viste);
        if (globalThis.__occhioRotto) throw Object.assign(new Error('Provider returned error'), { status: 502 });
        return { ...esito, text: globalThis.__gruppi === 1 && !globalThis.__nessunaTrovata ? '{"trovate":[1]}' : '{"trovate":[]}' };
      }
      if ((tools || []).length && globalThis.__scelta) return { ...esito, text: '', toolCalls: [{ id: 'p1', name: globalThis.__scelta.name, arguments: JSON.stringify(globalThis.__scelta.args) }] };
      return { ...esito, text: JSON.stringify(messages).includes('Messaggio da classificare') ? '{"chiede":["file"]}' : '{}' };
    };
  }, { foto, schermo });
}
export const spia = (app, nome) => app.evaluate((_e, n) => globalThis[n], nome);
export const metti = (app, nome, v) => app.evaluate((_e, [n, x]) => { globalThis[n] = x; }, [nome, v]);
/** Il testo degli esiti che il modello ha ricevuto, l'ultima richiesta. */
export const esiti = (app) => app.evaluate(() => {
  const ch = globalThis.__chatFinta_calls || [];
  const u = ch[ch.length - 1] || [];
  return u.filter((m) => m.role === 'tool').map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content)));
});
