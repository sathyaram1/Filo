// #407 — «Traduci la pagina» (l'icona della barra laterale) traduce TUTTA la pagina: struttura mista, componenti,
// riquadri, etichette; quando non c'è niente lo dice, e «Mostra originale» riporta tutto. Il fornitore finto nel main
// antepone "IT " a ogni blocco e lascia i segnaposto, così "è tradotto" si verifica carattere per carattere.

import { createServer } from 'node:http';
import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { barraPage, comandaBarra, pannelloFermo, premiNellaBarra } from './helpers/barra.mjs';
import { riquadriInRitardo } from './helpers/riquadriInRitardo.mjs';

const ARTICLE = `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <header><h1 id="title">The end of an era in European football</h1></header>
  <div id="summary">A short standfirst explaining what this article is about.</div>
  <article>
    <p id="p1">First paragraph of the body text, long enough to be picked up.</p>
    <figure><figcaption id="cap">The stadium on the last day of the season</figcaption></figure>
    <p id="p2">Second paragraph with a <a id="inlink" href="#x">linked phrase</a> inside it.</p>
  </article>
  <aside id="related">
    <h3 id="relatedTitle">Read also</h3>
    <ul><li><a id="rel1" href="#y">Another English headline</a></li></ul>
  </aside>
</body></html>`;

const COMPONENTS = `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <div id="root">
    <div class="card">
      <div id="dtitle">Breaking news headline</div>
      <div id="dbody">Some body text living inside a generic block, the way component based sites are built.</div>
      <span id="dspan">A trailing note</span>
    </div>
  </div>
</body></html>`;

const NOTHING = `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <div id="only">1234</div><div>•</div><div>—</div>
</body></html>`;

// Finta traduzione nel main: "IT " davanti a ogni blocco, separatori e
// segnaposto [[Lk]] intatti. `delayMs` fa durare ogni richiesta: serve agli
// scenari in cui conta cosa succede MENTRE la traduzione lavora (il sito che
// allunga la pagina, l'utente che chiede l'originale a metà).
async function stubTranslationProvider(app, delayMs = 0) {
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

// D61 (#1290) — di serie si traduce tutto, sezioni nascoste comprese; «traduci solo quando apro» si chiede a parole,
// come lo chiederebbe l'utente, e riporta le sezioni chiuse al menu.
async function soloQuandoApro(app) {
  const r = await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION(
    { type: 'IMPOSTA_PREFERENZA', chiave: 'traduzione delle sezioni nascoste', valore: 'solo quando apro' }, { sender: null }));
  expect(r.executed).toBe(true);
  expect(await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).traduzionePagina)).toEqual({ nascoste: 'apertura' });
}

// Raccoglie i toast man mano che compaiono (durano pochi secondi: un assert
// a campione sarebbe race-prone).
async function watchToasts(page) {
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

const toasts = (page) => page.evaluate(() => window.__toasts || []);

// I toast ANCORA in vista in questo istante (quelli in chiusura sono marcati
// `data-sn-closing` e stanno già sfumando). Serve dove conta che un avviso
// sparisca subito, non che sia comparso.
const liveToastTexts = (page) => page.evaluate(() => Array.from(document.querySelectorAll('.sn-toast'))
  .filter((t) => !t.dataset.snClosing)
  .map((t) => t.textContent || '')
  .join(' | '));

// L'icona Traduci della barra laterale agisce sulla scheda davanti (#1246).
const clickTranslateIcon = (app) => premiNellaBarra(app, 'translate');

// L'icona Traduci a barra aperta, col nome che la scheda le dà adesso: quello detto prima si dimentica, così un
// nome vecchio non passa per buono mentre la scheda risponde.
async function iconaTraduci(app) {
  const barra = await barraPage(app);
  await comandaBarra(app, 'chiudi');
  await app.evaluate(({ BrowserWindow }) => {
    const b = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.barra;
    b.etichettePagina = null;
    b._invia();
  });
  await comandaBarra(app, 'clic');
  await pannelloFermo(barra);
  return barra.locator('#nav .ico[data-id="translate"]');
}

test('traduce tutta la pagina: titolo, sommario, didascalia, riquadro laterale e link', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, ARTICLE);
  await watchToasts(page);
  await clickTranslateIcon(app);

  // Il paragrafo era l'unica cosa che funzionava prima: parte da lì l'attesa.
  await expect(page.locator('#p1')).toHaveText(/^IT /);
  // …e tutto il resto DEVE essere tradotto allo stesso modo.
  await expect(page.locator('#title')).toHaveText(/^IT /);        // dentro <header>
  await expect(page.locator('#summary')).toHaveText(/^IT /);      // blocco generico
  await expect(page.locator('#cap')).toHaveText(/^IT /);          // didascalia
  await expect(page.locator('#relatedTitle')).toHaveText(/^IT /); // dentro <aside>
  await expect(page.locator('#rel1')).toHaveText(/^IT /);         // testo del link
  await expect(page.locator('#inlink')).toHaveText(/^IT /);       // link dentro la frase

  // La struttura resta: il link è ancora dentro il paragrafo ed è ancora un link.
  await expect(page.locator('#p2 a#inlink')).toHaveAttribute('href', '#x');
  await expect(page.locator('#p2')).toHaveText(/^IT /);

  // Traccia ispezionabile della resa finale (gitignorata).
  await page.screenshot({ path: 'tests/.shots/translate-page-article.png' }).catch(() => {});

  // Nessun testo perso per strada.
  const t = await toasts(page);
  expect(t).toContain('Pagina tradotta');
  expect(t.join(' | ')).not.toContain('Traduzione interrotta');
});

test('traduce anche le pagine senza <p>, fatte di blocchi generici', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, COMPONENTS);
  await watchToasts(page);
  await clickTranslateIcon(app);

  await expect(page.locator('#dtitle')).toHaveText(/^IT /);
  await expect(page.locator('#dbody')).toHaveText(/^IT /);
  await expect(page.locator('#dspan')).toHaveText(/^IT /);

  // La richiesta al modello è partita davvero (prima non partiva nulla).
  expect(await app.evaluate(() => globalThis.__filoTranslateCalls)).toBeGreaterThan(0);
  expect(await toasts(page)).toContain('Pagina tradotta');
});

test('quando non c’è testo da tradurre lo dice, invece di restare muto', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, NOTHING);
  await watchToasts(page);
  await clickTranslateIcon(app);

  await expect
    .poll(async () => (await toasts(page)).includes('Non ho trovato testo da tradurre in questa pagina'))
    .toBe(true);
  expect(await app.evaluate(() => globalThis.__filoTranslateCalls)).toBe(0);
});

// ───────────────────────────────────────────────────────────────────────────
// #408 — traduzione INTERROTTA a metà (rete che salta, credito finito).
//
// Il comportamento giusto è tre cose insieme:
//  1) Filo NON dice "Pagina tradotta" quando non lo è: dice che si è fermata,
//     a che punto è arrivata e perché — in italiano, mai il messaggio grezzo
//     del provider ("fetch failed");
//  2) si può RIPRENDERE dal punto in cui si era fermata, e la ripresa NON
//     rimanda al modello i blocchi già tradotti (che l'utente ha già pagato);
//  3) chi vuole rinunciare può comunque tornare all'originale, anche nello
//     stato "a metà".
//
// Il provider stubbato fallisce dopo N richieste riuscite e può essere
// "riparato" a caldo, così la ripresa gira nello stesso test.
// ───────────────────────────────────────────────────────────────────────────

// Pagina lunga: serve testo per PIÙ chunk (≈3000 caratteri l'uno), altrimenti
// una sola richiesta o riesce o fallisce e lo stato "a metà" non esiste.
const LONG = `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <h1 id="head">A very long English article about nothing in particular</h1>
  ${Array.from({ length: 40 }, (_, i) => `<p id="p${i}">Paragraph number ${i} of the body text, deliberately long enough to take a meaningful share of the request budget so that the article needs several separate requests to be translated in full.</p>`).join('\n  ')}
</body></html>`;

async function stubFlakyTranslationProvider(app, failAfter) {
  // NB: il primo parametro di app.evaluate è il modulo electron, non l'arg.
  await app.evaluate(async (_electron, failAfter) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.TRANSLATE_PAGE]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const P = globalThis.SN_PROVIDERS;
    globalThis.__filoTranslateCalls = 0;
    // Numero di richieste di traduzione servite prima di iniziare a fallire.
    // -1 = non fallire mai (usato per "riparare la rete" e riprendere).
    globalThis.__filoFailAfter = failAfter;
    const origComplete = P.completeWithFallback;
    P.completeWithFallback = async (args) => {
      const { messages } = args;
      const last = [...messages].reverse().find((m) => typeof m.content === 'string');
      const prompt = (last && last.content) || '';
      if (prompt.indexOf('@@@SN_SEP@@@') < 0) return origComplete(args);
      globalThis.__filoTranslateCalls++;
      const cap = globalThis.__filoFailAfter;
      if (cap >= 0 && globalThis.__filoTranslateCalls > cap) {
        // Guasto di rete "vero": è la forma che arriva dal fetch di Node.
        throw new Error('fetch failed');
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
      return {
        text: chunk.split(/\n?@@@SN_SEP@@@\n?/).map((p) => `IT ${p}`).join(SEP),
        provider: 'test', model: 'test-translate', usage: {},
      };
    };
  }, failAfter);
}

const translatedCount = (page) => page.evaluate(() => document.querySelectorAll('[data-sn-translated="1"]').length);
const repairProvider = (app) => app.evaluate(() => { globalThis.__filoFailAfter = -1; });

test('traduzione interrotta: lo dice in italiano, con quanto ne manca, e NON dice "Pagina tradotta"', async ({ app, openTab, testServer }) => {
  await stubFlakyTranslationProvider(app, 1);   // solo la prima richiesta va a buon fine
  const page = await testServer.openReady(openTab, LONG);
  await watchToasts(page);
  await clickTranslateIcon(app);

  // Precondizione dello scenario: la pagina è tradotta SOLO in parte.
  await expect.poll(() => translatedCount(page), { timeout: 30000 }).toBeGreaterThan(0);
  await expect.poll(() => translatedCount(page), { timeout: 30000 }).toBeLessThan(41);

  const stopped = async () => (await toasts(page)).find((t) => t.startsWith('Traduzione interrotta dopo '));
  await expect.poll(stopped, { timeout: 30000 }).toBeTruthy();

  const msg = await stopped();
  // Dice quanto ne manca (…dopo N blocchi su M) e come riprendere.
  expect(msg).toMatch(/Traduzione interrotta dopo \d+ blocchi su \d+\./);
  expect(msg).toContain('riprenderla dall\'icona Traduci della barra laterale');
  // Motivo tradotto per l'utente, MAI il messaggio grezzo del provider.
  expect(msg).toContain('rete');
  const all = await toasts(page);
  expect(all.join(' | ')).not.toContain('fetch failed');
  // La bugia da cui nasce la segnalazione: "Pagina tradotta" a traduzione monca.
  expect(all).not.toContain('Pagina tradotta');

  await page.screenshot({ path: 'tests/.shots/translate-page-stopped.png' }).catch(() => {});
});

test('traduzione interrotta: si riprende dalla barra laterale e i blocchi già tradotti non si ripagano', async ({ app, openTab, testServer }) => {
  await stubFlakyTranslationProvider(app, 1);
  const page = await testServer.openReady(openTab, LONG);
  await watchToasts(page);
  await clickTranslateIcon(app);

  await expect.poll(() => translatedCount(page), { timeout: 30000 }).toBeGreaterThan(0);
  await expect.poll(async () => (await toasts(page)).some((t) => t.startsWith('Traduzione interrotta')), { timeout: 30000 }).toBe(true);
  const doneBefore = await translatedCount(page);
  expect(doneBefore).toBeLessThan(41);

  // L'icona propone di RIPRENDERE, non di buttare via quel che c'è.
  const icon = await iconaTraduci(app);
  await expect(icon).toHaveAttribute('aria-label', 'Riprendi traduzione');

  await repairProvider(app);
  await icon.click();

  // SUCCESSO: la pagina finisce di tradursi (titolo + tutti i paragrafi).
  await expect(page.locator('#head')).toHaveText(/^IT /, { timeout: 60000 });
  for (const id of ['#p0', '#p20', '#p39']) {
    await expect(page.locator(id)).toHaveText(/^IT /, { timeout: 60000 });
  }
  await expect.poll(() => translatedCount(page), { timeout: 60000 }).toBe(41);
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 60000 }).toBe(true);

  // …e NESSUN blocco è stato tradotto due volte: la ripresa non rimanda al
  // modello (né rifa pagare) ciò che era già in italiano. Un secondo giro sui
  // già-tradotti lascerebbe "IT IT ".
  const doubled = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-sn-translated="1"]'))
      .filter((el) => /^IT\s+IT\s/.test(el.textContent || '')).length);
  expect(doubled).toBe(0);
});

test('traduzione interrotta: si può comunque tornare all’originale', async ({ app, openTab, testServer }) => {
  await stubFlakyTranslationProvider(app, 1);
  const page = await testServer.openReady(openTab, LONG);
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect.poll(() => translatedCount(page), { timeout: 30000 }).toBeGreaterThan(0);
  await expect.poll(async () => (await toasts(page)).some((t) => t.startsWith('Traduzione interrotta')), { timeout: 30000 }).toBe(true);

  // Nello stato "a metà" l'icona serve a riprendere: il ritorno all'originale
  // deve restare raggiungibile come voce del menu.
  await page.locator('#p0').click({ button: 'right', position: { x: 5, y: 5 } });
  const menu = menuDi(page).locator('.sn-menu');
  await expect(menu).toBeVisible();
  // Traccia ispezionabile: il menu nello stato "traduzione a metà".
  await page.screenshot({ path: 'tests/.shots/translate-page-partial-menu.png' }).catch(() => {});
  await menu.getByText('Mostra originale', { exact: true }).first().click();

  await expect(page.locator('#p0')).toHaveText(/^Paragraph number 0 /);
  await expect.poll(() => translatedCount(page)).toBe(0);

  // Tornati all'originale, l'icona ripropone "Traduci" (non "Riprendi").
  await expect(await iconaTraduci(app)).toHaveAttribute('aria-label', 'Traduci');
});

// ───────────────────────────────────────────────────────────────────────────
// #439 — i "componenti isolati" dei siti moderni.
//
// Un sito può costruire pezzi di pagina dentro un contenitore a parte (shadow
// DOM). Chi si ferma all'albero principale non li vede mai: restavano in
// lingua originale mentre il resto cambiava, e l'avviso diceva comunque
// "Pagina tradotta".
//
// Le due metà del comportamento giusto:
//  1) i componenti APERTI si traducono come il resto della pagina (e tornano
//     indietro con "Mostra originale");
//  2) i componenti CHIUSI non li può leggere nessuno script: lì l'unica cosa
//     giusta è dirlo — "tradotta solo in parte", mai "Pagina tradotta".
// ───────────────────────────────────────────────────────────────────────────

const SHADOW_OPEN = `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <h1 id="plain">A plain heading outside any component</h1>
  <open-card></open-card>
  <slot-card><span id="slotted">Text passed into the component by the page</span></slot-card>
  <script>
    customElements.define('open-card', class extends HTMLElement {
      connectedCallback() {
        const r = this.attachShadow({ mode: 'open' });
        r.innerHTML = '<h2 id="shTitle">Headline living inside a component</h2>'
          + '<p id="shBody">Body text of the isolated component, long enough to matter.</p>';
      }
    });
    customElements.define('slot-card', class extends HTMLElement {
      connectedCallback() {
        const r = this.attachShadow({ mode: 'open' });
        r.innerHTML = '<div id="shWrap">Wrapper label of the card <slot></slot></div>';
      }
    });
  </script>
</body></html>`;

const SHADOW_CLOSED = `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <h1 id="plain">A plain heading outside any component</h1>
  <closed-card></closed-card>
  <script>
    customElements.define('closed-card', class extends HTMLElement {
      connectedCallback() {
        const r = this.attachShadow({ mode: 'closed' });
        r.innerHTML = '<h2>Headline locked inside a closed component</h2>'
          + '<p>Body text nobody outside the component can read.</p>';
      }
    });
  </script>
</body></html>`;

test('traduce anche il testo dentro i componenti isolati della pagina', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, SHADOW_OPEN);
  await watchToasts(page);
  await clickTranslateIcon(app);

  await expect(page.locator('#plain')).toHaveText(/^IT /);
  // Il cuore della segnalazione: titolo e paragrafo DENTRO il componente.
  await expect(page.locator('#shTitle')).toHaveText(/^IT /);
  await expect(page.locator('#shBody')).toHaveText(/^IT /);
  // Anche l'etichetta del componente che ospita testo passato dalla pagina…
  await expect(page.locator('#shWrap')).toHaveText(/IT Wrapper label/);
  // …e il testo passato dalla pagina, tradotto UNA volta sola (se lo si
  // contasse due volte — una nell'albero, una nel componente — resterebbe
  // "IT IT ").
  await expect(page.locator('#slotted')).toHaveText(/^IT /);
  await expect(page.locator('#slotted')).not.toHaveText(/^IT\s+IT\s/);

  await page.screenshot({ path: 'tests/.shots/translate-page-shadow.png' }).catch(() => {});
  expect(await toasts(page)).toContain('Pagina tradotta');
});

test('"Mostra originale" rimette a posto anche i componenti isolati', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, SHADOW_OPEN);
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect(page.locator('#shTitle')).toHaveText(/^IT /);

  await clickTranslateIcon(app);
  await expect(page.locator('#shTitle')).toHaveText('Headline living inside a component');
  await expect(page.locator('#shBody')).toHaveText('Body text of the isolated component, long enough to matter.');
  await expect(page.locator('#slotted')).toHaveText('Text passed into the component by the page');
  await expect(page.locator('#plain')).toHaveText('A plain heading outside any component');
});

test('componente chiuso: dice che la pagina è tradotta solo in parte, non "Pagina tradotta"', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, SHADOW_CLOSED);
  await watchToasts(page);
  await clickTranslateIcon(app);

  // Quel che è raggiungibile viene tradotto lo stesso.
  await expect(page.locator('#plain')).toHaveText(/^IT /);

  const partial = async () => (await toasts(page)).find((t) => t.startsWith('Pagina tradotta solo in parte'));
  await expect.poll(partial, { timeout: 30000 }).toBeTruthy();
  expect(await partial()).toContain('restano nella lingua originale');
  // La bugia da cui nasce la segnalazione.
  expect(await toasts(page)).not.toContain('Pagina tradotta');
  await page.screenshot({ path: 'tests/.shots/translate-page-closed-component.png' }).catch(() => {});
});

// ───────────────────────────────────────────────────────────────────────────
// Pagina PIÙ LUNGA del tetto di blocchi che un giro riesce a prendere.
//
// L'estrazione si ferma a un tetto (migliaia di blocchi): oltre quel punto il
// testo resta in lingua originale. Finché il tetto era invisibile, il conto
// finale considerava "tutto" solo ciò che era stato raccolto e l'avviso diceva
// "Pagina tradotta" con la coda della pagina ancora in inglese — la stessa
// bugia di #407, su un'altra causa.
//
// Comportamento giusto: dirlo, e finire il lavoro alla ripresa.
// ───────────────────────────────────────────────────────────────────────────

