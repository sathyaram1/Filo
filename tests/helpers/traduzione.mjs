// Gli aiutanti comuni alle prove di «Traduci la pagina»: fornitore finto, icona della barra, avvisi, riquadri di prova.
// Non contiene prove: stanno in tests/translate-page.spec.mjs e tests/translate-page-aperture.spec.mjs.

import { createServer } from 'node:http';
import { expect } from '../fixtures/electron.mjs';
import { barraPage, comandaBarra, pannelloFermo, premiNellaBarra } from './barra.mjs';

export const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

// Finta traduzione nel main: "IT " davanti a ogni blocco, separatori e
// segnaposto [[Lk]] intatti. `delayMs` fa durare ogni richiesta: serve agli
// scenari in cui conta cosa succede MENTRE la traduzione lavora (il sito che
// allunga la pagina, l'utente che chiede l'originale a metà).
export async function stubTranslationProvider(app, delayMs = 0) {
  await app.evaluate(async (_electron, delay) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.TRANSLATE_PAGE]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const P = globalThis.SN_PROVIDERS;
    globalThis.__filoTranslateCalls = 0;
    // Blocchi effettivamente MANDATI al modello: è la misura di quanto l'utente
    // paga. Serve a provare che una ripresa non rispedisce ciò che è già fatto.
    globalThis.__filoTranslateBlocks = 0;
    // Il TESTO davvero spedito, richiesta per richiesta: è l'unico modo di
    // provare che una frase non parte due volte (una dal testo e una
    // dall'etichetta che lo ripete).
    globalThis.__filoTranslatePrompts = [];
    const origComplete = P.completeWithFallback;
    P.completeWithFallback = async (args) => {
      const { messages } = args;
      const last = [...messages].reverse().find((m) => typeof m.content === 'string');
      const prompt = (last && last.content) || '';
      // Nella pagina girano anche altre chiamate AI (es. controllo dominio):
      // qui ci interessano SOLO quelle di traduzione pagina.
      if (prompt.indexOf('@@@SN_SEP@@@') < 0) return origComplete(args);
      globalThis.__filoTranslateCalls++;
      if (delay > 0) await new Promise((r) => setTimeout(r, delay));
      // Modello che risponde A VUOTO: nessun errore, nessun testo. Serve a
      // provare che l'avviso non inventa un guasto che non c'è stato.
      if (prompt.indexOf('ZULU') >= 0) {
        return { text: '', provider: 'test', model: 'test-translate', usage: {} };
      }
      // #593 — il testo da tradurre arriva al modello dentro una busta, come
      // ogni altro contenuto che scrive il sito: qui si finge di leggerla
      // come la leggerebbe lui.
      const APRE = '<<<TESTO_IN_PAGINA>>>\n';
      const CHIUDE = '\n<<<FINE_TESTO_IN_PAGINA>>>';
      const i = prompt.indexOf(APRE);
      const fine = prompt.lastIndexOf(CHIUDE);
      const chunk = i >= 0 && fine > i ? prompt.slice(i + APRE.length, fine) : '';
      const SEP = '\n@@@SN_SEP@@@\n';
      const parts = chunk.split(/\n?@@@SN_SEP@@@\n?/);
      globalThis.__filoTranslateBlocks += parts.length;
      globalThis.__filoTranslatePrompts.push(chunk);
      const out = parts.map((p) => `IT ${p}`).join(SEP);
      return { text: out, provider: 'test', model: 'test-translate', usage: {} };
    };
  }, delayMs);
}

export const blocksSent = (app) => app.evaluate(() => globalThis.__filoTranslateBlocks);
export const sentText = (app) => app.evaluate(() => (globalThis.__filoTranslatePrompts || []).join('\n'));