// 2100 blocchi: sopra il tetto (2000) ma abbastanza corti da tenere il test
// veloce (il modello è stubbato: conta il numero di blocchi, non i caratteri).
const HUGE = `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <h1 id="head">A gigantic English page</h1>
  ${Array.from({ length: 2100 }, (_, i) => `<div id="b${i}">Block number ${i} of this page.</div>`).join('\n  ')}
</body></html>`;

test('pagina più lunga del tetto: lo dice e la ripresa la finisce', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, HUGE);
  await watchToasts(page);
  await clickTranslateIcon(app);

  // Precondizione: il primo giro si ferma al tetto, la coda resta in inglese.
  await expect.poll(() => translatedCount(page), { timeout: 120000 }).toBeGreaterThan(1000);
  // Gli avvisi si leggono quando il primo giro ha FINITO. Leggerli al mille-esimo
  // blocco vuol dire leggerli a lavoro in corso, e l'unico avviso sullo schermo
  // è ancora quello di avanzamento.
  await expect
    .poll(async () => (await toasts(page)).join(' | ').includes('Riprendi dall\'icona Traduci della barra laterale'), { timeout: 120000 })
    .toBe(true);
  await expect(page.locator('#b2099')).toHaveText('Block number 2099 of this page.');

  // La bugia: mai "Pagina tradotta" con la coda ancora in lingua originale.
  expect(await toasts(page)).not.toContain('Pagina tradotta');

  // L'icona offre di RIPRENDERE (non di buttare via i blocchi già tradotti).
  const icon = await iconaTraduci(app);
  await expect(icon).toHaveAttribute('aria-label', 'Riprendi traduzione');
  await icon.click();

  // SUCCESSO dal punto di vista dell'utente: la pagina finisce in italiano.
  await expect(page.locator('#b2099')).toHaveText(/^IT /, { timeout: 120000 });
  await expect(page.locator('#b0')).toHaveText(/^IT /);
  await expect(page.locator('#head')).toHaveText(/^IT /);
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 120000 }).toBe(true);

  // Nessun blocco pagato due volte.
  const doubled = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-sn-translated="1"]'))
      .filter((el) => /^IT\s+IT\s/.test(el.textContent || '')).length);
  expect(doubled).toBe(0);
});

// D61 (#1290) — a tetto pieno il posto va prima a quel che si vede: le sezioni chiuse in cima alla pagina non si
// mangiano il testo in vista, restano loro per la ripresa.
const HUGE_CHIUSE = `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <details id="menu"><summary>Menu</summary>
  ${Array.from({ length: 300 }, (_, i) => `<div id="h${i}">Hidden menu entry ${i} of the site.</div>`).join('\n  ')}
  </details>
  ${Array.from({ length: 1900 }, (_, i) => `<div id="v${i}">Visible block number ${i} of this page.</div>`).join('\n  ')}
</body></html>`;

test('pagina più lunga del tetto con sezioni chiuse in cima: il primo giro traduce tutto quel che si vede', async ({ app, openTab, testServer }) => {
  test.setTimeout(240000);
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, HUGE_CHIUSE);
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect
    .poll(async () => (await toasts(page)).join(' | ').includes('Riprendi dall\'icona Traduci della barra laterale'), { timeout: 120000 })
    .toBe(true);
  await expect(page.locator('#v1899')).toHaveText(/^IT /);
  await expect(page.locator('#v0')).toHaveText(/^IT /);
  // Quello che resta per la ripresa sta nella sezione chiusa.
  await expect(page.locator('#h299')).toHaveText('Hidden menu entry 299 of the site.');
});

test('"Mostra originale" riporta indietro tutta la pagina, link compresi', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, ARTICLE);
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect(page.locator('#title')).toHaveText(/^IT /);
  await expect(page.locator('#rel1')).toHaveText(/^IT /);

  await clickTranslateIcon(app);
  await expect(page.locator('#title')).toHaveText('The end of an era in European football');
  await expect(page.locator('#summary')).toHaveText('A short standfirst explaining what this article is about.');
  await expect(page.locator('#rel1')).toHaveText('Another English headline');
  await expect(page.locator('#inlink')).toHaveText('linked phrase');
  await expect(page.locator('#p2')).toHaveText('Second paragraph with a linked phrase inside it.');
  await expect(page.locator('#p2 a#inlink')).toHaveAttribute('href', '#x');
});

// #2298 — un messaggio di forum può portare attributi data-* scelti da chi scrive: il ritorno all'originale non deve
// trasformarli in codice della pagina.
const PLANTED = `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <h1 id="head">A forum thread about European football</h1>
  <p id="post">First reply in the thread, long enough to be translated.</p>
  <div id="bait" data-sn-translated="1" data-sn-original="spoofed text"
    data-sn-original-html="&lt;img id=&quot;pwn&quot; src=&quot;x&quot; onerror=&quot;window.__x=1&quot;&gt;">Reply from a stranger</div>
</body></html>`;

test('"Mostra originale" non esegue l’HTML che la pagina ha messo in un attributo', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, PLANTED);
  await clickTranslateIcon(app);
  await expect(page.locator('#post')).toHaveText(/^IT /);

  await clickTranslateIcon(app);
  await expect(page.locator('#post')).toHaveText('First reply in the thread, long enough to be translated.');
  await expect(page.locator('#head')).toHaveText('A forum thread about European football');
  // Il tempo per un caricamento d'immagine fallito: senza la correzione qui il gestore della pagina è già partito.
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.__x)).toBeUndefined();
  await expect(page.locator('#pwn')).toHaveCount(0);
  await expect(page.locator('#bait')).toHaveText('Reply from a stranger');
});

// ───────────────────────────────────────────────────────────────────────────
// #407 (secondo giro) — testo che si LEGGE ma non sta nel testo.
//
// Il grigio dentro un campo di ricerca, il suggerimento che compare fermando il
// mouse, la descrizione di un'immagine, le voci di un menu a tendina: sono
// etichette che l'utente vede sullo schermo. Restavano in inglese mentre
// l'avviso diceva "Pagina tradotta" — la stessa bugia della segnalazione.
//
// La riga di confine: si traduce ciò che si LEGGE, mai ciò che il sito RIMANDA
// INDIETRO (il valore di un campo, il valore inviato da una voce di menu).
// ───────────────────────────────────────────────────────────────────────────

const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

const LABELS = `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <h1 id="head">An English article with labels outside the body text</h1>
  <input id="search" type="search" placeholder="Search the whole archive">
  <button id="more" title="Open the full story">More</button>
  <img id="pic" src="${PIXEL}" alt="A photo of the empty stadium">
  <select id="pick">
    <option id="o1" value="a">First option label</option>
    <option id="o2" value="b">Second option label</option>
  </select>
  <a id="icon" href="#z" aria-label="Share this article"><span>·</span></a>
  <form id="form" action="#">
    <input id="q" name="q" type="text" value="do not touch this value" placeholder="Type your query here">
  </form>
</body></html>`;

const labelState = (page) => page.evaluate(() => ({
  placeholder: document.getElementById('search').getAttribute('placeholder'),
  title: document.getElementById('more').getAttribute('title'),
  alt: document.getElementById('pic').getAttribute('alt'),
  ariaLabel: document.getElementById('icon').getAttribute('aria-label'),
  // `label` è ciò che il menu a tendina MOSTRA; `value` e il testo sono ciò
  // che il modulo invia.
  optionLabels: Array.from(document.querySelectorAll('#pick option')).map((o) => o.label),
  optionValues: Array.from(document.querySelectorAll('#pick option')).map((o) => o.value),
  optionTexts: Array.from(document.querySelectorAll('#pick option')).map((o) => o.textContent),
  fieldValue: document.getElementById('q').value,
  fieldPlaceholder: document.getElementById('q').getAttribute('placeholder'),
  hasLabelAttr: Array.from(document.querySelectorAll('#pick option')).map((o) => o.hasAttribute('label')),
}));

test('traduce anche le etichette che non stanno nel testo (campi, suggerimenti, immagini, menu a tendina)', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, LABELS);
  await watchToasts(page);
  await clickTranslateIcon(app);

  await expect(page.locator('#head')).toHaveText(/^IT /);
  await expect.poll(async () => (await labelState(page)).placeholder, { timeout: 30000 }).toMatch(/^IT /);

  const after = await labelState(page);
  expect(after.placeholder).toBe('IT Search the whole archive');
  expect(after.title).toBe('IT Open the full story');
  expect(after.alt).toBe('IT A photo of the empty stadium');
  expect(after.ariaLabel).toBe('IT Share this article');
  expect(after.fieldPlaceholder).toBe('IT Type your query here');
  // Le voci del menu a tendina si LEGGONO in italiano…
  expect(after.optionLabels).toEqual(['IT First option label', 'IT Second option label']);
  // …e ciò che il modulo invia non è cambiato di una virgola.
  expect(after.optionValues).toEqual(['a', 'b']);
  expect(after.optionTexts).toEqual(['First option label', 'Second option label']);
  expect(after.fieldValue).toBe('do not touch this value');

  // L'avviso può dire "Pagina tradotta" perché adesso è vero.
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);
  await page.screenshot({ path: 'tests/.shots/translate-page-labels.png' }).catch(() => {});
});

test('"Mostra originale" rimette a posto anche le etichette', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, LABELS);
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect.poll(async () => (await labelState(page)).placeholder, { timeout: 30000 }).toMatch(/^IT /);

  await clickTranslateIcon(app);
  await expect(page.locator('#head')).toHaveText('An English article with labels outside the body text');

  const back = await labelState(page);
  expect(back.placeholder).toBe('Search the whole archive');
  expect(back.title).toBe('Open the full story');
  expect(back.alt).toBe('A photo of the empty stadium');
  expect(back.ariaLabel).toBe('Share this article');
  expect(back.fieldPlaceholder).toBe('Type your query here');
  expect(back.optionLabels).toEqual(['First option label', 'Second option label']);
  // L'etichetta l'avevamo aggiunta noi: tornando all'originale sparisce, non
  // resta un attributo finto addosso alla pagina.
  expect(back.hasLabelAttr).toEqual([false, false]);
});

// ───────────────────────────────────────────────────────────────────────────
// #407 (secondo giro) — testo che il sito aggiunge DOPO la traduzione.
//
// È la normalità sulle pagine che si allungano scorrendo e su quelle che
// cambiano schermata senza ricaricare. Prima, a traduzione finita il menu
// offriva solo "Mostra originale": per avere in italiano le righe arrivate dopo
// bisognava tornare all'originale e RIPAGARE tutta la pagina.
// ───────────────────────────────────────────────────────────────────────────

const FEED = `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <h1 id="head">A feed that keeps growing while you scroll it</h1>
  <div id="feed">
    <div class="row" id="r0">First row of the feed, written in English.</div>
    <div class="row" id="r1">Second row of the feed, written in English.</div>
    <div class="row" id="r2">Third row of the feed, written in English.</div>
  </div>
  <script>
    window.__addRows = (n) => {
      const feed = document.getElementById('feed');
      for (let i = 0; i < n; i++) {
        const d = document.createElement('div');
        d.id = 'later' + i;
        d.className = 'row';
        d.textContent = 'Row number ' + i + ' arrived after the translation was done.';
        feed.appendChild(d);
      }
    };
  </script>
</body></html>`;

const blocksSent = (app) => app.evaluate(() => globalThis.__filoTranslateBlocks);

test('il testo comparso dopo la traduzione si traduce dalla barra laterale, senza ripagare il resto', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, FEED);
  await watchToasts(page);
  await clickTranslateIcon(app);

  await expect(page.locator('#r2')).toHaveText(/^IT /, { timeout: 30000 });
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);
  const paidFirst = await blocksSent(app);

  // Il sito allunga la pagina: sei righe nuove, in inglese.
  await page.evaluate(() => window.__addRows(6));
  await expect(page.locator('#later5')).toHaveText(/^Row number 5 /);

  // Anche in questo stato si deve poter rinunciare e tornare all'originale, dal tasto destro.
  await page.locator('#head').click({ button: 'right', position: { x: 5, y: 5 } });
  const menu = menuDi(page).locator('.sn-menu');
  await expect(menu).toBeVisible();
  await expect(menu.getByText('Mostra originale', { exact: true }).first()).toBeVisible();
  await page.screenshot({ path: 'tests/.shots/translate-page-new-content-menu.png' }).catch(() => {});
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);

  // L'icona se ne accorge e offre di tradurre SOLO quelle.
  const icon = await iconaTraduci(app);
  await expect(icon).toHaveAttribute('aria-label', 'Traduci il testo nuovo');
  await icon.click();

  // SUCCESSO per l'utente: le righe nuove sono in italiano…
  for (const id of ['#later0', '#later3', '#later5']) {
    await expect(page.locator(id)).toHaveText(/^IT /, { timeout: 60000 });
  }
  // …e quelle di prima non sono state tradotte due volte.
  const doubled = await page.evaluate(() => Array.from(document.querySelectorAll('[data-sn-translated="1"]'))
    .filter((el) => /^IT\s+IT\s/.test(el.textContent || '')).length);
  expect(doubled).toBe(0);

  // Il conto che l'utente paga: al modello sono andate SOLO le sei righe nuove.
  expect(await blocksSent(app) - paidFirst).toBe(6);

  // Finito il secondo giro l'avviso torna a dire il vero, e l'icona torna a
  // offrire il ritorno all'originale.
  await expect.poll(async () => (await toasts(page)).filter((t) => t === 'Pagina tradotta').length, { timeout: 60000 }).toBeGreaterThan(1);
  await expect(await iconaTraduci(app)).toHaveAttribute('aria-label', 'Mostra originale');
});

test('il testo comparso dopo torna in inglese con tutto il resto', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, FEED);
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect(page.locator('#r2')).toHaveText(/^IT /, { timeout: 30000 });

  await page.evaluate(() => window.__addRows(2));
  const icon = await iconaTraduci(app);
  await expect(icon).toHaveAttribute('aria-label', 'Traduci il testo nuovo');
  await icon.click();
  await expect(page.locator('#later1')).toHaveText(/^IT /, { timeout: 60000 });

  await clickTranslateIcon(app);
  await expect(page.locator('#later1')).toHaveText('Row number 1 arrived after the translation was done.');
  await expect(page.locator('#r0')).toHaveText('First row of the feed, written in English.');
  await expect.poll(() => translatedCount(page)).toBe(0);
});

// Stesso caso, ma il contenuto nuovo arriva DENTRO un componente del sito
// (#439 + #407): una sentinella che guarda solo il documento non vede oltre il
// confine del componente, e sui siti a componenti è proprio lì che il contenuto
// cambia.
const SHADOW_FEED = `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <h1 id="plain">A page whose feed lives inside a component</h1>
  <feed-card></feed-card>
  <script>
    customElements.define('feed-card', class extends HTMLElement {
      connectedCallback() {
        const r = this.attachShadow({ mode: 'open' });
        r.innerHTML = '<div id="fTitle">Headline living inside a component</div><div id="fRows"></div>';
        window.__addShadowRows = (n) => {
          const rows = r.getElementById('fRows');
          for (let i = 0; i < n; i++) {
            const d = document.createElement('div');
            d.id = 'srow' + i;
            d.textContent = 'Component row ' + i + ' that arrived after the translation.';
            rows.appendChild(d);
          }
        };
      }
    });
  </script>
</body></html>`;

test('anche il testo che arriva dentro un componente del sito si può tradurre dopo', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, SHADOW_FEED);
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect(page.locator('#fTitle')).toHaveText(/^IT /, { timeout: 30000 });
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);

  await page.evaluate(() => window.__addShadowRows(3));
  await expect(page.locator('#srow2')).toHaveText(/^Component row 2 /);

  const icon = await iconaTraduci(app);
  await expect(icon).toHaveAttribute('aria-label', 'Traduci il testo nuovo');
  await icon.click();

  await expect(page.locator('#srow0')).toHaveText(/^IT /, { timeout: 60000 });
  await expect(page.locator('#srow2')).toHaveText(/^IT /, { timeout: 60000 });
});

// ───────────────────────────────────────────────────────────────────────────
// #407 (terzo giro) — quello che resta in lingua originale sotto un avviso che
// dice "Pagina tradotta". Cinque strade diverse per la stessa bugia:
//
//  1) il testo che il sito carica MENTRE la traduzione lavora (scorrere
//     aspettando è il comportamento normale, non il caso limite);
//  2) il testo già nella pagina ma ripiegato quando la traduzione parte: chi
//     lo apre dopo se lo trova in inglese, e il sito non ha aggiunto niente;
//  3) le scritte sui bottoni dei moduli, che si leggono a occhio come il
//     titolo della segnalazione;
//  4) l'avviso onesto che scatta a vuoto: "tradotta solo in parte" su una
//     pagina tradotta tutta manda l'utente a cercare inglese che non c'è;
//  5) chiedere l'originale mentre lavora: se l'utente dice di tornare indietro,
//     ci deve tornare e restarci.
// ───────────────────────────────────────────────────────────────────────────

// Il sito allunga la pagina NEL MOMENTO in cui la traduzione comincia a
// sostituire testo: è quello che si vede scorrendo mentre si aspetta.
const DURING = `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <h1 id="head">A feed that keeps loading while you wait</h1>
  <div id="feed">
    <div class="row" id="r0">First row of the feed, written in English.</div>
    <div class="row" id="r1">Second row of the feed, written in English.</div>
    <div class="row" id="r2">Third row of the feed, written in English.</div>
  </div>
  <script>
    const obs = new MutationObserver(() => {
      if (!document.querySelector('[data-sn-translated]')) return;
      obs.disconnect();
      const feed = document.getElementById('feed');
      for (let i = 0; i < 4; i++) {
        const d = document.createElement('div');
        d.id = 'dur' + i;
        d.className = 'row';
        d.textContent = 'Row number ' + i + ' loaded while the translation was still running.';
        feed.appendChild(d);
      }
    });
    obs.observe(document.documentElement, { childList: true, subtree: true, attributes: true });
  </script>
</body></html>`;

test('il testo che arriva MENTRE traduce non resta in inglese', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app, 300);
  const page = await testServer.openReady(openTab, DURING);
  await watchToasts(page);
  await clickTranslateIcon(app);

  // SUCCESSO per chi guarda lo schermo: anche le righe caricate durante
  // l'attesa sono in italiano, senza dover ricliccare niente.
  for (const id of ['#dur0', '#dur2', '#dur3']) {
    await expect(page.locator(id)).toHaveText(/^IT /, { timeout: 60000 });
  }
  await expect(page.locator('#r0')).toHaveText(/^IT /);

  // Nessun blocco pagato due volte dal giro in più.
  const doubled = await page.evaluate(() => Array.from(document.querySelectorAll('[data-sn-translated="1"]'))
    .filter((el) => /^IT\s+IT\s/.test(el.textContent || '')).length);
  expect(doubled).toBe(0);

  // E l'avviso può dire "Pagina tradotta" perché adesso è vero.
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 60000 }).toBe(true);
  await page.screenshot({ path: 'tests/.shots/translate-page-during.png' }).catch(() => {});
});

// Testo già presente ma RIPIEGATO quando la traduzione parte. Il sito non
// aggiunge niente: è l'utente che lo scopre — e per lui è la stessa cosa.
const COLLAPSED = `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <h1 id="head">An article with a section folded away</h1>
  <p id="p1">The visible paragraph of the article, long enough to be picked up.</p>
  <button id="toggle" onclick="document.getElementById('more').hidden = false">Show more</button>
  <div id="more" hidden>
    <h2 id="mtitle">The headline hidden inside the folded section</h2>
    <p id="mbody">The body of the folded section, written in English like the rest.</p>
  </div>
</body></html>`;

// #1290.2 — con «solo quando le apro» la sezione che l'utente apre si traduce da sola, senza un clic su Traduci.
test('solo quando apro: la sezione ripiegata che si apre DOPO si traduce da sola, senza rifare il resto', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  await soloQuandoApro(app);
  const page = await testServer.openReady(openTab, COLLAPSED);
  await watchToasts(page);
  await clickTranslateIcon(app);

  await expect(page.locator('#p1')).toHaveText(/^IT /, { timeout: 30000 });
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);
  const paidFirst = await blocksSent(app);
  expect(await page.locator('#mtitle').textContent()).toBe('The headline hidden inside the folded section');
  const avvisiPrima = (await toasts(page)).length;

  // L'utente apre la fisarmonica: entro i 2 s promessi dalle Preferenze è in italiano, senza toccare altro.
  await page.locator('#toggle').click();
  await expect(page.locator('#mtitle')).toHaveText(/^IT /, { timeout: 4000 });
  await expect(page.locator('#mbody')).toHaveText(/^IT /, { timeout: 4000 });
  // Al modello sono andati SOLO i due blocchi scoperti adesso.
  expect(await blocksSent(app) - paidFirst).toBe(2);
  const doubled = await page.evaluate(() => Array.from(document.querySelectorAll('[data-sn-translated="1"]'))
    .filter((el) => /^IT\s+IT\s/.test(el.textContent || '')).length);
  expect(doubled).toBe(0);
  // Fatto da sola, senza un avviso a ogni sezione aperta: l'icona torna all'originale.
  expect((await toasts(page)).slice(avvisiPrima)).toEqual([]);
  await expect(await iconaTraduci(app)).toHaveAttribute('aria-label', 'Mostra originale');
});

// #505 — il sito sceglie COME ripiegare una sezione, e quella scelta non deve
// cambiare né il comportamento né il conto: far sparire il riquadro, lasciarlo
// al browser (<details>) o schiacciarlo a zero e ritagliarlo sono la stessa
// cosa per chi guarda lo schermo. Prima l'ultimo caso veniva tradotto subito e
// pagato anche da chi non l'avrebbe mai aperto.
const FOLDS = `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <h1 id="head">One gesture, three ways of folding a section away</h1>
  <p id="visible">The paragraph anyone can read without opening anything at all.</p>

  <button id="t1" onclick="document.getElementById('gone').style.display='block'">Open the first one</button>
  <div id="gone" style="display:none">
    <p id="gbody">The body of the section the site makes disappear entirely.</p>
  </div>

  <button id="t2" onclick="document.getElementById('squashed').style.maxHeight='500px'">Open the second one</button>
  <div id="squashed" style="max-height:0;overflow:hidden">
    <p id="sbody">The body of the section the site squashes down to nothing.</p>
  </div>

  <details id="det">
    <summary id="dsum">Open the third one</summary>
    <p id="detbody">The body of the section the browser folds away by itself.</p>
  </details>
</body></html>`;

const foldedTexts = (page) => page.evaluate(() => ({
  gone: document.getElementById('gbody').textContent || '',
  squashed: document.getElementById('sbody').textContent || '',
  details: document.getElementById('detbody').textContent || '',
}));

async function traduciIlTestoNuovo(app) {
  const icon = await iconaTraduci(app);
  await expect(icon).toHaveAttribute('aria-label', 'Traduci il testo nuovo');
  await icon.click();
}

test('solo quando apro: ripiegata, schiacciata a zero o lasciata al browser, una sezione chiusa vale come le altre', async ({ app, openTab, testServer }) => {
  test.setTimeout(180000);
  await stubTranslationProvider(app);
  await soloQuandoApro(app);
  const page = await testServer.openReady(openTab, FOLDS);
  await watchToasts(page);
  await clickTranslateIcon(app);

  await expect(page.locator('#visible')).toHaveText(/^IT /, { timeout: 30000 });
  await expect(page.locator('#dsum')).toHaveText(/^IT /, { timeout: 30000 });
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);

  // Nessuna delle tre sezioni chiuse è stata pagata: quello che l'utente non
  // vede non si traduce, comunque il sito abbia scelto di chiuderlo.
  const before = await foldedTexts(page);
  expect(before.gone).not.toMatch(/^IT /);
  expect(before.squashed).not.toMatch(/^IT /);
  expect(before.details).not.toMatch(/^IT /);

  // …e aprendole si traducono da sole (#1290.2), allo stesso prezzo: un blocco per sezione.
  let paid = await blocksSent(app);
  for (const [open, body] of [['#t1', '#gbody'], ['#t2', '#sbody'], ['#dsum', '#detbody']]) {
    await page.locator(open).click();
    await expect(page.locator(body)).toHaveText(/^IT /, { timeout: 4000 });
    const now = await blocksSent(app);
    expect(now - paid).toBe(1);
    paid = now;
  }

  // Niente pagato due volte lungo la strada.
  const doubled = await page.evaluate(() => Array.from(document.querySelectorAll('[data-sn-translated="1"]'))
    .filter((el) => /^IT\s+IT\s/.test(el.textContent || '')).length);
  expect(doubled).toBe(0);
  await page.screenshot({ path: 'tests/.shots/translate-page-folds.png' }).catch(() => {});
});

// Le scritte sui bottoni dei moduli: su <input> la scritta è `value`. La riga
// di confine passa in mezzo agli input — si traduce ciò che si legge, mai ciò
// che il modulo rimanda indietro (e il valore di un bottone parte solo se il
// bottone ha un `name`).
const FORM_BUTTONS = `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <h1 id="head">A page with the usual three form buttons</h1>
  <form id="f" action="#">
    <input id="b1" type="button" value="Show all comments">
    <input id="b2" type="reset" value="Clear the form">
    <input id="b3" type="submit" value="Send the message">
    <input id="b4" type="submit" name="action" value="Save the draft">
  </form>
</body></html>`;

const buttonValues = (page) => page.evaluate(() => ['b1', 'b2', 'b3', 'b4']
  .map((id) => document.getElementById(id).getAttribute('value')));

test('traduce anche le scritte sui bottoni dei moduli, senza toccare quel che il modulo invia', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, FORM_BUTTONS);
  await watchToasts(page);
  await clickTranslateIcon(app);

  await expect(page.locator('#head')).toHaveText(/^IT /, { timeout: 30000 });
  await expect.poll(async () => (await buttonValues(page))[0], { timeout: 30000 }).toMatch(/^IT /);

  const after = await buttonValues(page);
  expect(after[0]).toBe('IT Show all comments');   // apre qualcosa nella pagina
  expect(after[1]).toBe('IT Clear the form');      // azzera il modulo
  expect(after[2]).toBe('IT Send the message');    // invia, ma senza `name`: non parte niente
  // Con un `name`, quel valore è un dato che il sito riceve: non si tocca.
  expect(after[3]).toBe('Save the draft');
  await page.screenshot({ path: 'tests/.shots/translate-page-buttons.png' }).catch(() => {});

  // E "Mostra originale" le rimette com'erano.
  await clickTranslateIcon(app);
  await expect(page.locator('#head')).toHaveText('A page with the usual three form buttons');
  expect(await buttonValues(page)).toEqual(['Show all comments', 'Clear the form', 'Send the message', 'Save the draft']);
});

// Elementi col trattino nel nome che non nascondono NIENTE: un separatore
// disegnato in CSS e uno spaziatore registrato ma vuoto. Su una pagina così
// "tradotta solo in parte" manda l'utente a cercare inglese che non esiste.
const DECOR = `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <h1 id="head">A page with a decorative divider between the paragraphs</h1>
  <p id="p1">First paragraph of the page, long enough to be picked up by the translation.</p>
  <x-divider></x-divider>
  <fancy-spacer></fancy-spacer>
  <p id="p2">Second paragraph of the page, also long enough to be picked up.</p>
  <style>
    x-divider { display:block; width:600px; height:40px; background:#ccc; }
    fancy-spacer { display:block; width:600px; height:60px; }
  </style>
  <script>customElements.define('fancy-spacer', class extends HTMLElement {});</script>
</body></html>`;

test('un separatore decorativo non fa dire "tradotta solo in parte" a una pagina tradotta tutta', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, DECOR);
  await watchToasts(page);
  await clickTranslateIcon(app);

  await expect(page.locator('#p1')).toHaveText(/^IT /, { timeout: 30000 });
  await expect(page.locator('#p2')).toHaveText(/^IT /);
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);
  // Il falso allarme al contrario: non c'è niente di chiuso, e non va detto.
  expect((await toasts(page)).join(' | ')).not.toContain('solo in parte');
});

// Gli stessi elementi vuoti, nei due posti dove il cursore non arriva: sotto il
// bordo dello schermo (qualsiasi pagina più lunga di una schermata) e trasparenti
// ai clic (come sono disegnate quasi tutte le icone e le decorazioni). Lì la
// prova non si può fare, e "non lo so" non è "è un componente chiuso": la pagina
// è tutta in italiano, e l'avviso deve dirlo.
const DECOR_FUORI_PORTATA = `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <h1 id="head">A page with decorative components out of the cursor reach</h1>
  <p id="p1">First paragraph of the page, long enough to be picked up by the translation.</p>
  <fancy-spacer id="ghost"></fancy-spacer>
  <div style="height:4000px"></div>
  <p id="p2">Second paragraph of the page, also long enough to be picked up.</p>
  <fancy-spacer id="below"></fancy-spacer>
  <style>
    fancy-spacer { display:block; width:120px; height:40px; background:#ccc; }
    #ghost { pointer-events:none; }
  </style>
  <script>customElements.define('fancy-spacer', class extends HTMLElement {});</script>
</body></html>`;

test('decorazioni fuori dallo schermo o trasparenti ai clic: la pagina è tradotta e l’avviso lo dice', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, DECOR_FUORI_PORTATA);
  await watchToasts(page);
  await clickTranslateIcon(app);

  // Non è rimasto fuori niente: tutto il testo della pagina è in italiano.
  await expect(page.locator('#head')).toHaveText(/^IT /, { timeout: 30000 });
  await expect(page.locator('#p1')).toHaveText(/^IT /);
  await expect(page.locator('#p2')).toHaveText(/^IT /);

  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);
  // La bugia rovesciata: mandare a cercare in tutta la pagina dell'inglese che
  // non esiste brucia l'avviso anche per la volta che dirà il vero.
  expect((await toasts(page)).join(' | ')).not.toContain('solo in parte');
});

// L'altra metà della stessa regola: dove il cursore ARRIVA, la prova si fa e
// l'avviso onesto deve uscire lo stesso. Qui un componente chiuso ha la fascia
// centrale coperta da una barra del sito — è il punto dove la sonda guardava, e
// guardando solo lì si sarebbe arresa proprio su un pezzo che è davvero rimasto
// in lingua originale.
const COMPONENTE_COPERTO = `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <h1 id="plain">A plain heading outside any component</h1>
  <div class="wrap"><closed-card></closed-card><div class="bar"></div></div>
  <style>
    .wrap { position:relative; width:600px; }
    .bar { position:absolute; left:0; top:40%; width:100%; height:20%; background:#333; }
  </style>
  <script>
    customElements.define('closed-card', class extends HTMLElement {
      connectedCallback() {
        const r = this.attachShadow({ mode: 'closed' });
        r.innerHTML = '<h2>Headline locked inside a closed component</h2>'
          + '<p>Body text nobody outside the component can read.</p>';
      }
    });
  </script>
</body></html>`;

test('componente chiuso con la fascia centrale coperta: l’avviso onesto esce lo stesso', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, COMPONENTE_COPERTO);
  await watchToasts(page);
  await clickTranslateIcon(app);

  await expect(page.locator('#plain')).toHaveText(/^IT /, { timeout: 30000 });
  const partial = async () => (await toasts(page)).find((t) => t.startsWith('Pagina tradotta solo in parte'));
  await expect.poll(partial, { timeout: 30000 }).toBeTruthy();
  expect(await toasts(page)).not.toContain('Pagina tradotta');
});

// Pagina abbastanza grande da tenere occupate più richieste: serve a chiedere
// l'originale MENTRE il lavoro è ancora in volo.
const SLOW = `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <h1 id="head">A long English article used to stop a translation halfway</h1>
  ${Array.from({ length: 60 }, (_, i) => `<p id="q${i}">Paragraph number ${i} of an article written to be long: it exists so that the translation needs many separate requests, one after the other, and stays busy long enough for someone to change their mind while it is still working on the rest of the page.</p>`).join('\n  ')}
</body></html>`;

test('chiedere l’originale mentre traduce: la pagina torna indietro e ci RESTA', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  // Un modello lento quanto basta perché la barra si apra e l'icona si prema a lavoro ancora in corso.
  await stubTranslationProvider(app, 3000);
  const page = await testServer.openReady(openTab, SLOW);
  await watchToasts(page);
  await clickTranslateIcon(app);

  // Il lavoro è cominciato: qualcosa è già in italiano, il resto è per strada.
  await expect.poll(() => translatedCount(page), { timeout: 60000 }).toBeGreaterThan(0);

  // A lavoro in corso l'icona serve a fermare: trovarci solo "Traduci la pagina" (che non fa niente) sarebbe un
  // vicolo cieco.
  const icon = await iconaTraduci(app);
  await expect(icon).toHaveAttribute('aria-label', 'Mostra originale');
  await icon.click();

  // L'avviso "sto traducendo" sparisce nell'istante in cui si ferma: lasciarlo
  // in vista finché le richieste già spedite si decidono a tornare fa sembrare
  // vivo un lavoro che l'utente ha appena fermato.
  expect(await liveToastTexts(page)).not.toContain('Traduzione pagina');

  // Torna in inglese subito…
  await expect.poll(() => translatedCount(page), { timeout: 15000 }).toBe(0);
  // …e ci resta: il lavoro rimasto in volo non si scarica addosso alla pagina.
  await page.waitForTimeout(8000);
  expect(await translatedCount(page)).toBe(0);
  await expect(page.locator('#q0')).toHaveText(/^Paragraph number 0 /);
  await expect(page.locator('#head')).toHaveText('A long English article used to stop a translation halfway');
  // E nessuno dichiara finito un lavoro che l'utente ha fermato.
  expect((await toasts(page)).join(' | ')).not.toContain('Pagina tradotta');

  // Tornati all'originale, l'icona ripropone "Traduci".
  await expect(await iconaTraduci(app)).toHaveAttribute('aria-label', 'Traduci');
});

// ---------------------------------------------------------------------------
// Il nome della scheda in alto (#407, secondo giro). È l'ultimo pezzo di lingua
// originale che resta sotto gli occhi quando la pagina è tutta in italiano.
// ---------------------------------------------------------------------------

const TITLED = `<!doctype html><html lang="en">
<head><title>The end of an era in European football</title></head>
<body style="font:16px sans-serif;padding:20px">
  <h1 id="head">The end of an era in European football</h1>
  <p id="p1">First paragraph of the body text, long enough to be picked up.</p>
</body></html>`;

test('anche il nome della scheda cambia lingua, e torna indietro con la pagina', async ({ app, shell, openTab, testServer }) => {
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, TITLED);
  await watchToasts(page);
  await clickTranslateIcon(app);

  await expect(page.locator('#head')).toHaveText(/^IT /, { timeout: 30000 });
  // Il titolo del documento è quello che la scheda mostra in alto.
  await expect.poll(() => page.evaluate(() => document.title), { timeout: 30000 }).toMatch(/^IT /);
  // …e la scheda lo mostra davvero: è lì che l'utente lo legge.
  await expect.poll(
    () => shell.evaluate(() => (document.body.innerText || '')),
    { timeout: 15000 },
  ).toMatch(/IT The end of an era/);
  expect(await toasts(page)).toContain('Pagina tradotta');
  // Traccia ispezionabile della scheda in alto (gitignorata).
  await shell.screenshot({ path: 'tests/.shots/translate-page-tab-title.png' }).catch(() => {});

  // Se si può cambiare, si deve poter tornare indietro.
  await clickTranslateIcon(app);
  await expect.poll(() => page.evaluate(() => document.title), { timeout: 15000 })
    .toBe('The end of an era in European football');
});

// ---------------------------------------------------------------------------
// Riquadri incorporati (#407, secondo giro): post incorporati, blocchi
// commenti, moduli di iscrizione. Sono pagine dentro la pagina, e prima
// restavano in inglese sotto la scritta "Pagina tradotta".
// ---------------------------------------------------------------------------

const EMBED_INNER = `<!doctype html><html lang="en"><body style="font:16px sans-serif;margin:0;padding:10px">
  <div id="fhead">A comment thread from the readers of this article</div>
  <p id="fbody">The first comment left by a reader, written in english and long enough to count.</p>
</body></html>`;

const embedPage = (src, attrs = '') => `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <h1 id="head">An article with an embedded box inside it</h1>
  <p id="p1">First paragraph of the body text, long enough to be picked up by the translation.</p>
  <iframe id="emb" src="${src}" ${attrs} style="width:520px;height:220px;border:1px solid #ccc"></iframe>
</body></html>`;

const inFrame = (page, sel) => page.frameLocator('#emb').locator(sel);

// Un riquadro dove nessun Filo risponde alla parola di tradurre: il main non gliela consegna. Il `sandbox` senza
// allow-scripts non basta più a farne uno: il mondo isolato con CSP propria (#1122) ne è esente.
async function senzaFilo(app, url) {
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

test('il testo dentro un riquadro incorporato viene tradotto insieme alla pagina', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, embedPage(testServer.html(EMBED_INNER)));
  await watchToasts(page);
  await clickTranslateIcon(app);

  await expect(page.locator('#p1')).toHaveText(/^IT /, { timeout: 30000 });
  // Il pezzo della segnalazione: quello che sta nel riquadro.
  await expect(inFrame(page, '#fbody')).toHaveText(/^IT /, { timeout: 60000 });
  await expect(inFrame(page, '#fhead')).toHaveText(/^IT /);
  // Tradotta tutta: l'avviso non deve confessare niente.
  await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 30000 })
    .toContain('Pagina tradotta');
  expect((await toasts(page)).join(' | ')).not.toContain('riquadro incorporato');

  // "Mostra originale" riporta indietro anche il riquadro.
  await clickTranslateIcon(app);
  await expect(inFrame(page, '#fbody')).toHaveText(/^The first comment/, { timeout: 30000 });
  await expect(page.locator('#p1')).toHaveText(/^First paragraph/);
});

test('riquadro incorporato di un altro sito: tradotto lo stesso', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  // "blocked.test" è un'ALTRA origine (la fixture la fa risolvere sul
  // loopback): è il caso vero dei post incorporati e dei blocchi commenti, che
  // arrivano sempre da un altro sito.
  const cross = testServer.html(EMBED_INNER).replace('127.0.0.1', 'blocked.test');
  const page = await testServer.openReady(openTab, embedPage(cross));
  await watchToasts(page);
  await clickTranslateIcon(app);

  await expect(page.locator('#p1')).toHaveText(/^IT /, { timeout: 30000 });
  await expect(inFrame(page, '#fbody')).toHaveText(/^IT /, { timeout: 60000 });
  await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 30000 })
    .toContain('Pagina tradotta');
});