// D61 (#1290) — di serie si traduce tutto, sezioni nascoste comprese; «traduci solo quando apro» si chiede a parole,
// come lo chiederebbe l'utente, e riporta le sezioni chiuse al menu.
export async function soloQuandoApro(app) {
  const r = await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION(
    { type: 'IMPOSTA_PREFERENZA', chiave: 'traduzione delle sezioni nascoste', valore: 'solo quando apro' }, { sender: null }));
  expect(r.executed).toBe(true);
  expect(await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).traduzionePagina)).toEqual({ nascoste: 'apertura' });
}

// Raccoglie i toast man mano che compaiono (durano pochi secondi: un assert
// a campione sarebbe race-prone).
export async function watchToasts(page) {
  await page.evaluate(() => {
    window.__toasts = [];
    const obs = new MutationObserver((muts) => {
      for (const m of muts) {
        for (const n of m.addedNodes) {
          if (n.nodeType === 1 && n.classList && n.classList.contains('sn-toast')) {
            window.__toasts.push(n.textContent || '');
          }
        }
      }
    });
    obs.observe(document.documentElement, { childList: true, subtree: true });
  });
}

export const toasts = (page) => page.evaluate(() => window.__toasts || []);

// L'icona Traduci della barra laterale agisce sulla scheda davanti (#1246).
export const clickTranslateIcon = (app) => premiNellaBarra(app, 'translate');

// L'icona Traduci a barra aperta, col nome che la scheda le dà adesso: quello detto prima si dimentica, così un
// nome vecchio non passa per buono mentre la scheda risponde.
export async function iconaTraduci(app) {
  const barra = await barraPage(app);
  await comandaBarra(app, 'chiudi');
  await app.evaluate(({ BrowserWindow }) => {
    const b = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.barra;
    b.etichettePagina = null;
    b._invia();
  });
  await comandaBarra(app, 'clic');
  await pannelloFermo(barra);
  return barra.locator('.barra-icona[data-id="translate"]');
}

export async function traduciIlTestoNuovo(app) {
  const icon = await iconaTraduci(app);
  await expect(icon).toHaveAttribute('aria-label', 'Traduci il testo nuovo');
  await icon.click();
}

// Un riquadro dove nessun Filo risponde alla parola di tradurre: il main non gliela consegna. Il `sandbox` senza
// allow-scripts non basta più a farne uno: il mondo isolato con CSP propria (#1122) ne è esente.
export async function senzaFilo(app, url) {
  await app.evaluate(({ webContents }, url) => {
    const proto = Object.getPrototypeOf(webContents.getAllWebContents()[0].mainFrame);
    if (!proto.__senzaFilo) {
      const muti = proto.__senzaFilo = new Set();
      const send = proto.send;
      proto.send = function (canale, msg, ...resto) {
        if (canale === 'filo:broadcast' && msg && msg.type === 'frame_translate' && muti.has(this.url)) return;
        return send.call(this, canale, msg, ...resto);
      };
    }
    proto.__senzaFilo.add(url);
  }, url);
  return url;
}

export const frameInner = (token) => `<!doctype html><html lang="en"><body style="font:16px sans-serif;margin:0;padding:10px">
  <p id="fbody">${token} an embedded box written in english and long enough to count as text.</p>
</body></html>`;

export const framePage = (frames) => `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <h1 id="head">An article that carries a few embedded boxes around it</h1>
  <p id="p1">First paragraph of the body text, long enough to be picked up by the translation.</p>
  ${frames}
</body></html>`;

// Un'immagine che arriva dopo `ms`: tiene il riquadro «in caricamento» quando il suo testo c'è già, come un video o un
// post incorporato.
export async function immagineLenta(ms) {
  const server = createServer((_req, res) => {
    setTimeout(() => { res.writeHead(200, { 'Content-Type': 'image/gif' }); res.end(Buffer.from(PIXEL.split(',')[1], 'base64')); }, ms);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {
    url: `http://127.0.0.1:${server.address().port}/foto.gif`,
    chiudi: () => { try { server.closeAllConnections?.(); server.close(); } catch (_) {} },
  };
}