// #1438 — toccato dalla pagina mentre carica, il riquadro dello stesso sito arrivava senza Filo e restava in inglese.
test('riquadro dello stesso sito toccato dalla pagina prima che arrivi: tradotto insieme alla pagina', async ({ app, openTab }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  const cornice = embedPage('/riquadro/1').replace('</body>',
    '<script>window.__tocco = typeof document.getElementById("emb").contentWindow.document;</script></body>');
  const sito = await riquadriInRitardo(cornice, EMBED_INNER);
  try {
    const page = await openTab(sito.url);
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 15_000 });
    expect(sito.serviti(), 'il riquadro doveva essere ancora in volo').toBe(0);
    sito.apri();
    await expect(inFrame(page, '#fbody')).toBeVisible({ timeout: 10_000 });
    await watchToasts(page);
    await clickTranslateIcon(app);
    await expect(page.locator('#p1')).toHaveText(/^IT /, { timeout: 30000 });
    await expect(inFrame(page, '#fbody')).toHaveText(/^IT /, { timeout: 60000 });
    await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 30000 }).toContain('Pagina tradotta');
    expect((await toasts(page)).join(' | ')).not.toContain('riquadro incorporato');
  } finally { await sito.chiudi(); }
});

test('riquadro che il sito chiude a chiave col sandbox: Filo ci entra lo stesso e lo traduce', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, embedPage(testServer.html(EMBED_INNER), 'sandbox'));
  await watchToasts(page);
  await clickTranslateIcon(app);

  await expect(inFrame(page, '#fbody')).toHaveText(/^IT /, { timeout: 60000 });
  await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 30000 }).toContain('Pagina tradotta');
  expect((await toasts(page)).join(' | ')).not.toContain('riquadro incorporato');
});

test('riquadro dove nessun Filo risponde: lo dice, invece di dichiarare tradotta la pagina', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  // Il testo resta in inglese e l'utente lo vede: va detto.
  const muto = await senzaFilo(app, testServer.html(EMBED_INNER).replace('127.0.0.1', 'blocked.test'));
  const page = await testServer.openReady(openTab, embedPage(muto));
  await watchToasts(page);
  await clickTranslateIcon(app);

  await expect(page.locator('#p1')).toHaveText(/^IT /, { timeout: 30000 });
  await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 60000 })
    .toContain('riquadro incorporato');
  // Il rettangolo è ancora in inglese: "Pagina tradotta" sarebbe una bugia.
  await expect(inFrame(page, '#fbody')).toHaveText(/^The first comment/);
  // Traccia ispezionabile dell'avviso nuovo accanto al riquadro rimasto in
  // inglese (gitignorata).
  await page.screenshot({ path: 'tests/.shots/translate-page-frame-locked.png' }).catch(() => {});
  const t = await toasts(page);
  expect(t).not.toContain('Pagina tradotta');
});

// ---------------------------------------------------------------------------
// Modello che risponde a vuoto (#407, secondo giro): non è un guasto, e
// l'avviso non deve raccontarne uno.
// ---------------------------------------------------------------------------

// Paragrafi lunghi apposta: così le richieste sono più d'una e il blocco che
// torna vuoto NON si porta dietro tutta la pagina — è il caso vero, dove una
// parte è tradotta e una no.
const LONG_FILLER = 'This is a long english sentence written to fill up a request. ';
const EMPTY_ANSWER_PAGE = `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  ${Array.from({ length: 6 }, (_, i) => `<p id="g${i}">${LONG_FILLER.repeat(9)} Marker number ${i}.</p>`).join('\n  ')}
  <p id="bad">${LONG_FILLER.repeat(9)} ZULU is the word that makes this block come back empty from the model.</p>
</body></html>`;

test('blocchi tornati vuoti dal modello: l’avviso lo dice, invece di "qualcosa è andato storto"', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, EMPTY_ANSWER_PAGE);
  await watchToasts(page);
  await clickTranslateIcon(app);

  const stopped = async () => (await toasts(page)).find((t) => t.startsWith('Traduzione interrotta')) || '';
  await expect.poll(stopped, { timeout: 90000 }).toMatch(/^Traduzione interrotta/);
  const msg = await stopped();
  // La frase giusta esiste già e dice cosa è successo davvero.
  expect(msg).toContain('Alcuni blocchi sono tornati vuoti dal modello');
  // Quella sbagliata non dice niente e contraddice la riga dopo, che invita a
  // riprendere: "riprova" e "puoi riprenderla" non possono stare insieme.
  expect(msg).not.toContain('Qualcosa è andato storto');
  expect(msg).toContain('Puoi riprenderla dall\'icona Traduci della barra laterale');
});

// Riquadro SENZA indirizzo, riempito dalla pagina stessa (about:blank, srcdoc):
// è come nascono i riquadri pubblicitari e parecchi widget. Lì dentro Filo non
// gira, quindi non c'è nessuno a cui passare parola: il testo lo prende chi
// ospita, che è della stessa origine. Se non lo facesse, ogni pagina con un
// riquadro così si prenderebbe l'avviso "una parte è rimasta fuori" a torto.
const INLINE_FRAME = `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <h1 id="head">An article with a box the page fills by itself</h1>
  <p id="p1">First paragraph of the body text, long enough to be picked up by the translation.</p>
  <iframe id="emb" style="width:520px;height:220px;border:1px solid #ccc"></iframe>
  <iframe id="doc" srcdoc="<p id='sbody'>A short english note written inline by the page.</p>" style="width:520px;height:120px;border:1px solid #ccc"></iframe>
  <script>
    const d = document.getElementById('emb').contentDocument;
    d.body.innerHTML = '<p id="fbody">A comment left by a reader of this article, written in english.</p>';
  </script>
</body></html>`;

test('riquadro riempito dalla pagina stessa: tradotto, e nessun falso allarme', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, INLINE_FRAME);
  await watchToasts(page);
  await clickTranslateIcon(app);

  await expect(page.locator('#p1')).toHaveText(/^IT /, { timeout: 30000 });
  await expect(page.frameLocator('#emb').locator('#fbody')).toHaveText(/^IT /, { timeout: 30000 });
  await expect(page.frameLocator('#doc').locator('#sbody')).toHaveText(/^IT /, { timeout: 30000 });
  await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 30000 })
    .toContain('Pagina tradotta');
  // Niente è rimasto fuori: dirlo manderebbe l'utente a cercare del testo in
  // lingua originale che non c'è.
  expect((await toasts(page)).join(' | ')).not.toContain('riquadro incorporato');

  // E si torna indietro anche lì dentro.
  await clickTranslateIcon(app);
  await expect(page.frameLocator('#emb').locator('#fbody')).toHaveText(/^A comment left/, { timeout: 30000 });
  await expect(page.frameLocator('#doc').locator('#sbody')).toHaveText(/^A short english note/);
});

// ───────────────────────────────────────────────────────────────────────────
// #407 (terzo giro) — chi ha disegnato questo pezzo di pagina?
//
// La UI che Filo aggiunge alla pagina (menu, avvisi, popup) non si traduce: è
// già nella lingua dell'utente. Riconoscerla dal NOME — una classe che comincia
// per "sn-", un id che comincia per "filo-" — sbaglia su siti veri: i portali
// costruiti con ServiceNow chiamano `sn-qualcosa` ogni loro pezzo, e "filo" è
// una parola italiana normale in un nome. Su quei siti interi riquadri
// restavano in lingua originale sotto un avviso che dichiarava la pagina
// tradotta: la stessa bugia della segnalazione.
// ───────────────────────────────────────────────────────────────────────────

const SITE_NAMED_LIKE_FILO = `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <h1 id="head">An English page whose blocks are named like Filo's own boxes</h1>
  <div class="sn-card">
    <h2 id="cardTitle">A headline living inside a block the site calls sn-card</h2>
    <p id="cardBody">The body of that block, written in English by the site and not by Filo.</p>
  </div>
  <div id="sn-panel">
    <div id="panelText">A second English block, inside an element whose id starts with sn.</div>
  </div>
  <div id="filo-widget">
    <div id="widgetText">A third English block, inside an element whose id starts with filo.</div>
  </div>
</body></html>`;

test('i riquadri del sito che si chiamano come la UI di Filo cambiano lingua come il resto', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, SITE_NAMED_LIKE_FILO);
  await watchToasts(page);
  await clickTranslateIcon(app);

  await expect(page.locator('#head')).toHaveText(/^IT /, { timeout: 30000 });
  // Prima restava intero in inglese, e l'avviso diceva lo stesso "Pagina tradotta".
  await expect(page.locator('#cardTitle')).toHaveText(/^IT /);
  await expect(page.locator('#cardBody')).toHaveText(/^IT /);
  await expect(page.locator('#panelText')).toHaveText(/^IT /);
  await expect(page.locator('#widgetText')).toHaveText(/^IT /);

  // …e adesso "Pagina tradotta" è vero.
  await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 30000 })
    .toContain('Pagina tradotta');
});

test('gli avvisi di Filo restano nella lingua di Filo, e non passano per testo del sito', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app, 300);
  const page = await testServer.openReady(openTab, SITE_NAMED_LIKE_FILO);
  await watchToasts(page);
  await clickTranslateIcon(app);

  await expect(page.locator('#cardBody')).toHaveText(/^IT /, { timeout: 30000 });
  const seen = await toasts(page);
  // L'avviso "sto traducendo" è nella pagina MENTRE si traduce: se finisse nel
  // lavoro, o passasse per testo appena arrivato dal sito, si vedrebbe qui.
  expect(seen.join(' | ')).not.toContain('IT ');
  expect(seen).toContain('Pagina tradotta');
  expect(seen.join(' | ')).not.toContain('ne ha aggiunta dell\'altra');
});

// ───────────────────────────────────────────────────────────────────────────
// #407 (terzo giro) — l'etichetta gemella si copia, non si ricompra.
//
// Un link col suggerimento del mouse uguale al proprio testo, un bottone con
// l'etichetta di accessibilità uguale alla scritta: sono dappertutto. Mandare
// al modello due volte la stessa frase costa il doppio e sullo schermo non
// cambia niente.
// ───────────────────────────────────────────────────────────────────────────

const TWIN_LABELS = `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <h1 id="head">An English page where labels repeat the text you can already read</h1>
  <p id="p1"><a id="twin" href="#x" title="Read the full story about the season">Read the full story about the season</a></p>
  <p id="p2"><button id="btn" aria-label="Subscribe to the newsletter">Subscribe to the newsletter</button></p>
  <p id="p3"><a id="wrapped" href="#y" title="Open the gallery"><span id="inner">Open the gallery</span></a></p>
  <p id="p4"><a id="different" href="#z" title="Opens in a new window">See the pictures</a></p>
</body></html>`;

const twinState = (page) => page.evaluate(() => ({
  twinText: document.getElementById('twin').textContent,
  twinTitle: document.getElementById('twin').getAttribute('title'),
  btnText: document.getElementById('btn').textContent,
  btnLabel: document.getElementById('btn').getAttribute('aria-label'),
  wrappedText: document.getElementById('wrapped').textContent,
  wrappedTitle: document.getElementById('wrapped').getAttribute('title'),
  differentText: document.getElementById('different').textContent,
  differentTitle: document.getElementById('different').getAttribute('title'),
}));

test('l’etichetta uguale al testo che si legge non si paga due volte', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, TWIN_LABELS);
  await watchToasts(page);
  await clickTranslateIcon(app);

  await expect(page.locator('#twin')).toHaveText(/^IT /, { timeout: 30000 });
  await expect.poll(async () => (await twinState(page)).twinTitle, { timeout: 30000 }).toMatch(/^IT /);

  const after = await twinState(page);
  // Sullo schermo (e sotto al mouse) non cambia niente: l'etichetta segue il
  // testo, come prima.
  expect(after.twinTitle).toBe(after.twinText);
  expect(after.btnLabel).toBe(after.btnText);
  expect(after.wrappedTitle).toBe(after.wrappedText);
  // L'etichetta DIVERSA dal testo resta un lavoro suo, e si traduce.
  expect(after.differentTitle).toBe('IT Opens in a new window');
  expect(after.differentText).toMatch(/^IT /);

  // …e al modello quelle frasi sono partite UNA volta sola.
  const sent = await app.evaluate(() => (globalThis.__filoTranslatePrompts || []).join('\n'));
  const times = (hay, needle) => hay.split(needle).length - 1;
  expect(times(sent, 'Read the full story about the season')).toBe(1);
  expect(times(sent, 'Subscribe to the newsletter')).toBe(1);
  expect(times(sent, 'Open the gallery')).toBe(1);
  expect(times(sent, 'Opens in a new window')).toBe(1);
});

test('"Mostra originale" rimette a posto anche le etichette copiate dal testo', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, TWIN_LABELS);
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect.poll(async () => (await twinState(page)).twinTitle, { timeout: 30000 }).toMatch(/^IT /);

  await clickTranslateIcon(app);
  await expect(page.locator('#twin')).toHaveText('Read the full story about the season', { timeout: 30000 });

  const back = await twinState(page);
  expect(back.twinTitle).toBe('Read the full story about the season');
  expect(back.btnLabel).toBe('Subscribe to the newsletter');
  expect(back.wrappedTitle).toBe('Open the gallery');
  expect(back.differentTitle).toBe('Opens in a new window');
});

// ───────────────────────────────────────────────────────────────────────────
// #505 — come il sito RIPIEGA una sezione non può decidere né cosa vede
// l'utente né quanto paga. Qui la stessa sezione è ripiegata in sette modi
// diversi: nessuno dei sette deve partire verso il modello prima che l'utente
// apra, e ognuno dei sette, una volta aperto, deve far offrire la traduzione.
// ───────────────────────────────────────────────────────────────────────────

const RIPIEGATE = `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <p id="vis">A visible paragraph that every reader sees without clicking anything at all.</p>
  <details id="dWrap"><summary id="sWrap">Question with a wrapper</summary>
    <div id="pWrap">ZZWRAP answer kept inside a block element of its own.</div>
  </details>
  <details id="dBare"><summary id="sBare">Question without a wrapper</summary>
    ZZBARE answer written straight under the question, with no block around it.
  </details>
  <div id="pMax" style="max-height:0;overflow:hidden">ZZMAX answer in a panel squashed to zero height.</div>
  <div id="pNone" style="display:none">ZZNONE answer in a panel switched off entirely.</div>
  <div id="pScale" style="transform:scaleY(0)">ZZSCALE answer in a panel squashed by a transform.</div>
  <div id="pOff" style="position:absolute;left:-9999px;top:0">ZZOFF answer in a panel parked off the page.</div>
  <div id="pFade" style="opacity:0">ZZFADE answer in a panel left fully transparent.</div>
  <div id="pRight" style="position:fixed;top:0;right:-9999px;width:300px">ZZRIGHT answer in a drawer parked past the right edge.</div>
  <div id="pSlide" style="position:fixed;top:0;right:0;width:300px;transform:translateX(100%)">ZZSLIDE answer in a drawer slid out to the right.</div>
  <div id="pClip" style="clip-path:inset(100%)">ZZCLIP answer in a panel masked away completely.</div>
  <div id="pProp" style="scale:1 0">ZZPROP answer in a panel squashed with the short spelling of the transform.</div>
  <div id="pFilt" style="filter:opacity(0)">ZZFILT answer in a panel left fully transparent by a filter.</div>
</body></html>`;

const TOKEN = ['ZZWRAP', 'ZZBARE', 'ZZMAX', 'ZZNONE', 'ZZSCALE', 'ZZOFF', 'ZZFADE', 'ZZRIGHT', 'ZZSLIDE', 'ZZCLIP',
  'ZZPROP', 'ZZFILT'];

test('solo quando apro: le sezioni ripiegate non si pagano in anticipo, comunque il sito le abbia chiuse', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  await soloQuandoApro(app);
  const page = await testServer.openReady(openTab, RIPIEGATE);
  await watchToasts(page);
  await clickTranslateIcon(app);

  await expect(page.locator('#vis')).toHaveText(/^IT /, { timeout: 30000 });
  await expect(page.locator('#sBare')).toHaveText(/^IT /, { timeout: 30000 });
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);

  const sent = await app.evaluate(() => (globalThis.__filoTranslatePrompts || []).join('\n'));
  const pagate = TOKEN.filter((t) => sent.includes(t));
  expect(pagate, `ripiegature spedite al modello: ${pagate.join(', ')}`).toEqual([]);
});

test('solo quando apro: aperta una sezione ripiegata, si traduce da sola comunque il sito l\'abbia chiusa', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  await soloQuandoApro(app);
  const page = await testServer.openReady(openTab, RIPIEGATE);
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect(page.locator('#vis')).toHaveText(/^IT /, { timeout: 30000 });
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);

  // Il testo proprio della sezione, senza quello dei figli (la domanda della fisarmonica era già tradotta).
  const proprio = (id) => page.evaluate((i) => Array.from(document.getElementById(i).childNodes)
    .filter((n) => n.nodeType === 3).map((n) => n.nodeValue).join('').trim(), id);
  // La sezione la apre l'utente: il suo clic nella pagina è quello che dice a Filo di riguardare cosa si vede.
  const tradotta = async (apri, id) => {
    await page.evaluate(apri);
    await page.locator('#vis').click();
    return expect.poll(() => proprio(id), { timeout: 4000 }).toMatch(/^IT /).then(() => true, () => false);
  };

  const casi = [
    ['fisarmonica con riquadro', () => { document.getElementById('dWrap').open = true; }, 'pWrap'],
    ['fisarmonica senza riquadro', () => { document.getElementById('dBare').open = true; }, 'dBare'],
    ['pannello schiacciato', () => { document.getElementById('pMax').style.maxHeight = 'none'; }, 'pMax'],
    ['pannello spento', () => { document.getElementById('pNone').style.display = 'block'; }, 'pNone'],
    ['pannello trasformato', () => { document.getElementById('pScale').style.transform = 'none'; }, 'pScale'],
    ['pannello fuori pagina', () => { document.getElementById('pOff').style.left = '0'; }, 'pOff'],
    ['pannello trasparente', () => { document.getElementById('pFade').style.opacity = '1'; }, 'pFade'],
    ['cassetto oltre il bordo destro', () => { document.getElementById('pRight').style.right = '0'; }, 'pRight'],
    ['cassetto traslato a destra', () => { document.getElementById('pSlide').style.transform = 'none'; }, 'pSlide'],
    ['pannello mascherato via', () => { document.getElementById('pClip').style.clipPath = 'none'; }, 'pClip'],
    ['pannello schiacciato dalla scrittura breve', () => { document.getElementById('pProp').style.scale = 'none'; }, 'pProp'],
    ['pannello trasparente per un filtro', () => { document.getElementById('pFilt').style.filter = 'none'; }, 'pFilt'],
  ];
  const inglesi = [];
  for (const [nome, apri, id] of casi) {
    if (!await tradotta(apri, id)) inglesi.push(nome);
  }
  expect(inglesi, `ripiegature che, aperte, restano in inglese: ${inglesi.join(', ')}`).toEqual([]);
});

test('solo quando apro: una sezione che si apre senza un clic dell\'utente la offre l\'icona Traduci', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  await soloQuandoApro(app);
  const page = await testServer.openReady(openTab, RIPIEGATE);
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);
  await expect(await iconaTraduci(app)).toHaveAttribute('aria-label', 'Mostra originale');
  await comandaBarra(app, 'chiudi');
  await page.evaluate(() => { document.getElementById('pNone').style.display = 'block'; });
  await page.waitForTimeout(2500);
  await expect(page.locator('#pNone')).not.toHaveText(/^IT /);
  await traduciIlTestoNuovo(app);
  await expect(page.locator('#pNone')).toHaveText(/^IT /, { timeout: 30000 });
});

test('solo quando apro: il testo scoperto si traduce senza rispedire al modello la pagina già tradotta', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  await soloQuandoApro(app);
  const page = await testServer.openReady(openTab, RIPIEGATE);
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect(page.locator('#vis')).toHaveText(/^IT /, { timeout: 30000 });
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);
  const primo = await app.evaluate(() => (globalThis.__filoTranslatePrompts || []).join('\n'));

  await page.evaluate(() => { document.getElementById('dBare').open = true; });
  await page.waitForTimeout(150);
  await clickTranslateIcon(app);

  // SUCCESSO: la risposta appena scoperta è passata dal traduttore. Si guarda il
  // solo testo PROPRIO della sezione: quello della domanda era già tradotto dal
  // primo giro, e sommarli confonderebbe i due.
  const rispostaPropria = () => page.evaluate(() => Array.from(document.getElementById('dBare').childNodes)
    .filter((n) => n.nodeType === 3).map((n) => n.nodeValue).join('').trim());
  await expect.poll(rispostaPropria, { timeout: 30000 }).toMatch(/^IT /);
  const dopo = (await app.evaluate(() => (globalThis.__filoTranslatePrompts || []).join('\n'))).slice(primo.length);
  expect(dopo).toContain('ZZBARE');
  // …e il resto della pagina non è tornato al modello una seconda volta.
  expect(dopo).not.toContain('visible paragraph');
});

test('quel che si vede continua a tradursi: scorrimento, pannelli aperti, testo che sborda', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
    <p id="vis">A visible paragraph that every reader sees without clicking anything at all.</p>
    <div style="max-height:40px;overflow:auto"><p id="inScroll">Text inside a scrollable box, clipped but readable by scrolling.</p></div>
    <div style="max-height:500px;overflow:hidden"><p id="inOpen">Text inside an accordion panel that is currently open.</p></div>
    <div style="width:80px;overflow-x:hidden;white-space:nowrap"><span id="inWide">A long single line of text that overflows sideways.</span></div>
    <div style="position:absolute;left:20px;top:2000px"><p id="inLow">Text parked far below the fold but still inside the page.</p></div>
    <div style="transform:rotate(90deg);transform-origin:left top;margin:60px 0 0 60px"><p id="inTurned">A vertical side label that readers see turned ninety degrees.</p></div>
    <div style="transform:rotate(-90deg);margin:90px 0 0 0"><p id="inTurnedBack">Another vertical label turned the other way round.</p></div>
    <div style="clip-path:inset(50%);width:1px;height:1px;overflow:hidden;position:absolute"><span id="inScreenReader">Label meant for screen readers only.</span></div>
    <div style="visibility:hidden"><p id="inShown" style="visibility:visible">Text a child takes back into view inside an invisible container.</p></div>
  </body></html>`);
  await watchToasts(page);
  await clickTranslateIcon(app);

  // Girato non vuol dire schiacciato: un'etichetta verticale si legge, e restare in inglese sotto un "Pagina
  // tradotta" era il difetto (#505). Il testo per i lettori di schermo non si apre con un clic: si traduce ora.
  for (const id of ['#vis', '#inScroll', '#inOpen', '#inWide', '#inLow', '#inTurned', '#inTurnedBack', '#inScreenReader',
    '#inShown']) {
    await expect(page.locator(id)).toHaveText(/^IT /, { timeout: 30000 });
  }
});

// ───────────────────────────────────────────────────────────────────────────
// #503 — l'avviso "tradotta solo in parte" non deve scattare a vuoto.
//
// Gli spazi pubblicitari, i banner dei cookie già chiusi e i riquadri di
// statistica sono componenti chiusi NASCOSTI: su un sito di giornale ce n'è
// sempre almeno uno, e l'avviso usciva praticamente sempre mandando l'utente a
// cercare sullo schermo un rettangolo in lingua originale che non c'è.
//
// Il metro è "l'utente lo vede?", non "quanto è grande il rettangolo": portato
// fuori dallo schermo, reso trasparente, nascosto lasciandogli l'ingombro o tolto
// dal flusso → NON conta, l'avviso dice "Pagina tradotta". Quel che sta sotto la
// prima schermata lo decide la prova del punto (#407): dove non si può guardare,
// si tace.
// ───────────────────────────────────────────────────────────────────────────

const AD_SLOT_SCRIPT = `<script>
    customElements.define('ad-slot', class extends HTMLElement {
      connectedCallback() {
        this.style.display = 'block';
        this.style.width = '300px';
        this.style.height = '250px';
        const r = this.attachShadow({ mode: 'closed' });
        r.innerHTML = '<div>Sponsored message nobody outside can read</div>';
      }
    });
  </script>`;

// Pagina di giornale tradotta per intero, con quattro spazi pubblicitari chiusi
// nascosti nei quattro modi soliti. Nessuno di loro è sullo schermo.
const HIDDEN_ADS = `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px;margin:0">
  <h1 id="plain">The end of an era in European football</h1>
  <p id="body">First paragraph of the body text, long enough to be picked up by the extractor.</p>
  <div style="position:absolute;left:-9999px;top:0"><ad-slot id="adOffscreen"></ad-slot></div>
  <div style="transform:translateX(-200vw)"><ad-slot id="adPushed"></ad-slot></div>
  <div style="opacity:0"><ad-slot id="adTransparent"></ad-slot></div>
  <div style="visibility:hidden"><ad-slot id="adInvisible"></ad-slot></div>
  <div style="display:none"><ad-slot id="adRemoved"></ad-slot></div>
  ${AD_SLOT_SCRIPT}
</body></html>`;

test('spazi chiusi ma invisibili: la pagina è tradotta e l’avviso non manda a cercare niente', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, HIDDEN_ADS);
  await watchToasts(page);

  // Il presupposto della prova: gli spazi ci sono davvero, sono componenti
  // chiusi (nessuno script può leggerci dentro) e nessuno di loro si vede.
  expect(await page.evaluate(() => document.querySelectorAll('ad-slot').length)).toBe(5);
  expect(await page.evaluate(() => [...document.querySelectorAll('ad-slot')].every((el) => !el.shadowRoot))).toBe(true);

  await clickTranslateIcon(app);

  await expect(page.locator('#plain')).toHaveText(/^IT /);
  await expect(page.locator('#body')).toHaveText(/^IT /);

  // Quello che conta: l'avviso di fine lavoro dice che la pagina è tradotta,
  // punto. Senza il fix qui usciva "tradotta solo in parte".
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);
  expect((await toasts(page)).filter((t) => t.startsWith('Pagina tradotta solo in parte'))).toEqual([]);
  await page.screenshot({ path: 'tests/.shots/translate-page-hidden-ads.png' }).catch(() => {});
});

// Striscia pubblicitaria agganciata alla finestra e spinta fuori dallo schermo:
// non scorre con la pagina, quindi non la si raggiunge nemmeno arrivando in
// fondo. Le coordinate del documento qui mentono, ed è per questo che la prova
// scorre prima di tradurre.
const FIXED_HIDDEN_AD = `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px;margin:0">
  <h1 id="plain">The end of an era in European football</h1>
  <p id="body">First paragraph of the body text, long enough to be picked up by the extractor.</p>
  <div style="height:3000px"></div>
  <p id="tail">Closing paragraph at the very bottom of a long page.</p>
  <div style="position:fixed;top:-400px;left:0"><ad-slot id="adSticky"></ad-slot></div>
  ${AD_SLOT_SCRIPT}
</body></html>`;

test('striscia agganciata alla finestra e spinta fuori: non la si raggiunge scorrendo, e non fa uscire l’avviso', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, FIXED_HIDDEN_AD);
  await watchToasts(page);

  await page.evaluate(() => window.scrollTo(0, 3000));
  // Con la pagina scorsa, le coordinate del documento direbbero che la striscia
  // sta a metà pagina; sullo schermo invece non c'è.
  expect(await page.evaluate(() => {
    const r = document.querySelector('#adSticky').getBoundingClientRect();
    return { onScreen: r.bottom > 0, docWouldSay: r.top + window.scrollY > 0 };
  })).toEqual({ onScreen: false, docWouldSay: true });

  await clickTranslateIcon(app);
  await expect(page.locator('#tail')).toHaveText(/^IT /);

  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);
  expect((await toasts(page)).filter((t) => t.startsWith('Pagina tradotta solo in parte'))).toEqual([]);
});

// ───────────────────────────────────────────────────────────────────────────
// #503 (secondo giro) — nascondere non è solo questione di CSS sull'elemento:
// il modo più comune è RITAGLIARLO da un antenato.
//
//  1) fisarmonica ripiegata / banner dei cookie chiuso: il contenitore è
//     schiacciato a zero e taglia via quello che sborda → NON conta;
//  2) contenitore di dimensioni normali che ritaglia il riquadro spinto più in
//     basso del suo bordo → NON conta.
// ───────────────────────────────────────────────────────────────────────────

const CLIPPED_ADS = `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px;margin:0">
  <h1 id="plain">The end of an era in European football</h1>
  <p id="body">First paragraph of the body text, long enough to be picked up by the extractor.</p>
  <!-- Fisarmonica ripiegata: contenitore a zero che taglia via quel che sborda. -->
  <section id="accordion" style="height:0;overflow:hidden">
    <ad-slot id="adFolded"></ad-slot>
  </section>
  <!-- Banner dei cookie chiuso: contenitore di dimensioni normali, riquadro
       spinto fuori dal suo bordo e ritagliato via. -->
  <div id="cookiebar" style="height:30px;overflow:hidden">
    <div style="height:400px"></div>
    <ad-slot id="adClipped"></ad-slot>
  </div>
  ${AD_SLOT_SCRIPT}
</body></html>`;

test('riquadro ritagliato via da un antenato: la pagina è tradotta e l’avviso non manda a cercare niente', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, CLIPPED_ADS);
  await watchToasts(page);

  // Il presupposto della prova: i due riquadri hanno un rettangolo grande —
  // quindi il conteggio "a rettangolo" li prenderebbe — ma sullo schermo non
  // c'è un solo pixel loro, perché l'antenato li ritaglia.
  expect(await page.evaluate(() => {
    const big = (id) => {
      const r = document.querySelector(id).getBoundingClientRect();
      return r.width >= 40 && r.height >= 16;
    };
    const painted = (id) => {
      const el = document.querySelector(id);
      const r = el.getBoundingClientRect();
      const x = Math.round(r.left + r.width / 2);
      const y = Math.round(r.top + r.height / 2);
      return document.elementsFromPoint(x, y).includes(el);
    };
    return {
      folded: { big: big('#adFolded'), painted: painted('#adFolded') },
      clipped: { big: big('#adClipped'), painted: painted('#adClipped') },
    };
  })).toEqual({
    folded: { big: true, painted: false },
    clipped: { big: true, painted: false },
  });

  await clickTranslateIcon(app);
  await expect(page.locator('#plain')).toHaveText(/^IT /);
  await expect(page.locator('#body')).toHaveText(/^IT /);

  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);
  expect((await toasts(page)).filter((t) => t.startsWith('Pagina tradotta solo in parte'))).toEqual([]);
  await page.screenshot({ path: 'tests/.shots/translate-page-clipped-ads.png' }).catch(() => {});
});

// Chi ritaglia non ritaglia tutti: un riquadro in posizione assoluta NON è
// ritagliato dagli antenati che non lo contengono, e sta lì bello visibile.
// Scambiarli per ritagliatori sarebbe l'errore opposto — l'avviso muto proprio
// quando serve — e i contenitori con `overflow:hidden` messi lì per ragioni di
// impaginazione sono ovunque.
const ESCAPING_AD = `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px;margin:0">
  <h1 id="plain">The end of an era in European football</h1>
  <p id="body">First paragraph of the body text, long enough to be picked up by the extractor.</p>
  <div id="clipper" style="height:30px;overflow:hidden">
    <ad-slot id="adEscapes" style="position:absolute;top:200px;left:20px"></ad-slot>
  </div>
  ${AD_SLOT_SCRIPT}
</body></html>`;

test('riquadro in posizione assoluta dentro un contenitore che ritaglia: si vede, quindi conta', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, ESCAPING_AD);
  await watchToasts(page);

  // Il presupposto: il contenitore ritaglia, ma non questo — il riquadro è
  // davvero disegnato sullo schermo.
  expect(await page.evaluate(() => {
    const el = document.querySelector('#adEscapes');
    const r = el.getBoundingClientRect();
    const x = Math.round(r.left + r.width / 2);
    const y = Math.round(r.top + r.height / 2);
    return document.elementsFromPoint(x, y).includes(el);
  })).toBe(true);

  await clickTranslateIcon(app);
  await expect(page.locator('#plain')).toHaveText(/^IT /);

  const partialEsc = async () => (await toasts(page)).find((t) => t.startsWith('Pagina tradotta solo in parte'));
  await expect.poll(partialEsc, { timeout: 30000 }).toBeTruthy();
  expect(await toasts(page)).not.toContain('Pagina tradotta');
});

// Pagina da destra a sinistra: lì l'area scorribile cresce VERSO SINISTRA e le
// coordinate del documento vanno in negativo. Un conto che desse per scontato
// che il bordo è lo zero butterebbe via il riquadro visibile.
const RTL_AD = `<!doctype html><html lang="ar" dir="rtl"><body style="font:16px sans-serif;padding:20px;margin:0">
  <h1 id="plain">The end of an era in European football</h1>
  <p id="body">First paragraph of the body text, long enough to be picked up by the extractor.</p>
  <div style="width:4000px;height:8px"></div>
  <ad-slot id="adRtl"></ad-slot>
  ${AD_SLOT_SCRIPT}
</body></html>`;

test('pagina da destra a sinistra: il riquadro visibile conta anche con le coordinate in negativo', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, RTL_AD);
  await watchToasts(page);

  // Il presupposto: la pagina scorre in orizzontale verso sinistra (corsa della
  // barra in negativo) e il riquadro è sullo schermo.
  expect(await page.evaluate(() => {
    const de = document.documentElement;
    const r = document.querySelector('#adRtl').getBoundingClientRect();
    return {
      overflowsSideways: de.scrollWidth > de.clientWidth,
      rtl: getComputedStyle(de).direction === 'rtl',
      onScreen: r.right > 0 && r.left < de.clientWidth && r.bottom > 0,
    };
  })).toEqual({ overflowsSideways: true, rtl: true, onScreen: true });

  await clickTranslateIcon(app);
  await expect(page.locator('#plain')).toHaveText(/^IT /);

  const partialRtl = async () => (await toasts(page)).find((t) => t.startsWith('Pagina tradotta solo in parte'));
  await expect.poll(partialRtl, { timeout: 30000 }).toBeTruthy();
  expect(await toasts(page)).not.toContain('Pagina tradotta');
});

// ---------------------------------------------------------------------------
// #503 — un riquadro incorporato si giudica come il resto della pagina: quello
// che l'utente non vede (fuori schermo, trasparente, in una sezione chiusa) non
// fa dire «tranne un riquadro incorporato» e non si paga; quello più in basso
// della prima schermata è contenuto vero, e resta contato e tradotto.
// ---------------------------------------------------------------------------

const frameInner = (token) => `<!doctype html><html lang="en"><body style="font:16px sans-serif;margin:0;padding:10px">
  <p id="fbody">${token} an embedded box written in english and long enough to count as text.</p>
</body></html>`;

const framePage = (frames) => `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <h1 id="head">An article that carries a few embedded boxes around it</h1>
  <p id="p1">First paragraph of the body text, long enough to be picked up by the translation.</p>
  ${frames}
</body></html>`;

const sentText = (app) => app.evaluate(() => (globalThis.__filoTranslatePrompts || []).join('\n'));

test('riquadri chiusi a chiave che non si vedono: «Pagina tradotta», senza mandare a cercare niente', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  const lock = await senzaFilo(app, testServer.html(frameInner('ZZLOCK')).replace('127.0.0.1', 'blocked.test'));
  const box = 'width:300px;height:200px;border:0';
  // Annidato: un riquadro che si vede, con dentro uno chiuso a chiave e trasparente.
  const outer = testServer.html(`<!doctype html><html lang="en"><body style="font:16px sans-serif;margin:0;padding:10px">
    <p id="obody">The outer embedded box with a comment thread written in english, long enough.</p>
    <iframe src="${lock}" style="opacity:0;${box}"></iframe></body></html>`).replace('127.0.0.1', 'blocked.test');
  const page = await testServer.openReady(openTab, framePage(`
    <iframe src="${lock}" style="position:absolute;left:-9999px;top:0;${box}"></iframe>
    <iframe src="${lock}" style="opacity:0;${box}"></iframe>
    <iframe src="${lock}" style="visibility:hidden;${box}"></iframe>
    <iframe src="${lock}" style="position:fixed;left:0;bottom:-600px;${box}"></iframe>
    <iframe src="${lock}" style="clip-path:inset(100%);${box}"></iframe>
    <iframe src="${lock}" style="filter:opacity(0);${box}"></iframe>
    <div style="opacity:0"><iframe src="${lock}" style="${box}"></iframe></div>
    <details><summary>Show the box</summary><iframe src="${lock}" style="${box}"></iframe></details>
    <iframe id="emb" src="${outer}" style="width:520px;height:260px"></iframe>`));
  await watchToasts(page);
  await clickTranslateIcon(app);

  await expect(page.frameLocator('#emb').locator('#obody')).toHaveText(/^IT /, { timeout: 60000 });
  await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 30000 }).toContain('Pagina tradotta');
  expect((await toasts(page)).join(' | ')).not.toContain('riquadro incorporato');
});

for (const [dove, html] of [
  ['più in basso della prima schermata', (src) => `<div style="height:2500px"></div><iframe src="${src}" style="width:520px;height:220px"></iframe>`],
  ['in fondo a un pannello che scorre', (src) => `<div style="height:200px;overflow:auto"><div style="height:900px"></div><iframe src="${src}" style="width:420px;height:200px"></iframe></div>`],
]) {
  test(`riquadro chiuso a chiave ${dove}: ci si arriva, e l’avviso lo dice ancora`, async ({ app, openTab, testServer }) => {
    test.setTimeout(120000);
    await stubTranslationProvider(app);
    const muto = await senzaFilo(app, testServer.html(frameInner('ZZLOCK')).replace('127.0.0.1', 'blocked.test'));
    const page = await testServer.openReady(openTab, framePage(html(muto)));
    await watchToasts(page);
    await clickTranslateIcon(app);
    await expect(page.locator('#p1')).toHaveText(/^IT /, { timeout: 30000 });
    await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 60000 }).toContain('riquadro incorporato');
  });
}

test('solo quando apro: un riquadro con script nascosto non si paga; aperta la sua sezione, si traduce dalla barra laterale', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  await soloQuandoApro(app);
  const cross = (token) => testServer.html(frameInner(token)).replace('127.0.0.1', 'blocked.test');
  const page = await testServer.openReady(openTab, framePage(`
    <details id="d"><summary>Show the comments</summary>
      <iframe id="folded" src="${cross('ZZFOLD')}" style="width:520px;height:220px"></iframe></details>
    <iframe src="${cross('ZZFADE')}" style="opacity:0;width:300px;height:200px"></iframe>
    <div id="host"></div>
    <div style="height:2500px"></div>
    <iframe id="low" src="${cross('ZZLOW')}" style="width:520px;height:220px"></iframe>
    <script>document.getElementById('host').attachShadow({ mode: 'open' }).innerHTML =
      '<iframe src="${cross('ZZSHADOW')}" style="position:absolute;left:-9999px;width:300px;height:200px"></iframe>';</script>`));
  await watchToasts(page);
  await clickTranslateIcon(app);

  // Più in basso della prima schermata: tradotto come adesso.
  await expect(page.frameLocator('#low').locator('#fbody')).toHaveText(/^IT /, { timeout: 60000 });
  await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 30000 }).toContain('Pagina tradotta');
  const primo = await sentText(app);
  const pagati = ['ZZFOLD', 'ZZFADE', 'ZZSHADOW'].filter((t) => primo.includes(t));
  expect(pagati, `riquadri nascosti spediti al modello: ${pagati.join(', ')}`).toEqual([]);

  // La sezione ripiegata si apre: l'icona offre il testo scoperto, e il riquadro cambia lingua.
  await page.evaluate(() => { document.getElementById('d').open = true; });
  await page.waitForTimeout(150);
  const btn = await iconaTraduci(app);
  await expect(btn).toHaveAttribute('aria-label', 'Traduci il testo nuovo');
  await btn.click();
  await expect(page.frameLocator('#folded').locator('#fbody')).toHaveText(/^IT /, { timeout: 60000 });
  const dopo = (await sentText(app)).slice(primo.length);
  expect(dopo).toContain('ZZFOLD');
  expect(dopo).not.toContain('ZZFADE');
  expect(dopo).not.toContain('ZZLOW');
});

// La scheda spenta del tutto toglie al riquadro anche la misura: da sola, senza testo attorno, deve farsi offrire lo stesso.
for (const [nome, apre, chiusa] of [
  ['con l’attributo hidden', (el) => { el.hidden = false; }, 'hidden'],
  ['con display:none', (el) => { el.style.display = 'block'; }, 'style="display:none"'],
]) {
  test(`solo quando apro: scheda spenta ${nome} con dentro solo un riquadro con script, aperta, l'icona Traduci offre di tradurlo`, async ({ app, openTab, testServer }) => {
    test.setTimeout(120000);
    await stubTranslationProvider(app);
    await soloQuandoApro(app);
    const src = testServer.html(frameInner('ZZTAB')).replace('127.0.0.1', 'blocked.test');
    const page = await testServer.openReady(openTab, framePage(
      `<div id="tab" ${chiusa}><iframe id="emb" src="${src}" style="width:520px;height:220px"></iframe></div>`));
    await watchToasts(page);
    await clickTranslateIcon(app);
    await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 30000 }).toContain('Pagina tradotta');
    expect(await sentText(app)).not.toContain('ZZTAB');

    await page.evaluate(`(${apre.toString()})(document.getElementById('tab'))`);
    await page.waitForTimeout(150);
    const btn = await iconaTraduci(app);
    await expect(btn).toHaveAttribute('aria-label', 'Traduci il testo nuovo');
    await btn.click();
    await expect(page.frameLocator('#emb').locator('#fbody')).toHaveText(/^IT /, { timeout: 60000 });
  });
}

test('un riquadro che non si conta non risponde al posto di uno chiuso a chiave che si vede', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  const cross = (token) => testServer.html(frameInner(token)).replace('127.0.0.1', 'blocked.test');
  // Un pixel con script e un riquadro trasparente con script: nessuno dei due è nel conto, e un loro
  // "ci sono" coprirebbe il silenzio del riquadro chiuso a chiave, facendo dire «Pagina tradotta».
  const muto = await senzaFilo(app, cross('ZZLOCK'));
  const page = await testServer.openReady(openTab, framePage(`
    <iframe src="${cross('ZZPIXEL')}" style="width:1px;height:1px;border:0"></iframe>
    <iframe src="${cross('ZZFADE')}" style="opacity:0;width:300px;height:200px"></iframe>
    <iframe id="lock" src="${muto}" style="width:520px;height:220px"></iframe>`));
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect(page.locator('#p1')).toHaveText(/^IT /, { timeout: 30000 });
  await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 60000 }).toContain('riquadro incorporato');
  expect(await toasts(page)).not.toContain('Pagina tradotta');
});

test('riquadri chiusi a chiave nascosti nei modi meno comuni: «Pagina tradotta», senza mandare a cercare niente', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  const lock = await senzaFilo(app, testServer.html(frameInner('ZZLOCK')).replace('127.0.0.1', 'blocked.test'));
  const box = 'width:300px;height:200px;border:0';
  const page = await testServer.openReady(openTab, framePage(`
    <iframe src="${lock}" style="transform:translateX(-9999px);${box}"></iframe>
    <iframe src="${lock}" style="position:absolute;clip:rect(0 0 0 0);${box}"></iframe>
    <iframe src="${lock}" style="clip-path:circle(0);${box}"></iframe>
    <iframe src="${lock}" style="clip-path:polygon(0 0, 0 0, 0 0);${box}"></iframe>
    <iframe src="${lock}" style="position:absolute;left:100%;top:0;${box}"></iframe>`).replace('<body style="', '<body style="overflow-x:hidden;'));
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect(page.locator('#p1')).toHaveText(/^IT /, { timeout: 30000 });
  await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 30000 }).toContain('Pagina tradotta');
  await page.waitForTimeout(2500);
  expect((await toasts(page)).join(' | ')).not.toContain('riquadro incorporato');
});

test('riquadro con script nella diapositiva nascosta di una giostra: si traduce, ci si arriva strisciando', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  const src = testServer.html(frameInner('ZZSLIDE')).replace('127.0.0.1', 'blocked.test');
  const page = await testServer.openReady(openTab, framePage(`
    <div style="width:520px;overflow:hidden"><div style="display:flex;width:1040px;transform:translateX(0)">
      <div style="width:520px;flex:none;height:220px">First slide</div>
      <iframe id="emb" src="${src}" style="width:520px;height:220px;flex:none;border:0"></iframe>
    </div></div>`));
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect(page.frameLocator('#emb').locator('#fbody')).toHaveText(/^IT /, { timeout: 60000 });
});

// Gli spazi pubblicitari sono spesso riquadri riempiti dalla pagina, con dentro un riquadro vero: lì in mezzo non c'è
// un Filo che giudichi, e il giudizio lo dà la pagina.
const filledWith = (src) => `<!doctype html><html><body style="margin:0"><iframe id="in" src="${src}" style="width:300px;height:200px;border:0"></iframe></body></html>`
  .replace(/&/g, '&amp;').replace(/"/g, '&quot;');

test('solo quando apro: riquadro con script dentro uno spazio della pagina nascosto, non si paga e non copre quello chiuso a chiave', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  await soloQuandoApro(app);
  const cross = (token) => testServer.html(frameInner(token)).replace('127.0.0.1', 'blocked.test');
  const muto = await senzaFilo(app, cross('ZZLOCK'));
  const page = await testServer.openReady(openTab, framePage(`
    <iframe src="${cross('ZZSEEN')}" style="width:520px;height:120px"></iframe>
    <iframe src="${muto}" style="width:520px;height:120px"></iframe>
    <iframe srcdoc="${filledWith(cross('ZZNEST'))}" style="opacity:0;width:320px;height:220px"></iframe>`));
  await page.waitForTimeout(1500);
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect(page.locator('#p1')).toHaveText(/^IT /, { timeout: 30000 });
  await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 60000 }).toContain('riquadro incorporato');
  await page.waitForTimeout(2000);
  expect(await sentText(app)).not.toContain('ZZNEST');
});

test('riquadro con script dentro uno spazio della pagina visibile: si traduce anche da solo', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  const src = testServer.html(frameInner('ZZVIS')).replace('127.0.0.1', 'blocked.test');
  const page = await testServer.openReady(openTab, framePage(`<iframe id="emb" srcdoc="${filledWith(src)}" style="width:320px;height:220px"></iframe>`));
  await page.waitForTimeout(1500);
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect(page.frameLocator('#emb').frameLocator('#in').locator('#fbody')).toHaveText(/^IT /, { timeout: 60000 });
  await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 30000 }).toMatch(/Pagina tradotta/);
  const t = (await toasts(page)).join(' | ');
  expect(t).not.toContain('riquadro incorporato');
  expect(t).not.toContain('aggiunta');
});

// Conta la finestra da cui il riquadro si vede, non il suo rettangolo: dietro una finestrella da un pixel è un francobollo.
for (const [nome, html] of [
  ['la ricetta per i lettori di schermo', (src) => `<div style="position:absolute;width:1px;height:1px;overflow:hidden;margin:-1px;clip:rect(0,0,0,0)"><iframe src="${src}" style="width:300px;height:200px;border:0"></iframe></div>`],
  ['un contenitore da un pixel', (src) => `<div style="width:1px;height:1px;overflow:hidden"><iframe src="${src}" style="width:300px;height:200px;border:0"></iframe></div>`],
]) {
  test(`riquadro chiuso a chiave dietro ${nome}: «Pagina tradotta», senza mandare a cercare niente`, async ({ app, openTab, testServer }) => {
    test.setTimeout(120000);
    await stubTranslationProvider(app);
    const muto = await senzaFilo(app, testServer.html(frameInner('ZZLOCK')).replace('127.0.0.1', 'blocked.test'));
    const page = await testServer.openReady(openTab, framePage(html(muto)));
    await watchToasts(page);
    await clickTranslateIcon(app);
    await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 30000 }).toContain('Pagina tradotta');
    await page.waitForTimeout(2500);
    expect((await toasts(page)).join(' | ')).not.toContain('riquadro incorporato');
  });
}

test('riquadro con script dietro una finestrella da un pixel non si paga; uno che ne esce in posizione assoluta conta', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  const src = testServer.html(frameInner('ZZTINY')).replace('127.0.0.1', 'blocked.test');
  const muto = await senzaFilo(app, testServer.html(frameInner('ZZLOCK')).replace('127.0.0.1', 'blocked.test'));
  const page = await testServer.openReady(openTab, framePage(`
    <div style="width:1px;height:1px;overflow:hidden"><iframe src="${src}" style="width:300px;height:200px;border:0"></iframe></div>
    <div style="height:30px;overflow:hidden"><iframe src="${muto}" style="position:absolute;top:260px;left:20px;width:520px;height:200px"></iframe></div>`));
  await page.waitForTimeout(1000);
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 60000 }).toContain('riquadro incorporato');
  await page.waitForTimeout(2000);
  expect(await sentText(app)).not.toContain('ZZTINY');
});

// #1302 — un pezzo che il modello ha fermato al tetto non si applica a metà: i blocchi interi sì, quello tagliato resta
// nell'originale e l'avviso dice perché.
const CUT_PAGE = `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <p id="ok">First paragraph of the body text, long enough to be picked up by the translation.</p>
  <p id="cut">CUTME second paragraph, that the model stops writing halfway through.</p>
</body></html>`;

test('un blocco fermato dal tetto della risposta non resta tradotto a metà, e l’avviso lo dice', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  await app.evaluate(() => {
    const P = globalThis.SN_PROVIDERS;
    const traduci = P.completeWithFallback;
    P.completeWithFallback = async (args) => {
      const r = await traduci(args);
      const i = String(r.text || '').indexOf('CUTME');
      return i < 0 ? r : { ...r, text: `${r.text.slice(0, i)}CUTME seco`, finishReason: 'length' };
    };
  });
  const page = await testServer.openReady(openTab, CUT_PAGE);
  await watchToasts(page);
  await clickTranslateIcon(app);
  const stopped = async () => (await toasts(page)).find((t) => t.startsWith('Traduzione interrotta')) || '';
  await expect.poll(stopped, { timeout: 90000 }).toContain('lunghezza massima');
  await expect(page.locator('#ok')).toHaveText(/^IT First paragraph/);
  await expect(page.locator('#cut')).toHaveText('CUTME second paragraph, that the model stops writing halfway through.');
});

// ───────────────────────────────────────────────────────────────────────────
// #1290 (D61) — si traduce tutto: prima quel che si vede, poi in sottofondo il resto, sezioni chiuse e riquadri
// nascosti compresi, così aprendoli sono già tradotti. L'avviso conta solo quel che non si è potuto tradurre.
// ───────────────────────────────────────────────────────────────────────────

const RIPIEGATE_ID = ['pWrap', 'pMax', 'pNone', 'pScale', 'pOff', 'pFade', 'pRight', 'pSlide', 'pClip', 'pProp', 'pFilt'];

test('di serie le sezioni ripiegate si traducono subito, dopo quel che si vede, e aperte sono già in italiano', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, RIPIEGATE);
  await watchToasts(page);
  await clickTranslateIcon(app);

  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);
  expect((await toasts(page)).join(' | ')).not.toContain('solo in parte');
  for (const id of RIPIEGATE_ID) await expect(page.locator(`#${id}`)).toHaveText(/^IT /);
  const sent = await sentText(app);
  const mancano = TOKEN.filter((t) => !sent.includes(t));
  expect(mancano, `ripiegature rimaste in inglese: ${mancano.join(', ')}`).toEqual([]);
  // Prima quel che si vede: il paragrafo in vista parte davanti a ogni sezione chiusa.
  const primaChiusa = Math.min(...TOKEN.map((t) => sent.indexOf(t)));
  expect(sent.indexOf('A visible paragraph')).toBeGreaterThanOrEqual(0);
  expect(sent.indexOf('A visible paragraph')).toBeLessThan(primaChiusa);

  // Aperta, la sezione è già tradotta: niente da offrire, l'icona torna all'originale.
  await page.evaluate(() => { document.getElementById('dBare').open = true; document.getElementById('pNone').style.display = 'block'; });
  await page.locator('#vis').click();
  await expect(page.locator('#pNone')).toHaveText(/^IT /);
  const propria = await page.evaluate(() => Array.from(document.getElementById('dBare').childNodes)
    .filter((n) => n.nodeType === 3).map((n) => n.nodeValue).join('').trim());
  expect(propria).toMatch(/^IT /);
  await expect(await iconaTraduci(app)).toHaveAttribute('aria-label', 'Mostra originale');
});

test('di serie la sezione chiusa da un bottone è già tradotta quando la si apre, e torna in inglese con il resto', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, COLLAPSED);
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);
  await page.locator('#toggle').click();
  await expect(page.locator('#mtitle')).toHaveText(/^IT /);
  await expect(page.locator('#mbody')).toHaveText(/^IT /);

  await clickTranslateIcon(app);
  await expect(page.locator('#mtitle')).toHaveText('The headline hidden inside the folded section');
  await expect(page.locator('#p1')).toHaveText('The visible paragraph of the article, long enough to be picked up.');
});

test('di serie i riquadri con script nascosti si traducono in sottofondo e l’avviso dice «Pagina tradotta»', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  const cross = (token) => testServer.html(frameInner(token)).replace('127.0.0.1', 'blocked.test');
  const page = await testServer.openReady(openTab, framePage(`
    <details id="d"><summary>Show the comments</summary>
      <iframe id="folded" src="${cross('ZZFOLD')}" style="width:520px;height:220px"></iframe></details>
    <iframe id="fade" src="${cross('ZZFADE')}" style="opacity:0;width:300px;height:200px"></iframe>
    <div id="tab" hidden><iframe id="tabbed" src="${cross('ZZTAB')}" style="width:520px;height:220px"></iframe></div>
    <div id="host"></div>
    <script>document.getElementById('host').attachShadow({ mode: 'open' }).innerHTML =
      '<iframe src="${cross('ZZSHADOW')}" style="position:absolute;left:-9999px;width:300px;height:200px"></iframe>';</script>`));
  await page.waitForTimeout(1000);
  await watchToasts(page);
  await clickTranslateIcon(app);

  await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 60000 }).toContain('Pagina tradotta');
  await expect.poll(async () => {
    const s = await sentText(app);
    return ['ZZFOLD', 'ZZFADE', 'ZZTAB', 'ZZSHADOW'].filter((t) => !s.includes(t));
  }, { timeout: 30000 }).toEqual([]);
  expect((await toasts(page)).join(' | ')).not.toContain('riquadro incorporato');
  // Aperti, sono già in italiano.
  await page.evaluate(() => { document.getElementById('d').open = true; document.getElementById('tab').hidden = false; });
  await expect(page.frameLocator('#folded').locator('#fbody')).toHaveText(/^IT /, { timeout: 30000 });
  await expect(page.frameLocator('#tabbed').locator('#fbody')).toHaveText(/^IT /, { timeout: 30000 });
});

test('il segno per i lettori di schermo non nasconde niente: testo e riquadro con script si traducono', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  const src = testServer.html(frameInner('ZZARIA')).replace('127.0.0.1', 'blocked.test');
  const page = await testServer.openReady(openTab, framePage(`<div aria-hidden="true">
    <p id="decor">A decorative duplicate paragraph that sighted readers see on the page.</p>
    <iframe id="emb" src="${src}" style="width:520px;height:220px"></iframe></div>`));
  await watchToasts(page);
  // Con la scelta che rimanda le sezioni chiuse: il segno non è una sezione chiusa nemmeno lì.
  await soloQuandoApro(app);
  await clickTranslateIcon(app);
  await expect(page.locator('#decor')).toHaveText(/^IT /, { timeout: 30000 });
  await expect(page.frameLocator('#emb').locator('#fbody')).toHaveText(/^IT /, { timeout: 60000 });
  await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 30000 }).toContain('Pagina tradotta');
});

test('riquadro chiuso a chiave che si vede dentro un blocco segnato per i lettori di schermo: l’avviso lo dice', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  const muto = await senzaFilo(app, testServer.html(frameInner('ZZLOCK')).replace('127.0.0.1', 'blocked.test'));
  const page = await testServer.openReady(openTab, framePage(`<div aria-hidden="true">
    <iframe src="${muto}" style="width:520px;height:220px"></iframe></div>`));
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect(page.locator('#p1')).toHaveText(/^IT /, { timeout: 30000 });
  await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 60000 }).toContain('riquadro incorporato');
  expect(await toasts(page)).not.toContain('Pagina tradotta');
});

// #503.2 e #503.3: lo stesso spazio trasparente, in cima o in fondo, letto dall'inizio o dopo aver scorso.
const TRASPARENTI = (lock, script, dove) => framePage(`
  ${dove === 'fondo' ? '<div style="height:2500px"></div>' : ''}
  <iframe src="${lock}" style="opacity:0;width:520px;height:220px"></iframe>
  <iframe id="sfade" src="${script}" style="opacity:0;width:520px;height:220px"></iframe>
  ${Array.from({ length: 30 }, (_, i) => `<p>Paragraph ${i} of the article that goes on below the embedded boxes.</p>`).join('')}
  ${dove === 'fondo' ? '' : '<div style="height:2500px"></div>'}`);

for (const [nome, dove, scorri] of [
  ['in cima, tradotto dall’inizio', 'cima', 0],
  ['in cima, tradotto dopo aver letto qualche paragrafo', 'cima', 1200],
  ['in fondo all’articolo', 'fondo', 0],
]) {
  test(`spazio chiuso a chiave trasparente ${nome}: «Pagina tradotta», e il riquadro con script si traduce lo stesso`, async ({ app, openTab, testServer }) => {
    test.setTimeout(120000);
    await stubTranslationProvider(app);
    const muto = await senzaFilo(app, testServer.html(frameInner('ZZLOCK')).replace('127.0.0.1', 'blocked.test'));
    const script = testServer.html(frameInner('ZZSFADE')).replace('127.0.0.1', 'blocked.test');
    const page = await testServer.openReady(openTab, TRASPARENTI(muto, script, dove));
    await watchToasts(page);
    if (scorri) await page.evaluate((y) => window.scrollTo(0, y), scorri);
    await clickTranslateIcon(app);
    await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 60000 }).toContain('Pagina tradotta');
    await page.waitForTimeout(2500);
    expect((await toasts(page)).join(' | ')).not.toContain('riquadro incorporato');
    await expect(page.frameLocator('#sfade').locator('#fbody')).toHaveText(/^IT /, { timeout: 30000 });
  });
}

// #472 — un componente chiuso disegnato solo con lo stile non nasconde testo: la pagina è tradotta tutta.
const DECOR_CHIUSO = `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <h1 id="head">A page with decorative components sealed by the site</h1>
  <p id="p1">First paragraph of the page, long enough to be picked up by the translation.</p>
  <deco-band></deco-band>
  <deco-styled></deco-styled>
  <p id="p2">Second paragraph of the page, also long enough to be picked up.</p>
  <style>deco-band, deco-styled { display:block; width:600px; height:60px; background:#ccc; margin:8px 0; }</style>
  <script>
    customElements.define('deco-band', class extends HTMLElement {
      connectedCallback() { this.attachShadow({ mode: 'closed' }).innerHTML = '<div style="width:100%;height:100%;background:#a33"></div>'; }
    });
    customElements.define('deco-styled', class extends HTMLElement {
      connectedCallback() {
        this.attachShadow({ mode: 'closed' }).innerHTML = '<style>.fill { width: 100%; height: 100%; background: linear-gradient(red, blue); }</style><div class="fill"></div>';
      }
    });
  </script>
</body></html>`;

test('componente chiuso decorativo, senza testo dentro: «Pagina tradotta», non «solo in parte»', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, DECOR_CHIUSO);
  await watchToasts(page);
  // Il presupposto: sono componenti chiusi, grandi, e la prova del punto da sola li scambierebbe per testo sigillato.
  expect(await page.evaluate(() => ['deco-band', 'deco-styled'].map((t) => {
    const el = document.querySelector(t);
    const r = el.getBoundingClientRect();
    return !el.shadowRoot && r.width >= 40 && r.height >= 16;
  }))).toEqual([true, true]);
  await clickTranslateIcon(app);
  await expect(page.locator('#p2')).toHaveText(/^IT /, { timeout: 30000 });
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);
  expect((await toasts(page)).join(' | ')).not.toContain('solo in parte');
});

// #1290 — la decorazione si riconosce anche dentro un componente aperto del sito e dentro un riquadro incorporato.
const DECOR_DEFINE = `customElements.define('deco-band', class extends HTMLElement {
      connectedCallback() { this.attachShadow({ mode: 'closed' }).innerHTML = '<div style="width:100%;height:100%;background:#a33"></div>'; }
    });`;
const DECOR_NEL_RIQUADRO = `<!doctype html><html lang="en"><body style="font:16px sans-serif;margin:0;padding:10px">
  <p id="fbody">ZZDECO an embedded box written in english and long enough to count as text.</p>
  <deco-band style="display:block;width:400px;height:60px"></deco-band>
  <script>${DECOR_DEFINE}</script>
</body></html>`;

test('componente chiuso decorativo dentro un componente aperto o dentro un riquadro incorporato: «Pagina tradotta»', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  const src = testServer.html(DECOR_NEL_RIQUADRO).replace('127.0.0.1', 'blocked.test');
  const page = await testServer.openReady(openTab, framePage(`<open-card></open-card>
    <iframe id="emb" src="${src}" style="width:520px;height:220px"></iframe>
    <script>${DECOR_DEFINE}
    customElements.define('open-card', class extends HTMLElement { connectedCallback() {
      this.attachShadow({ mode: 'open' }).innerHTML = '<p>Text of an open component around a band.</p><deco-band style="display:block;width:600px;height:60px"></deco-band>';
    } });</script>`));
  await page.waitForTimeout(1000);
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect(page.frameLocator('#emb').locator('#fbody')).toHaveText(/^IT /, { timeout: 60000 });
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);
  expect((await toasts(page)).join(' | ')).not.toMatch(/solo in parte|riquadro incorporato/);
});

// #1290 — il testo chiuso in un componente si conta dovunque si arrivi: scorrendo, o aprendo una sezione che di serie
// si traduce, se accanto c'è altro testo (#1290.2). Da solo in uno spazio nascosto resta fuori, come gli spazi
// pubblicitari nascosti (#503).
const SIGILLATO = (prima, dopo) => `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <h1 id="plain">A plain heading outside any component</h1>
  <p id="p1">First paragraph of the article, long enough to be picked up by the translation.</p>
  ${prima}<closed-card></closed-card>${dopo}
  <script>
    customElements.define('closed-card', class extends HTMLElement {
      connectedCallback() {
        this.attachShadow({ mode: 'closed' }).innerHTML = '<h2>Headline locked inside a closed component</h2><p>Body text nobody outside can read.</p>';
      }
    });
  </script>
</body></html>`;

for (const [nome, prima, dopo, scorri] of [
  ['più in basso della prima schermata', '<div style="height:2500px"></div>', '', 0],
  ['in cima, tradotto dopo averlo superato scorrendo', '', '<div style="height:2500px"></div>', 1400],
  ['dentro una fisarmonica chiusa', '<details><summary>Open the box</summary>', '</details>', 0],
  ['dentro una sezione «Mostra altro» chiusa, accanto a un paragrafo',
    '<button onclick="this.nextElementSibling.hidden = false">Show more</button><div hidden><p id="psez">A paragraph inside the folded section, long enough to be translated.</p>', '</div>', 0],
  ['nella scheda spenta di un riquadro a schede, accanto a un paragrafo',
    '<div role="tabpanel"><p>The first tab, the one shown when the page opens.</p></div><div role="tabpanel" style="display:none"><p id="psez">A paragraph in the second tab, long enough to be translated.</p>', '</div>', 0],
]) {
  test(`componente chiuso con testo ${nome}: «solo in parte»`, async ({ app, openTab, testServer }) => {
    await stubTranslationProvider(app);
    const page = await testServer.openReady(openTab, SIGILLATO(prima, dopo));
    await watchToasts(page);
    if (scorri) await page.evaluate((y) => window.scrollTo(0, y), scorri);
    await clickTranslateIcon(app);
    await expect(page.locator('#p1')).toHaveText(/^IT /, { timeout: 30000 });
    await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 30000 }).toContain('solo in parte');
    // Il testo accanto, nella stessa sezione chiusa, è già tradotto: il componente è l'unico pezzo rimasto in inglese.
    if (await page.locator('#psez').count()) await expect(page.locator('#psez')).toHaveText(/^IT /);
  });
}

// #1290 — un riquadro chiuso in un componente: da fuori non si legge, quindi conta come un riquadro, se si vede. Uno
// spazio nascosto che si traduce in sottofondo non fa uscire l'avviso per quel che contiene e che non si sa.
const CHIUDE_RIQUADRO = (src) => `<embed-card></embed-card>
  <script>customElements.define('embed-card', class extends HTMLElement { connectedCallback() {
    this.attachShadow({ mode: 'closed' }).innerHTML = '<iframe src="${src}" style="width:520px;height:220px"></iframe>'; } });</script>`;

test('riquadro incorporato chiuso dentro un componente: l’avviso dice che è rimasto fuori', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  const src = testServer.html(frameInner('ZZSHUT')).replace('127.0.0.1', 'blocked.test');
  const page = await testServer.openReady(openTab, framePage(`${CHIUDE_RIQUADRO(src)}
    <style>embed-card { display:block; width:560px; height:240px; }</style>`));
  await page.waitForTimeout(1000);
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect(page.locator('#p1')).toHaveText(/^IT /, { timeout: 30000 });
  await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 60000 }).toContain('solo in parte');
});

test('spazio nascosto con dentro un riquadro chiuso in un componente: si traduce in sottofondo e l’avviso dice «Pagina tradotta»', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  const interno = testServer.html(frameInner('ZZINNER')).replace('127.0.0.1', 'blocked.test');
  const spazio = testServer.html(`<!doctype html><html lang="en"><body style="font:16px sans-serif;margin:0;padding:10px">
    <p id="fbody">ZZAD a hidden advertising slot with some english text inside.</p>
    ${CHIUDE_RIQUADRO(interno)}<style>embed-card { display:block; width:560px; height:240px; }</style></body></html>`)
    .replace('127.0.0.1', 'blocked.test');
  const page = await testServer.openReady(openTab, framePage(
    `<iframe id="ad" src="${spazio}" style="opacity:0;width:600px;height:300px"></iframe>`));
  await page.waitForTimeout(1000);
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect(page.frameLocator('#ad').locator('#fbody')).toHaveText(/^IT /, { timeout: 60000 });
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);
  expect((await toasts(page)).join(' | ')).not.toMatch(/solo in parte|riquadro incorporato/);
});

test('riquadro incorporato che arriva mentre la traduzione lavora: l’icona offre «Traduci il testo nuovo» e lo traduce', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app, 6000);
  const src = testServer.html(frameInner('ZZMID')).replace('127.0.0.1', 'blocked.test');
  const page = await testServer.openReady(openTab, framePage(`<div id="slot"></div><script>window.__arriva = () => {
      document.getElementById('slot').innerHTML = '<iframe id="emb" src="${src}" style="width:520px;height:220px"></iframe>'; };</script>`));
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 10000 }).toContain('in corso');
  await page.evaluate(() => window.__arriva());
  await expect(page.frameLocator('#emb').locator('#fbody')).toHaveText(/^ZZMID /, { timeout: 30000 });
  await expect(page.locator('#p1')).toHaveText(/^IT /, { timeout: 30000 });
  await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 30000 }).toContain('Pagina tradotta');
  await traduciIlTestoNuovo(app);
  await expect(page.frameLocator('#emb').locator('#fbody')).toHaveText(/^IT ZZMID /, { timeout: 60000 });
});

// #503.1 — un riquadro che arriva dopo la traduzione fa offrire «Traduci il testo nuovo», come il testo normale.
for (const [nome, html, arriva] of [
  ['caricato quando ci si arriva scorrendo', (src) => `<div style="height:2500px"></div><div id="slot"></div>
    <script>new IntersectionObserver((v, o) => { if (v[0].isIntersecting) { o.disconnect();
      document.getElementById('slot').innerHTML = '<iframe id="emb" src="${src}" style="width:520px;height:220px"></iframe>'; } })
      .observe(document.getElementById('slot'));</script>`, (page) => page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))],
  ['aggiunto dal sito dopo la traduzione', (src) => `<div id="slot"></div><script>window.__arriva = () => {
      document.getElementById('slot').innerHTML = '<iframe id="emb" src="${src}" style="width:520px;height:220px"></iframe>'; };</script>`,
  (page) => page.evaluate(() => window.__arriva())],
]) {
  test(`riquadro incorporato ${nome}: l'icona offre «Traduci il testo nuovo» e lo traduce`, async ({ app, openTab, testServer }) => {
    test.setTimeout(120000);
    await stubTranslationProvider(app);
    const src = testServer.html(frameInner('ZZLATE')).replace('127.0.0.1', 'blocked.test');
    const page = await testServer.openReady(openTab, framePage(html(src)));
    await watchToasts(page);
    await clickTranslateIcon(app);
    await expect(page.locator('#p1')).toHaveText(/^IT /, { timeout: 30000 });
    await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);
    expect(await sentText(app)).not.toContain('ZZLATE');

    await arriva(page);
    await expect(page.frameLocator('#emb').locator('#fbody')).toHaveText(/^ZZLATE /, { timeout: 30000 });
    // Dal tasto destro sulla pagina c'è da continuare: «Mostra originale» diventa una voce a parte.
    // Il menu si chiude se la pagina scorre: si torna in cima e si aspetta che sia ferma prima del tasto destro.
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await page.locator('#p1').click({ button: 'right', position: { x: 5, y: 5 } });
    const menu = menuDi(page).locator('.sn-menu');
    await expect(menu.getByText('Mostra originale', { exact: true }).first()).toBeVisible();
    await page.keyboard.press('Escape');
    await traduciIlTestoNuovo(app);
    await expect(page.frameLocator('#emb').locator('#fbody')).toHaveText(/^IT ZZLATE /, { timeout: 60000 });
  });
}

test('«traduci solo quando apro» si sceglie anche nelle Preferenze, e vale dal giro dopo', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  const pref = await openTab('filo://preferences/preferences.html');
  const scelta = pref.locator('#traduzioneNascoste');
  await expect(scelta).toHaveValue('subito');
  await scelta.selectOption('apertura');
  await expect.poll(async () => (await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).traduzionePagina)))
    .toEqual({ nascoste: 'apertura' });
  // A parole si torna a «subito», e la pagina aperta lo mostra.
  const r = await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION(
    { type: 'IMPOSTA_PREFERENZA', chiave: 'traduzione_sezioni_nascoste', valore: 'traduci tutto' }, { sender: null }));
  expect(r.executed).toBe(true);
  await expect(scelta).toHaveValue('subito');
  await pref.locator('#sec-traduzione').screenshot({ path: 'tests/.shots/translate-page-preferenza.png' }).catch(() => {});
  await scelta.selectOption('apertura');
  await expect.poll(async () => (await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).traduzionePagina)))
    .toEqual({ nascoste: 'apertura' });

  const page = await testServer.openReady(openTab, RIPIEGATE);
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);
  const sent = await sentText(app);
  expect(TOKEN.filter((t) => sent.includes(t))).toEqual([]);
});

// ───────────────────────────────────────────────────────────────────────────
// #1290.2 — i rilievi messi da parte nel giro 2 di #1290.
// ───────────────────────────────────────────────────────────────────────────

// Un'immagine che arriva dopo `ms`: tiene il riquadro «in caricamento» quando il suo testo c'è già, come un video o un
// post incorporato.
async function immagineLenta(ms) {
  const server = createServer((_req, res) => {
    setTimeout(() => { res.writeHead(200, { 'Content-Type': 'image/gif' }); res.end(Buffer.from(PIXEL.split(',')[1], 'base64')); }, ms);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {
    url: `http://127.0.0.1:${server.address().port}/foto.gif`,
    chiudi: () => { try { server.closeAllConnections?.(); server.close(); } catch (_) {} },
  };
}

for (const [nome, ritardoFoto, ritardoModello] of [
  ['mentre la traduzione lavora', 3000, 6000],
  ['a traduzione finita', 7000, 0],
]) {
  test(`riquadro già nella pagina che finisce di caricarsi ${nome}: tradotto, e niente «testo nuovo»`, async ({ app, openTab, testServer }) => {
    test.setTimeout(120000);
    await stubTranslationProvider(app, ritardoModello);
    const foto = await immagineLenta(ritardoFoto);
    try {
      const src = testServer.html(`<!doctype html><html lang="en"><body style="font:16px sans-serif;margin:0;padding:10px">
        <p id="fbody">ZZSLOW an embedded post written in english and long enough to count as text.</p>
        <img src="${foto.url}" width="40" height="40" alt=""></body></html>`).replace('127.0.0.1', 'blocked.test');
      const page = await testServer.openReady(openTab, framePage(`<iframe id="emb" src="${src}" style="width:520px;height:220px"></iframe>`));
      await expect(page.frameLocator('#emb').locator('#fbody')).toHaveText(/^ZZSLOW /, { timeout: 30000 });
      const riquadro = page.frames().find((f) => f.url().includes('blocked.test'));
      // Il presupposto: si preme Traduci con il riquadro ancora in caricamento.
      expect(await riquadro.evaluate(() => document.readyState)).not.toBe('complete');
      await watchToasts(page);
      await clickTranslateIcon(app);

      await expect(page.frameLocator('#emb').locator('#fbody')).toHaveText(/^IT ZZSLOW /, { timeout: 60000 });
      await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 60000 }).toBe(true);
      await expect.poll(() => riquadro.evaluate(() => document.readyState), { timeout: 30000 }).toBe('complete');
      await page.waitForTimeout(500);
      expect((await toasts(page)).join(' | ')).not.toContain('aggiunta');
      await expect(await iconaTraduci(app)).toHaveAttribute('aria-label', 'Mostra originale');
    } finally { foto.chiudi(); }
  });
}

test('solo quando apro: la sezione aperta che si traduce da sola dice se dentro c\'è un pezzo rimasto in inglese', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  await soloQuandoApro(app);
  const page = await testServer.openReady(openTab, SIGILLATO(
    '<button id="apri" onclick="this.nextElementSibling.hidden = false">Show more</button><div hidden><p id="psez">A paragraph inside the folded section, long enough to be translated.</p>',
    '</div>'));
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);
  expect((await toasts(page)).join(' | ')).not.toContain('solo in parte');

  await page.locator('#apri').click();
  await expect(page.locator('#psez')).toHaveText(/^IT /, { timeout: 4000 });
  await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 10000 }).toContain('solo in parte');
});

test('solo quando apro: testo e riquadri in un blocco che compare in dissolvenza più in basso si traducono insieme', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  await soloQuandoApro(app);
  const cross = (token) => testServer.html(frameInner(token)).replace('127.0.0.1', 'blocked.test');
  const muto = await senzaFilo(app, cross('ZZLOCK'));
  const page = await testServer.openReady(openTab, framePage(`<div style="height:2500px"></div>
    <div style="opacity:0">
      <p id="ptr">A paragraph in a block that fades in when the reader scrolls down to it.</p>
      <iframe id="emb" src="${cross('ZZFADEIN')}" style="width:520px;height:220px"></iframe>
      <iframe src="${muto}" style="width:520px;height:220px"></iframe>
    </div>`));
  await watchToasts(page);
  await clickTranslateIcon(app);

  // Lo stesso metro per il testo e per il riquadro accanto: tutti e due tradotti.
  await expect(page.locator('#ptr')).toHaveText(/^IT /, { timeout: 30000 });
  await expect(page.frameLocator('#emb').locator('#fbody')).toHaveText(/^IT ZZFADEIN /, { timeout: 60000 });
  // E l'avviso non cambia con lo scorrimento: il riquadro chiuso a chiave trasparente non lo fa uscire.
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 60000 }).toBe(true);
  await page.waitForTimeout(2500);
  expect((await toasts(page)).join(' | ')).not.toContain('riquadro incorporato');
});

// Un grafico disegnato e un blocco di codice: la traduzione non li tocca mai, quindi non sono testo rimasto fuori.
const SENZA_PROSA_CHIUSO = `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <h1 id="head">A page with a chart and a code sample sealed by the site</h1>
  <p id="p1">First paragraph of the page, long enough to be picked up by the translation.</p>
  <sealed-chart style="display:block;width:600px;height:200px"></sealed-chart>
  <sealed-code style="display:block;width:600px;height:80px"></sealed-code>
  <script>
    customElements.define('sealed-chart', class extends HTMLElement { connectedCallback() {
      this.attachShadow({ mode: 'closed' }).innerHTML = '<svg width="600" height="200"><rect width="80" height="120" y="60"/>'
        + '<text x="10" y="40">Revenue by quarter</text><text x="10" y="190">Q1 Q2 Q3 Q4</text></svg>';
    } });
    customElements.define('sealed-code', class extends HTMLElement { connectedCallback() {
      this.attachShadow({ mode: 'closed' }).innerHTML = '<pre><code>const message = "hello world";</code></pre>';
    } });
  </script>
</body></html>`;

test('componente chiuso con dentro solo un grafico disegnato o del codice: «Pagina tradotta», non «solo in parte»', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, SENZA_PROSA_CHIUSO);
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect(page.locator('#p1')).toHaveText(/^IT /, { timeout: 30000 });
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);
  expect((await toasts(page)).join(' | ')).not.toContain('solo in parte');
});

test('di serie un riquadro nascosto grande come un pixel, o dietro una finestrella da un pixel, non va al modello', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  const cross = (token) => testServer.html(frameInner(token)).replace('127.0.0.1', 'blocked.test');
  const page = await testServer.openReady(openTab, framePage(`
    <iframe src="${cross('ZZPIX')}" style="opacity:0;width:1px;height:1px;border:0"></iframe>
    <div style="opacity:0"><div style="width:1px;height:1px;overflow:hidden">
      <iframe src="${cross('ZZWIN')}" style="width:300px;height:200px;border:0"></iframe></div></div>
    <iframe id="big" src="${cross('ZZBIG')}" style="opacity:0;width:520px;height:220px"></iframe>`));
  await page.waitForTimeout(1000);
  await watchToasts(page);
  await clickTranslateIcon(app);
  // Il riquadro nascosto vero si traduce in sottofondo: è il metro che dice che il giro è arrivato fin lì.
  await expect.poll(async () => (await sentText(app)).includes('ZZBIG'), { timeout: 60000 }).toBe(true);
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 60000 }).toBe(true);
  await page.waitForTimeout(1500);
  const sent = await sentText(app);
  expect(['ZZPIX', 'ZZWIN'].filter((t) => sent.includes(t))).toEqual([]);
});

// #1290.2 giro 1 — le porte rimaste: il riquadro in un componente, la sezione aperta a giro in corso, il pixel spento,
// il testo da non tradurre chiuso in un componente, il guasto della sezione che si traduce da sola.

test('riquadro avvolto in un componente aperto che finisce di caricarsi dopo: tradotto, e niente «testo nuovo»', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  const foto = await immagineLenta(7000);
  try {
    const src = testServer.html(`<!doctype html><html lang="en"><body style="font:16px sans-serif;margin:0;padding:10px">
      <p id="fbody">ZZWRAP an embedded post written in english and long enough to count as text.</p>
      <img src="${foto.url}" width="40" height="40" alt=""></body></html>`).replace('127.0.0.1', 'blocked.test');
    const page = await testServer.openReady(openTab, framePage(`<embed-post></embed-post>
      <script>customElements.define('embed-post', class extends HTMLElement { connectedCallback() {
        this.attachShadow({ mode: 'open' }).innerHTML = '<iframe id="emb" src="${src}" style="width:520px;height:220px"></iframe>'; } });</script>`));
    const riquadro = () => page.frames().find((f) => f.url().includes('blocked.test'));
    await expect.poll(() => !!riquadro(), { timeout: 30000 }).toBe(true);
    await expect.poll(() => riquadro().evaluate(() => (document.getElementById('fbody') || {}).textContent || ''), { timeout: 30000 }).toMatch(/^ZZWRAP /);
    // Il presupposto: si preme Traduci con il riquadro ancora in caricamento.
    expect(await riquadro().evaluate(() => document.readyState)).not.toBe('complete');
    await watchToasts(page);
    await clickTranslateIcon(app);

    await expect.poll(() => riquadro().evaluate(() => document.getElementById('fbody').textContent), { timeout: 60000 }).toMatch(/^IT ZZWRAP /);
    await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 60000 }).toBe(true);
    await expect.poll(() => riquadro().evaluate(() => document.readyState), { timeout: 30000 }).toBe('complete');
    await page.waitForTimeout(800);
    expect((await toasts(page)).join(' | ')).not.toContain('aggiunta');
    await expect(await iconaTraduci(app)).toHaveAttribute('aria-label', 'Mostra originale');
  } finally { foto.chiudi(); }
});

const PIEGATA_UNA = `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <h1 id="head">An article with a folded part</h1>
  <p id="p1">First paragraph of the body text, long enough to be picked up by the translation.</p>
  <p id="p2">Second paragraph of the body text, also long enough to be picked up by the translation.</p>
  <button id="apri" onclick="document.getElementById('sez').hidden = false">Show more</button>
  <div id="sez" hidden><p id="psez">A paragraph inside the folded section, long enough to be translated.</p></div>
</body></html>`;

test('solo quando apro: la sezione aperta mentre la traduzione lavora si traduce anche lei', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app, 4000);
  await soloQuandoApro(app);
  const page = await testServer.openReady(openTab, PIEGATA_UNA);
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 10000 }).toContain('in corso');
  await page.locator('#apri').click();
  // Il presupposto: la sezione si apre prima che la traduzione abbia finito.
  expect((await toasts(page)).join(' | ')).not.toContain('Pagina tradotta');

  await expect(page.locator('#p1')).toHaveText(/^IT /, { timeout: 30000 });
  await expect(page.locator('#psez')).toHaveText(/^IT /, { timeout: 15000 });
});

test('solo quando apro: la sezione aperta che non riesce a tradursi lo dice', async ({ app, openTab, testServer }) => {
  await stubFlakyTranslationProvider(app, -1);
  await soloQuandoApro(app);
  const page = await testServer.openReady(openTab, PIEGATA_UNA);
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);
  // La rete salta: la sezione aperta resta in inglese, e l'avviso lo dice invece di tacere.
  await app.evaluate(() => { globalThis.__filoFailAfter = 0; });
  await page.locator('#apri').click();
  await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 15000 }).toMatch(/Traduzione interrotta|Non sono riuscito/);
  await expect(page.locator('#psez')).not.toHaveText(/^IT /);
});

test('di serie un riquadro da un pixel spento del tutto non va al modello', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  const cross = (token) => testServer.html(frameInner(token)).replace('127.0.0.1', 'blocked.test');
  const page = await testServer.openReady(openTab, framePage(`
    <iframe src="${cross('ZZNONE')}" width="1" height="1" style="display:none"></iframe>
    <div style="display:none"><iframe src="${cross('ZZTAB')}" style="width:520px;height:220px"></iframe></div>`));
  await page.waitForTimeout(1000);
  await watchToasts(page);
  await clickTranslateIcon(app);
  // Il riquadro grande nella sezione spenta si traduce in sottofondo: è il metro che dice che il giro è arrivato fin lì.
  await expect.poll(async () => (await sentText(app)).includes('ZZTAB'), { timeout: 60000 }).toBe(true);
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 60000 }).toBe(true);
  await page.waitForTimeout(1500);
  expect(await sentText(app)).not.toContain('ZZNONE');
});

test('componente chiuso con dentro solo testo da non tradurre o un modulo compilato: «Pagina tradotta»', async ({ app, openTab, testServer }) => {
  await stubTranslationProvider(app);
  const page = await testServer.openReady(openTab, `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
    <h1 id="head">A page with a brand widget sealed by the site</h1>
    <p id="p1">First paragraph of the page, long enough to be picked up by the translation.</p>
    <brand-box style="display:block;width:600px;height:120px"></brand-box>
    <filled-form style="display:block;width:600px;height:120px"></filled-form>
    <script>
      customElements.define('brand-box', class extends HTMLElement { connectedCallback() {
        this.attachShadow({ mode: 'closed' }).innerHTML = '<div class="notranslate" style="font-size:40px">Acme Widget Pro</div>'
          + '<div translate="no">Acme Corporation Limited</div>';
      } });
      customElements.define('filled-form', class extends HTMLElement { connectedCallback() {
        this.attachShadow({ mode: 'closed' }).innerHTML = '<input value="Mario Rossi" style="width:300px;height:30px">'
          + '<input type="hidden" value="session token abc"><input type="submit" name="go" value="Send it">';
      } });
    </script>
  </body></html>`);
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect(page.locator('#p1')).toHaveText(/^IT /, { timeout: 30000 });
  await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 30000 }).toMatch(/tradotta/);
  expect((await toasts(page)).join(' | ')).not.toContain('solo in parte');
});

// ───────────────────────────────────────────────────────────────────────────
// #1290.6 — la sezione che il sito scrive nel momento in cui la si apre, e i riquadri giudicati uno per uno.
// ───────────────────────────────────────────────────────────────────────────

const SCRITTA_AL_CLIC = `<!doctype html><html lang="en"><body style="font:16px sans-serif;padding:20px">
  <h1 id="head">An article with parts the site writes when they are opened</h1>
  <p id="p1">First paragraph of the body text, long enough to be picked up by the translation.</p>
  <button id="subito" onclick="document.getElementById('sez').innerHTML = '<p id=psubito>ZZSUBITO a paragraph the site writes only when the section is opened.</p>'">Show more</button>
  <button id="rete">Load comments</button>
  <button id="comp">Open the panel</button>
  <p id="intro">An introduction that is cut short here. <a id="resto" href="#resto">Read the rest</a><span id="coda"></span></p>
  <p id="corto">ZZCORTO a summary that ends with three dots...</p>
  <button id="tutto" onclick="document.getElementById('corto').textContent = 'ZZLUNGO the whole summary, written by the site over the short one.'">Read more</button>
  <a id="rotta" href="/altra-schermata">Another screen</a>
  <input id="cerca" style="width:300px"><div id="sugg"></div>
  <div id="sez"></div><div id="sez2" style="display:none"></div><div id="sez3"></div><div id="sez4"></div>
  <script>
    const metti = (id, html) => { document.getElementById(id).innerHTML = html; };
    // Chiesta alla rete, scritta ancora chiusa e poi aperta con una dissolvenza.
    document.getElementById('rete').onclick = () => setTimeout(() => {
      metti('sez2', '<div id="velo" style="opacity:0;transition:opacity .3s"><p id="prete">ZZRETE a comment that arrives from the network after the click.</p></div>');
      setTimeout(() => { document.getElementById('sez2').style.display = ''; setTimeout(() => { document.getElementById('velo').style.opacity = 1; }, 30); }, 200);
    }, 900);
    customElements.define('late-panel', class extends HTMLElement { connectedCallback() {
      this.attachShadow({ mode: 'open' }).innerHTML = '<p id="pcomp">ZZCOMP a paragraph inside a component mounted by the click.</p>'; } });
    document.getElementById('comp').onclick = () => metti('sez3', '<late-panel></late-panel>');
    document.getElementById('resto').onclick = () => { document.getElementById('coda').textContent = 'ZZCODA the rest of the introduction, written by the click.'; };
    document.getElementById('rotta').onclick = (e) => { e.preventDefault(); history.pushState(null, '', '/altra-schermata');
      metti('sez4', '<p id="protta">ZZROTTA the text of another screen of the same site.</p>'); };
    document.getElementById('cerca').oninput = () => metti('sugg', '<p id="psugg">ZZSUGG a suggestion that shows up while typing.</p>');
    window.__daSolo = () => metti('sez4', '<p id="psolo">ZZSOLO a line that the site adds by itself.</p>');
  </script>
</body></html>`;

for (const modo of ['di serie', 'solo quando apro']) {
  test(`${modo}: la sezione che il sito scrive quando la si apre si traduce da sola`, async ({ app, openTab, testServer }) => {
    test.setTimeout(120000);
    await stubTranslationProvider(app);
    if (modo !== 'di serie') await soloQuandoApro(app);
    const page = await testServer.openReady(openTab, SCRITTA_AL_CLIC);
    await watchToasts(page);
    await clickTranslateIcon(app);
    await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);
    const primi = await blocksSent(app);

    // Ognuna entro i 2 secondi che le Preferenze promettono, più il giro della prova.
    await page.locator('#subito').click();
    await expect(page.locator('#psubito')).toHaveText(/^IT ZZSUBITO /, { timeout: 3000 });
    await page.locator('#rete').click();
    await expect(page.locator('#prete')).toBeVisible();
    await expect(page.locator('#prete')).toHaveText(/^IT ZZRETE /, { timeout: 3000 });
    await page.locator('#comp').click();
    await expect(page.locator('#pcomp')).toHaveText(/^IT ZZCOMP /, { timeout: 3000 });
    // Dentro un paragrafo già tradotto, aperta dalla tastiera.
    await page.locator('#resto').press('Enter');
    await expect(page.locator('#coda')).toHaveText(/^IT ZZCODA /, { timeout: 3000 });

    // Il sito riscrive intero un paragrafo già tradotto.
    await expect(page.locator('#corto')).toHaveText(/^IT ZZCORTO /);
    await page.locator('#tutto').click();
    await expect(page.locator('#corto')).toHaveText(/^IT ZZLUNGO /, { timeout: 3000 });

    // Pagate solo le cinque sezioni, in silenzio, e la pagina resta tradotta per intero.
    expect(await blocksSent(app)).toBe(primi + 5);
    expect((await toasts(page)).filter((t) => /tradotta|aggiunta/.test(t))).toEqual(['Pagina tradotta']);
    await expect(await iconaTraduci(app)).toHaveAttribute('aria-label', 'Mostra originale');
    await clickTranslateIcon(app);
    await expect(page.locator('#psubito')).toHaveText(/^ZZSUBITO /);
    await expect(page.locator('#coda')).toHaveText(/^ZZCODA /);
    // L'originale è il testo che il sito ha scritto per ultimo, non quello corto di prima.
    await expect(page.locator('#corto')).toHaveText(/^ZZLUNGO /);
  });
}

for (const [nome, sel, fai] of [
  ['il sito aggiunge da sé', '#psolo', (page) => page.evaluate(() => window.__daSolo())],
  ['il sito scrive con un clic fabbricato', '#psubito', (page) => page.evaluate(() => document.getElementById('subito').click())],
  ['compare mentre si scrive in un campo', '#psugg', async (page) => { await page.locator('#cerca').click(); await page.keyboard.type('abc'); }],
  ['sta in un\'altra schermata del sito', '#protta', (page) => page.locator('#rotta').click()],
]) {
  test(`il testo che ${nome} non si paga da solo: lo offre l'icona`, async ({ app, openTab, testServer }) => {
    await stubTranslationProvider(app);
    const page = await testServer.openReady(openTab, SCRITTA_AL_CLIC);
    await watchToasts(page);
    await clickTranslateIcon(app);
    await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);
    const primi = await blocksSent(app);
    await fai(page);
    await expect(page.locator(sel)).toHaveText(/^ZZ/);
    await page.waitForTimeout(2500);
    expect(await blocksSent(app)).toBe(primi);
    await traduciIlTestoNuovo(app);
    await expect(page.locator(sel)).toHaveText(/^IT ZZ/, { timeout: 15000 });
  });
}

test('un riquadro muto accanto a uno che finisce di caricarsi dopo: niente «testo nuovo»', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  const foto = await immagineLenta(8000);
  try {
    const muto = await senzaFilo(app, testServer.html(frameInner('ZZMUTO')).replace('127.0.0.1', 'blocked.test'));
    const src = testServer.html(`<!doctype html><html lang="en"><body style="font:16px sans-serif;margin:0;padding:10px">
      <p id="fbody">ZZSLOW an embedded post written in english and long enough to count as text.</p>
      <img src="${foto.url}" width="40" height="40" alt=""></body></html>`).replace('127.0.0.1', 'blocked.test');
    const page = await testServer.openReady(openTab, framePage(`<iframe src="${muto}" style="width:520px;height:220px"></iframe>
      <iframe id="emb" src="${src}" style="width:520px;height:220px"></iframe>`));
    await expect(page.frameLocator('#emb').locator('#fbody')).toHaveText(/^ZZSLOW /, { timeout: 30000 });
    const riquadro = page.frames().find((f) => f.url() === src);
    expect(await riquadro.evaluate(() => document.readyState)).not.toBe('complete');
    await watchToasts(page);
    await clickTranslateIcon(app);

    await expect(page.frameLocator('#emb').locator('#fbody')).toHaveText(/^IT ZZSLOW /, { timeout: 60000 });
    await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 60000 }).toContain('riquadro incorporato');
    await expect.poll(() => riquadro.evaluate(() => document.readyState), { timeout: 30000 }).toBe('complete');
    await page.waitForTimeout(500);
    expect((await toasts(page)).join(' | ')).not.toContain('aggiunta');
    await expect(await iconaTraduci(app)).toHaveAttribute('aria-label', 'Mostra originale');
  } finally { foto.chiudi(); }
});

test('un riquadro che non aveva ancora risposto e si carica durante il giro è testo nuovo, e l\'icona lo traduce', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app, 6000);
  // Il documento del riquadro arriva quando lo dice la prova: alla parola di tradurre lì dentro non c'è ancora nessuno.
  const lento = await riquadriInRitardo('', frameInner('ZZTARDI'));
  try {
    const page = await openTab(testServer.html(framePage(`<iframe id="emb" src="${lento.url}riquadro/1" style="width:520px;height:220px"></iframe>`)));
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 15000 });
    await watchToasts(page);
    await clickTranslateIcon(app);
    await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 10000 }).toContain('in corso');
    // Il presupposto: il giro ha già passato parola.
    await expect.poll(async () => (await sentText(app)).includes('ZZTARDI') || (await app.evaluate(() => globalThis.__filoTranslateCalls)) > 0).toBe(true);
    lento.apri();
    await expect(page.frameLocator('#emb').locator('#fbody')).toHaveText(/^ZZTARDI /, { timeout: 30000 });
    await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 30000 }).toContain('aggiunta');
    await traduciIlTestoNuovo(app);
    await expect(page.frameLocator('#emb').locator('#fbody')).toHaveText(/^IT ZZTARDI /, { timeout: 60000 });
  } finally { await lento.chiudi(); }
});

test('solo quando apro: la sezione aperta con un riquadro chiuso a chiave dice che è rimasto fuori, e non conta come un altro uso', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await stubTranslationProvider(app);
  await soloQuandoApro(app);
  const muto = await senzaFilo(app, testServer.html(frameInner('ZZCHIAVE')).replace('127.0.0.1', 'blocked.test'));
  const page = await testServer.openReady(openTab, framePage(`
    <button id="apri" onclick="document.getElementById('sez').hidden = false">Show more</button>
    <div id="sez" hidden><p id="psez">A paragraph inside the folded section, long enough to be translated.</p>
      <iframe src="${muto}" style="width:520px;height:220px"></iframe></div>`));
  const usi = () => app.evaluate(async () => {
    const s = await globalThis.SN_CONTATORI_MAIN.letto();
    return Object.values(s.ore || {}).reduce((t, o) => t + (Number(((o.uso || {})['translate-page'] || {}).n) || 0), 0);
  });
  await watchToasts(page);
  await clickTranslateIcon(app);
  await expect.poll(async () => (await toasts(page)).includes('Pagina tradotta'), { timeout: 30000 }).toBe(true);
  await expect.poll(usi).toBe(1);

  const primi = await blocksSent(app);
  await page.locator('#apri').click();
  await expect(page.locator('#psez')).toHaveText(/^IT /, { timeout: 4000 });
  await expect.poll(async () => (await toasts(page)).join(' | '), { timeout: 10000 }).toContain('riquadro incorporato');
  expect(await blocksSent(app)).toBeGreaterThan(primi);
  await page.waitForTimeout(500);
  expect(await usi()).toBe(1);
});
